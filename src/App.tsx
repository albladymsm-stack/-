/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect, useRef, useCallback, FormEvent } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Menu, 
  X, 
  ShoppingCart, 
  Phone, 
  MessageCircle, 
  BookOpen,
  Search,
  ChevronDown,
  Star,
  Globe,
  User,
  LogOut,
  FolderOpen,
  Clock,
  CheckCircle,
  ShieldCheck,
  FileDown,
  XCircle,
  ShoppingBag,
  Trash2,
  ExternalLink,
  Heart
} from "lucide-react";
import { Book, BookPackage, BookRating, BookRatingSummary, CartItem, Currency, Language } from "./types";
import { CURRENCY_CONFIG } from "./constants";
import { translations } from "./translations";
import BookCard from "./components/BookCard";
import LuxuryBooksCarousel from "./components/LuxuryBooksCarousel";
import { CompactBooksCarousel } from "./components/CompactSliders";
import { StorePackagesSection } from "./components/StorePackagesSection";
import BookDetailsModal from "./components/BookDetailsModal";
import CheckoutModal from "./components/CheckoutModal";
import AdminDashboard from "./components/AdminDashboard";
import Toast, { ToastType } from "./components/Toast";
import LoginModal from "./components/LoginModal";
import CustomerReviews from "./components/CustomerReviews";
import PolicySection from "./components/PolicySection";
import ShareLinkSection from "./components/ShareLinkSection";
import { STORE_SHARE_URL, resolveStoreSiteUrl } from "./utils/storeShareUrl";
import SiteSupportAIAssistant from "./components/SiteSupportAIAssistant";
import StoreTicketsSection, {
  CustomerTicketRepliesPanel,
} from "./components/StoreTicketsSection";
import FollowUsSection, {
  DEFAULT_SOCIAL_LINKS,
  SOCIAL_LINKS_EVENT,
  SOCIAL_LINKS_STORAGE_KEY,
  SocialLinks,
  readStoredSocialLinks,
  resolveSocialLinks,
  saveStoredSocialLinks,
} from "./components/FollowUsSection";
import { useFirebase } from "./context/FirebaseContext";
import { collection, onSnapshot, getDoc, setDoc, doc, serverTimestamp, deleteDoc, updateDoc, query, limit } from "firebase/firestore";
import { db, handleFirestoreError, isOfflineFirestoreError, OperationType } from "./lib/firebase";
import { normalizeCategoryKey, translateCategory } from "./utils/productCleaner";
import {
  ADMIN_SECRET_CODE,
  handleSearchWithAdminCode,
  isFounderEmail,
  isFounderOrManager,
  isPermanentAdminEmail,
  SearchAdminUserState,
  shouldShowAdminCodeButton,
} from "./utils/roleAndBanGuard";
import {
  AdminPromotionAlert,
  getAdminPromotionAlerts,
  getSessionPromotedAdmin,
  handleLogoutCleanup,
  markAdminAlertRead,
  promoteUserBySecretCode,
} from "./utils/adminSessionCodeAndAlerts";
import { RESPONSIVE_SIZES, sizeClass } from "./utils/responsiveSizingConfig";

export default function App() {
  const { 
    user, 
    profile, 
    isBanned,
    isDeviceBanned,
    loading, 
    login, 
    logout, 
    myOrders, 
    markBookAsDownloaded,
    cart,
    addToCart: addToFirebaseCart,
    updateQuantity,
    removeFromCart: removeFromFirebaseCart,
    clearCart,
    notifyFounderAndManager,
    toggleWishlist
  } = useFirebase();
  const [books, setBooks] = useState<Book[]>([]);
  const [rawPackages, setRawPackages] = useState<Array<{ id: string; name: string; price: number; bookIds: string[]; createdAt?: any }>>([]);
  const [selectedPackageForCheckout, setSelectedPackageForCheckout] = useState<BookPackage | null>(null);
  // ... rest of states
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(() =>
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("book") : null
  );
  const [bookRatingSummaries, setBookRatingSummaries] = useState<Record<string, BookRatingSummary>>({});
  const [showReviewPrompt, setShowReviewPrompt] = useState(false);
  const [autoOpenReviewForm, setAutoOpenReviewForm] = useState(false);
  const [reviewOrderId, setReviewOrderId] = useState<string | null>(null);
  const [agreedToPolicy, setAgreedToPolicy] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: ToastType; isVisible: boolean }>({
    message: "",
    type: "info",
    isVisible: false,
  });
  const [categoryFilter, setCategoryFilter] = useState<string>("All");
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'wishlist' | 'tickets'>('all');
  const [searchQuery, setSearchQuery] = useState("");
  const [currency, setCurrency] = useState<Currency>("SAR");
  const [language, setLanguage] = useState<Language>("ar");
  const [isCurrencyDropdownOpen, setIsCurrencyDropdownOpen] = useState(false);
  const [isLanguageDropdownOpen, setIsLanguageDropdownOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [aiOpenTrigger, setAiOpenTrigger] = useState(0);

  const handleOpenSupportAI = useCallback(() => {
    setIsMenuOpen(false);
    setAiOpenTrigger((prev) => prev + 1);
  }, []);

  const handleExternalOpenHandled = useCallback(() => {
    setAiOpenTrigger(0);
  }, []);
  const [siteSettings, setSiteSettings] = useState(() => {
    const storedSocial = readStoredSocialLinks();
    return {
      whatsapp: "+966582066500",
      email: "albladymsm@gmail.com",
      snapchat: storedSocial.snapchat,
      instagram: storedSocial.instagram,
      tiktok: storedSocial.tiktok,
      telegram: storedSocial.telegram,
      youtube: storedSocial.youtube,
      adminCode: "",
      siteUrl: STORE_SHARE_URL,
      googleVerification: "_Crt8g7fzHPKwyhx0Tp0Mx9R_zgSIFH1gwA1QXifEUg",
      bingVerification: "",
      pinterestVerification: ""
    };
  });
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [isAdminRegistrationOpen, setIsAdminRegistrationOpen] = useState(false);
  const [enteredAdminCode, setEnteredAdminCode] = useState("");
  const [isRegisteringAdmin, setIsRegisteringAdmin] = useState(false);
  const [searchAdminState, setSearchAdminState] = useState<SearchAdminUserState>(() => {
    try {
      const saved = localStorage.getItem("currentUser");
      const parsed = saved ? JSON.parse(saved) : {};
      const sessionPromoted = Boolean(getSessionPromotedAdmin() || sessionStorage.getItem("admin_authorized") === "true");
      return {
        ...parsed,
        isAdmin: sessionPromoted,
      };
    } catch {
      return {};
    }
  });
  const [localAdminAlerts, setLocalAdminAlerts] = useState<AdminPromotionAlert[]>(() => getAdminPromotionAlerts());
  const wasFirestoreAdminRef = useRef(false);
  const lastAlertToastIdRef = useRef<string | null>(null);
  const [localSiteBanned, setLocalSiteBanned] = useState<boolean>(() => {
    try {
      return localStorage.getItem("siteBanned") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (isFounderEmail(user?.email)) {
      setLocalSiteBanned(false);
      try {
        localStorage.removeItem("siteBanned");
      } catch {
        // ignore
      }
    }
  }, [user?.email]);

  const unreadLocalPromotionAlerts = useMemo(() => {
    if (!isFounderOrManager(user?.email)) return [];
    const reader = String(user?.email || "").trim().toLowerCase();
    return localAdminAlerts.filter((a) => !(a.readBy || []).includes(reader));
  }, [localAdminAlerts, user?.email]);

  useEffect(() => {
    if (!isFounderOrManager(user?.email)) return;
    setLocalAdminAlerts(getAdminPromotionAlerts());
  }, [user?.email]);

  useEffect(() => {
    if (!isFounderOrManager(user?.email)) return;
    if (unreadLocalPromotionAlerts.length > 0) {
      const latest = unreadLocalPromotionAlerts[0];
      if (lastAlertToastIdRef.current !== latest.id) {
        lastAlertToastIdRef.current = latest.id;
        setToast({ message: latest.message, type: "info", isVisible: true });
      }
    }
  }, [user?.email, unreadLocalPromotionAlerts]);

  useEffect(() => {
    if (loading) return;

    const hasSessionAdmin = Boolean(
      getSessionPromotedAdmin() || sessionStorage.getItem("admin_authorized") === "true"
    );

    if (!user) {
      wasFirestoreAdminRef.current = false;
      setIsAuthorizedAdmin(hasSessionAdmin);
      return;
    }

    // 1. Permanent admins (Founder & Manager) are ALWAYS admin
    if (isPermanentAdminEmail(user.email)) {
      wasFirestoreAdminRef.current = true;
      setIsAuthorizedAdmin(true);
      return;
    }

    // 2. If promoted via secret code during this session, sync to Firestore admins
    if (hasSessionAdmin && !isBanned && !localSiteBanned) {
      setIsAuthorizedAdmin(true);
      setDoc(
        doc(db, "admins", user.uid),
        {
          email: user.email,
          name: user.displayName || user.email || "مستخدم بالرمز",
          registrationCode: ADMIN_SECRET_CODE,
          promotedByCode: true,
          isSessionOnly: true,
          grantedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch((err) => {
        console.error("Failed syncing search admin promotion:", err);
      });
    }

    // 3. Real-time monitoring for non-permanent admins (if Founder revokes, kick out immediately)
    const adminRef = doc(db, "admins", user.uid);
    const unsubscribe = onSnapshot(adminRef, (docSnap) => {
      if (docSnap.exists()) {
        wasFirestoreAdminRef.current = true;
        setIsAuthorizedAdmin(true);
      } else if (wasFirestoreAdminRef.current) {
        wasFirestoreAdminRef.current = false;
        handleLogoutCleanup(setSearchAdminState, setIsAdminOpen);
        setIsAuthorizedAdmin(false);
      } else {
        setIsAuthorizedAdmin(hasSessionAdmin);
      }
    }, (error) => {
      console.error("Admin check failed:", error);
      setIsAuthorizedAdmin(hasSessionAdmin);
    });

    return () => unsubscribe();
  }, [user, loading, isBanned, localSiteBanned]);

  useEffect(() => {
    const settingsRef = doc(db, "settings", "site");
    const unsubscribe = onSnapshot(settingsRef, (doc) => {
      if (doc.exists()) {
        const data = doc.data();
        const storedSocial = readStoredSocialLinks();
        const resolvedSocial = resolveSocialLinks({
          snapchat: data.snapchat || storedSocial.snapchat || DEFAULT_SOCIAL_LINKS.snapchat,
          instagram: data.instagram || storedSocial.instagram || DEFAULT_SOCIAL_LINKS.instagram,
          tiktok: data.tiktok || storedSocial.tiktok || DEFAULT_SOCIAL_LINKS.tiktok,
          telegram: data.telegram || storedSocial.telegram || DEFAULT_SOCIAL_LINKS.telegram,
          youtube:
            typeof data.youtube === "string"
              ? data.youtube
              : typeof storedSocial.youtube === "string"
                ? storedSocial.youtube
                : DEFAULT_SOCIAL_LINKS.youtube,
        });
        saveStoredSocialLinks(resolvedSocial, false);
        setSiteSettings({
          whatsapp: data.whatsapp || "+966582066500",
          email: data.email || "albladymsm@gmail.com",
          snapchat: resolvedSocial.snapchat,
          instagram: resolvedSocial.instagram,
          tiktok: resolvedSocial.tiktok,
          telegram: resolvedSocial.telegram,
          youtube: resolvedSocial.youtube,
          adminCode: data.adminCode || "",
          siteUrl: resolveStoreSiteUrl(data.siteUrl),
          googleVerification: data.googleVerification || "_Crt8g7fzHPKwyhx0Tp0Mx9R_zgSIFH1gwA1QXifEUg",
          bingVerification: data.bingVerification || "",
          pinterestVerification: data.pinterestVerification || ""
        });
      }
    });

    const handleSocialLinksEvent = (event: Event) => {
      const customEvent = event as CustomEvent<SocialLinks>;
      const resolved = resolveSocialLinks(customEvent.detail || readStoredSocialLinks());
      setSiteSettings((prev) => ({
        ...prev,
        ...resolved,
      }));
    };

    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === SOCIAL_LINKS_STORAGE_KEY) {
        const resolved = readStoredSocialLinks();
        setSiteSettings((prev) => ({
          ...prev,
          ...resolved,
        }));
      }
    };

    window.addEventListener(SOCIAL_LINKS_EVENT, handleSocialLinksEvent);
    window.addEventListener("storage", handleStorageEvent);

    return () => {
      unsubscribe();
      window.removeEventListener(SOCIAL_LINKS_EVENT, handleSocialLinksEvent);
      window.removeEventListener("storage", handleStorageEvent);
    };
  }, []);

  useEffect(() => {
    // Dynamic SEO
    const currentTitle = language === 'ar' ? 'متجر كتب البرمجة | التعليم التقني' : 'Programming Books Store | Technical Education';
    const currentDesc = language === 'ar' 
      ? 'المتجر الأول لبيع كتب البرمجة والتقنية. دورات، كتب تعليمية، ومصادر للمبرمجين.' 
      : 'The number one store for programming and tech books. Courses, educational books, and resources.';
    
    document.title = currentTitle;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', currentDesc);
    }

    // Dynamic Verification Tags & Canonical
    const updateMeta = (name: string, content: string, attr: string = 'name', force: boolean = true) => {
      if (!content) return;
      let el = document.querySelector(`meta[${attr}="${name}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, name);
        document.head.appendChild(el);
        el.setAttribute('content', content);
      } else if (force) {
        el.setAttribute('content', content);
      }
    };

    updateMeta('google-site-verification', siteSettings.googleVerification, 'name', false); // Let index.html value take precedence
    updateMeta('msvalidate.01', siteSettings.bingVerification);
    updateMeta('p:domain_verify', siteSettings.pinterestVerification);

    // Canonical link
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', siteSettings.siteUrl);

    // Update JSON-LD if present
    const jsonLd = document.querySelector('script[type="application/ld+json"]');
    if (jsonLd) {
      try {
        const data = JSON.parse(jsonLd.innerHTML);
        if (data.url) data.url = siteSettings.siteUrl;
        if (data.potentialAction && data.potentialAction.target) {
          data.potentialAction.target = `${siteSettings.siteUrl}${siteSettings.siteUrl.endsWith('/') ? '' : '/'}?q={search_term_string}`;
        }
        jsonLd.innerHTML = JSON.stringify(data, null, 2);
      } catch (e) {
        console.error("Error updating JSON-LD:", e);
      }
    }

  }, [language, siteSettings]);

  // Track whether initial Firestore books snapshot has completed
  const [firestoreLoaded, setFirestoreLoaded] = useState(false);

  useEffect(() => {
    const booksRef = collection(db, "books");
    const unsubscribe = onSnapshot(booksRef, (snapshot) => {
      const booksData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Book));
      setBooks(booksData);
      setFirestoreLoaded(true);
    }, (error) => {
      console.error("Error listening to books:", error);
      setFirestoreLoaded(true);
    });

    const packagesQuery = query(collection(db, "packages"), limit(100));
    const unsubscribePackages = onSnapshot(packagesQuery, (snapshot) => {
      const pkgsData = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as {
            name?: string;
            price?: number;
            bookIds?: string[];
            createdAt?: any;
          };
          return {
            id: docSnap.id,
            name: String(data.name || ""),
            price: Number(data.price || 0),
            bookIds: Array.isArray(data.bookIds) ? data.bookIds : [],
            createdAt: data.createdAt,
          };
        })
        .sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? (Number(a.id.replace("PKG_", "")) || 0);
          const bTime = b.createdAt?.toMillis?.() ?? (Number(b.id.replace("PKG_", "")) || 0);
          return bTime - aTime;
        });
      setRawPackages(pkgsData);
    }, (error) => {
      console.error("Error listening to packages:", error);
    });

    return () => {
      unsubscribe();
      unsubscribePackages();
    };
  }, []);

  const displayBooks = books;

  const packages = useMemo<BookPackage[]>(() => {
    const bookMap = new Map(displayBooks.map((b) => [b.id, b]));
    return rawPackages.map((raw) => ({
      id: raw.id,
      name: raw.name,
      price: raw.price,
      bookIds: raw.bookIds,
      books: raw.bookIds
        .map((bid) => bookMap.get(bid))
        .filter((b): b is Book => Boolean(b)),
      createdAt: raw.createdAt,
    }));
  }, [rawPackages, displayBooks]);

  const selectedBook = useMemo(
    () => (selectedBookId ? displayBooks.find((b) => b.id === selectedBookId) ?? null : null),
    [selectedBookId, displayBooks]
  );

  const openBookDetails = (book: Book) => {
    setSelectedBookId(book.id);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("book", book.id);
      window.history.pushState({ bookId: book.id }, "", url.toString());
    }
  };

  const closeBookDetails = useCallback(() => {
    setSelectedBookId(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("book")) {
        url.searchParams.delete("book");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const bookParam = new URLSearchParams(window.location.search).get("book");
      setSelectedBookId(bookParam);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Single bounded listener for per-book rating summaries across the storefront
  useEffect(() => {
    const ratingsQuery = query(collection(db, "book_ratings"), limit(200));
    const unsubscribe = onSnapshot(
      ratingsQuery,
      (snapshot) => {
        const totals: Record<string, { sum: number; count: number }> = {};
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as Partial<BookRating>;
          if (typeof data.bookId === "string" && typeof data.rating === "number") {
            if (!totals[data.bookId]) {
              totals[data.bookId] = { sum: 0, count: 0 };
            }
            totals[data.bookId].sum += data.rating;
            totals[data.bookId].count += 1;
          }
        });
        const nextSummaries: Record<string, BookRatingSummary> = {};
        Object.entries(totals).forEach(([id, entry]) => {
          nextSummaries[id] = {
            average: entry.sum / entry.count,
            count: entry.count,
          };
        });
        setBookRatingSummaries(nextSummaries);
      },
      (error) => {
        if (isOfflineFirestoreError(error)) {
          console.warn("Book ratings listener paused while offline.");
          return;
        }
        try {
          handleFirestoreError(error, OperationType.LIST, "book_ratings");
        } catch (handledError) {
          console.error("Book ratings listener error:", handledError);
        }
      }
    );
    return () => unsubscribe();
  }, []);

  // Handle expired offers
  useEffect(() => {
    if (displayBooks.length === 0 || !isAuthorizedAdmin) return;

    const checkExpirations = async () => {
      const now = new Date();
      let hasUpdates = false;
      
      for (const book of displayBooks) {
        const isOfferCategory = normalizeCategoryKey(book.category) === "offers";
        if (book.saleEndDate && new Date(book.saleEndDate) < now && (book.originalPrice || isOfferCategory)) {
          try {
            const bookRef = doc(db, "books", book.id);
            await updateDoc(bookRef, {
              price: book.originalPrice || book.price,
              originalPrice: null,
              saleEndDate: null,
              category: isOfferCategory ? "البرمجة" : book.category,
              updatedAt: serverTimestamp()
            });
            hasUpdates = true;
          } catch (err) {
            console.error("Error expiring offer:", err);
          }
        }
      }
      
      if (hasUpdates) {
        showToast(language === 'ar' ? 'تم تحديث العروض المنتهية' : 'Expired offers updated', 'info');
      }
    };

    const interval = setInterval(checkExpirations, 60000); // Check every minute
    checkExpirations(); // Check on load

    return () => clearInterval(interval);
  }, [displayBooks, isAuthorizedAdmin, language]);

  useEffect(() => {
    if (user && myOrders.length > 0) {
      const reviewableOrder = myOrders.find(order => order.status === 'approved' && !order.isReviewed);
      if (reviewableOrder) {
        setReviewOrderId(reviewableOrder.id);
        setShowReviewPrompt(true);
      } else {
        setShowReviewPrompt(false);
        setReviewOrderId(null);
      }
    }
  }, [user, myOrders]);

  const handleReviewClick = () => {
    setAutoOpenReviewForm(true);
    setShowReviewPrompt(false);
  };

  const handleReviewComplete = async () => {
    if (reviewOrderId) {
      try {
        await setDoc(doc(db, "orders", reviewOrderId), { 
          isReviewed: true,
          updatedAt: serverTimestamp()
        }, { merge: true });
      } catch (err) {
        console.error("Error marking order as reviewed:", err);
      }
    }
    setAutoOpenReviewForm(false);
  };

  const registerAsAdmin = async () => {
    if (!user) {
      setIsAdminRegistrationOpen(false);
      setIsLoginOpen(true);
      showToast(language === 'ar' ? 'يرجى تسجيل الدخول أولاً' : 'Please login first', 'info');
      return;
    }

    if (!enteredAdminCode) {
      showToast(language === 'ar' ? 'يرجى إدخال الرمز' : 'Please enter the code', 'info');
      return;
    }

    setIsRegisteringAdmin(true);
    try {
      // 1. Check local settings code (fast path)
      const matchesSettingsCode = siteSettings.adminCode && enteredAdminCode === siteSettings.adminCode;
      
      // 2. Check Firestore admin_registration (robust path)
      let matchesFirestoreCode = false;
      if (!matchesSettingsCode) {
        const codeRef = doc(db, "admin_registration", enteredAdminCode);
        const codeSnap = await getDoc(codeRef);
        matchesFirestoreCode = codeSnap.exists();
      }

      // 3. Permanent admins (Founder & Manager) always succeed
      const isOwnerEmail = isPermanentAdminEmail(user.email);

      if (matchesSettingsCode || matchesFirestoreCode || isOwnerEmail) {
        // Log access
        await setDoc(doc(db, "admins", user.uid), {
          email: user.email,
          registrationCode: enteredAdminCode, // Send the actual code for rule validation
          grantedAt: serverTimestamp()
        });

        // Set persistent or session auth
        if (isOwnerEmail) {
          localStorage.setItem('admin_persistent', 'true');
        } else {
          sessionStorage.setItem('admin_authorized', 'true');
        }
        
        setIsAuthorizedAdmin(true);
        showToast(language === 'ar' ? 'تم الدخول لوضع الإدارة بنجاح!' : 'Successfully entered admin mode!', 'success');
        setIsAdminRegistrationOpen(false);
        setEnteredAdminCode("");
        
        // Short delay before reload to show toast
        setTimeout(() => window.location.reload(), 1000);
      } else {
        showToast(language === 'ar' ? 'الرمز غير صحيح' : 'Invalid code', 'error');
      }
    } catch (err) {
      console.error("Admin registration error:", err);
      showToast(language === 'ar' ? 'حدث خطأ أثناء التحقق' : 'An error occurred during verification', 'error');
    } finally {
      setIsRegisteringAdmin(false);
    }
  };

  const performLogout = async () => {
    wasFirestoreAdminRef.current = false;
    handleLogoutCleanup(setSearchAdminState, setIsAdminOpen);
    setIsAuthorizedAdmin(false);
    setIsOrdersOpen(false);
    if (user) {
      await logout();
    }
    showToast(language === 'ar' ? 'تم تسجيل الخروج بنجاح' : 'Logged out successfully', 'info');
  };

  const processSearchAdminCheck = async (rawQuery: string) => {
    const trimmed = String(rawQuery || "").trim();
    if (!trimmed) return;

    const result = handleSearchWithAdminCode({
      query: trimmed,
      user: {
        ...searchAdminState,
        email: user?.email || searchAdminState?.email,
      },
      setUser: setSearchAdminState,
      extraValidCode: siteSettings.adminCode,
      language,
      onOpenAdminPanel: () => {
        setIsAuthorizedAdmin(true);
        try {
          sessionStorage.setItem("admin_authorized", "true");
        } catch {
          // ignore
        }
        setIsAdminOpen(true);
      },
      onBanUser: async () => {
        setLocalSiteBanned(true);
        if (user && !isFounderOrManager(user.email)) {
          try {
            await updateDoc(doc(db, "users", user.uid), {
              isBanned: true,
              bannedAt: new Date().toISOString(),
            });
          } catch (err) {
            console.error("Failed persisting search ban to Firestore:", err);
          }
        }
      },
    });

    if (result.mode === "admin_granted") {
      setSearchQuery("");
      setIsAuthorizedAdmin(true);

      const promoResult = promoteUserBySecretCode({
        code: trimmed,
        extraValidCode: siteSettings.adminCode,
        currentUser: {
          id: user?.uid || `GUEST-${Date.now()}`,
          uid: user?.uid,
          email: user?.email || "مستخدم بالرمز",
          name: user?.displayName || user?.email || "مستخدم بالرمز",
        },
        onNotifyAdmins: () => {
          setLocalAdminAlerts(getAdminPromotionAlerts());
        },
      });

      if (user) {
        try {
          await setDoc(
            doc(db, "admins", user.uid),
            {
              email: user.email,
              name: user.displayName || user.email || "مستخدم بالرمز",
              registrationCode: trimmed,
              promotedByCode: true,
              isSessionOnly: !isPermanentAdminEmail(user.email),
              grantedAt: serverTimestamp(),
            },
            { merge: true }
          );

          await notifyFounderAndManager(
            language === "ar" ? "تنبيه: دخول أدمن جديد بالرمز" : "Alert: New Admin via Code",
            promoResult.alert?.message ||
              `تنبيه: أصبح (${user.email || "مستخدم بالرمز"}) أدمن ودخل لوحة التحكم باستخدام رمز الأدمن.`,
            "admin_promoted",
            user.uid
          );
        } catch (err) {
          console.error("Failed registering search admin in Firestore:", err);
        }
      }
      showToast(
        promoResult.message ||
          result.message ||
          (language === "ar"
            ? "تم تفعيل صلاحية الأدمن وظهور لوحة التحكم."
            : "Admin access activated."),
        "success"
      );
      return;
    }

    if (result.mode === "wrong_code") {
      setSearchQuery("");
      showToast(result.message || "", "error");
      return;
    }

    if (result.mode === "banned") {
      setSearchQuery("");
      showToast(result.message || "", "error");
      return;
    }
  };

  const handleSearchInputChange = (value: string) => {
    setSearchQuery(value);
    const trimmed = value.trim();
    if (
      trimmed &&
      (trimmed === ADMIN_SECRET_CODE ||
        (Boolean(siteSettings.adminCode) && trimmed === String(siteSettings.adminCode).trim()))
    ) {
      void processSearchAdminCheck(trimmed);
    }
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    void processSearchAdminCheck(searchQuery);
  };

  useEffect(() => {
    if (firestoreLoaded && displayBooks.length > 0 && cart.length > 0) {
      const bookIds = new Set(displayBooks.map(b => b.id));
      cart.forEach(item => {
        if (!bookIds.has(item.id)) {
          removeFromCart(item.id);
        }
      });
    }
  }, [firestoreLoaded, displayBooks, cart]);

  const t = translations[language];

  const convert = (price: number) => {
    return price * CURRENCY_CONFIG[currency].rate;
  };

  const symbol = CURRENCY_CONFIG[currency].symbol;
  const hasActiveOffers = useMemo(() => displayBooks.some(b => !!b.originalPrice || normalizeCategoryKey(b.category) === "offers"), [displayBooks]);

    const filteredBooks = useMemo(() => {
    return displayBooks.filter(book => {
      const matchesCategory = categoryFilter === "All" || 
                           (categoryFilter === "Offers"
                             ? (normalizeCategoryKey(book.category) === "offers" || !!book.originalPrice)
                             : normalizeCategoryKey(book.category) === normalizeCategoryKey(categoryFilter));
      const matchesSearch = book.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                           book.author.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [categoryFilter, searchQuery, displayBooks]);

  const existingBookIds = useMemo(() => new Set(displayBooks.map(b => b.id)), [displayBooks]);

  const showToast = useCallback((message: string, type: ToastType = "info") => {
    setToast({ message, type, isVisible: true });
  }, []);

  const closeToast = useCallback(() => {
    setToast((prev) => ({ ...prev, isVisible: false }));
  }, []);

  const addToCart = (book: Book) => {
    if (isBanned) return;
    addToFirebaseCart(book);
    const existing = cart.find(item => item.id === book.id);
    if (!existing) {
      showToast(language === 'ar' ? `تمت إضافة ${book.title} للسلة` : `Added ${book.title} to cart`, "success");
    }
  };

  const handleOrderPackage = (pkg: BookPackage) => {
    if (isBanned) return;
    setSelectedPackageForCheckout(pkg);
    setIsCheckoutOpen(true);
  };

  const removeFromCart = (id: string) => {
    removeFromFirebaseCart(id);
  };

  const cartTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center space-y-4">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
          className="w-10 h-10 border-4 border-emerald-500/10 border-t-emerald-500 rounded-full"
        />
        <p className={`text-emerald-500/40 text-[10px] font-black uppercase ${language === 'ar' ? 'tracking-normal' : 'tracking-[0.3em]'}`}>{language === 'ar' ? 'جاري التحميل...' : 'Initializing...'}</p>
      </div>
    );
  }

  const effectiveBanned = Boolean(
    (user && isBanned) ||
      (!isFounderEmail(user?.email) && isDeviceBanned) ||
      (!isFounderOrManager(user?.email) && localSiteBanned)
  );

  if (effectiveBanned) {
    const isDeviceReason = Boolean(!isFounderEmail(user?.email) && (isDeviceBanned || profile?.deviceBanned));
    const isEmailReason = Boolean(profile?.emailBanned);

    return (
      <div className="min-h-screen font-sans bg-slate-950 text-white flex items-center justify-center p-6 relative overflow-hidden" dir={t.dir}>
        <div className="absolute top-[-10%] left-[-10%] w-[45%] h-[45%] bg-red-600/15 rounded-full blur-[100px] pointer-events-none" />
        <div className="max-w-md w-full bg-slate-900/90 border border-red-500/30 rounded-[2rem] p-8 text-center space-y-6 shadow-2xl relative z-10">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
            <XCircle size={40} />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-white">
              {isDeviceReason
                ? language === 'ar'
                  ? 'تم حظر هذا الجوال من دخول الموقع'
                  : 'Device Banned'
                : language === 'ar'
                  ? 'تم حظر هذا الحساب'
                  : 'Account Suspended'}
            </h1>
            <p className="text-sm text-white/60 leading-relaxed">
              {searchAdminState?.banReason && !isBanned
                ? searchAdminState.banReason
                : isDeviceReason
                  ? language === 'ar'
                    ? 'تم حظر هذا الجوال/الجهاز من دخول الموقع ولا يمكنك تصفح أو استخدام خدمات المتجر في الوقت الحالي.'
                    : 'This device has been banned from accessing the store by the administration.'
                  : isEmailReason
                    ? language === 'ar'
                      ? 'تم حظر هذا البريد الإلكتروني من قِبل الإدارة ولا يمكنك الدخول أو استخدام خدمات المتجر في الوقت الحالي.'
                      : 'This email address has been banned by the administration and can no longer access the store.'
                    : language === 'ar'
                      ? 'تم حظر حسابك من قِبل الإدارة ولا يمكنك الدخول أو استخدام خدمات المتجر في الوقت الحالي.'
                      : 'Your account has been banned by the administration and you can no longer access the store.'}
            </p>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-2xl p-4 text-xs text-white/50 space-y-1">
            <div className="font-bold text-white/80 truncate">{user?.email || (language === 'ar' ? 'جهاز محظور' : 'Banned Visitor')}</div>
            {profile?.bannedAt && (
              <div>
                {language === 'ar' ? 'تاريخ الحظر: ' : 'Banned on: '}
                {new Date(profile.bannedAt).toLocaleDateString(language === 'ar' ? 'ar-SA' : 'en-US')}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3">
            {user && (
              <button
                onClick={performLogout}
                className="w-full py-3.5 px-6 rounded-2xl bg-red-500 hover:bg-red-400 text-white font-black text-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut size={18} />
                {language === 'ar' ? 'تسجيل الخروج / التبديل لحساب آخر' : 'Sign Out / Switch Account'}
              </button>
            )}
            <a
              href={`mailto:${siteSettings.email}`}
              className="w-full py-3 px-6 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white font-bold text-xs transition-all"
            >
              {language === 'ar' ? `التواصل مع الإدارة (${siteSettings.email})` : `Contact Support (${siteSettings.email})`}
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen font-sans bg-slate-950 text-white relative overflow-hidden" dir={t.dir}>
      {/* Background Blobs - Reduced intensity for performance */}
      <div className="absolute top-[-5%] left-[-5%] w-[40%] h-[40%] bg-indigo-600/15 rounded-full blur-[80px] pointer-events-none"></div>
      <div className="absolute bottom-[-5%] right-[-5%] w-[40%] h-[40%] bg-emerald-600/10 rounded-full blur-[80px] pointer-events-none"></div>

      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50">
        <div className="bg-emerald-500 py-1 sm:py-1.5 relative z-10 border-b border-black/5">
          <div className={`max-w-7xl mx-auto px-2 sm:px-4 flex items-center justify-between gap-2 text-slate-950 font-black text-[8px] sm:text-[10px] ${language === 'ar' ? 'tracking-normal' : 'tracking-[0.2em]'} uppercase`}>
            <div className="flex items-center gap-1.5 truncate">
              <ShieldCheck size={10} className="shrink-0 sm:w-3 sm:h-3" />
              <span className="truncate">{t.hero.official} <span className="hidden lg:inline"> — {language === 'ar' ? 'موثق لدى المركز السعودي للأعمال' : 'Verified by Saudi Business Center'}</span></span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
               {/* Language Toggle */}
               <button 
                onClick={() => setLanguage(language === 'ar' ? 'en' : 'ar')} 
                className="flex items-center gap-1 bg-black/10 hover:bg-black/20 px-2 py-1 rounded-lg border border-black/5 transition-all active:scale-95 sm:px-3 sm:py-1.5"
               >
                  <Globe size={11} className="sm:w-3 sm:h-3 text-emerald-400" />
                  <span className="text-[10px] sm:text-[11px] uppercase font-black text-slate-900">{language === 'ar' ? 'EN' : 'AR'}</span>
               </button>

               <div className="hidden xs:block w-px h-3 bg-slate-950/20" />

               {/* Currency Select Dropdown */}
               <div className="relative">
                 <button 
                  onClick={() => setIsCurrencyDropdownOpen(!isCurrencyDropdownOpen)}
                  className="flex items-center gap-1 bg-black/10 hover:bg-black/20 px-2 py-1 rounded-lg border border-black/5 transition-all active:scale-95 text-[9px] sm:text-[10px]"
                 >
                    <span className="font-bold">{CURRENCY_CONFIG[currency].symbol}</span>
                    <span className="font-black uppercase">{currency}</span>
                    <ChevronDown size={8} className={`transition-transform duration-300 ${isCurrencyDropdownOpen ? 'rotate-180' : ''}`} />
                 </button>

                 <AnimatePresence>
                  {isCurrencyDropdownOpen && (
                    <>
                      <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-40"
                        onClick={() => setIsCurrencyDropdownOpen(false)}
                      />
                      <motion.div
                        initial={{ opacity: 0, y: 5, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 5, scale: 0.95 }}
                        className={`absolute top-full mt-2 ${t.dir === 'rtl' ? 'left-0' : 'right-0'} w-32 bg-slate-900 border border-white/10 rounded-xl shadow-2xl overflow-hidden z-50`}
                      >
                        <div className="p-1">
                          {(Object.keys(CURRENCY_CONFIG) as Currency[]).map((cur) => (
                            <button
                              key={cur}
                              onClick={() => {
                                setCurrency(cur);
                                setIsCurrencyDropdownOpen(false);
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[10px] font-black uppercase transition-all ${currency === cur ? 'bg-emerald-500 text-slate-950' : 'text-white/60 hover:bg-white/5 hover:text-white'}`}
                            >
                              <span>{cur}</span>
                              <span className="opacity-60">{CURRENCY_CONFIG[cur].symbol}</span>
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    </>
                  )}
                 </AnimatePresence>
               </div>
            </div>
          </div>
        </div>
        <div className="frosted-glass backdrop-blur-xl border-b border-white/5">
        <div className={`max-w-7xl mx-auto flex items-center justify-between ${sizeClass(RESPONSIVE_SIZES.header.mobile, RESPONSIVE_SIZES.header.desktop)}`}>
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
             {/* Logo Container */}
            <div className="flex items-center gap-2 group cursor-pointer min-w-0" onClick={() => window.scrollTo({top: 0, behavior: 'smooth'})}>
              <div className="w-9 h-9 md:w-10 md:h-10 bg-emerald-500 rounded-xl flex items-center justify-center text-slate-950 shadow-md overflow-hidden border border-white/20 group-hover:scale-105 transition-transform shrink-0">
                <BookOpen size={19} className="md:w-5 md:h-5" />
              </div>
                <div className="flex flex-col justify-center min-w-0">
                  <div className="flex items-center gap-1.5">
                     <h1 className="text-xs sm:text-sm md:text-base font-black text-white leading-none tracking-tight uppercase whitespace-nowrap">{language === 'ar' ? 'كتب البرمجة' : "Programming Books"}</h1>
                     <div className="w-3 h-3 md:w-3.5 md:h-3.5 bg-emerald-500 rounded-full flex items-center justify-center text-slate-950 shrink-0">
                        <CheckCircle size={8} strokeWidth={4} />
                     </div>
                  </div>
                  <p className={`text-[9px] md:text-[10px] text-emerald-400 font-bold uppercase ${language === 'ar' ? 'tracking-normal' : 'tracking-[0.15em]'} leading-none mt-1 truncate`}>{language === 'ar' ? 'مكتبتكم التقنية الأولى' : 'KUTUB ALBARMAJA'}</p>
                </div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-6">
            <a href="#" className="text-sm font-medium text-white/70 hover:text-emerald-400 transition-colors whitespace-nowrap">{language === 'ar' ? 'الرئيسية' : 'Home'}</a>
            <a href="#books" className="text-sm font-medium text-white/70 hover:text-emerald-400 transition-colors whitespace-nowrap">{language === 'ar' ? 'المتجر' : 'Store'}</a>
          </div>

          <div className="flex items-center gap-1.5 md:gap-2.5 shrink-0">
            {/* Mobile Menu Toggle */}
            <button 
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="md:hidden p-2 bg-white/5 rounded-lg border border-white/10 text-white/70 hover:bg-white/10 transition-colors"
            >
              {isMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>

            {/* User Profile / Login */}
            <div className="relative flex items-center gap-1.5 md:gap-2 shrink-0">
              {isAuthorizedAdmin && (
                <button 
                  onClick={() => setIsAdminOpen(true)}
                  className={`flex items-center gap-1.5 ${sizeClass(RESPONSIVE_SIZES.header.adminBtnMobile, RESPONSIVE_SIZES.header.adminBtnDesktop)} bg-indigo-500/20 border border-indigo-400/40 font-black transition-all hover:bg-indigo-500/30 text-indigo-300 shadow-md shadow-indigo-500/10 group cursor-pointer whitespace-nowrap`}
                  title={language === 'ar' ? 'لوحة التحكم' : 'Dashboard'}
                >
                  <ShieldCheck size={13} className="group-hover:scale-110 transition-transform shrink-0" />
                  <span>{language === 'ar' ? 'لوحة التحكم' : 'Dashboard'}</span>
                </button>
              )}

              {!user && isAuthorizedAdmin && (
                <button 
                  onClick={performLogout}
                  className="flex items-center justify-center w-8 h-8 md:w-9 md:h-9 bg-white/5 rounded-lg md:rounded-xl border border-white/10 text-white/40 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-all group cursor-pointer"
                  title={language === 'ar' ? 'خروج من وضع الأدمن' : 'Exit Admin Session'}
                >
                  <LogOut size={13} className="group-hover:scale-110 transition-transform" />
                </button>
              )}

              {user && (
                <div className="flex items-center gap-1 md:gap-1.5">
                  <span
                    className="hidden lg:inline-block max-w-[140px] truncate text-[11px] font-bold text-emerald-300/90 px-2"
                    title={user.email || user.displayName || ""}
                  >
                    {user.displayName || user.email}
                  </span>
                  {!isAuthorizedAdmin && (
                    <>
                      {shouldShowAdminCodeButton(user) && (
                        <button 
                          onClick={() => setIsAdminRegistrationOpen(true)}
                          className={`flex items-center gap-1.5 ${sizeClass(RESPONSIVE_SIZES.header.adminBtnMobile, RESPONSIVE_SIZES.header.adminBtnDesktop)} bg-amber-500/10 border border-amber-500/30 font-black transition-all hover:bg-amber-500/20 text-amber-500 group whitespace-nowrap`}
                          title={language === 'ar' ? 'التسجيل كادمن' : 'Register as Admin'}
                        >
                          <ShieldCheck size={13} className="group-hover:scale-110 transition-transform" />
                          <span className="hidden sm:inline">{language === 'ar' ? 'أدمن؟' : 'Admin?'}</span>
                        </button>
                      )}

                      <button 
                        onClick={() => setIsOrdersOpen(true)}
                        className={`flex items-center gap-1.5 ${sizeClass(RESPONSIVE_SIZES.header.adminBtnMobile, RESPONSIVE_SIZES.header.adminBtnDesktop)} bg-emerald-500/10 border border-emerald-500/30 font-black transition-all hover:bg-emerald-500/20 text-emerald-400 group whitespace-nowrap`}
                        title={language === 'ar' ? 'كتبي وطلباتي' : 'My Books & Orders'}
                      >
                        <FolderOpen size={13} className="group-hover:scale-110 transition-transform" />
                        <span className="hidden sm:inline">{language === 'ar' ? 'كتبي' : 'My Books'}</span>
                      </button>
                    </>
                  )}
                  
                  <button 
                     onClick={performLogout}
                     className="flex items-center justify-center w-8 h-8 md:w-9 md:h-9 bg-white/5 rounded-lg md:rounded-xl border border-white/10 text-white/40 hover:bg-red-500/10 hover:text-red-400 hover:border-red-500/20 transition-all group cursor-pointer"
                     title={language === 'ar' ? 'تسجيل الخروج' : 'Logout'}
                  >
                     <LogOut size={13} className="group-hover:scale-110 transition-transform" />
                  </button>
                </div>
              )}
              
              {!user && (
                <button 
                  onClick={() => setIsLoginOpen(true)}
                  className={`flex items-center gap-1.5 ${sizeClass(RESPONSIVE_SIZES.header.adminBtnMobile, RESPONSIVE_SIZES.header.adminBtnDesktop)} bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20 font-black transition-all hover:scale-105 active:scale-95 whitespace-nowrap`}
                >
                  <User size={13} strokeWidth={3} />
                  <span>{language === 'ar' ? 'دخول' : 'Login'}</span>
                </button>
              )}
            </div>

            {/* Language Dropdown - Hidden on Mobile */}
            <div className="relative shrink-0 hidden md:block">
              <button 
                onClick={() => {
                  setIsLanguageDropdownOpen(!isLanguageDropdownOpen);
                  setIsCurrencyDropdownOpen(false);
                  setIsCartOpen(false);
                }}
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-2 bg-white/5 rounded-xl border border-white/10 text-[10px] sm:text-xs font-black transition-all hover:bg-white/10 ${isLanguageDropdownOpen ? 'border-emerald-500/50 text-emerald-400' : 'text-white/60'}`}
              >
                <Globe size={14} />
                <span className="hidden sm:inline">{language === 'ar' ? 'العربية' : 'English'}</span>
                <ChevronDown size={10} className={`sm:w-3 sm:h-3 transition-transform duration-300 ${isLanguageDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {isLanguageDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    className={`absolute ${t.dir === 'rtl' ? 'left-0' : 'right-0'} mt-3 w-40 bg-slate-900/90 backdrop-blur-2xl rounded-2xl shadow-2xl border border-white/10 overflow-hidden z-50 p-2 space-y-1`}
                  >
                    {[
                      { id: 'ar', label: 'العربية' },
                      { id: 'en', label: 'English' }
                    ].map((lang) => (
                      <button
                        key={lang.id}
                        onClick={() => {
                          setLanguage(lang.id as Language);
                          setIsLanguageDropdownOpen(false);
                        }}
                        className={`w-full text-right px-4 py-2.5 rounded-xl text-[10px] font-black transition-all ${language === lang.id ? 'bg-emerald-500 text-slate-950' : 'text-white/40 hover:bg-white/5 hover:text-white'}`}
                        style={{ textAlign: t.dir === 'rtl' ? 'right' : 'left' }}
                      >
                        {lang.label}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Currency Dropdown - Hidden on Mobile */}
            <div className="relative shrink-0 hidden md:block">
              <button 
                onClick={() => {
                  setIsCurrencyDropdownOpen(!isCurrencyDropdownOpen);
                  setIsLanguageDropdownOpen(false);
                  setIsCartOpen(false);
                }}
                className={`flex items-center gap-1.5 px-2 sm:px-3 py-2 bg-white/5 rounded-xl border border-white/10 text-[10px] sm:text-xs font-black transition-all hover:bg-white/10 ${isCurrencyDropdownOpen ? 'border-emerald-500/50 text-emerald-400' : 'text-white/60'}`}
              >
                <span>{currency}</span>
                <ChevronDown size={10} className={`sm:w-3 sm:h-3 transition-transform duration-300 ${isCurrencyDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {isCurrencyDropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    className={`absolute ${t.dir === 'rtl' ? 'left-0' : 'right-0'} mt-3 w-40 bg-slate-900/90 backdrop-blur-2xl rounded-2xl shadow-2xl border border-white/10 overflow-hidden z-50 p-2 space-y-1`}
                  >
                    {(Object.keys(CURRENCY_CONFIG) as Currency[]).map((cur) => (
                      <button
                        key={cur}
                        onClick={() => {
                          setCurrency(cur);
                          setIsCurrencyDropdownOpen(false);
                        }}
                        className={`w-full text-right px-4 py-2.5 rounded-xl text-[10px] font-black transition-all ${currency === cur ? 'bg-emerald-500 text-slate-950' : 'text-white/40 hover:bg-white/5 hover:text-white'}`}
                        style={{ textAlign: t.dir === 'rtl' ? 'right' : 'left' }}
                      >
                        {cur}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Side Menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] md:hidden"
            />
            <motion.div
              initial={{ x: t.dir === 'rtl' ? '100%' : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: t.dir === 'rtl' ? '100%' : '-100%' }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={`fixed top-0 ${t.dir === 'rtl' ? 'right-0' : 'left-0'} bottom-0 w-[280px] bg-slate-900 border-${t.dir === 'rtl' ? 'l' : 'r'} border-white/10 shadow-2xl z-[101] md:hidden flex flex-col`}
            >
              <div className="p-6 border-b border-white/5 flex justify-between items-center bg-white/5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center text-slate-950">
                    <BookOpen size={18} />
                  </div>
                  <span className="text-sm font-black text-white uppercase tracking-tight">{language === 'ar' ? 'كتب البرمجة' : "Menu"}</span>
                </div>
                <button onClick={() => setIsMenuOpen(false)} className="w-8 h-8 flex items-center justify-center bg-white/5 rounded-full text-white/40">
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-8 overflow-y-auto flex-grow no-scrollbar">
                {/* Navigation Links */}
                <div className="space-y-4">
                  <span className="text-[10px] font-black text-white/20 uppercase tracking-[0.2em]">{language === 'ar' ? 'الروابط' : 'Navigation'}</span>
                  <div className="space-y-1">
                    <a href="#" onClick={() => setIsMenuOpen(false)} className="flex items-center gap-3 p-3 rounded-xl bg-white/5 text-white text-sm font-bold border border-white/5">
                      {language === 'ar' ? 'الرئيسية' : 'Home'}
                    </a>
                    <a href="#books" onClick={() => setIsMenuOpen(false)} className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 text-white/60 hover:text-white text-sm font-bold transition-all">
                      {language === 'ar' ? 'المتجر' : 'Store'}
                    </a>
                    <button
                      type="button"
                      onClick={handleOpenSupportAI}
                      className="w-full text-start flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 text-white/60 hover:text-white text-sm font-bold transition-all cursor-pointer"
                    >
                      {language === 'ar' ? 'الدعم الفني' : 'Support'}
                    </button>
                  </div>
                </div>

                {/* Settings Section */}
                <div className="space-y-6">
                  <div className="space-y-4">
                    <span className="text-[10px] font-black text-white/20 uppercase tracking-[0.2em]">{language === 'ar' ? 'الإعدادات' : 'Settings'}</span>
                    
                    {/* Language Selection in Menu */}
                    <div className="space-y-2">
                      <p className="text-[10px] font-bold text-white/40 px-1 flex items-center gap-2">
                        <Globe size={10} />
                        {language === 'ar' ? 'تغيير اللغة' : 'Language'}
                      </p>
                      <div className="flex gap-2">
                        <button 
                          onClick={() => { setLanguage('ar'); setIsMenuOpen(false); }}
                          className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase transition-all ${language === 'ar' ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20' : 'bg-white/5 text-white/40 border border-white/5'}`}
                        >
                          العربية
                        </button>
                        <button 
                          onClick={() => { setLanguage('en'); setIsMenuOpen(false); }}
                          className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase transition-all ${language === 'en' ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/20' : 'bg-white/5 text-white/40 border border-white/5'}`}
                        >
                          English
                        </button>
                      </div>
                    </div>

                    {/* Currency Selection in Menu */}
                    <div className="space-y-2 pt-2">
                      <p className="text-[10px] font-bold text-white/40 px-1 flex items-center gap-2">
                        <span>{CURRENCY_CONFIG[currency].symbol}</span>
                        {language === 'ar' ? 'تغيير العملة' : 'Currency'}
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(Object.keys(CURRENCY_CONFIG) as Currency[]).map((cur) => (
                          <button
                            key={cur}
                            onClick={() => { setCurrency(cur); setIsMenuOpen(false); }}
                            className={`py-3 rounded-xl text-[10px] font-black uppercase transition-all border ${currency === cur ? 'bg-emerald-500 text-slate-950 border-emerald-500' : 'bg-white/5 text-white/40 border-white/5'}`}
                          >
                            {cur}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-6 border-t border-white/5 bg-slate-950/50">
                <p className="text-[10px] text-white/20 font-black uppercase tracking-widest text-center">
                  Programming Books © {new Date().getFullYear()}
                </p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </nav>

      <main className="pt-24 md:pt-28 pb-12">
        {/* Hero Section */}
        <section className={`relative overflow-hidden ${sizeClass(RESPONSIVE_SIZES.hero.mobile, RESPONSIVE_SIZES.hero.desktop)}`}>
          <div className="max-w-7xl mx-auto relative z-10 text-center md:text-right">
            <div className={`flex flex-col ${t.dir === 'rtl' ? 'md:flex-row' : 'md:flex-row-reverse'} items-center md:items-start gap-6 md:gap-10`}>
              <div className="flex-1 min-w-0 space-y-4 md:space-y-5 w-full">
                <motion.div
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  className={`inline-block px-3 py-1 bg-emerald-500/10 border border-emerald-500/30 rounded-full text-emerald-400 text-[10px] md:text-xs font-bold ${language === 'ar' ? 'tracking-normal' : 'tracking-widest'} uppercase`}
                >
                  {t.hero.tag}
                </motion.div>
                <motion.h2 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className={`${sizeClass(RESPONSIVE_SIZES.hero.titleMobile, RESPONSIVE_SIZES.hero.titleDesktop)} font-extrabold text-white break-words sm:break-normal`}
                >
                  {t.hero.title1} <br />
                  <span className="text-gradient inline-block py-1 leading-tight">{t.hero.title2}</span>
                </motion.h2>
                <motion.p 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className={`text-white/60 ${sizeClass(RESPONSIVE_SIZES.hero.descMobile, RESPONSIVE_SIZES.hero.descDesktop)} md:mr-0 px-1 sm:px-0`}
                >
                  {t.hero.description}
                </motion.p>
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="flex flex-col sm:flex-row flex-wrap gap-2.5 md:gap-3.5 justify-center md:justify-start pt-2 items-center"
                >
                    <a href="#books" className={`w-full sm:w-auto ${sizeClass(RESPONSIVE_SIZES.hero.ctaMobile, RESPONSIVE_SIZES.hero.ctaDesktop)} bg-white text-slate-950 font-bold hover:bg-emerald-50 transition-all flex items-center justify-center gap-2 shadow-lg`}>
                      <span>{language === 'ar' ? 'تصفح الكتب' : 'Browse Books'}</span>
                      <ShoppingCart size={16} />
                    </a>

                    {!user && (
                      <button 
                        onClick={() => setIsLoginOpen(true)}
                        className={`w-full sm:w-auto ${sizeClass(RESPONSIVE_SIZES.hero.ctaMobile, RESPONSIVE_SIZES.hero.ctaDesktop)} bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold hover:bg-emerald-500/20 transition-all`}
                      >
                        {language === 'ar' ? 'إنشاء حساب / دخول' : 'Register / Login'}
                      </button>
                    )}

                  <div className="flex items-center gap-2.5 py-2 px-3.5 rounded-xl backdrop-blur-xl bg-white/5 border border-white/10 w-full sm:w-auto justify-center">
                    <div className="flex gap-1.5 shrink-0">
                       <div className="w-6 h-4 md:w-7 md:h-4.5 bg-slate-800 rounded border border-white/10 flex items-center justify-center text-[7px] font-bold">VISA</div>
                       <div className="w-6 h-4 md:w-7 md:h-4.5 bg-slate-800 rounded border border-white/10 flex items-center justify-center text-[7px] font-bold">MADA</div>
                    </div>
                    <span className="text-[10px] md:text-xs text-white/50 whitespace-nowrap">{language === 'ar' ? 'دفع سريع ومشفر' : 'Fast & encrypted payment'}</span>
                  </div>
                </motion.div>

                <LuxuryBooksCarousel
                  products={displayBooks}
                  currency={currency}
                  language={language}
                  ratingSummaries={bookRatingSummaries}
                  onSelectBook={openBookDetails}
                  onAddToCart={addToCart}
                  onViewAll={() => {
                    const el = document.getElementById("books");
                    el?.scrollIntoView({ behavior: "smooth" });
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Books Grid */}
        <section id="books" className="py-10 md:py-16 relative">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <div className={`flex flex-col ${t.dir === 'rtl' ? 'md:flex-row' : 'md:flex-row-reverse'} md:items-end justify-between gap-6 mb-8 md:mb-10`}>
              <div className="space-y-4 w-full md:w-auto">
                <div className="space-y-2">
                   <div className="flex items-center gap-2.5">
                    <div className="w-8 h-1 bg-emerald-400 rounded-full"></div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/40">{language === 'ar' ? 'تصفح المكتبة' : 'Browse Library'}</span>
                  </div>
                  <h2 className={`text-2xl md:text-4xl font-black ${language === 'ar' ? 'tracking-normal' : 'tracking-tight'} text-white`}>{language === 'ar' ? 'الأكثر مبيعاً' : 'Bestsellers'} <span className="text-emerald-400">{language === 'ar' ? 'هذا الشهر' : 'This Month'}</span></h2>
                  <p className="text-white/40 text-xs md:text-sm max-w-md">{language === 'ar' ? 'اختر من بين تشكيلة عالمية من الكتب البرمجية المترجمة والحديثة.' : 'Choose from a global selection of modern and translated programming books.'}</p>
                </div>

                {/* Search Bar */}
                <form onSubmit={handleSearchSubmit} className="relative w-full max-w-sm">
                   <button
                     type="submit"
                     aria-label={language === 'ar' ? 'بحث' : 'Search'}
                     className={`absolute ${t.dir === 'rtl' ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-white/30 hover:text-emerald-400 transition-colors cursor-pointer`}
                   >
                     <Search size={16} />
                   </button>
                   <input 
                     type="text"
                     value={searchQuery}
                     onChange={(e) => handleSearchInputChange(e.target.value)}
                     placeholder={t.nav.search}
                     className={`w-full bg-white/5 border border-white/10 rounded-xl py-2.5 ${t.dir === 'rtl' ? 'pr-10 pl-3 text-right' : 'pl-10 pr-3 text-left'} text-xs md:text-sm focus:outline-none focus:border-emerald-500/50 transition-all font-bold placeholder:text-white/20`}
                   />
                </form>
              </div>

              <div className="flex flex-wrap gap-1.5 md:gap-2">
                {(() => {
                  const baseCategories = [
                    { id: "All", label: t.categories.all },
                    { id: "Offers", label: t.categories.offers },
                    { id: "Programming", label: t.categories.programming },
                    { id: "AI", label: t.categories.ai },
                    { id: "Cybersecurity", label: t.categories.cybersecurity }
                  ];
                  const baseKeys = new Set(baseCategories.map(c => normalizeCategoryKey(c.id)));
                  const extraCategories: { id: string; label: string }[] = [];
                  displayBooks.forEach((b) => {
                    const key = normalizeCategoryKey(b.category);
                    if (!baseKeys.has(key)) {
                      baseKeys.add(key);
                      extraCategories.push({
                        id: key,
                        label: translateCategory(b.category, language),
                      });
                    }
                  });
                  return [...baseCategories, ...extraCategories];
                })().map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`px-3 py-1.5 md:px-4 md:py-2 rounded-lg md:rounded-xl text-xs md:text-sm font-bold transition-all border ${
                      categoryFilter === cat.id 
                        ? "bg-emerald-500 text-slate-950 border-emerald-500 shadow-md shadow-emerald-500/20" 
                        : "bg-white/5 text-white/60 border-white/10 hover:bg-white/10"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>
            
            {/* Special Offers Highlight Section */}
            {(categoryFilter === "All" || categoryFilter === "Offers") && displayBooks.filter(b => !!b.originalPrice).length > 0 && (
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className="mb-20 px-4"
              >
                <div className="frosted-glass rounded-[3rem] p-8 sm:p-12 border border-amber-500/20 relative overflow-hidden group">
                  <div className="absolute top-0 right-0 p-8 opacity-10 group-hover:scale-110 transition-transform duration-700">
                    <Star size={120} className="text-amber-500" fill="currentColor" />
                  </div>
                  <div className="relative z-10">
                    <div className="flex items-center gap-3 mb-6">
                      <div className="bg-amber-500 text-slate-950 px-4 py-1 rounded-full text-xs font-black uppercase tracking-widest flex items-center gap-2">
                        <Clock size={14} className="animate-pulse" />
                        {language === 'ar' ? 'عروض محدودة الوقت' : 'Limited Time Offers'}
                      </div>
                    </div>
                    <h2 className="text-4xl sm:text-5xl font-black text-white mb-6">
                      {language === 'ar' ? 'وفر حتى' : 'Save Up To'} <span className="text-amber-500">40%</span> {language === 'ar' ? 'على أفضل الكتب' : 'On Bestsellers'}
                    </h2>
                    <p className="text-white/60 text-lg max-w-2xl mb-12">
                      {language === 'ar' 
                        ? 'استفد من خصوماتنا الحصرية على أقوى الكتب التقنية والذكاء الاصطناعي لفترة محدودة جداً.' 
                        : 'Take advantage of our exclusive discounts on top tech and AI books for a very limited time.'}
                    </p>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                       {displayBooks.filter(b => !!b.originalPrice).slice(0, 3).map(book => {
                         const isOwned = profile?.ownedBookIds?.filter(id => existingBookIds.has(id)).includes(book.id);
                         const isPending = myOrders.some(o => (o.status === 'pending' || o.status === 'pending_manual_review') && o.bookIds.includes(book.id) && o.bookIds.some(bid => existingBookIds.has(bid)));
                         return (
                           <BookCard 
                             key={`promo-${book.id}`}
                             book={book}
                             onAddToCart={addToCart}
                             currency={currency}
                             language={language}
                             isOwned={isOwned}
                             isPending={isPending}
                             isInWishlist={profile?.wishlist?.includes(book.id)}
                             onToggleWishlist={toggleWishlist}
                             onSelectBook={openBookDetails}
                             ratingSummary={bookRatingSummaries[book.id]}
                           />
                         );
                       })}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {!firestoreLoaded ? (
              <div className="py-24 flex flex-col items-center justify-center gap-4">
                <div className="w-10 h-10 border-4 border-emerald-500/15 border-t-emerald-500 rounded-full animate-spin" />
                <p className="text-xs font-bold text-white/40">
                  {language === 'ar' ? 'جاري تحميل الكتب...' : 'Loading books...'}
                </p>
              </div>
            ) : filteredBooks.length > 0 ? (
              <CompactBooksCarousel
                books={filteredBooks}
                currency={currency}
                language={language}
                onSelectBook={openBookDetails}
                onAddToCart={addToCart}
              />
            ) : (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="py-32 text-center"
              >
                <Search size={64} className="mx-auto text-white/5 mb-6" />
                <h3 className="text-2xl font-bold text-white/80">{language === 'ar' ? 'لم نجد ما تبحث عنه' : 'Nothing found'}</h3>
                <p className="text-white/40 mt-2">{language === 'ar' ? 'جرب البحث بكلمات أخرى أو تغيير التصنيف المختار.' : 'Try different keywords or category.'}</p>
              </motion.div>
            )}
          </div>
        </section>

        {/* Bundles / Packages Section */}
        <StorePackagesSection
          packages={packages}
          currency={currency}
          language={language}
          onOrderPackage={handleOrderPackage}
        />

        {/* Customer Reviews Section */}
        <CustomerReviews 
          language={language} 
          autoOpenForm={autoOpenReviewForm} 
          onFormClose={handleReviewComplete} 
        />

        {/* Policy Section */}
        <PolicySection language={language} />

        {/* Share Page Link Section */}
        <ShareLinkSection language={language} showToast={showToast} />

        {/* Review Prompt Overlay / Banner */}
        <AnimatePresence>
          {showReviewPrompt && (
            <motion.div
              initial={{ opacity: 0, y: 100 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 100 }}
              className="fixed bottom-8 left-4 right-4 sm:left-auto sm:right-8 sm:w-96 z-40"
            >
              <div className="frosted-glass backdrop-blur-2xl border border-emerald-500/30 p-6 rounded-[2.5rem] shadow-2xl relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-3xl -mr-16 -mt-16 group-hover:bg-emerald-500/20 transition-colors"></div>
                
                <button 
                  onClick={() => setShowReviewPrompt(false)}
                  className="absolute top-4 right-4 p-1 text-white/20 hover:text-white transition-colors"
                >
                  <X size={16} />
                </button>

                <div className="flex items-start gap-4 relative z-10">
                  <div className="w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center text-slate-950 shrink-0 shadow-lg">
                    <Star size={24} className="fill-current" />
                  </div>
                  <div>
                    <h4 className="text-lg font-black text-white mb-1">{t.reviews.prompt.title}</h4>
                    <p className="text-xs text-white/50 leading-relaxed mb-4">
                      {t.reviews.prompt.description}
                    </p>
                    <div className="flex gap-3">
                      <button
                        onClick={handleReviewClick}
                        className="bg-emerald-500 text-slate-950 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-white transition-all shadow-lg shadow-emerald-500/20"
                      >
                        {t.reviews.prompt.button}
                      </button>
                      <button
                        onClick={() => setShowReviewPrompt(false)}
                        className="bg-white/5 text-white/40 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-white/10 transition-all"
                      >
                        {t.reviews.prompt.dismiss}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Contact/Support Footer Section */}
        <section id="contact" className="py-16 sm:py-24">
          <div className="max-w-7xl mx-auto px-4">
            <div className="glass-card rounded-[2.5rem] sm:rounded-[4rem] p-8 sm:p-14 md:p-20 overflow-hidden relative group">
              <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-emerald-500/5 rounded-full blur-[100px] group-hover:bg-emerald-500/10 transition-colors pointer-events-none"></div>
              
              <div className={`relative z-10 flex flex-col ${t.dir === 'rtl' ? 'lg:flex-row' : 'lg:flex-row-reverse'} gap-12 sm:gap-20`}>
                <div className="flex-1 space-y-8 sm:space-y-10">
                  <div className="space-y-4">
                    <h2 className={`text-4xl sm:text-5xl md:text-7xl font-black ${language === 'ar' ? 'leading-[1.3]' : 'leading-[1.1]'}`}>{language === 'ar' ? 'هل أنت' : "Are you"} <br/><span className="text-gradient">{language === 'ar' ? 'مستعد للبدء؟' : 'Ready to start?'}</span></h2>
                    <p className="text-white/50 text-base sm:text-xl leading-relaxed">
                      {language === 'ar' ? 'فريق الدعم الفني متواجد لمساعدتك في الحصول على كتبك أو حل أي استفسار تقني قد يواجهك.' : 'Our technical support team is here to help you get your books or solve any technical query you might have.'}
                    </p>
                  </div>
                  
                  {/* Support Ticket Section */}
                  <StoreTicketsSection
                    currentUser={
                      user
                        ? {
                            email: user.email || "",
                            name: user.displayName || "",
                          }
                        : null
                    }
                    onRequireLogin={() => setIsLoginOpen(true)}
                  />
                </div>

                <div className="lg:w-1/3 flex items-center justify-center bg-white/[0.02] border border-white/5 p-8 sm:p-12 rounded-[2.5rem] sm:rounded-[3.5rem] backdrop-blur-2xl">
                  <div className="w-full space-y-8">
                    <FollowUsSection socialLinks={siteSettings} language={language} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features / Trust Section */}
        <section className="relative z-10 px-4 mb-20">
          <div className="max-w-7xl mx-auto glass-card rounded-[2rem] sm:rounded-[3rem] p-6 sm:p-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-8">
            <div className={`flex flex-col items-center ${t.dir === 'rtl' ? 'sm:items-start text-right' : 'sm:items-start text-left'} gap-4 p-4 sm:p-6 hover:bg-white/5 rounded-3xl transition-colors border border-transparent hover:border-white/5 text-center sm:text-start`}>
              <div className="w-12 h-12 sm:w-14 sm:h-14 bg-emerald-500/10 flex items-center justify-center rounded-2xl text-emerald-400 border border-emerald-500/20 shadow-inner">
                <ShieldCheck size={28} />
              </div>
              <h4 className="text-base sm:text-lg font-black uppercase tracking-tight">{t.trust.secure}</h4>
              <p className="text-[10px] sm:text-xs text-white/40 leading-relaxed">{t.trust.secure_desc}</p>
            </div>
            
            <div className={`flex flex-col items-center ${t.dir === 'rtl' ? 'sm:items-start text-right' : 'sm:items-start text-left'} gap-4 p-4 sm:p-6 hover:bg-white/5 rounded-3xl transition-colors border border-transparent hover:border-white/5 text-center sm:text-start`}>
              <div className="w-12 h-12 sm:w-14 sm:h-14 bg-indigo-500/10 flex items-center justify-center rounded-2xl text-indigo-400 border border-indigo-500/20 shadow-inner">
                <BookOpen size={28} />
              </div>
              <h4 className="text-base sm:text-lg font-black uppercase tracking-tight">{t.trust.delivery}</h4>
              <p className="text-[10px] sm:text-xs text-white/40 leading-relaxed">{t.trust.delivery_desc}</p>
            </div>

            <div className={`flex flex-col items-center ${t.dir === 'rtl' ? 'sm:items-start text-right' : 'sm:items-start text-left'} gap-4 p-4 sm:p-6 hover:bg-white/5 rounded-3xl transition-colors border border-transparent hover:border-white/5 text-center sm:text-start`}>
              <div className="w-12 h-12 sm:w-14 sm:h-14 bg-white/5 flex items-center justify-center rounded-2xl text-white/60 border border-white/10 shadow-inner">
                <MessageCircle size={28} />
              </div>
              <h4 className="text-base sm:text-lg font-black uppercase tracking-tight">{t.trust.support}</h4>
              <p className="text-[10px] sm:text-xs text-white/40 leading-relaxed">{t.trust.support_desc}</p>
            </div>

            <div className={`flex flex-col items-center ${t.dir === 'rtl' ? 'sm:items-start text-right' : 'sm:items-start text-left'} gap-4 p-4 sm:p-6 bg-emerald-500/5 rounded-3xl transition-colors border border-emerald-500/10 text-center sm:text-start`}>
              <div className="w-12 h-12 sm:w-14 sm:h-14 bg-emerald-500 flex items-center justify-center rounded-2xl text-slate-950 shadow-lg shadow-emerald-500/20">
                 <CheckCircle size={28} strokeWidth={3} />
              </div>
              <h4 className="text-base sm:text-lg font-black uppercase tracking-tight">{t.trust.verified}</h4>
              <p className="text-[10px] sm:text-xs text-emerald-400 font-bold leading-relaxed">{t.trust.verified_desc}</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="pt-12 pb-24 md:pt-16 md:pb-24 border-t border-white/5 backdrop-blur-xl bg-slate-950/50">
        <div className={`max-w-7xl mx-auto px-8 flex flex-col ${t.dir === 'rtl' ? 'md:flex-row' : 'md:flex-row-reverse'} justify-between items-center gap-10`}>
          <div className={`flex flex-col items-center ${t.dir === 'rtl' ? 'md:items-start' : 'md:items-end'} gap-2 sm:gap-4`}>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 sm:w-10 sm:h-10 bg-emerald-500 rounded-lg sm:rounded-xl flex items-center justify-center text-slate-950 shrink-0">
                <BookOpen size={20} sm:size={24} />
              </div>
              <span className="text-lg sm:text-xl font-black text-white uppercase tracking-tighter">{language === 'ar' ? 'كتب البرمجة' : "Programming Books"}</span>
            </div>
            <p className={`text-[8px] sm:text-[10px] text-white/20 uppercase ${language === 'ar' ? 'tracking-normal' : 'tracking-[0.5em]'} leading-relaxed`}>Modern Technical Library Since 2024</p>
          </div>
          
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-wrap justify-center gap-4 sm:gap-10 text-[10px] sm:text-xs font-bold text-white/40 uppercase ${language === 'ar' ? 'tracking-normal' : 'tracking-widest'}">
              <a href="#" className="hover:text-emerald-400 transition-colors">{language === 'ar' ? 'عن المنصة' : 'About'}</a>
              <a href="#customer-reviews" className="hover:text-emerald-400 transition-colors">{language === 'ar' ? 'تقييمات العملاء' : 'Reviews'}</a>
              <a href="#" className="hover:text-emerald-400 transition-colors">{language === 'ar' ? 'سياسة المرجوعات' : 'Refunds'}</a>
              <a href="#" className="hover:text-emerald-400 transition-colors">{language === 'ar' ? 'الدفع الآمن' : 'Security'}</a>
              <a href="#" className="hover:text-emerald-400 transition-colors">{language === 'ar' ? 'الخصوصية' : 'Privacy'}</a>
            </div>
            <div className="flex items-center gap-3 sm:gap-6">
               <div className="flex items-center gap-2 px-2 py-1 bg-white/5 rounded-lg border border-white/10">
                  <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></div>
                  <span className={`text-[7px] font-black ${language === 'ar' ? 'tracking-normal' : 'tracking-widest'} text-white/40 uppercase`}>Maroof Verified</span>
               </div>
               <div className="flex items-center gap-2 px-2 py-1 bg-white/5 rounded-lg border border-white/10">
                  <ShieldCheck size={10} className="text-emerald-400" />
                  <span className={`text-[7px] font-black ${language === 'ar' ? 'tracking-normal' : 'tracking-widest'} text-white/40 uppercase`}>SSL Secure</span>
               </div>
            </div>
            <p className="text-[9px] sm:text-[10px] text-white/20 mt-2 text-center">{language === 'ar' ? 'جميع الحقوق محفوظة' : 'All rights reserved'} © {new Date().getFullYear()} - {language === 'ar' ? 'تصميم فائق من' : 'Crafted by'} Programming Books</p>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <AnimatePresence>
        {isOrdersOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 md:p-6 bg-slate-950/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="bg-slate-900 border border-white/10 rounded-2xl md:rounded-3xl shadow-2xl w-full max-w-4xl overflow-hidden relative max-h-[92vh] md:max-h-[86vh] flex flex-col"
              dir={t.dir}
            >
              <div className="px-4 py-3.5 sm:px-6 sm:py-5 border-b border-white/5 relative z-10 shrink-0 bg-white/5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h2 className="text-lg sm:text-xl md:text-2xl font-black text-white truncate">
                      {language === 'ar' ? 'كتبي و ' : 'My Books & '} 
                      <span className="text-emerald-400">{language === 'ar' ? 'طلباتي' : 'Orders'}</span>
                    </h2>
                    {isAuthorizedAdmin && (
                      <span className={`px-2 py-0.5 bg-red-500/20 text-red-400 text-[9px] font-black rounded-lg shrink-0 border border-red-500/30 ${language === 'ar' ? 'tracking-normal' : 'tracking-widest'}`}>
                        ADMIN
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button 
                      onClick={performLogout} 
                      className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 bg-red-500/10 border border-red-500/20 rounded-xl text-[11px] font-black text-red-400 hover:bg-red-500 hover:text-white transition-all flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <LogOut size={13} />
                      <span>{language === 'ar' ? 'خروج' : 'Logout'}</span>
                    </button>
                    <button 
                      onClick={() => setIsOrdersOpen(false)} 
                      className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center bg-red-500/10 hover:bg-red-500 border border-red-500/20 rounded-full text-red-500 hover:text-white transition-all shrink-0 cursor-pointer"
                      aria-label={language === 'ar' ? 'إغلاق' : 'Close'}
                    >
                      <X size={17} />
                    </button>
                  </div>
                </div>
                
                <div className="flex items-center gap-1 bg-black/25 p-1 rounded-xl border border-white/10 overflow-x-auto no-scrollbar w-full">
                  {['all', 'pending', 'approved', 'rejected', 'wishlist', 'tickets'].map(statusTab => (
                    <button
                      key={statusTab}
                      onClick={() => setOrderFilter(statusTab as any)}
                      className={`px-3 py-1.5 sm:py-2 rounded-lg text-[11px] font-black transition-all whitespace-nowrap flex items-center justify-center gap-1.5 flex-1 sm:flex-initial shrink-0 cursor-pointer ${
                        orderFilter === statusTab 
                          ? 'bg-emerald-500 text-slate-950 shadow-md' 
                          : 'text-white/50 hover:text-white'
                      }`}
                    >
                      {statusTab === 'wishlist' && <Heart size={11} className={orderFilter === 'wishlist' ? 'fill-current' : ''} />}
                      {statusTab === 'all' && (language === 'ar' ? 'الكل' : 'All')}
                      {statusTab === 'pending' && (language === 'ar' ? 'انتظار' : 'Pending')}
                      {statusTab === 'approved' && (language === 'ar' ? 'مقبول' : 'Approved')}
                      {statusTab === 'rejected' && (language === 'ar' ? 'مرفوض' : 'Rejected')}
                      {statusTab === 'wishlist' && (language === 'ar' ? 'المفضلة' : 'Wishlist')}
                      {statusTab === 'tickets' && (language === 'ar' ? 'ردود التذاكر' : 'Ticket Replies')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 sm:p-5 md:p-6 overflow-y-auto no-scrollbar flex-1 bg-gradient-to-b from-slate-900 to-slate-950">
                <div className="max-w-3xl mx-auto w-full">
                  {orderFilter === 'tickets' ? (
                    <CustomerTicketRepliesPanel
                      currentUser={
                        user
                          ? {
                              email: user.email || "",
                              name: user.displayName || "",
                            }
                          : null
                      }
                    />
                  ) : orderFilter === 'wishlist' ? (
                    <div className="space-y-4">
                      {(!profile?.wishlist || profile.wishlist.length === 0) ? (
                        <div className="py-16 flex flex-col items-center justify-center text-center space-y-5">
                          <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center text-white/20 border border-white/10">
                            <Heart size={32} />
                          </div>
                          <p className="text-white/40 text-sm font-bold">{language === 'ar' ? 'قائمة المفضلة فارغة' : 'Your wishlist is empty'}</p>
                          <button 
                            onClick={() => setIsOrdersOpen(false)}
                            className="px-6 py-2.5 bg-emerald-500 text-slate-950 rounded-xl font-bold text-xs sm:text-sm cursor-pointer"
                          >
                            {language === 'ar' ? 'تصفح المتجر' : 'Browse Store'}
                          </button>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4">
                          {profile.wishlist.map(bookId => {
                            const book = displayBooks.find(b => b.id === bookId);
                            if (!book) return null;
                            return (
                              <div key={bookId} className="bg-white/5 border border-white/10 rounded-xl md:rounded-2xl p-3.5 flex gap-3.5 items-center group">
                                <img src={book.coverImage} className="w-14 h-18 object-cover rounded-lg shadow-lg shrink-0" alt={book.title} />
                                <div className="flex-1 min-w-0">
                                  <h4 className="text-xs sm:text-sm font-black text-white truncate">{book.title}</h4>
                                  <p className="text-[11px] text-white/40 truncate mb-2">{book.author}</p>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-black text-emerald-400 tabular-nums">{convert(book.price).toFixed(2)} {symbol}</span>
                                    <div className="flex gap-1.5 shrink-0">
                                      <button 
                                        onClick={() => addToCart(book)}
                                        className="p-2 bg-emerald-500 text-slate-950 rounded-lg hover:bg-white transition-colors cursor-pointer"
                                      >
                                        <ShoppingCart size={13} />
                                      </button>
                                      <button 
                                        onClick={() => toggleWishlist(book.id)}
                                        className="p-2 bg-red-500/10 text-red-500 rounded-lg hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orderFilter === 'all' ? (
                        (() => {
                          const visibleAllOrders = myOrders
                            .filter(o => o.bookIds.some(bookId => existingBookIds.has(bookId)))
                            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

                          if (visibleAllOrders.length === 0) {
                            return (
                              <div className="py-16 flex flex-col items-center justify-center text-center space-y-4 text-white/30">
                                <ShoppingBag size={40} className="opacity-40" />
                                <p className="text-xs sm:text-sm font-bold">{language === 'ar' ? 'لا توجد طلبات حالياً' : 'No orders yet'}</p>
                                <button 
                                  onClick={() => setIsOrdersOpen(false)}
                                  className="px-6 py-2.5 bg-emerald-500 text-slate-950 rounded-xl font-bold text-xs sm:text-sm cursor-pointer"
                                >
                                  {language === 'ar' ? 'تصفح المتجر' : 'Browse Store'}
                                </button>
                              </div>
                            );
                          }

                          return visibleAllOrders.map((order) => (
                            <div key={order.id} className="bg-white/5 border border-white/10 rounded-xl md:rounded-2xl p-3.5 sm:p-5 space-y-3.5 overflow-hidden">
                              <div className="flex flex-wrap justify-between items-center gap-2 pb-2.5 border-b border-white/5">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-mono text-white/50 tabular-nums">#{order.id.slice(-6).toUpperCase()}</span>
                                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                      order.status === 'approved' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/20' :
                                      (order.status === 'pending' || order.status === 'pending_manual_review') ? 'bg-amber-500/20 text-amber-400 border border-amber-500/20' :
                                      'bg-red-500/20 text-red-400 border border-red-500/20'
                                    }`}>
                                      {language === 'ar' 
                                        ? (order.status === 'approved' ? 'مكتمل' : order.status === 'pending' ? 'قيد المراجعة' : order.status === 'pending_manual_review' ? 'قيد المراجعة اليدوية' : order.status === 'ai_rejected' ? 'مرفوض آلياً (قيد المراجعة)' : 'مرفوض')
                                        : (order.status === 'pending_manual_review' ? 'Manual Review' : order.status === 'ai_rejected' ? 'AI Rejected' : order.status)}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-white/40 font-medium tabular-nums">
                                    {order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString(language === 'ar' ? 'ar-SA' : 'en-US') : 'Just now'}
                                  </p>
                                </div>
                                <p className="text-base sm:text-lg font-black text-emerald-400 tabular-nums shrink-0">{order.total} {order.currency}</p>
                              </div>

                              <div className="space-y-2.5">
                                {order.bookIds.map(bookId => {
                                  const book = displayBooks.find(b => b.id === bookId);
                                  return book ? (
                                    <div key={bookId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 sm:p-3 bg-black/25 rounded-xl border border-white/5">
                                      <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <img src={book.coverImage} className="w-10 h-14 object-cover rounded-lg shrink-0" alt={book.title} />
                                        <div className="min-w-0 flex-1">
                                          <p className="text-xs sm:text-sm font-bold text-white truncate">{book.title}</p>
                                          <p className="text-[11px] text-white/40 truncate">{book.author}</p>
                                        </div>
                                      </div>
                                      {order.status === 'approved' ? (
                                        <div className="flex items-center justify-end gap-2 shrink-0 flex-wrap">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setIsOrdersOpen(false);
                                              openBookDetails(book);
                                            }}
                                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-colors text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                          >
                                            <Star size={12} />
                                            <span>{language === 'ar' ? 'تقييم' : 'Rate'}</span>
                                          </button>
                                          {(order.downloadedBookIds?.includes(bookId) && !book.unlimitedAccess) ? (
                                            <div className="flex items-center gap-1.5 text-white/40 text-[11px] font-bold">
                                              <CheckCircle size={12} className="text-emerald-500/60" />
                                              <span>{language === 'ar' ? 'تم التحميل مسبقاً' : 'Already Downloaded'}</span>
                                            </div>
                                          ) : (
                                            <a 
                                              href={book.fileUrl || "#"} 
                                              download={book.openInBrowser ? undefined : `${book.title}.pdf`}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className={`px-3 py-1.5 rounded-lg text-slate-950 transition-colors flex items-center gap-1.5 text-[11px] font-black ${book.openInBrowser ? 'bg-indigo-400 hover:bg-white' : 'bg-emerald-500 hover:bg-white'}`}
                                              onClick={(e) => {
                                                if (!book.fileUrl) {
                                                  e.preventDefault();
                                                  showToast(language === 'ar' ? "ملف الكتاب غير متوفر حالياً" : "Book file not available yet", "error");
                                                } else if (!book.unlimitedAccess) {
                                                  markBookAsDownloaded(order.id, bookId);
                                                  showToast(language === 'ar' ? "جاري التحميل..." : "Downloading...", "success");
                                                }
                                              }}
                                            >
                                              {book.openInBrowser ? <ExternalLink size={13} /> : <FileDown size={13} />}
                                              <span>{language === 'ar' ? (book.openInBrowser ? 'فتح' : 'تحميل') : (book.openInBrowser ? 'Open' : 'Download')}</span>
                                            </a>
                                          )}
                                        </div>
                                      ) : (order.status === 'rejected' || order.status === 'ai_rejected') ? (
                                        <div className="flex flex-col items-end gap-1 shrink-0 self-end sm:self-center max-w-full">
                                          <div className="flex items-center gap-1.5 text-red-400 text-[11px] font-bold">
                                            <XCircle size={12} />
                                            <span>{language === 'ar' ? 'مرفوض' : 'Rejected'}</span>
                                          </div>
                                          {(order.rejectionReason || order.aiNote) && (
                                            <span className="text-[10px] text-red-300/80 text-end line-clamp-2 max-w-[220px]">
                                              {order.rejectionReason || order.aiNote}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1.5 text-amber-400/80 text-[11px] font-bold shrink-0 self-end sm:self-center">
                                          <Clock size={12} />
                                          <span>{order.status === 'pending_manual_review' ? (language === 'ar' ? 'قيد المراجعة اليدوية' : 'Manual Review') : (language === 'ar' ? 'قيد المراجعة' : 'Pending Review')}</span>
                                        </div>
                                      )}
                                    </div>
                                  ) : null;
                                })}
                              </div>
                            </div>
                          ));
                        })()
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4">
                          {myOrders
                            .filter(o =>
                              orderFilter === 'rejected'
                                ? (o.status === 'rejected' || o.status === 'ai_rejected')
                                : orderFilter === 'pending'
                                  ? (o.status === 'pending' || o.status === 'pending_manual_review')
                                  : o.status === orderFilter
                            )
                            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
                            .flatMap(o => o.bookIds.map(bid => ({ bookId: bid, order: o })))
                            .map(({ bookId, order }) => {
                              const book = displayBooks.find(b => b.id === bookId);
                              if (!book) return null;
                              return (
                                <div key={`${order.id}-${bookId}`} className="bg-white/5 border border-white/10 rounded-xl md:rounded-2xl p-3.5 flex gap-3.5 items-center group relative overflow-hidden transition-all hover:bg-white/10">
                                  <div className={`absolute top-0 ${language === 'ar' ? 'left-0 rounded-br-xl' : 'right-0 rounded-bl-xl'} px-2.5 py-0.5 text-[9px] font-black shadow z-10 ${
                                    order.status === 'approved' ? 'bg-emerald-500 text-slate-950' :
                                    (order.status === 'pending' || order.status === 'pending_manual_review') ? 'bg-amber-500 text-slate-950' :
                                    'bg-red-500 text-white'
                                  }`}>
                                    {language === 'ar' 
                                      ? (order.status === 'approved' ? 'مقبول' : order.status === 'pending' ? 'انتظار' : order.status === 'pending_manual_review' ? 'مراجعة يدوية' : order.status === 'ai_rejected' ? 'مرفوض آلياً' : 'مرفوض')
                                      : (order.status === 'pending_manual_review' ? 'Manual Review' : order.status === 'ai_rejected' ? 'AI Rejected' : order.status)}
                                  </div>
                                  <div className="relative shrink-0">
                                    <img src={book.coverImage} className="w-14 h-20 object-cover rounded-lg shadow-lg mt-2 group-hover:scale-105 transition-transform" alt={book.title} />
                                    {order.status === 'approved' && order.downloadedBookIds?.includes(bookId) && !book.unlimitedAccess && (
                                      <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] rounded-lg flex items-center justify-center mt-2">
                                        <CheckCircle size={18} className="text-emerald-500" />
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0 mt-3 flex flex-col justify-center">
                                    <h4 className="text-xs sm:text-sm font-black text-white truncate group-hover:text-emerald-400 transition-colors">{book.title}</h4>
                                    <div className="flex items-center gap-2 mb-2.5">
                                      <span className="text-[10px] font-mono text-white/30">#{order.id.slice(-6).toUpperCase()}</span>
                                      <span className="text-[10px] text-white/20">•</span>
                                      <span className="text-[10px] text-white/40 font-bold tabular-nums">{order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString(language === 'ar' ? 'ar-SA' : 'en-US') : ''}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-2 mt-auto">
                                      {order.status === 'approved' ? (
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setIsOrdersOpen(false);
                                              openBookDetails(book);
                                            }}
                                            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-all text-[10px] font-black cursor-pointer"
                                          >
                                            <Star size={11} />
                                            <span>{language === 'ar' ? 'تقييم' : 'Rate'}</span>
                                          </button>
                                          {(order.downloadedBookIds?.includes(bookId) && !book.unlimitedAccess) ? (
                                            <span className="text-[10px] font-black text-emerald-500/60">{language === 'ar' ? 'تم التحميل' : 'Downloaded'}</span>
                                          ) : (
                                            <a 
                                              href={book.fileUrl || "#"} 
                                              download={book.openInBrowser ? undefined : `${book.title}.pdf`}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-950 font-black text-[10px] transition-all shadow ${book.openInBrowser ? 'bg-indigo-400 hover:bg-white' : 'bg-emerald-500 hover:bg-white'}`}
                                              onClick={(e) => {
                                                if (!book.fileUrl) {
                                                  e.preventDefault();
                                                  showToast(language === 'ar' ? "ملف الكتاب غير متوفر حالياً" : "Book file not available yet", "error");
                                                } else if (!book.unlimitedAccess) {
                                                  markBookAsDownloaded(order.id, bookId);
                                                  showToast(language === 'ar' ? "جاري التحميل..." : "Downloading...", "success");
                                                }
                                              }}
                                            >
                                              {book.openInBrowser ? <ExternalLink size={12} /> : <FileDown size={12} />}
                                              <span>{language === 'ar' ? 'تحميل' : 'Download'}</span>
                                            </a>
                                          )}
                                        </div>
                                      ) : (order.status === 'rejected' || order.status === 'ai_rejected') ? (
                                        <div className="flex flex-col gap-0.5">
                                          <div className="flex items-center gap-1.5 text-red-400 text-[10px] font-black">
                                            <XCircle size={11} />
                                            <span>{language === 'ar' ? 'مرفوض' : 'Rejected'}</span>
                                          </div>
                                          {(order.rejectionReason || order.aiNote) && (
                                            <span className="text-[9px] text-red-300/80 line-clamp-2">
                                              {order.rejectionReason || order.aiNote}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-1.5 text-amber-400 text-[10px] font-black">
                                          <Clock size={11} />
                                          <span>{order.status === 'pending_manual_review' ? (language === 'ar' ? 'قيد المراجعة اليدوية' : 'Manual Review') : (language === 'ar' ? 'قيد المراجعة' : 'Pending')}</span>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          {myOrders.filter(o =>
                            orderFilter === 'rejected'
                              ? (o.status === 'rejected' || o.status === 'ai_rejected')
                              : orderFilter === 'pending'
                                ? (o.status === 'pending' || o.status === 'pending_manual_review')
                                : o.status === orderFilter
                          ).length === 0 && (
                            <div className="col-span-full py-16 text-center text-white/20">
                              <ShoppingBag size={40} className="mx-auto mb-4 opacity-50" />
                              <p className="text-xs font-bold">{language === 'ar' ? 'لا توجد طلبات في هذا القسم' : 'No orders in this category'}</p>
                            </div>
                          )}
                        </div>
                      )}
                      {(orderFilter === 'all' || orderFilter === 'approved') && (
                        <div className="mt-6 pt-5 border-t border-white/10">
                          <CustomerTicketRepliesPanel
                            currentUser={
                              user
                                ? {
                                    email: user.email || "",
                                    name: user.displayName || "",
                                  }
                                : null
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Cart Button */}
      <div className={`fixed ${language === 'ar' ? 'right-3 md:right-5' : 'left-3 md:left-5'} z-50 ${sizeClass(RESPONSIVE_SIZES.floatingButtons.mobile, RESPONSIVE_SIZES.floatingButtons.desktop)}`}>
        <button 
          onClick={() => setIsCartOpen(!isCartOpen)}
          className="w-full h-full bg-emerald-500 text-slate-950 rounded-full shadow-xl flex items-center justify-center relative active:scale-95 transition-transform cursor-pointer"
          aria-label={t.nav.cart}
        >
          <ShoppingCart size={18} className="md:w-5 md:h-5" />
          {cartCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-white text-emerald-600 text-[10px] font-black w-5 h-5 flex items-center justify-center rounded-full ring-2 ring-emerald-500 tabular-nums">
              {cartCount}
            </span>
          )}
        </button>
      </div>

      {/* Floating Site Support AI Assistant Button */}
      <SiteSupportAIAssistant
        books={displayBooks}
        language={language}
        customerEmail={user?.email || null}
        customerName={user?.displayName || null}
        externalOpenTrigger={aiOpenTrigger}
        onExternalOpenHandled={handleExternalOpenHandled}
      />

      {/* Cart Drawer */}
      <AnimatePresence>
        {isCartOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsCartOpen(false)}
              className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100]"
            />
            <motion.div
              initial={{ x: language === 'ar' ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: language === 'ar' ? '-100%' : '100%' }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={`fixed top-0 bottom-0 ${language === 'ar' ? 'left-0' : 'right-0'} w-full sm:w-[400px] bg-slate-900 border-${language === 'ar' ? 'r' : 'l'} border-white/10 shadow-2xl z-[101] flex flex-col`}
            >
              <div className="p-6 border-b border-white/5 bg-white/5 flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-500/10 rounded-full flex items-center justify-center">
                    <ShoppingCart size={18} className="text-emerald-500" />
                  </div>
                  <h3 className="font-bold text-white tracking-widest uppercase text-xs">{t.nav.cart}</h3>
                </div>
                <button onClick={() => setIsCartOpen(false)} className="w-10 h-10 flex items-center justify-center bg-white/5 rounded-full text-white/40 hover:text-white transition-all">
                  <X size={20} />
                </button>
              </div>
              
              <div className="flex-grow overflow-y-auto no-scrollbar p-6">
                {cart.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-white/20">
                    <ShoppingCart size={48} className="mb-4 opacity-50" />
                    <p className="text-sm font-bold uppercase tracking-widest">{t.nav.emptyCart}</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {cart.map(item => (
                      <div key={item.id} className={`flex gap-4 p-3 bg-white/5 rounded-2xl border border-white/5 group transition-all hover:bg-white/10 ${language === 'ar' ? 'text-right' : 'text-left'}`}>
                        <img src={item.coverImage} className="w-16 h-20 object-cover rounded-xl shadow-lg transition-transform group-hover:scale-105" alt={item.title} />
                        <div className="flex-grow min-w-0 flex flex-col justify-center">
                          <h4 className="text-sm font-black text-white line-clamp-1">{item.title}</h4>
                          <p className="text-xs text-white/50 mt-1">{convert(item.price).toFixed(2)} {symbol} x {item.quantity}</p>
                          <div className="flex items-center gap-2 mt-2">
                             <button onClick={() => updateQuantity(item.id, item.quantity - 1)} className="w-6 h-6 rounded-md bg-white/5 flex items-center justify-center text-white/40 hover:text-white transition-colors">-</button>
                             <span className="text-xs font-bold text-white">{item.quantity}</span>
                             <button onClick={() => updateQuantity(item.id, item.quantity + 1)} className="w-6 h-6 rounded-md bg-white/5 flex items-center justify-center text-white/40 hover:text-white transition-colors">+</button>
                          </div>
                        </div>
                        <button onClick={() => removeFromCart(item.id)} className="text-white/20 hover:text-red-400 p-1 transition-colors self-start">
                          <X size={18} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {cart.length > 0 && (
                <div className="p-6 bg-white/5 border-t border-white/5 space-y-4">
                  <div className="flex justify-between items-center px-2">
                    <span className="text-white/40 font-bold uppercase tracking-widest text-[10px]">{t.nav.total}</span>
                    <span className="text-2xl font-black text-emerald-400">{convert(cartTotal).toFixed(2)} {symbol}</span>
                  </div>
                  <button 
                    onClick={() => {
                      setIsCartOpen(false);
                      setIsCheckoutOpen(true);
                    }}
                    className="bg-emerald-500 text-slate-950 w-full py-4 rounded-2xl text-sm font-black uppercase tracking-widest hover:bg-white transition-all shadow-xl shadow-emerald-500/20"
                  >
                    {t.nav.checkout}
                  </button>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <CheckoutModal 
        isOpen={isCheckoutOpen} 
        onClose={() => {
          setIsCheckoutOpen(false);
          setSelectedPackageForCheckout(null);
        }} 
        onSuccess={() => {
          if (selectedPackageForCheckout) {
            setSelectedPackageForCheckout(null);
          } else {
            clearCart();
          }
        }}
        cartItems={cart} 
        activePackage={selectedPackageForCheckout}
        total={cartTotal} 
        currency={currency}
        language={language}
        showToast={showToast}
        agreedToPolicy={agreedToPolicy}
        onPolicyAgreedChange={setAgreedToPolicy}
      />

      <AdminDashboard 
        isOpen={isAdminOpen}
        onClose={() => setIsAdminOpen(false)}
        language={language}
        showToast={showToast}
      />

      {/* Admin Registration Modal */}
      <AnimatePresence>
        {isAdminRegistrationOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-slate-900 border border-white/10 p-8 rounded-[2.5rem] shadow-2xl w-full max-w-md space-y-6"
            >
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-amber-500/10 rounded-xl flex items-center justify-center text-amber-500 border border-amber-500/20">
                    <ShieldCheck size={20} />
                  </div>
                  <h3 className="text-xl font-black text-white">{language === 'ar' ? 'التسجيل كادمن' : 'Admin Access'}</h3>
                </div>
                <button onClick={() => setIsAdminRegistrationOpen(false)} className="text-white/20 hover:text-white transition-colors">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'أدخل رمز الإدارة' : 'Enter Admin Code'}</label>
                  <input 
                    type="password"
                    value={enteredAdminCode}
                    onChange={(e) => setEnteredAdminCode(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-950 border border-white/10 rounded-2xl px-5 py-4 text-white focus:border-amber-500/50 outline-none font-mono"
                  />
                </div>
                {isPermanentAdminEmail(user?.email) ? (
                   <div className="bg-emerald-500/5 border border-emerald-500/20 p-4 rounded-xl">
                      <p className="text-[10px] text-emerald-400 font-bold leading-relaxed mb-0 text-center">
                        {language === 'ar' ? 'بصفتك مالك الموقع، يمكنك الدخول بدون رمز. فقط اضغط على تأكيد.' : 'As the owner, you can enter without a code. Just click verify.'}
                      </p>
                   </div>
                ) : (
                  <p className="text-[10px] text-white/40 italic leading-relaxed">
                    {language === 'ar' ? 'أدخل الرمز السري الذي حصلت عليه من المدير لترقية حسابك.' : 'Enter the secret code provided by the administrator to upgrade your account.'}
                  </p>
                )}
              </div>

              <button 
                onClick={registerAsAdmin}
                disabled={isRegisteringAdmin}
                className="w-full py-4 bg-amber-500 text-slate-950 rounded-2xl font-black uppercase tracking-widest hover:bg-white transition-all shadow-xl shadow-amber-500/20 flex items-center justify-center gap-3"
              >
                {isRegisteringAdmin ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="w-4 h-4 border-2 border-slate-900/20 border-t-slate-900 rounded-full" /> : <CheckCircle size={18} />}
                {language === 'ar' ? 'تأكيد الرمز' : 'Verify Code'}
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <BookDetailsModal
        book={selectedBook}
        onClose={closeBookDetails}
        onAddToCart={addToCart}
        currency={currency}
        language={language}
        isOwned={!!(selectedBook && profile?.ownedBookIds?.filter(id => existingBookIds.has(id)).includes(selectedBook.id))}
        isPending={!!(selectedBook && myOrders.some(o => (o.status === 'pending' || o.status === 'pending_manual_review') && o.bookIds.includes(selectedBook.id) && o.bookIds.some(bid => existingBookIds.has(bid))))}
        isInWishlist={!!(selectedBook && profile?.wishlist?.includes(selectedBook.id))}
        onToggleWishlist={toggleWishlist}
        onRequestLogin={() => setIsLoginOpen(true)}
        onOpenMyBooks={() => setIsOrdersOpen(true)}
        showToast={showToast}
      />

      <LoginModal 
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        language={language}
        showToast={showToast}
      />

      <Toast 
        {...toast} 
        onClose={closeToast} 
      />
    </div>
  );
}

// Fixed Lucide React issue with icons not rendering in some environments
function CheckCircle2(props: any) { return <CheckCircle2Icon {...props} /> }
function CheckCircle2Icon(props: any) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

