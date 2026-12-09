import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider, 
  OAuthProvider,
  signOut,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendEmailVerification,
  User as FirebaseUser,
  ConfirmationResult
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  onSnapshot,
  collection,
  query,
  where,
  orderBy,
  serverTimestamp,
  updateDoc,
  addDoc,
  arrayUnion,
  getDocs,
  deleteDoc
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isOfflineFirestoreError, OperationType } from '../lib/firebase';
import { UserProfile, Order, Currency, CartItem, Book, AppNotification } from '../types';
import { FOUNDER_EMAIL, MANAGER_EMAIL, getUserRoleInfo, isFounderEmail, isPermanentAdminEmail } from '../utils/roleAndBanGuard';
import { getOrCreateDeviceId } from '../utils/usersBanControls';
import { handleLogoutCleanup } from '../utils/adminSessionCodeAndAlerts';

interface FirebaseContextType {
  user: FirebaseUser | null;
  profile: UserProfile | null;
  isBanned: boolean;
  isDeviceBanned: boolean;
  loading: boolean;
  login: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (email: string, password: string, name: string) => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  loginWithPhone: (phoneNumber: string, recaptchaContainerId: string) => Promise<ConfirmationResult>;
  sendEmailLink: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  createOrder: (data: Omit<Order, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>, status?: Order['status']) => Promise<string>;
  markBookAsDownloaded: (orderId: string, bookId: string) => Promise<void>;
  myOrders: Order[];
  cart: CartItem[];
  addToCart: (book: Book) => void;
  updateQuantity: (id: string, quantity: number) => void;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  notifications: AppNotification[];
  markNotificationAsRead: (id: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  requestNotificationPermission: () => Promise<NotificationPermission | undefined>;
  sendNotification: (userId: string, title: string, message: string, type: AppNotification['type'], relatedId?: string) => Promise<void>;
  notifyFounderAndManager: (title: string, message: string, type: AppNotification['type'], relatedId?: string) => Promise<void>;
  toggleWishlist: (bookId: string) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextType | undefined>(undefined);

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartLoaded, setIsCartLoaded] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [adminUid, setAdminUid] = useState<string | null>(null);
  const [isDeviceBanned, setIsDeviceBanned] = useState(false);
  const [localDeviceId] = useState<string>(() => getOrCreateDeviceId());
  const lastNotifIdRef = useRef<string | null>(null);
  const creatingProfileUidRef = useRef<string | null>(null);
  const syncedAdminProfileUidRef = useRef<string | null>(null);
  const effectiveDeviceBanned = Boolean(isDeviceBanned && !isFounderEmail(user?.email));
  const isBanned = Boolean(
    (profile?.isBanned || profile?.emailBanned || profile?.deviceBanned || effectiveDeviceBanned) &&
      !isFounderEmail(user?.email)
  );

  // Request system notification permission
  const requestNotificationPermission = async () => {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    return permission;
  };

  const triggerSystemNotification = (title: string, body: string) => {
    if (Notification.permission === "granted") {
      new Notification(title, {
        body,
        icon: '/logo.png', // Assuming there's an icon
      });
    }
  };

  // Sync Cart (localStorage for guests, Firestore for logged in)
  useEffect(() => {
    if (!user) {
      // Guest logic: Load from localStorage
      const localCart = localStorage.getItem('guest_cart');
      if (localCart) {
        try {
          setCart(JSON.parse(localCart));
        } catch (e) {
          console.error("Error parsing local cart:", e);
        }
      }
      setIsCartLoaded(true);
      return;
    }

    const cartRef = doc(db, 'users', user.uid, 'cart', 'current');
    let cancelled = false;
    
    // Initial load from Firestore with offline fallback
    const loadCart = async () => {
      if (!auth.currentUser) return;
      try {
        const cartSnap = await getDoc(cartRef);
        if (cancelled) return;
        if (cartSnap.exists()) {
          const remoteItems = cartSnap.data().items || [];
          if (remoteItems.length > 0) {
            setCart(remoteItems);
          }
        }
        setIsCartLoaded(true);
      } catch (error) {
        if (cancelled) return;
        if (isOfflineFirestoreError(error)) {
          console.warn("Firestore offline while loading cart; using local cart fallback.");
          const localCart = localStorage.getItem('guest_cart');
          if (localCart) {
            try {
              setCart(JSON.parse(localCart));
            } catch {
              // ignore malformed local cart
            }
          }
          setIsCartLoaded(true);
          return;
        }
        if (auth.currentUser) {
          try {
            handleFirestoreError(error, OperationType.GET, `users/${user.uid}/cart/current`);
          } catch (handledError) {
            console.error("Failed loading cart:", handledError);
          }
        }
        setIsCartLoaded(true);
      }
    };
    loadCart();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Save cart (localStorage for guests, Firestore for logged in)
  useEffect(() => {
    if (!isCartLoaded) return;

    if (!user) {
      localStorage.setItem('guest_cart', JSON.stringify(cart));
      return;
    }

    const saveCart = async () => {
      if (!auth.currentUser || auth.currentUser.uid !== user.uid) return;
      if (isBanned) return;
      const cartRef = doc(db, 'users', user.uid, 'cart', 'current');
      try {
        await setDoc(cartRef, { items: cart, updatedAt: serverTimestamp() });
        localStorage.removeItem('guest_cart'); // Clear guest cart once logged in and synced
      } catch (error) {
        if (isOfflineFirestoreError(error)) {
          console.warn("Firestore offline while saving cart; keeping local cart copy.");
          localStorage.setItem('guest_cart', JSON.stringify(cart));
          return;
        }
        if (auth.currentUser) {
          try {
            handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/cart/current`);
          } catch (handledError) {
            console.error("Failed saving cart:", handledError);
          }
        }
      }
    };

    const timeout = setTimeout(saveCart, 1000);
    return () => clearTimeout(timeout);
  }, [cart, user, isCartLoaded, isBanned]);

  // Find Admin UID
  useEffect(() => {
    if (!user) {
      setAdminUid(null);
      return;
    }
    const findAdmin = async () => {
      try {
        // Query the admins collection which is readable by signed in users
        const adminsRef = collection(db, 'admins');
        const snapshot = await getDocs(adminsRef);
        if (!snapshot.empty) {
          // We assume the first one is the master admin for notifications
          setAdminUid(snapshot.docs[0].id);
        }
      } catch (error) {
        if (isOfflineFirestoreError(error)) {
          console.warn("Skipping admin lookup while Firestore is offline.");
        } else {
          console.error("Error finding admin:", error);
        }
      }
    };
    findAdmin();
  }, [user]); // Re-run when user changes to ensure we have auth context if needed

  // Listen to device-level ban status (works for signed-in users and guests)
  useEffect(() => {
    if (!localDeviceId) return;
    const bannedDeviceRef = doc(db, 'banned_devices', localDeviceId);
    const unsubscribeDeviceBan = onSnapshot(
      bannedDeviceRef,
      (snap) => {
        if (snap.exists() && snap.data()?.banned !== false) {
          setIsDeviceBanned(true);
        } else {
          setIsDeviceBanned(false);
        }
      },
      (error) => {
        if (isOfflineFirestoreError(error)) {
          console.warn("Device ban listener paused while offline.");
        } else {
          console.error("Device ban listener error:", error);
        }
        setIsDeviceBanned(false);
      }
    );
    return () => unsubscribeDeviceBan();
  }, [localDeviceId]);

  useEffect(() => {
    // Handle redirect result
    getRedirectResult(auth).catch((error) => {
      console.error("Redirect login error:", error);
    });

    // Handle email link redirect
    if (isSignInWithEmailLink(auth, window.location.href)) {
      let email = window.localStorage.getItem('emailForSignIn');
      if (!email) {
        email = window.prompt('Please provide your email for confirmation');
      }
      if (email) {
        signInWithEmailLink(auth, email, window.location.href)
          .then(() => {
            window.localStorage.removeItem('emailForSignIn');
          })
          .catch((error) => {
            console.error("Error signing in with email link:", error);
          });
      }
    }

    let unsubscribeOrders: (() => void) | null = null;
    let unsubscribeProfile: (() => void) | null = null;
    let unsubscribeNotifs: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      // Clean up previous subscriptions
      if (unsubscribeOrders) {
        unsubscribeOrders();
        unsubscribeOrders = null;
      }
      if (unsubscribeProfile) {
        unsubscribeProfile();
        unsubscribeProfile = null;
      }
      if (unsubscribeNotifs) {
        unsubscribeNotifs();
        unsubscribeNotifs = null;
      }

      setUser(user);
      
      if (user) {
        // Sync Profile with real-time listener
        const profileRef = doc(db, 'users', user.uid);
        unsubscribeProfile = onSnapshot(profileRef, async (profileSnap) => {
          const isFromCache = profileSnap.metadata.fromCache;
          const roleInfo = getUserRoleInfo(user.email);
          if (profileSnap.exists()) {
            creatingProfileUidRef.current = null;
            const data = profileSnap.data();
            setProfile({
              uid: user.uid,
              ...data,
              ...(roleInfo.isPermanentAdmin
                ? {
                    isAdmin: true,
                    isPermanentAdmin: true,
                    role: roleInfo.roleKey,
                    roleLabel: roleInfo.roleLabel,
                  }
                : {}),
              ...(isFounderEmail(user.email)
                ? { isBanned: false, emailBanned: false, deviceBanned: false, bannedAt: null }
                : {}),
            } as UserProfile);

            // Only perform background sync writes once server-backed snapshot is active
            if (isFromCache) {
              return;
            }

            // Sync local deviceId onto user profile for device-level ban management
            if (localDeviceId && data.deviceId !== localDeviceId && (isFounderEmail(user.email) || !data.isBanned)) {
              try {
                await updateDoc(profileRef, { deviceId: localDeviceId });
              } catch (e) {
                if (!isOfflineFirestoreError(e)) {
                  console.error("Error syncing deviceId:", e);
                }
              }
            }

            // Register permanent admins (Founder & Manager) in 'admins' if not banned
            if (roleInfo.isPermanentAdmin && (!data.isBanned || isFounderEmail(user.email))) {
              if (syncedAdminProfileUidRef.current !== user.uid || !data.isAdmin) {
                try {
                  if (!data.isAdmin) {
                    await updateDoc(profileRef, { isAdmin: true });
                  }

                  await setDoc(doc(db, 'admins', user.uid), {
                    email: user.email,
                    role: roleInfo.roleKey,
                    grantedAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                  }, { merge: true });
                  syncedAdminProfileUidRef.current = user.uid;
                  if (isFounderEmail(user.email)) {
                    setAdminUid(user.uid);
                  }
                } catch (e) {
                  if (!isOfflineFirestoreError(e)) {
                    console.error("Error registering admin entry:", e);
                  }
                }
              }
            }
          } else {
            // Do NOT attempt setDoc on an offline/cache-miss snapshot — the document may already exist on the server
            if (isFromCache) {
              setProfile({
                uid: user.uid,
                email: user.email || '',
                ownedBookIds: [],
                isAdmin: roleInfo.isPermanentAdmin,
                ...(roleInfo.isPermanentAdmin
                  ? {
                      isPermanentAdmin: true,
                      role: roleInfo.roleKey,
                      roleLabel: roleInfo.roleLabel,
                    }
                  : {}),
                emailBanned: false,
                deviceBanned: false,
                deviceId: localDeviceId,
              } as UserProfile);
              return;
            }

            if (creatingProfileUidRef.current === user.uid) {
              return;
            }
            creatingProfileUidRef.current = user.uid;

            // Only create if confirmed missing on server (initial login)
            const newProfile: UserProfile = {
              uid: user.uid,
              email: user.email || '',
              ownedBookIds: [],
              isAdmin: isPermanentAdminEmail(user.email),
              emailBanned: false,
              deviceBanned: false,
              deviceId: localDeviceId,
              createdAt: serverTimestamp()
            };
            try {
              await setDoc(profileRef, newProfile);
            } catch (error) {
              creatingProfileUidRef.current = null;
              if (isOfflineFirestoreError(error)) {
                console.warn("Deferred profile creation while Firestore is offline.");
              } else {
                console.error("Error creating profile:", error);
              }
            }
          }
        }, (error) => {
          if (isOfflineFirestoreError(error)) {
            console.warn("Profile listener paused while offline.");
          } else {
            console.error("Error listening to profile:", error);
          }
        });

        // Listen to User Orders
        const ordersRef = collection(db, 'orders');
        const qOrders = query(
          ordersRef, 
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc')
        );
        
        unsubscribeOrders = onSnapshot(qOrders, (snapshot) => {
          const orders = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order));
          setMyOrders(orders);
        }, (error) => {
          if (isOfflineFirestoreError(error)) {
            console.warn("Orders listener paused while offline.");
            return;
          }
          if (auth.currentUser) {
            try {
              handleFirestoreError(error, OperationType.LIST, 'orders');
            } catch (handledError) {
              console.error("Orders listener error:", handledError);
            }
          }
        });

        // Listen to Notifications
        const notifsRef = collection(db, 'notifications');
        const qNotifs = query(
          notifsRef,
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc')
        );

        unsubscribeNotifs = onSnapshot(qNotifs, (snapshot) => {
          const notifs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
          
          // Check for new notifications to trigger system alert
          if (!snapshot.metadata.hasPendingWrites) {
            snapshot.docChanges().forEach((change) => {
              if (change.type === "added") {
                const data = change.doc.data() as AppNotification;
                // Only alert if it's unread and not the initial load (approx)
                // or if we have a way to track if it's truly "new"
                if (!data.isRead) {
                  triggerSystemNotification(data.title, data.message);
                }
              }
            });
          }

          setNotifications(notifs);
        }, (error) => {
          if (isOfflineFirestoreError(error)) {
            console.warn("Notifications listener paused while offline.");
            return;
          }
          if (auth.currentUser) {
            try {
              handleFirestoreError(error, OperationType.LIST, 'notifications');
            } catch (handledError) {
              console.error("Notifications listener error:", handledError);
            }
          }
        });

      } else {
        creatingProfileUidRef.current = null;
        syncedAdminProfileUidRef.current = null;
        setAdminUid(null);
        setProfile(null);
        setMyOrders([]);
        setNotifications([]);
      }
      setLoading(false);
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeOrders) unsubscribeOrders();
      if (unsubscribeProfile) unsubscribeProfile();
      if (unsubscribeNotifs) unsubscribeNotifs();
    };
  }, []);

  const login = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account'
    });
    
    // In an iframe (AI Studio preview), signInWithRedirect often fails.
    // Try signInWithPopup first even on mobile, as it's more reliable in iframes if not blocked.
    const isInIframe = window.self !== window.top;
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    
    try {
      // If we are in an iframe, try popup first regardless of mobile
      if (isInIframe) {
        console.log("In iframe, attempting signInWithPopup");
        await signInWithPopup(auth, provider);
      } else if (isMobile) {
        console.log("Mobile device, attempting signInWithRedirect");
        await signInWithRedirect(auth, provider);
      } else {
        console.log("Desktop, attempting signInWithPopup");
        await signInWithPopup(auth, provider);
      }
    } catch (error: any) {
      console.error("Detailed Login Error:", {
        code: error.code,
        message: error.message,
        name: error.name,
        stack: error.stack
      });

      if (error.code === 'auth/popup-closed-by-user') {
        return;
      }
      
      // Fallback to redirect if popup is blocked and we haven't tried it yet
      if (error.code === 'auth/popup-blocked' || error.code === 'auth/cancelled-popup-request') {
        console.log("Popup blocked or cancelled, falling back to redirect...");
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (e) {
          console.error("Fallback redirect failed:", e);
        }
      }

      // Special handling for domain not authorized
      if (error.code === 'auth/unauthorized-domain') {
        const domain = window.location.hostname;
        throw new Error(`Domain ${domain} is not authorized in Firebase Console. Please add it to Authorized Domains.`);
      }

      throw error;
    }
  };

  const loginWithEmail = async (email: string, password: string) => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      console.error("Email login failed:", error);
      throw error;
    }
  };

  const registerWithEmail = async (email: string, password: string, name: string) => {
    try {
      const { user } = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(user, { displayName: name });
      await sendEmailVerification(user);
    } catch (error: any) {
      if (error.code !== 'auth/email-already-in-use') {
        console.error("Registration failed:", error);
      }
      throw error;
    }
  };

  const sendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const loginWithPhone = async (phoneNumber: string, recaptchaContainerId: string) => {
    const recaptchaVerifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
      size: 'invisible'
    });
    return signInWithPhoneNumber(auth, phoneNumber, recaptchaVerifier);
  };

  const sendEmailLink = async (email: string) => {
    const actionCodeSettings = {
      url: window.location.href,
      handleCodeInApp: true,
    };
    await sendSignInLinkToEmail(auth, email, actionCodeSettings);
    window.localStorage.setItem('emailForSignIn', email);
  };

  const logout = async () => {
    // Do not remove permanent admins (Founder / Manager) from admins collection on logout
    if (user && !isPermanentAdminEmail(user.email)) {
      try {
        await deleteDoc(doc(db, 'admins', user.uid));
      } catch (e) {
        console.error("Logout cleanup failed:", e);
      }
    }
    await signOut(auth);
    setCart([]); // Clear cart locally on logout
    handleLogoutCleanup();
    try {
      if (localStorage.getItem('siteBanned') !== 'true') {
        localStorage.removeItem('currentUser');
      }
    } catch {
      // ignore
    }
  };

  const addToCart = (book: Book) => {
    if (isBanned) return;
    setCart(prev => {
      const existing = prev.find(item => item.id === book.id);
      if (existing) {
        return prev.map(item => item.id === book.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { ...book, quantity: 1 }];
    });
  };

  const updateQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }
    setCart(prev => prev.map(item => item.id === id ? { ...item, quantity } : item));
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.id !== id));
  };

  const clearCart = () => {
    setCart([]);
  };

  const sendNotification = async (userId: string, title: string, message: string, type: AppNotification['type'], relatedId?: string) => {
    if (isBanned) return;
    try {
      await addDoc(collection(db, 'notifications'), {
        userId,
        title,
        message,
        type,
        isRead: false,
        ...(relatedId ? { relatedId } : {}),
        createdAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'notifications');
    }
  };

  const notifyFounderAndManager = async (title: string, message: string, type: AppNotification['type'], relatedId?: string) => {
    if (isBanned || !auth.currentUser) return;
    try {
      const adminsSnap = await getDocs(collection(db, 'admins'));
      const targetUids = new Set<string>();
      adminsSnap.docs.forEach((d) => {
        const email = String(d.data()?.email || '').trim().toLowerCase();
        if (email === FOUNDER_EMAIL.toLowerCase() || email === MANAGER_EMAIL.toLowerCase()) {
          targetUids.add(d.id);
        }
      });
      if (targetUids.size === 0 && adminUid) {
        targetUids.add(adminUid);
      }
      await Promise.all(
        Array.from(targetUids).map((uid) =>
          addDoc(collection(db, 'notifications'), {
            userId: uid,
            title,
            message,
            type,
            isRead: false,
            ...(relatedId ? { relatedId } : {}),
            createdAt: serverTimestamp(),
          })
        )
      );
    } catch (error) {
      console.error("Failed notifying Founder and Manager:", error);
    }
  };

  const markNotificationAsRead = async (id: string) => {
    try {
      const notifRef = doc(db, 'notifications', id);
      await updateDoc(notifRef, { isRead: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const markAllNotificationsAsRead = async () => {
    try {
      const unreadNotifs = notifications.filter(n => !n.isRead);
      await Promise.all(unreadNotifs.map(n => updateDoc(doc(db, 'notifications', n.id), { isRead: true })));
    } catch (error) {
       console.error("Error marking all as read:", error);
    }
  };

  const createOrder = async (data: Omit<Order, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>, status: Order['status'] = 'pending') => {
    if (!user) throw new Error("Must be logged in to create an order");
    if (isBanned) throw new Error("Account is banned and cannot create orders");
    
    const orderData = {
      ...data,
      userId: user.uid,
      status: status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      const docRef = await addDoc(collection(db, 'orders'), orderData);
      
      // Notify Admin
      if (adminUid) {
        sendNotification(
          adminUid,
          `طلب جديد من ${data.customerName}`,
          `New order placed by ${data.customerName}. Total: ${data.total} ${data.currency}`,
          'order_placed',
          docRef.id
        );
      }
      
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'orders');
      throw error;
    }
  };

  const markBookAsDownloaded = async (orderId: string, bookId: string) => {
    if (!user || isBanned) return;
    const orderRef = doc(db, 'orders', orderId);
    try {
      await updateDoc(orderRef, {
        downloadedBookIds: arrayUnion(bookId),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const toggleWishlist = async (bookId: string) => {
    if (!user || !profile || isBanned) return;
    const userRef = doc(db, 'users', user.uid);
    const wishlist = profile.wishlist || [];
    const isAdded = wishlist.includes(bookId);
    
    try {
      const newWishlist = isAdded 
        ? wishlist.filter(id => id !== bookId)
        : [...wishlist, bookId];
        
      await updateDoc(userRef, { wishlist: newWishlist });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  return (
    <FirebaseContext.Provider value={{ 
      user, 
      profile, 
      isBanned,
      isDeviceBanned: effectiveDeviceBanned,
      loading, 
      login, 
      loginWithEmail,
      registerWithEmail,
      sendVerificationEmail,
      loginWithPhone,
      sendEmailLink,
      logout, 
      createOrder, 
      markBookAsDownloaded,
      myOrders,
      cart,
      addToCart,
      updateQuantity,
      removeFromCart,
      clearCart,
      notifications,
      markNotificationAsRead,
      markAllNotificationsAsRead,
      requestNotificationPermission,
      sendNotification,
      notifyFounderAndManager,
      toggleWishlist
    }}>
      {children}
    </FirebaseContext.Provider>
  );
};

export const useFirebase = () => {
  const context = useContext(FirebaseContext);
  if (context === undefined) {
    throw new Error('useFirebase must be used within a FirebaseProvider');
  }
  return context;
};
