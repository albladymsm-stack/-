import { motion } from "motion/react";
import { X, Check, Trash2, Clock, Mail, User, Info, Book as BookIcon, Package, Save, ExternalLink, MessageSquare, Star, Ticket, Plus, Search, Pencil, ShieldCheck, Ban, ShieldAlert, Sparkles, Crown, Smartphone, Code2, Bell, AlertTriangle, RotateCcw, LifeBuoy, Layers } from "lucide-react";
import { Order, Language, Book, BookPackage, AppNotification, Review, Coupon, CouponAudience, UserProfile } from "../types";
import { getCouponAudienceLabel } from "../utils/couponValidation";
import { translations } from "../translations";
import { db, auth, handleFirestoreError, OperationType } from "../lib/firebase";
import { collection, query, onSnapshot, doc, updateDoc, orderBy, serverTimestamp, getDoc, setDoc, getDocs, deleteDoc, addDoc, deleteField, limit } from "firebase/firestore";
import React, { useEffect, useState } from "react";
import { AdminPackagesTab } from "./AdminPackagesTab";
import { useFirebase } from "../context/FirebaseContext";
import { CATEGORY_AR_MAP, cleanAllProducts, normalizeCategoryKey, translateCategory, translateCategoryToArabic } from "../utils/productCleaner";
import {
  DEFAULT_SOCIAL_LINKS,
  SocialLinks,
  readStoredSocialLinks,
  resolveSocialLinks,
  saveStoredSocialLinks,
} from "./FollowUsSection";
import AdminTicketsTab, {
  TICKETS_UPDATED_EVENT,
  readStoredSupportTickets,
} from "./AdminTicketsTab";
import {
  ADMIN_NOTIFICATIONS_UPDATED_EVENT,
  StoreAdminNotification,
  getAdminNotifications,
  sendOfferEmailToAllCustomers,
  sendOrderApprovedEmailToCustomer,
} from "../utils/adminNotifications";
import AdminNotificationsPanel from "./AdminNotificationsPanel";
import { STORE_SHARE_URL, resolveStoreSiteUrl } from "../utils/storeShareUrl";
import {
  FOUNDER_EMAIL,
  MANAGER_EMAIL,
  enforcePermanentAdmins,
  getDisplayIdentityForAdmin,
  getUserRoleInfo,
  isFounderEmail,
  isManagerEmail,
  isPermanentAdminEmail,
} from "../utils/roleAndBanGuard";
import {
  BanType,
  executeBanAction,
  getUserBanOptionsForViewer,
} from "../utils/usersBanControls";
import { RESPONSIVE_SIZES, sizeClass } from "../utils/responsiveSizingConfig";
import {
  AdminPromotionAlert,
  CodeSnippetRecord,
  PromotedAdminEntry,
  deleteCodeSnippet,
  ensureDefaultCodeSnippets,
  getAdminPromotionAlerts,
  getPromotedAdminsList,
  markAdminAlertRead,
  markAllAdminAlertsRead,
  reloadLatestBuiltInSnippets,
  removePromotedAdmin,
  saveCodeSnippet,
  validateCodeSnippet,
} from "../utils/adminSessionCodeAndAlerts";
import adminSessionCodeAndAlertsRaw from "../utils/adminSessionCodeAndAlerts.ts?raw";
import roleAndBanGuardRaw from "../utils/roleAndBanGuard.ts?raw";
import responsiveSizingConfigRaw from "../utils/responsiveSizingConfig.ts?raw";
import productCleanerRaw from "../utils/productCleaner.ts?raw";
import usersBanControlsRaw from "../utils/usersBanControls.ts?raw";

const BUILT_IN_CODE_SNIPPETS = [
  {
    id: "code-admin-session-alerts",
    title: "نظام رمز الأدمن والتنبيهات والأكواد",
    filePath: "src/utils/adminSessionCodeAndAlerts.ts",
    description: "التحكم في الترقية بالرمز، تنبيهات المؤسس والمدير، وتنظيف الجلسة عند الخروج.",
    code: adminSessionCodeAndAlertsRaw,
  },
  {
    id: "code-role-ban-guard",
    title: "نظام الأدوار الدائمة وحماية المؤسس والمدير",
    filePath: "src/utils/roleAndBanGuard.ts",
    description: "تحديد صلاحيات المؤسس والمدير وحماية حساباتهم من الإزالة أو الحظر.",
    code: roleAndBanGuardRaw,
  },
  {
    id: "code-users-ban-controls",
    title: "أزرار وإجراءات حظر المستخدمين",
    filePath: "src/utils/usersBanControls.ts",
    description: "حظر البريد الإلكتروني والجوال ومنطق صلاحيات العرض.",
    code: usersBanControlsRaw,
  },
  {
    id: "code-responsive-sizing",
    title: "إعدادات المقاسات المتجاوبة",
    filePath: "src/utils/responsiveSizingConfig.ts",
    description: "ضبط أحجام الأزرار والبطاقات على الجوال واللابتوب.",
    code: responsiveSizingConfigRaw,
  },
  {
    id: "code-product-cleaner",
    title: "تنظيف المنتجات وتعريب الأقسام",
    filePath: "src/utils/productCleaner.ts",
    description: "توحيد الأقسام العربية وإزالة العروض المنتهية.",
    code: productCleanerRaw,
  },
];

interface AdminDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  showToast: (message: string, type: "success" | "error" | "info") => void;
}

export default function AdminDashboard({ isOpen, onClose, language, showToast }: AdminDashboardProps) {
  const { sendNotification, user } = useFirebase();
  const [orders, setOrders] = useState<Order[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [rawPackages, setRawPackages] = useState<Array<{ id: string; name: string; price: number; bookIds: string[]; createdAt?: any }>>([]);
  const [packages, setPackages] = useState<BookPackage[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"pending" | "pending_manual_review" | "approved" | "rejected" | "ai_rejected">("pending");
  const [expandedReceiptOrderId, setExpandedReceiptOrderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"orders" | "products" | "packages" | "luxury" | "reviews" | "coupons" | "offers" | "tickets" | "notifications" | "settings" | "admins" | "users" | "code">("orders");
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [offerDays, setOfferDays] = useState(4);
  const [offerOriginalPrice, setOfferOriginalPrice] = useState<number>(0);
  const [offerSalePrice, setOfferSalePrice] = useState<number>(0);
  const [activatingOfferId, setActivatingOfferId] = useState<string | null>(null);
  const [reviewToDelete, setReviewToDelete] = useState<string | null>(null);
  const [couponToDelete, setCouponToDelete] = useState<string | null>(null);
  const [orderToDelete, setOrderToDelete] = useState<string | null>(null);
  const [bookToDelete, setBookToDelete] = useState<string | null>(null);
  const [authorizedAdmins, setAuthorizedAdmins] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [confirmBanTarget, setConfirmBanTarget] = useState<{ uid: string; banType: BanType } | null>(null);
  const [banProcessingKey, setBanProcessingKey] = useState<string | null>(null);
  const [confirmCleanProducts, setConfirmCleanProducts] = useState(false);
  const [cleaningProducts, setCleaningProducts] = useState(false);
  const [promotedAdminsList, setPromotedAdminsList] = useState<PromotedAdminEntry[]>([]);
  const [adminAlerts, setAdminAlerts] = useState<AdminPromotionAlert[]>([]);
  const [codeSnippets, setCodeSnippets] = useState<CodeSnippetRecord[]>([]);
  const [selectedSnippetId, setSelectedSnippetId] = useState<string>("");
  const [snippetTitle, setSnippetTitle] = useState<string>("");
  const [snippetCode, setSnippetCode] = useState<string>("");
  const [openTicketsCount, setOpenTicketsCount] = useState<number>(0);
  const [storeAdminNotifications, setStoreAdminNotifications] = useState<StoreAdminNotification[]>(() =>
    getAdminNotifications()
  );
  const [promoOfferTitle, setPromoOfferTitle] = useState<string>("");
  const [promoOfferDetails, setPromoOfferDetails] = useState<string>("");
  const [sendingPromoOffer, setSendingPromoOffer] = useState<boolean>(false);
  const [promoOfferStatus, setPromoOfferStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const syncTicketCount = () => {
      const list = readStoredSupportTickets();
      const pendingCount = list.filter(
        (t) => !String(t.adminReply || "").trim()
      ).length;
      setOpenTicketsCount(pendingCount);
    };
    const syncStoreAdminNotifications = () => {
      setStoreAdminNotifications(getAdminNotifications());
    };
    syncTicketCount();
    syncStoreAdminNotifications();
    window.addEventListener("storage", syncTicketCount);
    window.addEventListener(TICKETS_UPDATED_EVENT, syncTicketCount);
    window.addEventListener("storage", syncStoreAdminNotifications);
    window.addEventListener(ADMIN_NOTIFICATIONS_UPDATED_EVENT, syncStoreAdminNotifications);
    return () => {
      window.removeEventListener("storage", syncTicketCount);
      window.removeEventListener(TICKETS_UPDATED_EVENT, syncTicketCount);
      window.removeEventListener("storage", syncStoreAdminNotifications);
      window.removeEventListener(ADMIN_NOTIFICATIONS_UPDATED_EVENT, syncStoreAdminNotifications);
    };
  }, [isOpen]);

  const hasActiveOffers = books.some(b => !!b.originalPrice || normalizeCategoryKey(b.category) === "offers");

  const resetAllOfferTimers = async () => {
    if (!books.some(b => b.originalPrice)) {
       showToast(language === 'ar' ? 'لا يوجد عروض نشطة لإعادة تعيينها' : 'No active offers to reset', 'info');
       return;
    }
    
    try {
      const now = new Date();
      const newEndDate = new Date();
      newEndDate.setDate(now.getDate() + 4);
      const isoDate = newEndDate.toISOString();

      const promises = books
        .filter(b => b.originalPrice)
        .map(b => updateDoc(doc(db, "books", b.id), { 
          saleEndDate: isoDate,
          updatedAt: serverTimestamp()
        }));

      await Promise.all(promises);
      showToast(language === 'ar' ? 'تم إعادة تعيين جميع الموقتات إلى 4 أيام' : 'All timers reset to 4 days', 'success');
    } catch (error) {
      showToast(language === 'ar' ? 'فشل إعادة تعيين الموقتات' : 'Failed to reset timers', 'error');
    }
  };
  const [userSearch, setUserSearch] = useState("");
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    type: "percentage" as "percentage" | "fixed",
    value: 0,
    audience: "all_users" as CouponAudience,
    expiryDate: "",
    usageLimit: 0
  });
  const [isAddingCoupon, setIsAddingCoupon] = useState(false);
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [couponDrawerMode, setCouponDrawerMode] = useState<"edit" | "activate">("edit");
  const [editCoupon, setEditCoupon] = useState({
    code: "",
    type: "percentage" as "percentage" | "fixed",
    value: 0,
    audience: "all_users" as CouponAudience,
    expiryDate: "",
    usageLimit: 0
  });
  const [settings, setSettings] = useState(() => {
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
  const [currentAdminCode, setCurrentAdminCode] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [editUrl, setEditUrl] = useState("");
  const [editCoverImage, setEditCoverImage] = useState("");
  const [editPrice, setEditPrice] = useState(0);
  const [editCategory, setEditCategory] = useState<Book['category']>("البرمجة");
  const [editOpenInBrowser, setEditOpenInBrowser] = useState(false);
  const [editUnlimitedAccess, setEditUnlimitedAccess] = useState(false);
  const [editDescription, setEditDescription] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const defaultNewBookCategory = Array.from(new Set(Object.values(CATEGORY_AR_MAP)))[0] || "البرمجة";
  const [isAddingBook, setIsAddingBook] = useState(false);
  const [savingNewBook, setSavingNewBook] = useState(false);
  const [newBookForm, setNewBookForm] = useState({
    title: "",
    author: "مهدي صالح البلادي",
    category: defaultNewBookCategory,
    price: "",
    description: "",
    coverImage: "",
    fileUrl: "",
    openInBrowser: false,
    unlimitedAccess: false,
  });
  const t = translations[language];

  const filteredOrders = orders.filter(o => o.status === activeTab);

  const filteredBooksForAdmin = books.filter(b => 
    b.title.toLowerCase().includes(productSearch.toLowerCase()) || 
    b.id.toLowerCase().includes(productSearch.toLowerCase())
  );

  const handleUserBanControl = async (targetUser: UserProfile, banType: BanType) => {
    if (!targetUser?.uid || targetUser.uid.startsWith("__pending_")) return;

    const unban =
      banType === "email"
        ? Boolean(targetUser.emailBanned)
        : Boolean(targetUser.deviceBanned);
    const prevUsers = allUsers;
    const actionKey = `${targetUser.uid}:${banType}`;

    const result = executeBanAction<UserProfile>({
      viewerEmail: user?.email,
      targetUser,
      banType,
      unban,
      users: allUsers,
      setUsers: (updated) => setAllUsers(enforcePermanentAdmins<UserProfile>(updated)),
      language,
    });

    if (!result.ok || !result.updatedTarget) {
      showToast(result.message, "error");
      setConfirmBanTarget(null);
      return;
    }

    const updatedTarget = result.updatedTarget;
    setBanProcessingKey(actionKey);

    try {
      await updateDoc(doc(db, "users", targetUser.uid), {
        emailBanned: Boolean(updatedTarget.emailBanned),
        deviceBanned: Boolean(updatedTarget.deviceBanned),
        isBanned: Boolean(updatedTarget.isBanned),
        bannedAt: updatedTarget.bannedAt ?? null,
      });

      if (banType === "device" && targetUser.deviceId) {
        const deviceRef = doc(db, "banned_devices", targetUser.deviceId);
        if (!unban) {
          await setDoc(deviceRef, {
            deviceId: targetUser.deviceId,
            userId: targetUser.uid,
            userEmail: String(targetUser.email || "").toLowerCase(),
            bannedBy: String(user?.email || "").toLowerCase(),
            banned: true,
            bannedAt: new Date().toISOString(),
          });
        } else {
          await deleteDoc(deviceRef);
        }
      }

      showToast(result.message, "success");
      setConfirmBanTarget(null);
    } catch (error) {
      setAllUsers(prevUsers);
      handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
      showToast(
        language === "ar"
          ? "فشل تحديث حالة الحظر للمستخدم."
          : "Failed to update user ban status.",
        "error"
      );
    } finally {
      setBanProcessingKey(null);
    }
  };

  const handleCleanAllProducts = async () => {
    if (books.length === 0) {
      showToast(language === "ar" ? "لا توجد منتجات لتنظيفها" : "No products to clean", "info");
      setConfirmCleanProducts(false);
      return;
    }

    setCleaningProducts(true);
    const cleaned = cleanAllProducts(books, setBooks);

    try {
      await Promise.all(
        cleaned.map((cleanedBook) =>
          updateDoc(doc(db, "books", cleanedBook.id), {
            price: cleanedBook.price,
            category: cleanedBook.category,
            originalPrice: deleteField(),
            saleEndDate: deleteField(),
            updatedAt: serverTimestamp(),
          })
        )
      );

      showToast(
        language === "ar"
          ? "تم تنظيف بيانات جميع المنتجات، إزالة العروض القديمة، وتعريب الفئات بنجاح."
          : "All products cleaned, old offers removed, and categories localized to Arabic.",
        "success"
      );
      setConfirmCleanProducts(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "books");
      showToast(
        language === "ar"
          ? "فشل حفظ بيانات المنتجات المنظفة في قاعدة البيانات."
          : "Failed to save cleaned products to Firestore.",
        "error"
      );
    } finally {
      setCleaningProducts(false);
    }
  };

  const toggleLuxury = async (book: Book) => {
    const nextLuxury = !Boolean(book.isLuxury);
    const prevBooks = books;
    setProcessingId(book.id);
    setBooks((prev) =>
      prev.map((item) =>
        String(item.id) === String(book.id)
          ? { ...item, isLuxury: nextLuxury }
          : item
      )
    );

    try {
      await updateDoc(doc(db, "books", book.id), {
        isLuxury: nextLuxury,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextLuxury
          ? language === "ar"
            ? `تمت إضافة "${book.title}" إلى الكتب الفاخرة`
            : `"${book.title}" added to Luxury Books`
          : language === "ar"
            ? `تمت إزالة "${book.title}" من الكتب الفاخرة`
            : `"${book.title}" removed from Luxury Books`,
        "success"
      );
    } catch (error) {
      setBooks(prevBooks);
      handleFirestoreError(error, OperationType.UPDATE, `books/${book.id}`);
      showToast(
        language === "ar" ? "فشل تحديث حالة الكتاب الفاخر" : "Failed to update luxury status",
        "error"
      );
    } finally {
      setProcessingId(null);
    }
  };

  const changeBookCategory = async (bookId: string, newCategory: string) => {
    const prevBooks = books;
    setProcessingId(bookId);
    setBooks((prev) =>
      prev.map((item) =>
        String(item.id) === String(bookId)
          ? { ...item, category: newCategory }
          : item
      )
    );

    try {
      await updateDoc(doc(db, "books", bookId), {
        category: newCategory,
        updatedAt: serverTimestamp(),
      });
      showToast(
        language === "ar" ? "تم تحديث قسم الكتاب بنجاح" : "Book category updated",
        "success"
      );
    } catch (error) {
      setBooks(prevBooks);
      handleFirestoreError(error, OperationType.UPDATE, `books/${bookId}`);
      showToast(
        language === "ar" ? "فشل تحديث قسم الكتاب" : "Failed to update category",
        "error"
      );
    } finally {
      setProcessingId(null);
    }
  };

  const activateOffer = async (bookId: string) => {
    if (offerSalePrice <= 0 || offerOriginalPrice <= 0 || offerDays <= 0) {
      showToast(language === 'ar' ? 'يرجى إدخال قيم صحيحة' : 'Please enter valid values', 'error');
      return;
    }

    setActivatingOfferId(bookId);
    try {
      const saleEndDate = new Date();
      saleEndDate.setDate(saleEndDate.getDate() + offerDays);

      const bookRef = doc(db, "books", bookId);
      await updateDoc(bookRef, {
        price: offerSalePrice,
        originalPrice: offerOriginalPrice,
        saleEndDate: saleEndDate.toISOString(),
        category: "Offers",
        updatedAt: serverTimestamp()
      });
      showToast(language === 'ar' ? 'تم تفعيل العرض بنجاح' : 'Offer activated successfully', 'success');
      setEditingBookId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "books");
      showToast(language === 'ar' ? 'فشل تفعيل العرض' : 'Failed to activate offer', 'error');
    } finally {
      setActivatingOfferId(null);
    }
  };

  const endOffer = async (bookId: string, originalPrice: number) => {
    setActivatingOfferId(bookId);
    try {
      const bookRef = doc(db, "books", bookId);
      const bookSnap = await getDoc(bookRef);
      const currentCategory = bookSnap.exists() ? bookSnap.data().category : "Programming";
      
      await updateDoc(bookRef, {
        price: originalPrice,
        originalPrice: null,
        saleEndDate: null,
        category: normalizeCategoryKey(currentCategory) === "offers" ? "البرمجة" : currentCategory,
        updatedAt: serverTimestamp()
      });
      showToast(language === 'ar' ? 'تم إنهاء العرض' : 'Offer ended', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "books");
    } finally {
      setActivatingOfferId(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    setPromotedAdminsList(getPromotedAdminsList());
    setAdminAlerts(getAdminPromotionAlerts());
    const initialSnippets = ensureDefaultCodeSnippets(BUILT_IN_CODE_SNIPPETS);
    setCodeSnippets(initialSnippets);
    if (initialSnippets.length > 0) {
      const matched = initialSnippets.find((s) => s.id === selectedSnippetId) || initialSnippets[0];
      if (!selectedSnippetId || (matched.isBuiltIn && !matched.manuallyEdited)) {
        setSelectedSnippetId(matched.id);
        setSnippetTitle(matched.title);
        setSnippetCode(matched.code);
      }
    }

    if (!user) {
      setLoading(false);
      return;
    }

    // Listen to orders
    const ordersRef = collection(db, "orders");
    const qOrders = query(ordersRef, orderBy("createdAt", "desc"));
    const unsubscribeOrders = onSnapshot(qOrders, (snapshot) => {
      const ordersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Order));
      setOrders(ordersData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "orders");
    });

    // Listen to books
    const booksRef = collection(db, "books");
    const unsubscribeBooks = onSnapshot(booksRef, (snapshot) => {
      const booksData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Book));
      setBooks(booksData);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "books");
    });

    // Listen to packages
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
      handleFirestoreError(error, OperationType.LIST, "packages");
    });

    // Listen to reviews
    const reviewsRef = collection(db, "reviews");
    const qReviews = query(reviewsRef, orderBy("createdAt", "desc"));
    const unsubscribeReviews = onSnapshot(qReviews, (snapshot) => {
      const reviewsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Review));
      setReviews(reviewsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "reviews");
    });

    // Listen to coupons
    const couponsRef = collection(db, "coupons");
    const qCoupons = query(couponsRef, orderBy("createdAt", "desc"));
    const unsubscribeCoupons = onSnapshot(qCoupons, (snapshot) => {
      const couponsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Coupon));
      setCoupons(couponsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "coupons");
    });

    // Listen to settings
    const settingsRef = doc(db, "settings", "site");
    const unsubscribeSettings = onSnapshot(settingsRef, (doc) => {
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
        saveStoredSocialLinks(resolvedSocial, true);
        setSettings({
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
        setCurrentAdminCode(data.adminCode || "");
      }
    });

    // Listen to authorized admins
    const adminsRef = collection(db, "admins");
    const qAdmins = query(adminsRef, orderBy("grantedAt", "desc"));
    const unsubscribeAdmins = onSnapshot(qAdmins, (snapshot) => {
      const adminsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAuthorizedAdmins(adminsData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "admins");
    });

    // Listen to all users
    const usersRef = collection(db, "users");
    const qUsers = query(usersRef, orderBy("email", "asc"));
    const unsubscribeUsers = onSnapshot(qUsers, (snapshot) => {
      const usersData = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as UserProfile));
      setAllUsers(enforcePermanentAdmins(usersData));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, "users");
    });

    return () => {
      unsubscribeOrders();
      unsubscribeBooks();
      unsubscribePackages();
      unsubscribeReviews();
      unsubscribeCoupons();
      unsubscribeSettings();
      unsubscribeAdmins();
      unsubscribeUsers();
    };
  }, [isOpen]);

  useEffect(() => {
    const bookMap = new Map(books.map((b) => [b.id, b]));
    const resolved: BookPackage[] = rawPackages.map((raw) => ({
      id: raw.id,
      name: raw.name,
      price: raw.price,
      bookIds: raw.bookIds,
      books: raw.bookIds
        .map((bid) => bookMap.get(bid))
        .filter((b): b is Book => Boolean(b)),
      createdAt: raw.createdAt,
    }));
    setPackages(resolved);
  }, [rawPackages, books]);

  const updateSocialField = (field: keyof SocialLinks, value: string) => {
    setSettings((prev) => {
      const next = { ...prev, [field]: value };
      saveStoredSocialLinks(
        {
          snapchat: next.snapchat,
          instagram: next.instagram,
          tiktok: next.tiktok,
          telegram: next.telegram,
          youtube: next.youtube,
        },
        true
      );
      return next;
    });
  };

  const saveSettings = async () => {
    setSavingSettings(true);
    const resolvedSocial = saveStoredSocialLinks(
      {
        snapchat: settings.snapchat,
        instagram: settings.instagram,
        tiktok: settings.tiktok,
        telegram: settings.telegram,
        youtube: settings.youtube,
      },
      true
    );
    try {
      const settingsRef = doc(db, "settings", "site");
      await setDoc(settingsRef, {
        ...settings,
        ...resolvedSocial,
        subscriptionLink: deleteField(),
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Handle Admin Registration Code logic
      if (settings.adminCode !== currentAdminCode) {
        // If old code exists, delete its registration document
        if (currentAdminCode) {
          try {
            await deleteDoc(doc(db, "admin_registration", currentAdminCode));
          } catch (err) {
            console.error("Error deleting old admin code:", err);
          }
        }

        // Create new registration document if code is set
        if (settings.adminCode) {
          try {
            await setDoc(doc(db, "admin_registration", settings.adminCode), {
              active: true,
              createdAt: serverTimestamp()
            });
          } catch (err) {
            console.error("Error creating new admin registration doc:", err);
          }
        }
        setCurrentAdminCode(settings.adminCode);
      }

      showToast(language === 'ar' ? 'تم حفظ الإعدادات' : 'Settings saved', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "settings");
      showToast(language === 'ar' ? 'فشل حفظ الإعدادات' : 'Failed to save settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const readImageFileAsDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith("image/")) {
        reject(new Error(language === "ar" ? "يرجى اختيار ملف صورة صالح" : "Please select a valid image file"));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => {
        reject(new Error(language === "ar" ? "تعذر قراءة الصورة من الجهاز" : "Failed to read image file"));
      };
      reader.onloadend = () => {
        const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
        if (!rawDataUrl) {
          reject(new Error(language === "ar" ? "تعذر قراءة الصورة من الجهاز" : "Failed to read image file"));
          return;
        }

        // Keep small images or SVG data URLs untouched; compress larger images to stay safely under Firestore 1MB limit
        if (rawDataUrl.length <= 260_000 || file.type === "image/svg+xml") {
          resolve(rawDataUrl);
          return;
        }

        const img = new Image();
        img.onload = () => {
          const maxDim = 900;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }

          ctx.drawImage(img, 0, 0, width, height);
          let compressed = canvas.toDataURL("image/jpeg", 0.82);
          if (compressed.length > 450_000) {
            compressed = canvas.toDataURL("image/jpeg", 0.65);
          }
          resolve(compressed);
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleNewBookImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setNewBookForm((prev) => ({ ...prev, coverImage: dataUrl }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : (language === "ar" ? "فشل رفع الصورة" : "Image upload failed");
      showToast(msg, "error");
    }
  };

  const handleEditBookImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setEditCoverImage(dataUrl);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : (language === "ar" ? "فشل رفع الصورة" : "Image upload failed");
      showToast(msg, "error");
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    const prevBooks = books;
    setProcessingId(bookId);
    setBooks((prev) => prev.filter((book) => book.id !== bookId));
    setEditingBookId(null);
    setBookToDelete(null);

    try {
      await deleteDoc(doc(db, "books", bookId));
      showToast(language === "ar" ? "تم حذف الكتاب نهائياً" : "Book deleted permanently", "success");
    } catch (error) {
      setBooks(prevBooks);
      handleFirestoreError(error, OperationType.DELETE, `books/${bookId}`);
      showToast(language === "ar" ? "فشل حذف الكتاب" : "Failed to delete book", "error");
    } finally {
      setProcessingId(null);
    }
  };

  const updateBookData = async (bookId: string) => {
    setProcessingId(bookId);
    try {
      let finalUrl = editUrl.trim();
      let finalCoverImage = editCoverImage.trim();

      if (!finalCoverImage) {
        showToast(language === 'ar' ? 'يرجى إدخال رابط صورة الغلاف أو رفع صورة' : 'Please enter a cover image URL or upload an image', 'error');
        setProcessingId(null);
        return;
      }

      if (
        !finalCoverImage.startsWith('http://') &&
        !finalCoverImage.startsWith('https://') &&
        !finalCoverImage.startsWith('/') &&
        !finalCoverImage.startsWith('data:image/')
      ) {
        finalCoverImage = 'https://' + finalCoverImage;
      }

      if (finalCoverImage.startsWith('http://') || finalCoverImage.startsWith('https://')) {
        try {
          new URL(finalCoverImage);
        } catch (_) {
          showToast(language === 'ar' ? 'يرجى إدخال رابط صورة غلاف صالح' : 'Please enter a valid cover image URL', 'error');
          setProcessingId(null);
          return;
        }
      }
      
      // Auto-add protocol if missing
      if (finalUrl && !finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
        finalUrl = 'https://' + finalUrl;
      }

      // Basic URL validation
      if (finalUrl) {
        try {
          new URL(finalUrl);
        } catch (_) {
          showToast(language === 'ar' ? 'يرجى إدخال رابط صالح' : 'Please enter a valid URL', 'error');
          setProcessingId(null);
          return;
        }
      }

      // Price validation
      if (isNaN(Number(editPrice)) || Number(editPrice) < 0) {
        showToast(language === 'ar' ? 'يرجى إدخال سعر صالح' : 'Please enter a valid price', 'error');
        setProcessingId(null);
        return;
      }

      // Auto-convert Google Drive view links to direct download
      if (finalUrl.includes('drive.google.com/') || finalUrl.includes('docs.google.com/')) {
        const matchD = finalUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
        const matchId = finalUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const id = (matchD && matchD[1]) || (matchId && matchId[1]);

        if (id) {
          finalUrl = `https://drive.google.com/uc?export=download&id=${id}`;
        }
      }
      
      // Auto-convert Dropbox links to direct download
      if (finalUrl.includes('dropbox.com')) {
        if (finalUrl.endsWith('?dl=0')) {
          finalUrl = finalUrl.replace('?dl=0', '?dl=1');
        } else if (!finalUrl.includes('?dl=')) {
          finalUrl = finalUrl + (finalUrl.includes('?') ? '&dl=1' : '?dl=1');
        }
      }

      const trimmedDescription = editDescription.trim();
      if (!trimmedDescription) {
        showToast(language === 'ar' ? 'يرجى إدخال وصف للكتاب' : 'Please enter a book description', 'error');
        setProcessingId(null);
        return;
      }
      if (trimmedDescription.length > 2000) {
        showToast(language === 'ar' ? 'وصف الكتاب يجب ألا يتجاوز 2000 حرف' : 'Book description must not exceed 2000 characters', 'error');
        setProcessingId(null);
        return;
      }

      const bookRef = doc(db, "books", bookId);
      await updateDoc(bookRef, { 
        coverImage: finalCoverImage,
        price: Number(editPrice),
        category: editCategory,
        fileUrl: finalUrl,
        openInBrowser: editOpenInBrowser,
        unlimitedAccess: editUnlimitedAccess,
        description: trimmedDescription,
        updatedAt: serverTimestamp()
      });
      showToast(language === 'ar' ? 'تم تحديث البيانات بنجاح' : 'Data updated successfully', 'success');
      setEditingBookId(null);
      setBookToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "books");
      showToast(language === 'ar' ? 'فشل التحديث' : 'Update failed', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleCreateBook = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedTitle = newBookForm.title.trim();
    const trimmedAuthor = (newBookForm.author || "مهدي صالح البلادي").trim();
    const trimmedCategory = newBookForm.category.trim() || defaultNewBookCategory;
    const trimmedDescription = newBookForm.description.trim();
    let finalCoverImage = newBookForm.coverImage.trim();
    let finalFileUrl = newBookForm.fileUrl.trim();
    const parsedPrice = Number(newBookForm.price);

    if (!trimmedTitle) {
      showToast(language === 'ar' ? 'يرجى إدخال عنوان الكتاب' : 'Please enter the book title', 'error');
      return;
    }
    if (trimmedTitle.length > 200) {
      showToast(language === 'ar' ? 'عنوان الكتاب يجب ألا يتجاوز 200 حرف' : 'Book title must not exceed 200 characters', 'error');
      return;
    }
    if (trimmedAuthor.length > 100) {
      showToast(language === 'ar' ? 'اسم المؤلف يجب ألا يتجاوز 100 حرف' : 'Author name must not exceed 100 characters', 'error');
      return;
    }
    if (newBookForm.price === "" || isNaN(parsedPrice) || parsedPrice < 0) {
      showToast(language === 'ar' ? 'يرجى إدخال سعر صالح' : 'Please enter a valid price', 'error');
      return;
    }
    if (!trimmedDescription) {
      showToast(language === 'ar' ? 'يرجى إدخال وصف للكتاب' : 'Please enter a book description', 'error');
      return;
    }
    if (trimmedDescription.length > 2000) {
      showToast(language === 'ar' ? 'وصف الكتاب يجب ألا يتجاوز 2000 حرف' : 'Book description must not exceed 2000 characters', 'error');
      return;
    }
    if (!finalCoverImage) {
      showToast(language === 'ar' ? 'يرجى إدخال رابط صورة الغلاف' : 'Please enter the cover image URL', 'error');
      return;
    }
    if (
      !finalCoverImage.startsWith('http://') &&
      !finalCoverImage.startsWith('https://') &&
      !finalCoverImage.startsWith('/') &&
      !finalCoverImage.startsWith('data:image/')
    ) {
      finalCoverImage = 'https://' + finalCoverImage;
    }
    if (finalCoverImage.startsWith('http://') || finalCoverImage.startsWith('https://')) {
      try {
        new URL(finalCoverImage);
      } catch (_) {
        showToast(language === 'ar' ? 'يرجى إدخال رابط صورة غلاف صالح' : 'Please enter a valid cover image URL', 'error');
        return;
      }
    }

    if (finalFileUrl) {
      if (!finalFileUrl.startsWith('http://') && !finalFileUrl.startsWith('https://')) {
        finalFileUrl = 'https://' + finalFileUrl;
      }
      try {
        new URL(finalFileUrl);
      } catch (_) {
        showToast(language === 'ar' ? 'يرجى إدخال رابط تحميل صالح' : 'Please enter a valid download URL', 'error');
        return;
      }
      if (finalFileUrl.includes('drive.google.com/') || finalFileUrl.includes('docs.google.com/')) {
        const matchD = finalFileUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
        const matchId = finalFileUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        const id = (matchD && matchD[1]) || (matchId && matchId[1]);
        if (id) {
          finalFileUrl = `https://drive.google.com/uc?export=download&id=${id}`;
        }
      }
      if (finalFileUrl.includes('dropbox.com')) {
        if (finalFileUrl.endsWith('?dl=0')) {
          finalFileUrl = finalFileUrl.replace('?dl=0', '?dl=1');
        } else if (!finalFileUrl.includes('?dl=')) {
          finalFileUrl = finalFileUrl + (finalFileUrl.includes('?') ? '&dl=1' : '?dl=1');
        }
      }
      if (finalFileUrl.length > 1000) {
        showToast(language === 'ar' ? 'رابط التحميل طويل جداً' : 'Download URL is too long', 'error');
        return;
      }
    }

    setSavingNewBook(true);
    try {
      const newBookId = `book_${Date.now()}`;
      await setDoc(doc(db, "books", newBookId), {
        title: trimmedTitle,
        author: trimmedAuthor,
        category: trimmedCategory,
        price: parsedPrice,
        description: trimmedDescription,
        coverImage: finalCoverImage,
        fileUrl: finalFileUrl,
        openInBrowser: newBookForm.openInBrowser,
        unlimitedAccess: newBookForm.unlimitedAccess,
        isLuxury: false,
        updatedAt: serverTimestamp(),
      });

      showToast(language === 'ar' ? 'تمت إضافة الكتاب بنجاح وحفظه في المتجر' : 'Book added successfully', 'success');
      setNewBookForm({
        title: "",
        author: "مهدي صالح البلادي",
        category: defaultNewBookCategory,
        price: "",
        description: "",
        coverImage: "",
        fileUrl: "",
        openInBrowser: false,
        unlimitedAccess: false,
      });
      setIsAddingBook(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "books");
      showToast(language === 'ar' ? 'فشل إضافة الكتاب الجديد' : 'Failed to add new book', 'error');
    } finally {
      setSavingNewBook(false);
    }
  };

  const getOrderActions = (orderStatus?: string) => {
    const status = String(orderStatus || "").toLowerCase();
    const isApproved = status === "approved";

    return {
      showApprove: !isApproved,
      showReject: !isApproved,
      showDelete: true,
    };
  };

  const updateStatus = async (orderId: string, status: "approved" | "rejected") => {
    const targetOrder = orders.find(o => o.id === orderId);
    const previousStatus = String(targetOrder?.status || "").toLowerCase();

    if (status === "approved" && previousStatus === "approved") return;
    if (status === "rejected" && previousStatus === "rejected") return;

    const wasRejected = previousStatus === "rejected" || previousStatus === "ai_rejected";
    setProcessingId(orderId);
    try {
      const orderRef = doc(db, "orders", orderId);
      const approvedAtIso = new Date().toISOString();
      await updateDoc(orderRef, { 
        status,
        ...(status === "approved" ? { approvedAt: approvedAtIso } : {}),
        updatedAt: serverTimestamp()
      });

      if (status === 'approved') {
        if (targetOrder) {
          const userRef = doc(db, "users", targetOrder.userId);
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            const userData = userSnap.data();
            const currentOwned = userData.ownedBookIds || [];
            const existingBookIdsInOrder = targetOrder.bookIds.filter(id => books.some(b => b.id === id));
            const newOwned = Array.from(new Set([...currentOwned, ...existingBookIdsInOrder])).filter(id => books.some(b => b.id === id));
            await updateDoc(userRef, {
              ownedBookIds: newOwned
            });
          }

          const shortId = orderId.slice(-6).toUpperCase();
          sendNotification(
            targetOrder.userId,
            language === 'ar' ? 'تم قبول طلبك' : 'Order Accepted',
            language === 'ar' 
              ? `تم قبول طلبك رقم (${shortId}) بنجاح. يمكنك الآن تحميل كتبك.`
              : `Your order #${shortId} has been accepted. You can now download your books.`,
            'order_approved',
            orderId
          );

          // إرسال رسالة القبول بالبريد الإلكتروني للزبون عند الموافقة على الطلب
          let approvalEmailError = "";
          if (!targetOrder.notificationSent || wasRejected) {
            try {
              const customerEmailAddr = targetOrder.customerEmail || (targetOrder as any).email || "";
              const bookTitleSummary =
                targetOrder.bookIds
                  .map((bid) => books.find((b) => b.id === bid)?.title)
                  .filter(Boolean)
                  .join("، ") || "كتاب رقمي";

              const emailRes = await sendOrderApprovedEmailToCustomer({
                id: orderId,
                customerEmail: customerEmailAddr,
                customerName: targetOrder.customerName,
                bookTitle: bookTitleSummary,
                amount: targetOrder.total,
              });

              if (emailRes.ok && emailRes.data?.notifyResult?.sent) {
                await updateDoc(orderRef, {
                  notificationSent: true,
                  updatedAt: serverTimestamp(),
                });
              } else if (customerEmailAddr) {
                approvalEmailError =
                  emailRes.data?.message ||
                  emailRes.data?.notifyResult?.error ||
                  emailRes.error ||
                  "تعذر إرسال البريد الإلكتروني";
              }
            } catch (notifyErr: any) {
              console.error("Failed to trigger customer order-approved email:", notifyErr);
              approvalEmailError = notifyErr?.message || "تعذر إرسال البريد الإلكتروني";
            }
          }

          if (approvalEmailError) {
            showToast(
              language === 'ar'
                ? `تم قبول الطلب وتفعيل الكتب، لكن فشل إرسال البريد للزبون: ${approvalEmailError}`
                : `Order approved, but customer email failed: ${approvalEmailError}`,
              'error'
            );
            setProcessingId(null);
            return;
          }
        }
      } else if (status === 'rejected') {
        if (targetOrder) {
          sendNotification(
            targetOrder.userId,
            language === 'ar' ? 'تم رفض طلبك' : 'Order Rejected',
            language === 'ar'
              ? `للأسف تم رفض طلبك #${orderId.slice(-6).toUpperCase()}. يرجى التواصل مع الدعم للمزيد من التفاصيل.`
              : `Your order #${orderId.slice(-6).toUpperCase()} has been rejected. Please contact support for more details.`,
            'order_rejected',
            orderId
          );
        }
      }

      showToast(
        language === 'ar' 
          ? (status === 'approved' ? 'تم قبول الطلب وتفعيل الكتب وإرسال الإشعار' : 'تم رفض الطلب')
          : (status === 'approved' ? 'Order accepted, books activated, and notification sent' : 'Order rejected'),
        status === 'approved' ? 'success' : 'info'
      );
    } catch (error) {
       handleFirestoreError(error, OperationType.UPDATE, "orders");
       showToast(language === 'ar' ? 'فشل تحديث الحالة' : 'Failed to update status', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const deleteOrderAction = async (orderId: string) => {
    if (!orderId) return;
    const prevOrders = orders;
    setProcessingId(orderId);
    setOrders((prev) => prev.filter((item) => String(item.id) !== String(orderId)));

    try {
      await deleteDoc(doc(db, "orders", orderId));
      setOrderToDelete(null);
      showToast(
        language === "ar" ? "تم حذف الطلب نهائياً." : "Order deleted permanently.",
        "info"
      );
    } catch (error) {
      setOrders(prevOrders);
      handleFirestoreError(error, OperationType.DELETE, `orders/${orderId}`);
      showToast(
        language === "ar" ? "فشل حذف الطلب." : "Failed to delete order.",
        "error"
      );
    } finally {
      setProcessingId(null);
    }
  };

  const updateReviewStatus = async (reviewId: string, status: "approved" | "rejected") => {
    setProcessingId(reviewId);
    try {
      const reviewRef = doc(db, "reviews", reviewId);
      await updateDoc(reviewRef, { status });
      showToast(
        language === 'ar' 
          ? (status === 'approved' ? 'تمت الموافقة على التقييم' : 'تم رفض التقييم')
          : `Review ${status}`,
        'success'
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "reviews");
      showToast(language === 'ar' ? 'فشل تحديث التقييم' : 'Failed to update review', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const deleteReview = async (reviewId: string) => {
    setProcessingId(reviewId);
    try {
      await deleteDoc(doc(db, "reviews", reviewId));
      showToast(language === 'ar' ? 'تم حذف التقييم' : 'Review deleted', 'info');
      setReviewToDelete(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "reviews");
    } finally {
      setProcessingId(null);
    }
  };

  const createCoupon = async () => {
    if (!newCoupon.code || !newCoupon.expiryDate || newCoupon.value <= 0) {
      showToast(language === 'ar' ? 'يرجى إكمال كافة البيانات' : 'Please complete all fields', 'error');
      return;
    }
    
    setProcessingId('new-coupon');
    try {
      const couponsRef = collection(db, "coupons");
      await addDoc(couponsRef, {
        ...newCoupon,
        code: newCoupon.code.toUpperCase().trim(),
        audience: newCoupon.audience || "all_users",
        usedBy: [],
        usageCount: 0,
        active: true,
        createdAt: new Date().toISOString()
      });
      showToast(language === 'ar' ? 'تم إنشاء الكوبون بنجاح' : 'Coupon created successfully', 'success');
      setIsAddingCoupon(false);
      setNewCoupon({ code: "", type: "percentage", value: 0, audience: "all_users", expiryDate: "", usageLimit: 0 });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "coupons");
      showToast(language === 'ar' ? 'فشل إنشاء الكوبون' : 'Failed to create coupon', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const deleteCoupon = async (couponId: string) => {
    if (!couponId) return;
    setProcessingId(couponId);
    try {
      await deleteDoc(doc(db, "coupons", couponId));
      setCoupons((prev) => prev.filter((item) => String(item.id ?? item.code) !== String(couponId)));
      setCouponToDelete(null);
      showToast(language === 'ar' ? 'تم حذف الكوبون بنجاح' : 'Coupon deleted successfully', 'info');
    } catch (error) {
      showToast(language === 'ar' ? 'فشل حذف الكوبون' : 'Failed to delete coupon', 'error');
      handleFirestoreError(error, OperationType.DELETE, "coupons");
    } finally {
      setProcessingId(null);
    }
  };

  const updateCoupon = async (couponId: string) => {
    if (!editCoupon.code || !editCoupon.expiryDate || editCoupon.value <= 0) {
      showToast(language === 'ar' ? 'يرجى إكمال كافة البيانات' : 'Please complete all fields', 'error');
      return;
    }

    setProcessingId(couponId);
    try {
      await updateDoc(doc(db, "coupons", couponId), {
        ...editCoupon,
        code: editCoupon.code.toUpperCase().trim(),
        updatedAt: serverTimestamp()
      });
      showToast(language === 'ar' ? 'تم تحديث الكوبون بنجاح' : 'Coupon updated successfully', 'success');
      setEditingCouponId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "coupons");
      showToast(language === 'ar' ? 'فشل تحديث الكوبون' : 'Failed to update coupon', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const isCouponExpired = (expiryDate?: string) => {
    if (!expiryDate) return false;
    return new Date(expiryDate) < new Date(new Date().setHours(0, 0, 0, 0));
  };

  const openActivateCouponModal = (coupon: Coupon) => {
    const expired = isCouponExpired(coupon.expiryDate);
    const defaultFutureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
    setEditingCouponId(coupon.id);
    setCouponDrawerMode("activate");
    setEditCoupon({
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      audience: coupon.audience || "all_users",
      expiryDate: !coupon.expiryDate || expired ? defaultFutureDate : coupon.expiryDate,
      usageLimit: coupon.usageLimit
    });
  };

  const activateCouponWithUpdates = async (couponId: string) => {
    const discountNum = Number(editCoupon.value);
    if (!couponId || !editCoupon.expiryDate) {
      showToast(language === 'ar' ? 'يرجى تحديد تاريخ الانتهاء الجديد' : 'Please select a new expiry date', 'error');
      return;
    }
    if (Number.isNaN(discountNum) || discountNum <= 0) {
      showToast(language === 'ar' ? 'يرجى إدخال قيمة خصم صالحة' : 'Please enter a valid discount value', 'error');
      return;
    }
    if (editCoupon.type === 'percentage' && discountNum > 100) {
      showToast(language === 'ar' ? 'نسبة الخصم لا يمكن أن تتجاوز 100%' : 'Percentage discount cannot exceed 100%', 'error');
      return;
    }
    if (isCouponExpired(editCoupon.expiryDate)) {
      showToast(language === 'ar' ? 'يرجى اختيار تاريخ انتهاء جديد غير منتهٍ' : 'Please choose a future expiry date', 'error');
      return;
    }

    setProcessingId(couponId);
    try {
      await updateDoc(doc(db, "coupons", couponId), {
        code: editCoupon.code.toUpperCase().trim(),
        type: editCoupon.type,
        value: discountNum,
        audience: editCoupon.audience || "all_users",
        expiryDate: editCoupon.expiryDate,
        usageLimit: Number(editCoupon.usageLimit) || 0,
        active: true,
        updatedAt: serverTimestamp()
      });
      setCoupons((prev) =>
        prev.map((item) =>
          String(item.id ?? item.code) === String(couponId)
            ? {
                ...item,
                code: editCoupon.code.toUpperCase().trim(),
                type: editCoupon.type,
                value: discountNum,
                audience: editCoupon.audience || "all_users",
                expiryDate: editCoupon.expiryDate,
                usageLimit: Number(editCoupon.usageLimit) || 0,
                active: true
              }
            : item
        )
      );
      showToast(language === 'ar' ? 'تم تحديث الكوبون وتفعيله بنجاح' : 'Coupon updated and activated successfully', 'success');
      setEditingCouponId(null);
    } catch (error) {
      showToast(language === 'ar' ? 'فشل تفعيل الكوبون' : 'Failed to activate coupon', 'error');
      handleFirestoreError(error, OperationType.UPDATE, "coupons");
    } finally {
      setProcessingId(null);
    }
  };

  const handleClockButtonClick = async (coupon: Coupon) => {
    const expired = isCouponExpired(coupon.expiryDate);
    const currentlyActive = Boolean(coupon.active) && !expired;

    if (!currentlyActive) {
      openActivateCouponModal(coupon);
      return;
    }

    const couponId = coupon.id;
    if (!couponId) return;
    setProcessingId(couponId);
    setCoupons((prev) =>
      prev.map((item) =>
        String(item.id ?? item.code) === String(couponId)
          ? { ...item, active: false }
          : item
      )
    );
    try {
      await updateDoc(doc(db, "coupons", couponId), {
        active: false,
        updatedAt: serverTimestamp()
      });
      showToast(language === 'ar' ? 'تم إيقاف الكوبون' : 'Coupon disabled', 'info');
    } catch (error) {
      setCoupons((prev) =>
        prev.map((item) =>
          String(item.id ?? item.code) === String(couponId)
            ? { ...item, active: true }
            : item
        )
      );
      showToast(language === 'ar' ? 'فشل إيقاف الكوبون' : 'Failed to disable coupon', 'error');
      handleFirestoreError(error, OperationType.UPDATE, "coupons");
    } finally {
      setProcessingId(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    if (viewMode === "admins") {
      setPromotedAdminsList(getPromotedAdminsList());
      setAdminAlerts(getAdminPromotionAlerts());
    } else if (viewMode === "code") {
      const synced = ensureDefaultCodeSnippets(BUILT_IN_CODE_SNIPPETS);
      setCodeSnippets(synced);
      if (synced.length > 0) {
        const currentMatch = synced.find((s) => s.id === selectedSnippetId) || synced[0];
        if (!synced.some((s) => s.id === selectedSnippetId) || (currentMatch.isBuiltIn && !currentMatch.manuallyEdited)) {
          setSelectedSnippetId(currentMatch.id);
          setSnippetTitle(currentMatch.title);
          setSnippetCode(currentMatch.code);
        }
      }
    }
  }, [isOpen, viewMode]);

  const selectCodeSnippet = (snippet: CodeSnippetRecord) => {
    setSelectedSnippetId(snippet.id);
    setSnippetTitle(snippet.title);
    setSnippetCode(snippet.code);
  };

  const handleCreateNewCodeSnippet = () => {
    const templateCode = `// ${language === 'ar' ? 'كود مخصص جديد' : 'New custom snippet'}\nfunction customAction(value) {\n  return Boolean(value);\n}\n`;
    const newTitle = language === 'ar' ? `كود مخصص ${codeSnippets.length + 1}` : `Custom Snippet ${codeSnippets.length + 1}`;
    const { record, list } = saveCodeSnippet({
      title: newTitle,
      code: templateCode,
      isBuiltIn: false,
      description: language === 'ar' ? 'كود مضاف يدوياً من لوحة التحكم' : 'Manually added code snippet',
    });
    setCodeSnippets(list);
    selectCodeSnippet(record);
    showToast(language === 'ar' ? 'تمت إضافة كود جديد جاهز للتعديل' : 'New code snippet added', 'success');
  };

  const handleSaveCurrentSnippet = () => {
    const existing = codeSnippets.find((s) => s.id === selectedSnippetId);
    const { record, list } = saveCodeSnippet({
      id: selectedSnippetId || undefined,
      title: snippetTitle.trim() || existing?.title || (language === 'ar' ? 'كود مخصص' : 'Custom Snippet'),
      filePath: existing?.filePath,
      description: existing?.description,
      isBuiltIn: existing?.isBuiltIn,
      code: snippetCode,
    });
    setCodeSnippets(list);
    setSelectedSnippetId(record.id);
    setSnippetTitle(record.title);
    if (record.validation.valid) {
      showToast(language === 'ar' ? 'تم فحص الكود وحفظ التغييرات بنجاح' : 'Code validated and saved successfully', 'success');
    } else {
      showToast(
        language === 'ar'
          ? `تم حفظ المسودة مع تنبيه بوجود خطأ: ${record.validation.error}`
          : `Saved draft with syntax error: ${record.validation.error}`,
        'error'
      );
    }
  };

  const handleReloadLatestSiteCode = () => {
    const selected = codeSnippets.find((s) => s.id === selectedSnippetId);
    const updatedList = reloadLatestBuiltInSnippets(BUILT_IN_CODE_SNIPPETS);
    setCodeSnippets(updatedList);

    const target =
      (selected?.isBuiltIn ? updatedList.find((s) => s.id === selected.id) : null) ||
      updatedList.find((s) => s.isBuiltIn) ||
      updatedList[0];

    if (target) {
      selectCodeSnippet(target);
    }
    showToast(
      language === 'ar'
        ? 'تمت إعادة تحميل أحدث كود سليم من ملفات الموقع'
        : 'Latest valid site code reloaded',
      'success'
    );
  };

  const handleDeleteCustomSnippet = (id: string) => {
    const next = deleteCodeSnippet(id);
    setCodeSnippets(next);
    if (next.length > 0) {
      selectCodeSnippet(next[0]);
    } else {
      setSelectedSnippetId("");
      setSnippetTitle("");
      setSnippetCode("");
    }
    showToast(language === 'ar' ? 'تم حذف الكود المخصص' : 'Custom snippet deleted', 'info');
  };

  const revokeAdmin = async (adminId: string, adminEmail?: string) => {
    if (!isFounderEmail(user?.email)) {
      showToast(language === 'ar' ? 'عذراً، المؤسس فقط يمكنه سحب الصلاحيات' : 'Only the Founder can revoke admin access', 'error');
      return;
    }
    if (isPermanentAdminEmail(adminEmail)) {
      showToast(language === 'ar' ? 'لا يمكن إزالة صلاحية الأدمن عن المؤسس أو المدير مدى الحياة.' : 'Permanent admin access cannot be revoked.', 'error');
      return;
    }

    setProcessingId(adminId);
    try {
      const localRes = removePromotedAdmin({
        actorEmail: user?.email,
        targetEmail: adminEmail,
        targetId: adminId,
      });
      if (localRes.list) {
        setPromotedAdminsList(localRes.list);
      }

      const normTarget = String(adminEmail || "").trim().toLowerCase();
      const matchingFirestoreAdmins = authorizedAdmins.filter(
        (a) => a.id === adminId || (normTarget && String(a.email || "").trim().toLowerCase() === normTarget)
      );

      for (const fsAdmin of matchingFirestoreAdmins) {
        if (fsAdmin.id && !String(fsAdmin.id).startsWith("__")) {
          await deleteDoc(doc(db, "admins", fsAdmin.id));
        }
      }

      if (matchingFirestoreAdmins.length === 0 && adminId && !adminId.startsWith("__") && !adminId.startsWith("ADM-")) {
        await deleteDoc(doc(db, "admins", adminId));
      }

      showToast(language === 'ar' ? 'تمت إزالة صلاحية الأدمن بنجاح' : 'Admin access revoked', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "admins");
      showToast(language === 'ar' ? 'فشل سحب الصلاحيات' : 'Failed to revoke access', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const unreadPromotionAlertsCount = isPermanentAdminEmail(user?.email)
    ? adminAlerts.filter((a) => !(a.readBy || []).includes(String(user?.email || "").trim().toLowerCase())).length
    : 0;
  const unreadStoreNotificationsCount = storeAdminNotifications.filter((n) => !n.read).length;

  if (!isOpen) return null;

  return (
    <div id="admin-dashboard" data-admin-panel="true" className="fixed inset-0 z-50 flex items-center justify-center p-2 md:p-4 bg-slate-900/80 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-slate-900 border border-white/10 rounded-2xl md:rounded-3xl shadow-2xl w-full max-w-6xl overflow-hidden flex flex-col h-[92vh] md:h-[86vh]"
        dir={t.dir}
      >
        <div className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.containerMobile, RESPONSIVE_SIZES.adminPanel.containerDesktop)} rounded-none md:rounded-none border-b border-white/5 flex justify-between items-center bg-white/5 shrink-0 gap-2`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-base sm:text-lg md:text-2xl font-black text-white truncate">
                {language === 'ar' ? 'لوحة ' : 'Admin '} 
                <span className="text-emerald-400">{language === 'ar' ? 'الإدارة' : 'Dashboard'}</span>
              </h2>
              {isPermanentAdminEmail(user?.email) && (
                <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} font-black border shrink-0 ${
                  isFounderEmail(user?.email)
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                }`}>
                  {getDisplayIdentityForAdmin({ email: user?.email }, language)}
                </span>
              )}
            </div>
            <div className="hidden md:flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
               <button 
                 onClick={() => setViewMode('orders')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'orders' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Package size={13} />
                 {language === 'ar' ? 'الطلبات' : 'Orders'}
               </button>
               <button 
                 onClick={() => setViewMode('products')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'products' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <BookIcon size={13} />
                 {language === 'ar' ? 'المنتجات و كتبي' : 'Products'}
               </button>
               <button 
                 onClick={() => setViewMode('packages')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'packages' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Layers size={13} />
                 {language === 'ar' ? 'البكجات' : 'Packages'}
               </button>
               <button 
                 onClick={() => setViewMode('luxury')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'luxury' ? 'text-amber-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Crown size={13} />
                 {language === 'ar' ? 'الكتب الفاخرة' : 'Luxury'}
               </button>
               <button 
                 onClick={() => setViewMode('tickets')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'tickets' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <LifeBuoy size={13} />
                 {language === 'ar' ? 'التذاكر' : 'Tickets'}
                 {openTicketsCount > 0 && (
                   <span className="px-1.5 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[9px] font-black tabular-nums">
                     {openTicketsCount}
                   </span>
                 )}
               </button>
               <button 
                 onClick={() => setViewMode('reviews')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'reviews' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <MessageSquare size={13} />
                 {language === 'ar' ? 'التقييمات' : 'Reviews'}
               </button>
               <button 
                 onClick={() => setViewMode('coupons')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'coupons' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Ticket size={13} />
                 {language === 'ar' ? 'الكوبونات' : 'Coupons'}
               </button>
               <button 
                 onClick={() => setViewMode('admins')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'admins' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <ShieldCheck size={13} />
                 {language === 'ar' ? 'الأدمن' : 'Admins'}
                 {unreadPromotionAlertsCount > 0 && (
                   <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[9px] font-black tabular-nums">
                     {unreadPromotionAlertsCount}
                   </span>
                 )}
               </button>
               <button 
                 onClick={() => setViewMode('users')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'users' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <User size={13} />
                 {language === 'ar' ? 'المستخدمين' : 'Users'}
               </button>
               <button 
                 onClick={() => setViewMode('settings')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'settings' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Info size={13} />
                 {language === 'ar' ? 'الإعدادات' : 'Settings'}
               </button>
               <button 
                 onClick={() => setViewMode('notifications')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'notifications' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Bell size={13} />
                 {language === 'ar' ? 'الإشعارات' : 'Notifications'}
                 {unreadStoreNotificationsCount > 0 && (
                   <span className="px-1.5 py-0.5 rounded-md bg-red-500 text-white text-[9px] font-black tabular-nums">
                     {unreadStoreNotificationsCount}
                   </span>
                 )}
               </button>
               <button 
                 onClick={() => setViewMode('code')}
                 className={`text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all whitespace-nowrap ${viewMode === 'code' ? 'text-emerald-400' : 'text-white/30 hover:text-white'}`}
               >
                 <Code2 size={13} />
                 {language === 'ar' ? 'الأكواد البرمجية' : 'Code Snippets'}
               </button>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('notifications')}
              className={`relative w-8 h-8 md:w-10 md:h-10 flex items-center justify-center rounded-full border transition-all cursor-pointer ${
                viewMode === 'notifications'
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                  : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
              }`}
              title={language === 'ar' ? 'إشعارات المتجر' : 'Store Notifications'}
            >
              <Bell size={16} />
              {unreadStoreNotificationsCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums ring-2 ring-slate-900">
                  {unreadStoreNotificationsCount}
                </span>
              )}
            </button>
            <button 
              onClick={onClose} 
              className="w-8 h-8 md:w-10 md:h-10 flex items-center justify-center bg-red-500/10 border border-red-500/20 rounded-full text-red-500 hover:bg-red-500 hover:text-white transition-all shadow-md"
              title={language === 'ar' ? 'إغلاق' : 'Close'}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Mobile View Mode Selector */}
        <div className="md:hidden px-3 py-2.5 border-b border-white/5 bg-white/[0.02] flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {[
            { id: 'orders', label: language === 'ar' ? 'الطلبات' : 'Orders', icon: Package },
            { id: 'products', label: language === 'ar' ? 'المنتجات' : 'Products', icon: BookIcon },
            { id: 'packages', label: language === 'ar' ? 'البكجات' : 'Packages', icon: Layers },
            { id: 'luxury', label: language === 'ar' ? 'الكتب الفاخرة' : 'Luxury', icon: Crown },
            { id: 'tickets', label: language === 'ar' ? 'التذاكر' : 'Tickets', icon: LifeBuoy },
            { id: 'notifications', label: language === 'ar' ? 'الإشعارات' : 'Notifications', icon: Bell },
            { id: 'reviews', label: language === 'ar' ? 'التقييمات' : 'Reviews', icon: MessageSquare },
            { id: 'coupons', label: language === 'ar' ? 'الكوبونات' : 'Coupons', icon: Ticket },
            { id: 'offers', label: language === 'ar' ? 'العروض' : 'Offers', icon: Star },
            { id: 'admins', label: language === 'ar' ? 'الأدمن' : 'Admins', icon: ShieldCheck },
            { id: 'users', label: language === 'ar' ? 'المستخدمين' : 'Users', icon: User },
            { id: 'settings', label: language === 'ar' ? 'الإعدادات' : 'Settings', icon: Info },
            { id: 'code', label: language === 'ar' ? 'الأكواد البرمجية' : 'Code Snippets', icon: Code2 }
          ].map((mode) => (
            <button
              key={mode.id}
              onClick={() => setViewMode(mode.id as any)}
              className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} font-black uppercase tracking-tight transition-all flex items-center gap-1.5 shrink-0 ${
                viewMode === mode.id 
                  ? 'bg-emerald-500 text-slate-950 shadow-md' 
                  : 'bg-white/5 text-white/40'
              }`}
            >
              <mode.icon size={12} />
              {mode.label}
              {mode.id === 'admins' && unreadPromotionAlertsCount > 0 && (
                <span className="px-1 py-0.2 rounded bg-amber-500 text-slate-950 text-[9px] font-black tabular-nums">
                  {unreadPromotionAlertsCount}
                </span>
              )}
              {mode.id === 'tickets' && openTicketsCount > 0 && (
                <span className="px-1 py-0.2 rounded bg-emerald-500 text-slate-950 text-[9px] font-black tabular-nums">
                  {openTicketsCount}
                </span>
              )}
              {mode.id === 'notifications' && unreadStoreNotificationsCount > 0 && (
                <span className="px-1 py-0.2 rounded bg-red-500 text-white text-[9px] font-black tabular-nums">
                  {unreadStoreNotificationsCount}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className={`flex-1 overflow-y-auto ${sizeClass(RESPONSIVE_SIZES.adminPanel.containerMobile, RESPONSIVE_SIZES.adminPanel.containerDesktop)} rounded-none md:rounded-none no-scrollbar`}>
          {viewMode === 'tickets' ? (
            <AdminTicketsTab />
          ) : viewMode === 'notifications' ? (
            <AdminNotificationsPanel
              onNotificationClick={(notif) => {
                if (notif.type === "ticket") {
                  setViewMode("tickets");
                } else if (notif.type === "book_order") {
                  const targetOrder = orders.find((o) => o.id === notif.meta?.orderId);
                  setViewMode("orders");
                  setActiveTab(
                    targetOrder?.status === "pending_manual_review"
                      ? "pending_manual_review"
                      : "pending"
                  );
                }
              }}
            />
          ) : viewMode === 'code' ? (
            (() => {
              const currentValidation = validateCodeSnippet(snippetCode);
              const selectedSnippet = codeSnippets.find((s) => s.id === selectedSnippetId);

              return (
                <div className="space-y-4">
                  <div className={`bg-white/5 border border-white/10 ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)} flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3`}>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Code2 size={18} className="text-emerald-400" />
                        <h3 className="text-base md:text-lg font-black text-white">
                          {language === 'ar' ? 'الأكواد البرمجية للموقع' : 'Site Code Snippets'}
                        </h3>
                      </div>
                      <p className="text-xs text-white/45 leading-relaxed">
                        {language === 'ar'
                          ? 'عرض وتعديل الأكواد المستخدمة في الموقع يدوياً أو إضافة كود جديد، مع كشف الأخطاء البرمجية فوراً.'
                          : 'View and manually edit site code snippets or add new ones with instant syntax error detection.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCreateNewCodeSnippet}
                      className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-emerald-500 text-slate-950 font-black hover:bg-emerald-400 transition-all flex items-center gap-1.5 shrink-0 cursor-pointer`}
                    >
                      <Plus size={14} />
                      {language === 'ar' ? 'إضافة كود جديد' : 'Add New Code'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-4 space-y-2">
                      {codeSnippets.length === 0 ? (
                        <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/10 text-center text-xs text-white/40">
                          {language === 'ar' ? 'لا توجد أكواد مضافة بعد' : 'No snippets yet'}
                        </div>
                      ) : (
                        codeSnippets.map((item) => {
                          const isSelected = item.id === selectedSnippetId;
                          const isItemValid = isSelected ? currentValidation.valid : item.validation?.valid !== false;

                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => selectCodeSnippet(item)}
                              className={`w-full text-start p-3 rounded-xl border transition-all flex flex-col gap-1.5 cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-500/10 border-emerald-500/40'
                                  : 'bg-white/[0.02] border-white/10 hover:bg-white/[0.05]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-black text-white truncate">{item.title}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                                    isItemValid
                                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                                      : 'bg-red-500/15 text-red-400 border border-red-500/30'
                                  }`}
                                >
                                  {isItemValid ? (language === 'ar' ? 'سليم' : 'Valid') : (language === 'ar' ? 'خطأ' : 'Error')}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[10px] text-white/40">
                                <span className="truncate font-mono" dir="ltr">
                                  {item.filePath || (language === 'ar' ? 'كود مخصص' : 'Custom')}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                  {item.updatedAt ? new Date(item.updatedAt).toLocaleDateString() : ''}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="lg:col-span-8 bg-white/[0.02] border border-white/10 rounded-2xl p-3.5 sm:p-5 space-y-3.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex-1 min-w-0 space-y-1">
                          <label className="text-[10px] font-black text-white/30 uppercase tracking-widest block">
                            {language === 'ar' ? 'عنوان الكود' : 'Snippet Title'}
                          </label>
                          <input
                            type="text"
                            value={snippetTitle}
                            onChange={(e) => setSnippetTitle(e.target.value)}
                            placeholder={language === 'ar' ? 'اسم الكود البرمجي...' : 'Code snippet title...'}
                            className="w-full bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs sm:text-sm font-bold text-white focus:border-emerald-500/50 outline-none"
                          />
                        </div>
                        {selectedSnippet?.filePath && (
                          <div className="sm:self-end px-2.5 py-2 rounded-xl bg-white/5 border border-white/10 text-[10px] font-mono text-white/50 truncate" dir="ltr">
                            {selectedSnippet.filePath}
                          </div>
                        )}
                      </div>

                      {selectedSnippet?.description && (
                        <p className="text-[11px] text-white/50 leading-relaxed">
                          {selectedSnippet.description}
                        </p>
                      )}

                      {!currentValidation.valid ? (
                        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 flex items-start gap-2.5 text-red-300">
                          <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs font-black text-red-400">
                              {language === 'ar' ? 'خطأ برمجي مكتشف في الكود:' : 'Syntax error detected:'}
                            </p>
                            <p className="text-xs font-mono text-red-200 break-words" dir="ltr">
                              {currentValidation.error}
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2 text-emerald-300 text-xs font-bold">
                          <Check size={14} className="text-emerald-400 shrink-0" />
                          <span>
                            {language === 'ar'
                              ? 'الكود سليم ولا توجد أخطاء برمجية'
                              : 'Code is valid with no syntax errors'}
                          </span>
                        </div>
                      )}

                      <textarea
                        dir="ltr"
                        spellCheck={false}
                        rows={15}
                        value={snippetCode}
                        onChange={(e) => setSnippetCode(e.target.value)}
                        placeholder={language === 'ar' ? 'اكتب أو عدّل الكود البرمجي هنا...' : 'Write or edit code here...'}
                        className={`w-full bg-slate-950 rounded-xl p-3 sm:p-4 text-xs font-mono text-emerald-100 leading-relaxed outline-none resize-y min-h-[260px] border transition-colors ${
                          currentValidation.valid
                            ? 'border-white/10 focus:border-emerald-500/50'
                            : 'border-red-500/50 focus:border-red-400'
                        }`}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSaveCurrentSnippet}
                            className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-emerald-500 text-slate-950 font-black hover:bg-emerald-400 transition-all flex items-center gap-1.5 cursor-pointer`}
                          >
                            <Save size={13} />
                            {language === 'ar' ? 'حفظ التغييرات' : 'Save Changes'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const check = validateCodeSnippet(snippetCode);
                              if (check.valid) {
                                showToast(
                                  language === 'ar'
                                    ? 'الكود سليم ولا توجد أخطاء برمجية'
                                    : 'Code is valid with no syntax errors',
                                  'success'
                                );
                              } else {
                                showToast(
                                  language === 'ar' ? `خطأ في الكود: ${check.error}` : `Code error: ${check.error}`,
                                  'error'
                                );
                              }
                            }}
                            className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-white/5 border border-white/10 text-white/80 font-bold hover:bg-white/10 transition-all flex items-center gap-1.5 cursor-pointer`}
                          >
                            <ShieldCheck size={13} className="text-emerald-400" />
                            {language === 'ar' ? 'فحص الكود' : 'Validate Code'}
                          </button>
                          <button
                            type="button"
                            onClick={handleReloadLatestSiteCode}
                            className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-amber-500/10 border border-amber-500/25 text-amber-300 font-bold hover:bg-amber-500/20 transition-all flex items-center gap-1.5 cursor-pointer`}
                          >
                            <RotateCcw size={13} />
                            {language === 'ar' ? 'إعادة تحميل أحدث كود من الموقع' : 'Reload Latest Site Code'}
                          </button>
                        </div>

                        {selectedSnippet && !selectedSnippet.isBuiltIn && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomSnippet(selectedSnippet.id)}
                            className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-red-500/10 border border-red-500/25 text-red-400 font-bold hover:bg-red-500 hover:text-white transition-all flex items-center gap-1.5 cursor-pointer`}
                          >
                            <Trash2 size={13} />
                            {language === 'ar' ? 'حذف الكود' : 'Delete Snippet'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : !user ? (
            <div className="flex flex-col items-center justify-center h-full text-center gap-4 p-8">
              <div className="w-16 h-16 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <ShieldCheck size={32} />
              </div>
              <h3 className="text-xl font-black text-white">
                {language === 'ar' ? 'تم تفعيل صلاحية الأدمن' : 'Admin Access Activated'}
              </h3>
              <p className="text-sm text-white/50 max-w-md leading-relaxed">
                {language === 'ar'
                  ? 'يرجى تسجيل الدخول بحسابك من زر "دخول" في الأعلى لمزامنة وعرض بيانات لوحة التحكم من قاعدة البيانات، أو تصفح تبويب "الأكواد البرمجية" مباشرة.'
                  : 'Please sign in via the Login button above to sync and manage dashboard data, or open the Code Snippets tab directly.'}
              </p>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black hover:bg-emerald-400 transition-all flex items-center gap-2 cursor-pointer"
              >
                <Code2 size={14} />
                {language === 'ar' ? 'فتح الأكواد البرمجية' : 'Open Code Snippets'}
              </button>
            </div>
          ) : loading ? (
             <div className="flex items-center justify-center h-full">
               <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 2 }} className="w-12 h-12 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full" />
             </div>
          ) : viewMode === 'orders' ? (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                   <h3 className="text-2xl font-black text-white">{language === 'ar' ? 'إدارة الطلبات' : 'Order Management'}</h3>
                   <p className="text-sm text-white/40">{language === 'ar' ? 'مراجعة وتعديل حالة طلبات المستخدمين.' : 'Review and update user order status.'}</p>
                </div>
                
                <div className="flex flex-wrap bg-white/5 p-1 rounded-2xl border border-white/10 gap-1">
                  <button 
                    onClick={() => setActiveTab('pending')}
                    className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer ${activeTab === 'pending' ? 'bg-emerald-500 text-slate-950 shadow-lg' : 'text-white/40 hover:text-white'}`}
                  >
                    {language === 'ar' ? 'قيد الانتظار' : 'Pending'}
                    {orders.filter(o => o.status === 'pending').length > 0 && (
                      <span className="ms-1.5 bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded-md text-[8px]">
                        {orders.filter(o => o.status === 'pending').length}
                      </span>
                    )}
                  </button>
                  <button 
                    onClick={() => setActiveTab('pending_manual_review')}
                    className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer ${activeTab === 'pending_manual_review' ? 'bg-amber-500 text-slate-950 shadow-lg' : 'text-white/40 hover:text-white'}`}
                  >
                    {language === 'ar' ? 'قيد المراجعة اليدوية' : 'Manual Review'}
                    {orders.filter(o => o.status === 'pending_manual_review').length > 0 && (
                      <span className={`ms-1.5 px-1.5 py-0.5 rounded-md text-[8px] ${activeTab === 'pending_manual_review' ? 'bg-slate-950/20 text-slate-950' : 'bg-amber-500/20 text-amber-400'}`}>
                        {orders.filter(o => o.status === 'pending_manual_review').length}
                      </span>
                    )}
                  </button>
                  <button 
                    onClick={() => setActiveTab('approved')}
                    className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer ${activeTab === 'approved' ? 'bg-indigo-500 text-white shadow-lg' : 'text-white/40 hover:text-white'}`}
                  >
                    {language === 'ar' ? 'تم الموافقة' : 'Approved'}
                  </button>
                  <button 
                    onClick={() => setActiveTab('rejected')}
                    className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer ${activeTab === 'rejected' ? 'bg-red-500 text-white shadow-lg' : 'text-white/40 hover:text-white'}`}
                  >
                    {language === 'ar' ? 'الطلبات المرفوضة' : 'Rejected'}
                    {orders.filter(o => o.status === 'rejected').length > 0 && (
                      <span className={`ms-1.5 px-1.5 py-0.5 rounded-md text-[8px] ${activeTab === 'rejected' ? 'bg-white/20 text-white' : 'bg-red-500/20 text-red-400'}`}>
                        {orders.filter(o => o.status === 'rejected').length}
                      </span>
                    )}
                  </button>
                  <button 
                    onClick={() => setActiveTab('ai_rejected')}
                    className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all cursor-pointer ${activeTab === 'ai_rejected' ? 'bg-amber-500 text-slate-950 shadow-lg' : 'text-white/40 hover:text-white'}`}
                  >
                    {language === 'ar' ? 'المرفوضة بالذكاء الاصطناعي' : 'AI Rejected'}
                    {orders.filter(o => o.status === 'ai_rejected').length > 0 && (
                      <span className={`ms-1.5 px-1.5 py-0.5 rounded-md text-[8px] ${activeTab === 'ai_rejected' ? 'bg-slate-950/20 text-slate-950' : 'bg-amber-500/20 text-amber-400'}`}>
                        {orders.filter(o => o.status === 'ai_rejected').length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              <div className="grid gap-6">
                {filteredOrders.length === 0 ? (
                  <div className="py-20 flex flex-col items-center justify-center text-white/10 space-y-4">
                    <Package size={64} className="opacity-10" />
                    <p className="text-xl font-black">{language === 'ar' ? 'لا توجد طلبات في هذا القسم' : 'No orders in this section'}</p>
                  </div>
                ) : (
                  filteredOrders.map((order) => (
                    <div key={order.id} className={`bg-white/[0.02] border border-white/10 ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)} hover:bg-white/[0.04] transition-all`}>
                      <div className="flex flex-col lg:flex-row gap-4 md:gap-6">
                        {/* Order Header Info */}
                        <div className="flex-1 space-y-6">
                          <div className="flex justify-between items-start">
                            <div className="flex items-center gap-4">
                              <div className="w-12 h-12 bg-white/5 rounded-2xl flex items-center justify-center text-emerald-400 border border-white/5">
                                <User size={24} />
                              </div>
                              <div>
                                <h4 className="text-lg font-black text-white">{order.customerName}</h4>
                                <div className="flex items-center gap-2 text-white/40 text-[10px] mt-0.5">
                                  <Mail size={12} />
                                  {isPermanentAdminEmail(order.customerEmail || (order as any).email)
                                    ? getDisplayIdentityForAdmin({ email: order.customerEmail || (order as any).email }, language)
                                    : (order.customerEmail || (order as any).email)}
                                </div>
                              </div>
                            </div>
                            <div className="text-end">
                              <div className="text-[10px] font-black text-emerald-400 uppercase tracking-widest">{order.status}</div>
                              <div className="text-[10px] text-white/20 mt-1">#{(order.id || '').slice(-6).toUpperCase()}</div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-6">
                            <div className="space-y-1">
                              <p className="text-[8px] text-white/20 uppercase font-black tracking-widest">{language === 'ar' ? 'القيمة الإجمالية' : 'Total Amount'}</p>
                              <p className="text-sm font-black text-white">{order.total} {order.currency}</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[8px] text-white/20 uppercase font-black tracking-widest">{language === 'ar' ? 'طريقة الدفع' : 'Payment Method'}</p>
                              <p className="text-sm font-bold text-white/60 uppercase">{order.paymentMethod}</p>
                            </div>
                            <div className="space-y-1">
                              <p className="text-[8px] text-white/20 uppercase font-black tracking-widest">{language === 'ar' ? 'رقم الواتساب' : 'WhatsApp'}</p>
                              <p className="text-sm font-bold text-white/60">{order.phone || 'N/A'}</p>
                            </div>
                          </div>

                          <div className="space-y-3">
                            <p className="text-[10px] text-white/20 font-black uppercase tracking-widest flex items-center gap-2">
                              {language === 'ar' ? 'الكتب المطلوبة' : 'Ordered Books'}
                              <span className="h-px flex-1 bg-white/5"></span>
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {order.bookIds.map(id => {
                                const book = books.find(b => b.id === id);
                                return (
                                  <div key={id} className="px-3 py-1.5 bg-white/5 rounded-xl border border-white/5 flex items-center gap-2">
                                    <BookIcon size={12} className="text-emerald-400" />
                                    <span className="text-[10px] font-bold text-white/80">{book?.title || id}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {(order.manualReviewReason || order.rejectionReason || order.aiNote || order.receiptImage) && (
                            <div className="p-3.5 rounded-2xl bg-black/30 border border-white/10 space-y-2.5">
                              {(order.manualReviewReason || order.rejectionReason || order.aiNote) && (
                                <p className={`text-xs leading-relaxed font-semibold ${order.status === 'rejected' || order.status === 'ai_rejected' ? 'text-red-300' : 'text-amber-300'}`}>
                                  <span className="text-white/50 font-bold">
                                    {order.status === 'pending_manual_review'
                                      ? 'سبب تعذر الفحص الآلي: '
                                      : order.status === 'rejected' || order.status === 'ai_rejected'
                                        ? 'سبب الرفض: '
                                        : 'ملاحظة الفحص الآلي: '}
                                  </span>
                                  {order.manualReviewReason || order.rejectionReason || order.aiNote}
                                </p>
                              )}
                              {order.receiptImage && (
                                <div className="space-y-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedReceiptOrderId((prev) =>
                                        prev === order.id ? null : order.id
                                      )
                                    }
                                    className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
                                  >
                                    {expandedReceiptOrderId === order.id
                                      ? language === 'ar'
                                        ? 'إخفاء صورة الإيصال'
                                        : 'Hide Receipt Image'
                                      : language === 'ar'
                                        ? 'عرض صورة الإيصال المرفوعة'
                                        : 'View Uploaded Receipt'}
                                  </button>
                                  {expandedReceiptOrderId === order.id && (
                                    <img
                                      src={order.receiptImage}
                                      alt={language === 'ar' ? 'إيصال الحوالة' : 'Transfer Receipt'}
                                      className="max-h-72 rounded-xl border border-white/10 object-contain bg-black/50"
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Actions Partition */}
                        {(() => {
                          const actions = getOrderActions(order.status);
                          const isConfirmingDelete = orderToDelete === order.id;

                          return (
                            <div className="lg:w-52 flex flex-col gap-2.5 shrink-0">
                              {order.status !== 'pending' && (
                                <div className={`px-3 py-2.5 rounded-2xl border flex items-center justify-center gap-2 ${
                                  order.status === 'approved'
                                    ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-400'
                                    : order.status === 'pending_manual_review' || order.status === 'ai_rejected'
                                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                                      : 'bg-red-500/5 border-red-500/20 text-red-400'
                                }`}>
                                  {order.status === 'approved' ? <ShieldCheck size={16} /> : order.status === 'pending_manual_review' ? <Clock size={16} /> : <X size={16} />}
                                  <span className="text-[10px] font-black uppercase tracking-widest text-center">
                                    {order.status === 'approved'
                                      ? language === 'ar' ? 'تمت الموافقة' : 'Approved'
                                      : order.status === 'pending_manual_review'
                                        ? 'قيد المراجعة اليدوية'
                                        : order.status === 'ai_rejected'
                                          ? language === 'ar' ? 'مرفوض آلياً' : 'AI Rejected'
                                          : language === 'ar' ? 'مرفوض' : 'Rejected'}
                                  </span>
                                </div>
                              )}

                              {actions.showApprove && (
                                <button 
                                  onClick={() => updateStatus(order.id, 'approved')}
                                  disabled={processingId === order.id}
                                  className="w-full bg-emerald-500 text-slate-950 py-2.5 rounded-2xl text-[10px] font-black uppercase flex items-center justify-center gap-2 hover:bg-white transition-all shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                                >
                                  {processingId === order.id ? <motion.div animate={{ rotate: 360 }} className="w-3 h-3 border-2 border-slate-950/20 border-t-slate-950 rounded-full" /> : <Check size={14} />}
                                  {language === 'ar' ? 'موافقة على الطلب' : 'Approve Order'}
                                </button>
                              )}

                              {actions.showReject && (
                                <button 
                                  onClick={() => updateStatus(order.id, 'rejected')}
                                  disabled={processingId === order.id || order.status === 'rejected'}
                                  className="w-full bg-white/5 text-red-400 border border-red-500/20 py-2.5 rounded-2xl text-[10px] font-black uppercase flex items-center justify-center gap-2 hover:bg-red-500 hover:text-white transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  {processingId === order.id ? <motion.div animate={{ rotate: 360 }} className="w-3 h-3 border-2 border-red-500/20 border-t-red-500 rounded-full" /> : <X size={14} />}
                                  {language === 'ar' ? 'رفض الطلب' : 'Reject Order'}
                                </button>
                              )}

                              {actions.showDelete && (
                                isConfirmingDelete ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => deleteOrderAction(order.id)}
                                      disabled={processingId === order.id}
                                      className="flex-1 bg-red-500 text-white py-2.5 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 hover:bg-red-400 transition-all cursor-pointer disabled:opacity-50"
                                    >
                                      <Trash2 size={12} />
                                      {language === 'ar' ? 'تأكيد الحذف؟' : 'Confirm?'}
                                    </button>
                                    <button
                                      onClick={() => setOrderToDelete(null)}
                                      disabled={processingId === order.id}
                                      className="px-3 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 text-[10px] font-bold cursor-pointer"
                                    >
                                      {language === 'ar' ? 'إلغاء' : 'Cancel'}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => setOrderToDelete(order.id)}
                                    disabled={processingId === order.id}
                                    className="w-full bg-white/[0.03] text-white/50 border border-white/10 py-2.5 rounded-2xl text-[10px] font-black uppercase flex items-center justify-center gap-2 hover:bg-red-500/15 hover:text-red-400 hover:border-red-500/30 transition-all cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 size={14} />
                                    {language === 'ar' ? 'حذف الطلب' : 'Delete Order'}
                                  </button>
                                )
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : viewMode === 'products' ? (
            <div className="space-y-6">
              <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white/5 p-6 rounded-[2rem] border border-white/10">
                 <div>
                    <h3 className="text-xl font-black text-white">{language === 'ar' ? 'إدارة المنتجات' : 'Product Management'}</h3>
                    <p className="text-sm text-white/40">{language === 'ar' ? 'تعديل أسعار الكتب، الوصف، وروابط التحميل.' : 'Edit book prices, descriptions, and download links.'}</p>
                 </div>
                 <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
                    <button
                      type="button"
                      onClick={() => setIsAddingBook((prev) => !prev)}
                      className="px-4 py-2 bg-emerald-500 text-slate-950 rounded-xl text-[11px] font-black hover:bg-emerald-400 transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/15"
                    >
                      {isAddingBook ? <X size={14} /> : <Plus size={14} />}
                      {language === 'ar' ? (isAddingBook ? 'إغلاق النموذج' : 'إضافة كتاب جديد') : (isAddingBook ? 'Close Form' : 'Add New Book')}
                    </button>
                    {confirmCleanProducts ? (
                      <div className="flex flex-wrap items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-1.5">
                        <span className="text-[11px] font-bold text-amber-300">
                          {language === 'ar' ? 'إزالة العروض وتعريب الفئات؟' : 'Strip offers & localize to Arabic?'}
                        </span>
                        <button
                          onClick={handleCleanAllProducts}
                          disabled={cleaningProducts}
                          className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-black hover:bg-amber-400 transition-all cursor-pointer disabled:opacity-50"
                        >
                          {cleaningProducts
                            ? language === 'ar' ? 'جاري التنظيف...' : 'Cleaning...'
                            : language === 'ar' ? 'تأكيد' : 'Confirm'}
                        </button>
                        <button
                          onClick={() => setConfirmCleanProducts(false)}
                          disabled={cleaningProducts}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-white/70 text-[11px] font-bold hover:bg-white/20 cursor-pointer"
                        >
                          {language === 'ar' ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmCleanProducts(true)}
                        className="px-4 py-2 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-xl text-[11px] font-black hover:bg-amber-500 hover:text-slate-950 transition-all flex items-center gap-2 cursor-pointer"
                      >
                        <Sparkles size={14} />
                        {language === 'ar' ? 'تنظيف المنتجات وتعريب الفئات' : 'Clean & Localize Products'}
                      </button>
                    )}
                    <div className="relative w-full sm:w-64">
                       <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                       <input 
                         type="text"
                         placeholder={language === 'ar' ? 'بحث...' : 'Search...'}
                         value={productSearch}
                         onChange={(e) => setProductSearch(e.target.value)}
                         className="w-full bg-slate-950 border border-white/10 rounded-xl py-2 pr-10 pl-4 text-xs text-white focus:border-emerald-500/50 outline-none"
                       />
                    </div>
                 </div>
              </div>

              {isAddingBook && (
                <form onSubmit={handleCreateBook} className="bg-white/5 border border-emerald-500/30 rounded-[2rem] p-6 space-y-5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-lg font-black text-white">
                        {language === 'ar' ? 'إضافة كتاب جديد إلى المتجر' : 'Add New Book to Store'}
                      </h4>
                      <p className="text-xs text-white/40">
                        {language === 'ar' ? 'أدخل بيانات الكتاب ليتم نشره مباشرة في قائمة المنتجات.' : 'Enter book details to publish directly to the product list.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAddingBook(false)}
                      className="p-2 rounded-xl bg-white/5 text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                      aria-label={language === 'ar' ? 'إغلاق' : 'Close'}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-black/20 p-5 rounded-2xl border border-white/5">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                        {language === 'ar' ? 'العنوان *' : 'Title *'}
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={newBookForm.title}
                        onChange={(e) => setNewBookForm((prev) => ({ ...prev, title: e.target.value }))}
                        placeholder={language === 'ar' ? 'مثال: احتراف React من الصفر' : 'Book title...'}
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                        {language === 'ar' ? 'القسم / الفئة *' : 'Category *'}
                      </label>
                      <select
                        value={newBookForm.category}
                        onChange={(e) => setNewBookForm((prev) => ({ ...prev, category: e.target.value }))}
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                      >
                        {Array.from(new Set(Object.values(CATEGORY_AR_MAP))).map((arCat) => (
                          <option key={arCat} value={arCat}>
                            {translateCategory(arCat, language)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                        {language === 'ar' ? 'السعر (SAR) *' : 'Price (SAR) *'}
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        step="0.01"
                        value={newBookForm.price}
                        onChange={(e) => setNewBookForm((prev) => ({ ...prev, price: e.target.value }))}
                        placeholder="49"
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                        {language === 'ar' ? 'صورة الغلاف (رابط الصورة أو رفع من الجهاز) *' : 'Cover Image (URL or Upload) *'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          required
                          value={newBookForm.coverImage}
                          onChange={(e) => setNewBookForm((prev) => ({ ...prev, coverImage: e.target.value }))}
                          placeholder="https://..."
                          className="flex-1 min-w-0 bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                        />
                        <label className="cursor-pointer bg-slate-700 hover:bg-slate-600 text-white px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 transition">
                          <span>{language === 'ar' ? 'رفع صورة' : 'Upload'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleNewBookImageUpload}
                            className="hidden"
                          />
                        </label>
                        {newBookForm.coverImage.trim() && (
                          <img
                            key={newBookForm.coverImage.trim()}
                            src={newBookForm.coverImage.trim()}
                            alt=""
                            className="w-9 h-11 object-cover rounded-lg border border-white/10 shrink-0 bg-slate-900"
                            onError={(e) => {
                              e.currentTarget.classList.add("hidden");
                            }}
                          />
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                        {language === 'ar' ? 'رابط التحميل (قوقل درايف / دروب بوكس)' : 'Download URL (Drive / Dropbox)'}
                      </label>
                      <input
                        type="text"
                        maxLength={1000}
                        value={newBookForm.fileUrl}
                        onChange={(e) => setNewBookForm((prev) => ({ ...prev, fileUrl: e.target.value }))}
                        placeholder="https://..."
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                        {language === 'ar' ? 'المؤلف' : 'Author'}
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        value={newBookForm.author}
                        onChange={(e) => setNewBookForm((prev) => ({ ...prev, author: e.target.value }))}
                        placeholder="مهدي صالح البلادي"
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                      />
                    </div>

                    <div className="space-y-2 sm:col-span-2 lg:col-span-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                          {language === 'ar' ? 'الوصف *' : 'Description *'}
                        </label>
                        <span className={`text-[10px] font-bold tabular-nums ${newBookForm.description.length > 1900 ? 'text-amber-400' : 'text-white/30'}`}>
                          {newBookForm.description.length} / 2000
                        </span>
                      </div>
                      <textarea
                        required
                        rows={4}
                        maxLength={2000}
                        value={newBookForm.description}
                        onChange={(e) => setNewBookForm((prev) => ({ ...prev, description: e.target.value }))}
                        placeholder={language === 'ar' ? 'اكتب وصفاً واضحاً لمحتوى الكتاب...' : 'Write a clear description of the book...'}
                        className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2.5 text-xs text-white leading-relaxed outline-none focus:border-emerald-500/50 resize-y min-h-[96px]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 sm:col-span-2 lg:col-span-3 pt-1">
                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={newBookForm.openInBrowser}
                            onChange={(e) => setNewBookForm((prev) => ({ ...prev, openInBrowser: e.target.checked }))}
                            className="accent-emerald-500"
                          />
                          <span className="text-[10px] font-bold text-white/50 group-hover:text-white transition-colors uppercase">
                            {language === 'ar' ? 'فتح في المتصفح' : 'Open in Browser'}
                          </span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={newBookForm.unlimitedAccess}
                            onChange={(e) => setNewBookForm((prev) => ({ ...prev, unlimitedAccess: e.target.checked }))}
                            className="accent-indigo-500"
                          />
                          <span className="text-[10px] font-bold text-white/50 group-hover:text-white transition-colors uppercase">
                            {language === 'ar' ? 'تحميل غير محدود' : 'Unlimited Access'}
                          </span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={savingNewBook}
                          className="px-5 py-2.5 bg-emerald-500 text-slate-950 rounded-xl text-xs font-black hover:bg-emerald-400 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          {savingNewBook ? (
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{ repeat: Infinity, duration: 1 }}
                              className="w-3.5 h-3.5 border-2 border-slate-950/20 border-t-slate-950 rounded-full"
                            />
                          ) : (
                            <Save size={14} />
                          )}
                          {savingNewBook
                            ? language === 'ar' ? 'جاري الحفظ...' : 'Saving...'
                            : language === 'ar' ? 'حفظ الكتاب' : 'Save Book'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAddingBook(false)}
                          disabled={savingNewBook}
                          className="px-4 py-2.5 bg-white/5 text-white/60 rounded-xl text-xs font-black hover:bg-white/10 transition-all cursor-pointer"
                        >
                          {language === 'ar' ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    </div>
                  </div>
                </form>
              )}

              <div className="grid gap-3 md:gap-4">
                {filteredBooksForAdmin.map((book) => (
                  <div key={book.id} className={`bg-white/5 border border-white/10 ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)} hover:bg-white/10 transition-all`}>
                    <div className="flex flex-col md:flex-row gap-3 md:gap-4">
                      <img
                        src={editingBookId === book.id ? (editCoverImage || book.coverImage) : book.coverImage}
                        className="w-20 h-28 object-cover rounded-xl shadow-lg shrink-0 bg-slate-900"
                        alt=""
                      />
                      <div className="flex-grow space-y-4">
                        <div className="flex justify-between items-start">
                          <div>
                            <h4 className="font-black text-white">{book.title}</h4>
                            <p className="text-[10px] text-white/40 uppercase tracking-widest font-bold">Ref: {book.id}</p>
                          </div>
                          {editingBookId !== book.id && (
                            <button 
                              onClick={() => {
                                setEditingBookId(book.id);
                                setBookToDelete(null);
                                setEditUrl(book.fileUrl || "");
                                setEditCoverImage(book.coverImage || "");
                                setEditPrice(book.price);
                                setEditCategory(translateCategoryToArabic(book.category));
                                setEditOpenInBrowser(book.openInBrowser || false);
                                setEditUnlimitedAccess(book.unlimitedAccess || false);
                                setEditDescription(book.description || "");
                              }}
                              className="px-4 py-2 bg-emerald-500 text-slate-950 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-white transition-all shadow-lg shadow-emerald-500/10"
                            >
                              {language === 'ar' ? 'تعديل البيانات' : 'Edit Details'}
                            </button>
                          )}
                        </div>

                        {editingBookId === book.id ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-black/20 p-6 rounded-2xl border border-white/5">
                             <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'رابط الملف (قوقل درايف/دروب بوكس)' : 'File URL (Drive/Dropbox)'}</label>
                               <input 
                                 type="text"
                                 value={editUrl}
                                 onChange={(e) => setEditUrl(e.target.value)}
                                 className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                                 placeholder="https://..."
                               />
                             </div>
                             <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'السعر الحالي (SAR)' : 'Current Price (SAR)'}</label>
                               <input 
                                 type="number"
                                 value={editPrice}
                                 onChange={(e) => setEditPrice(Number(e.target.value))}
                                 className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                               />
                             </div>
                             <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'التصنيف' : 'Category'}</label>
                               <select 
                                 value={editCategory}
                                 onChange={(e) => setEditCategory(e.target.value)}
                                 className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-emerald-500/50"
                               >
                                 {Array.from(new Set(Object.values(CATEGORY_AR_MAP))).map((arCat) => (
                                   <option key={arCat} value={arCat}>
                                     {translateCategory(arCat, language)}
                                   </option>
                                 ))}
                               </select>
                             </div>
                             <div className="space-y-2 sm:col-span-2 lg:col-span-3">
                               <label className="text-[10px] font-black text-white/40 uppercase tracking-widest">
                                 {language === 'ar' ? 'صورة الغلاف (رابط الصورة أو رفع من الجهاز)' : 'Cover Image (URL or Upload)'}
                               </label>
                               <div className="flex items-center gap-2">
                                 <input
                                   type="text"
                                   dir="ltr"
                                   placeholder="https://..."
                                   value={editCoverImage}
                                   onChange={(e) => setEditCoverImage(e.target.value)}
                                   className="flex-1 min-w-0 bg-slate-950 border border-white/10 rounded-xl px-4 py-2.5 text-white text-xs focus:outline-none focus:border-emerald-500"
                                 />
                                 <label className="cursor-pointer bg-slate-700 hover:bg-slate-600 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center shrink-0 transition">
                                   <span>{language === 'ar' ? 'رفع صورة' : 'Upload'}</span>
                                   <input
                                     type="file"
                                     accept="image/*"
                                     onChange={handleEditBookImageUpload}
                                     className="hidden"
                                   />
                                 </label>
                               </div>
                             </div>
                             <div className="space-y-2 sm:col-span-2 lg:col-span-3">
                               <div className="flex items-center justify-between gap-2">
                                 <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'وصف الكتاب' : 'Book Description'}</label>
                                 <span className={`text-[10px] font-bold tabular-nums ${editDescription.length > 1900 ? 'text-amber-400' : 'text-white/30'}`}>
                                   {editDescription.length} / 2000
                                 </span>
                               </div>
                               <textarea 
                                 rows={4}
                                 maxLength={2000}
                                 value={editDescription}
                                 onChange={(e) => setEditDescription(e.target.value)}
                                 placeholder={language === 'ar' ? 'اكتب وصفاً واضحاً لمحتوى الكتاب...' : 'Write a clear description of the book...'}
                                 className="w-full bg-slate-950 border border-white/10 rounded-lg px-3 py-2.5 text-xs text-white leading-relaxed outline-none focus:border-emerald-500/50 resize-y min-h-[96px]"
                               />
                             </div>
                             <div className="flex flex-col justify-end gap-3 sm:col-span-2 lg:col-span-3">
                               <div className="flex flex-wrap gap-4">
                                 <label className="flex items-center gap-2 cursor-pointer group">
                                   <input 
                                     type="checkbox" 
                                     checked={editOpenInBrowser}
                                     onChange={(e) => setEditOpenInBrowser(e.target.checked)}
                                     className="accent-emerald-500"
                                   />
                                   <span className="text-[10px] font-bold text-white/40 group-hover:text-white transition-colors uppercase">{language === 'ar' ? 'فتح في المتصفح' : 'Open in Browser'}</span>
                                 </label>
                                 <label className="flex items-center gap-2 cursor-pointer group">
                                   <input 
                                     type="checkbox" 
                                     checked={editUnlimitedAccess}
                                     onChange={(e) => setEditUnlimitedAccess(e.target.checked)}
                                     className="accent-indigo-500"
                                   />
                                   <span className="text-[10px] font-bold text-white/40 group-hover:text-white transition-colors uppercase">{language === 'ar' ? 'تحميل غير محدود' : 'Unlimited Access'}</span>
                                 </label>
                               </div>
                               <div className="flex flex-wrap items-center gap-2.5 pt-2">
                                 <button 
                                   type="button"
                                   onClick={() => updateBookData(book.id)}
                                   disabled={processingId === book.id}
                                   className="flex-1 min-w-[120px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 py-2.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                 >
                                   {processingId === book.id ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="w-3.5 h-3.5 border-2 border-slate-950/20 border-t-slate-950 rounded-full" /> : <Save size={14} />}
                                   <span>{language === 'ar' ? 'حفظ' : 'Save'}</span>
                                 </button>
                                 <button 
                                   type="button"
                                   onClick={() => {
                                     setEditingBookId(null);
                                     setBookToDelete(null);
                                   }}
                                   disabled={processingId === book.id}
                                   className="bg-slate-700 hover:bg-slate-600 text-white py-2.5 px-5 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                                 >
                                   {language === 'ar' ? 'إلغاء' : 'Cancel'}
                                 </button>
                                 {bookToDelete === book.id ? (
                                   <div className="flex items-center gap-2">
                                     <button
                                       type="button"
                                       onClick={() => handleDeleteBook(book.id)}
                                       disabled={processingId === book.id}
                                       className="bg-red-600 hover:bg-red-500 text-white py-2.5 px-4 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                                     >
                                       <Trash2 size={14} />
                                       <span>{language === 'ar' ? 'تأكيد الحذف؟' : 'Confirm Delete?'}</span>
                                     </button>
                                     <button
                                       type="button"
                                       onClick={() => setBookToDelete(null)}
                                       disabled={processingId === book.id}
                                       className="bg-white/5 hover:bg-white/10 text-white/70 py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer"
                                     >
                                       {language === 'ar' ? 'تراجع' : 'Back'}
                                     </button>
                                   </div>
                                 ) : (
                                   <button
                                     type="button"
                                     onClick={() => setBookToDelete(book.id)}
                                     disabled={processingId === book.id}
                                     className="bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-600/40 py-2.5 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                                   >
                                     <Trash2 size={14} />
                                     <span>{language === 'ar' ? 'حذف' : 'Delete'}</span>
                                   </button>
                                 )}
                               </div>
                             </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="flex flex-wrap gap-4 text-[10px]">
                              <div className="px-3 py-1 bg-white/5 rounded-lg border border-white/5">
                                <span className="text-white/20 uppercase font-bold mr-2">{language === 'ar' ? 'السعر:' : 'Price:'}</span>
                                <span className="text-emerald-400 font-black">{book.price} SAR</span>
                              </div>
                              <div className="px-3 py-1 bg-white/5 rounded-lg border border-white/5">
                                <span className="text-white/20 uppercase font-bold mr-2">{language === 'ar' ? 'الرابط:' : 'Link:'}</span>
                                <span className="text-white/60 truncate max-w-[150px] inline-block align-bottom">{book.fileUrl ? (language === 'ar' ? 'متوفر' : 'Available') : (language === 'ar' ? 'غير متوفر' : 'Not set')}</span>
                              </div>
                              <div className="px-3 py-1 bg-white/5 rounded-lg border border-white/5">
                                <span className="text-white/20 uppercase font-bold mr-2">{language === 'ar' ? 'التصنيف:' : 'Category:'}</span>
                                <span className="text-indigo-400 font-black">{translateCategory(book.category, language)}</span>
                              </div>
                            </div>
                            <p className="text-xs text-white/50 line-clamp-2 leading-relaxed">
                              {book.description || (language === 'ar' ? 'لا يوجد وصف مضاف لهذا الكتاب بعد.' : 'No description added yet.')}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : viewMode === 'packages' ? (
            <AdminPackagesTab
              books={books}
              packages={packages}
              setPackages={setPackages}
              language={language}
              showToast={showToast}
            />
          ) : viewMode === 'luxury' ? (
            <div className="space-y-6">
              <div className="p-6 rounded-[2rem] bg-white/5 border border-amber-500/20 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Crown size={20} className="text-amber-400" />
                    <h3 className="text-xl font-black text-white">
                      {language === 'ar' ? 'إدارة الكتب الفاخرة والأقسام' : 'Luxury Books & Categories'}
                    </h3>
                  </div>
                  <p className="text-sm text-white/40 mt-1">
                    {language === 'ar'
                      ? 'فعّل خيار "كتاب فاخر" ليظهر الكتاب في شريط الكتب الفاخرة أعلى بداية الموقع، أو حدد قسمه.'
                      : 'Toggle "Luxury" to feature a book in the top carousel, or update its category.'}
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-black shrink-0">
                  {language === 'ar'
                    ? `الكتب الفاخرة: ${books.filter(b => Boolean(b.isLuxury)).length}`
                    : `Featured: ${books.filter(b => Boolean(b.isLuxury)).length}`}
                </span>
              </div>

              <div className="space-y-3">
                {books.map((book) => {
                  const isLuxury = Boolean(book.isLuxury);
                  const categoryOptions = Array.from(new Set(Object.values(CATEGORY_AR_MAP)));
                  const currentCategoryAr = translateCategoryToArabic(book.category);

                  return (
                    <div
                      key={book.id}
                      className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
                        isLuxury
                          ? 'bg-amber-500/[0.04] border-amber-500/30'
                          : 'bg-white/[0.02] border-white/10 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <img
                          src={book.coverImage}
                          alt={book.title}
                          className="w-12 h-16 object-cover rounded-xl border border-white/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <h4 className="font-bold text-white text-base truncate">{book.title}</h4>
                          <span className="text-xs text-emerald-400 font-black font-mono">
                            {book.price} SAR
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <select
                          value={categoryOptions.includes(currentCategoryAr) ? currentCategoryAr : categoryOptions[0]}
                          onChange={(e) => changeBookCategory(book.id, e.target.value)}
                          disabled={processingId === book.id}
                          className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white text-xs sm:text-sm outline-none focus:border-emerald-500/50"
                        >
                          {categoryOptions.map((arCat) => (
                            <option key={arCat} value={arCat}>
                              {translateCategory(arCat, language)}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => toggleLuxury(book)}
                          disabled={processingId === book.id}
                          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-colors cursor-pointer disabled:opacity-50 ${
                            isLuxury
                              ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                              : "bg-white/10 text-slate-200 hover:bg-white/20"
                          }`}
                        >
                          {isLuxury
                            ? language === 'ar' ? '★ في الكتب الفاخرة' : '★ In Luxury Books'
                            : language === 'ar' ? '+ وضع في الفاخرة' : '+ Add to Luxury'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : viewMode === 'offers' ? (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white/5 p-6 rounded-[2rem] border border-white/10">
                 <div>
                    <h3 className="text-xl font-black text-white">{language === 'ar' ? 'إدارة العروض الخاصة' : 'Offers Management'}</h3>
                    <p className="text-sm text-white/40">{language === 'ar' ? 'تفعيل عروض وخصومات لفترة محدودة.' : 'Activate limited time offers and discounts.'}</p>
                 </div>
                 <div className="flex items-center gap-4">
                    <button 
                      onClick={resetAllOfferTimers}
                      className="px-4 py-2 bg-amber-500/10 text-amber-500 border border-amber-500/20 rounded-xl text-[10px] font-black uppercase hover:bg-amber-500 hover:text-slate-950 transition-all flex items-center gap-2"
                    >
                      <Clock size={14} />
                      {language === 'ar' ? 'إعادة تعيين الكل (4 أيام)' : 'Reset All (4 Days)'}
                    </button>
                    <div className="relative w-full sm:w-64">
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20" size={16} />
                      <input 
                        type="text"
                        placeholder={language === 'ar' ? 'بحث عن كتاب...' : 'Search books...'}
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        className="w-full bg-slate-950 border border-white/10 rounded-xl py-2 pr-10 pl-4 text-xs text-white focus:border-emerald-500/50 outline-none"
                      />
                    </div>
                  </div>
              </div>

              {/* إرسال إشعار عرض جديد لجميع الزبائن (BCC) */}
              {(() => {
                const savedCustomerEmails = Array.from(
                  new Set(
                    [
                      ...allUsers.map((u) => u.email),
                      ...orders.map((o) => o.customerEmail || (o as any).email),
                      ...readStoredSupportTickets().map((t) => t.customerEmail),
                    ]
                      .map((e) => String(e || "").trim().toLowerCase())
                      .filter((e) => e.includes("@"))
                  )
                );

                const handleSendPromoOffer = async (e: React.FormEvent<HTMLFormElement>) => {
                  e.preventDefault();
                  if (!promoOfferTitle.trim() || !promoOfferDetails.trim()) return;
                  if (savedCustomerEmails.length === 0) {
                    setPromoOfferStatus({
                      ok: false,
                      text: "لا توجد إيميلات زبائن محفوظة للإرسال.",
                    });
                    return;
                  }

                  setSendingPromoOffer(true);
                  setPromoOfferStatus(null);
                  const res = await sendOfferEmailToAllCustomers({
                    offerTitle: promoOfferTitle.trim(),
                    offerDetails: promoOfferDetails.trim(),
                    customerEmails: savedCustomerEmails,
                  });
                  setSendingPromoOffer(false);

                  if (res.ok) {
                    const sentMsg =
                      res.data?.message ||
                      `تم إرسال إشعار العرض الجديد إلى ${res.data?.count || savedCustomerEmails.length} عميل عبر BCC.`;
                    setPromoOfferStatus({ ok: true, text: sentMsg });
                    setPromoOfferTitle("");
                    setPromoOfferDetails("");
                    showToast(sentMsg, "success");
                  } else {
                    const errMsg =
                      res.data?.message ||
                      res.error ||
                      "تعذر إرسال إشعار العرض الجديد عبر البريد الإلكتروني.";
                    setPromoOfferStatus({ ok: false, text: errMsg });
                    showToast(errMsg, "error");
                  }
                };

                return (
                  <form
                    onSubmit={handleSendPromoOffer}
                    dir="rtl"
                    className="bg-emerald-500/[0.06] border border-emerald-500/25 rounded-[2rem] p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                          <Mail size={16} className="text-emerald-400" />
                          <span>إرسال إشعار "عرض جديد" لجميع الزبائن (BCC)</span>
                        </h4>
                        <p className="text-xs text-white/50 mt-0.5">
                          يرسل بريداً جماعياً مع إخفاء عناوين الزبائن عن بعضهم البعض إلى ({savedCustomerEmails.length}) بريد مسجل.
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold tabular-nums">
                        {savedCustomerEmails.length} عميل مسجل
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3">
                      <input
                        type="text"
                        value={promoOfferTitle}
                        onChange={(e) => setPromoOfferTitle(e.target.value)}
                        placeholder="عنوان العرض (مثال: خصم 40% على كتب البرمجة لفترة محدودة)"
                        required
                        className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder-white/30 focus:border-emerald-500/50 outline-none"
                      />
                      <textarea
                        rows={3}
                        value={promoOfferDetails}
                        onChange={(e) => setPromoOfferDetails(e.target.value)}
                        placeholder="اكتب تفاصيل العرض والكتب المشمولة أو كود الخصم..."
                        required
                        className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white placeholder-white/30 focus:border-emerald-500/50 outline-none resize-none"
                      />
                    </div>

                    {promoOfferStatus && (
                      <div
                        className={`p-3 rounded-xl text-xs font-bold border ${
                          promoOfferStatus.ok
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                            : "bg-red-500/15 border-red-500/40 text-red-300"
                        }`}
                      >
                        {promoOfferStatus.text}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={sendingPromoOffer || savedCustomerEmails.length === 0}
                        className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer flex items-center gap-2 transition-all"
                      >
                        <Mail size={14} />
                        <span>
                          {sendingPromoOffer ? "جاري الإرسال..." : "إرسال العرض لجميع الزبائن"}
                        </span>
                      </button>
                    </div>
                  </form>
                );
              })()}

              <div className="grid gap-4">
                {filteredBooksForAdmin.map((book) => (
                  <div key={book.id} className="bg-white/5 border border-white/10 rounded-3xl p-6 hover:bg-white/10 transition-all">
                    <div className="flex flex-col md:flex-row gap-6">
                      <img src={book.coverImage} className="w-20 h-28 object-cover rounded-xl shadow-lg shrink-0" alt="" />
                      <div className="flex-1 space-y-4">
                        <div className="flex justify-between items-start">
                          <div>
                            <h4 className="font-black text-white text-lg">{book.title}</h4>
                            <div className="flex items-center gap-4 mt-1">
                              {book.originalPrice ? (
                                <>
                                  <span className="text-[10px] text-white/20 font-bold uppercase tracking-widest">{language === 'ar' ? 'سعر العرض:' : 'Sale Price:'} <span className="text-emerald-400 font-black">{book.price} SAR</span></span>
                                  <span className="text-[10px] text-white/20 font-bold uppercase tracking-widest text-white/30">{language === 'ar' ? 'السعر الأصلي:' : 'Original:'} <span className="line-through">{book.originalPrice} SAR</span></span>
                                </>
                              ) : (
                                <span className="text-[10px] text-white/20 font-bold uppercase tracking-widest">{language === 'ar' ? 'السعر الحالي:' : 'Current Price:'} <span className="text-white/60">{book.price} SAR</span></span>
                              )}
                              {book.originalPrice && (
                                <span className="bg-amber-500/10 text-amber-500 px-2 py-0.5 rounded text-[8px] font-black uppercase">{language === 'ar' ? 'عرض نشط' : 'Active Offer'}</span>
                              )}
                            </div>
                          </div>
                          
                          <div className="flex gap-2">
                             {book.originalPrice && editingBookId !== book.id && (
                               <button 
                                 onClick={() => {
                                   setEditingBookId(book.id);
                                   setOfferOriginalPrice(book.originalPrice!);
                                   setOfferSalePrice(book.price);
                                   const daysLeft = book.saleEndDate ? Math.ceil((new Date(book.saleEndDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)) : 4;
                                   setOfferDays(daysLeft > 0 ? daysLeft : 4);
                                 }}
                                 className="px-4 py-2 bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 rounded-xl text-[10px] font-black uppercase hover:bg-indigo-400 hover:text-white transition-all flex items-center gap-2"
                               >
                                 <Pencil size={14} />
                                 {language === 'ar' ? 'تعديل' : 'Edit'}
                               </button>
                             )}
                             {book.originalPrice ? (
                               editingBookId !== book.id && (
                                 <button 
                                   onClick={() => endOffer(book.id, book.originalPrice!)}
                                   disabled={activatingOfferId === book.id}
                                   className="px-4 py-2 bg-red-500/10 text-red-500 border border-red-500/20 rounded-xl text-[10px] font-black uppercase hover:bg-red-500 hover:text-white transition-all flex items-center gap-2"
                                 >
                                   {activatingOfferId === book.id ? <motion.div animate={{ rotate: 360 }} className="w-3 h-3 border-2 border-red-500/20 border-t-red-500 rounded-full" /> : <X size={14} />}
                                   {language === 'ar' ? 'إنهاء العرض' : 'End Offer'}
                                 </button>
                               )
                             ) : (
                               editingBookId !== book.id && (
                                 <button 
                                   onClick={() => {
                                     setEditingBookId(book.id);
                                     setOfferOriginalPrice(book.price);
                                     setOfferSalePrice(Math.round(book.price * 0.6)); // Default 40% off
                                     setOfferDays(4); // Default 4 days
                                   }}
                                   className="px-4 py-2 bg-emerald-500 text-slate-950 rounded-xl text-[10px] font-black uppercase hover:bg-white transition-all flex items-center gap-2"
                                 >
                                   <Star size={14} />
                                   {language === 'ar' ? 'تفعيل عرض' : 'Create Offer'}
                                 </button>
                               )
                             )}
                          </div>
                        </div>

                        {editingBookId === book.id && (
                          <motion.div 
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="bg-black/20 p-6 rounded-2xl border border-white/5 space-y-4 overflow-hidden"
                          >
                             <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                               <div className="space-y-2">
                                 <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'السعر السابق' : 'Original Price'}</label>
                                 <input 
                                   type="number"
                                   value={offerOriginalPrice}
                                   onChange={(e) => setOfferOriginalPrice(Number(e.target.value))}
                                   className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white"
                                 />
                               </div>
                               <div className="space-y-2">
                                 <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'سعر العرض' : 'Sale Price'}</label>
                                 <input 
                                   type="number"
                                   value={offerSalePrice}
                                   onChange={(e) => setOfferSalePrice(Number(e.target.value))}
                                   className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white"
                                 />
                               </div>
                               <div className="space-y-2">
                                 <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'المدة (أيام)' : 'Duration (Days)'}</label>
                                 <input 
                                   type="number"
                                   value={offerDays}
                                   onChange={(e) => setOfferDays(Number(e.target.value))}
                                   className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-2.5 text-xs text-white"
                                 />
                               </div>
                             </div>
                             
                             <div className="flex gap-2 justify-end">
                               <button 
                                 onClick={() => activateOffer(book.id)}
                                 disabled={activatingOfferId === book.id}
                                 className="bg-emerald-500 text-slate-950 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase hover:bg-white transition-all flex items-center gap-2"
                               >
                                 {activatingOfferId === book.id ? <motion.div animate={{ rotate: 360 }} className="w-3 h-3 border-2 border-slate-950/20 border-t-slate-950 rounded-full" /> : <Check size={14} />}
                                 {language === 'ar' ? 'تأكيد التفعيل' : 'Activate Sale'}
                               </button>
                               <button 
                                 onClick={() => setEditingBookId(null)}
                                 className="bg-white/5 text-white/40 px-6 py-2.5 rounded-xl text-[10px] font-black uppercase hover:bg-white/10 transition-all"
                               >
                                 {language === 'ar' ? 'إلغاء' : 'Cancel'}
                               </button>
                             </div>
                          </motion.div>
                        )}

                        {book.saleEndDate && !editingBookId && (
                           <div className="flex items-center gap-4 pt-2">
                              <div className="flex items-center gap-2 text-amber-500">
                                <Clock size={12} />
                                <span className="text-[10px] font-bold">
                                  {language === 'ar' ? 'ينتهي في: ' : 'Ends on: '}
                                  {new Date(book.saleEndDate).toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US')}
                                </span>
                              </div>
                           </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : viewMode === 'coupons' ? (
            <div className="space-y-8">
              <div className="flex justify-between items-center bg-white/5 p-6 rounded-3xl border border-white/5">
                <div>
                   <h3 className="text-xl font-black text-white">{language === 'ar' ? 'إدارة الكوبونات' : 'Coupon Management'}</h3>
                   <p className="text-sm text-white/40">{language === 'ar' ? 'قم بإنشاء وتعديل كوبونات الخصم للمتجر.' : 'Create and manage discount coupons.'}</p>
                </div>
                <button 
                  onClick={() => setIsAddingCoupon(true)}
                  className="bg-emerald-500 text-slate-950 px-6 py-3 rounded-2xl font-black uppercase tracking-wider text-xs flex items-center gap-2 hover:bg-white transition-all shadow-xl shadow-emerald-500/20"
                >
                  <Plus size={16} />
                  {language === 'ar' ? 'إضافة كوبون' : 'Add Coupon'}
                </button>
              </div>

              {isAddingCoupon && (
                <motion.div 
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-white/5 border border-white/10 p-8 rounded-3xl space-y-6"
                >
                   <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'رمز الكوبون' : 'Coupon Code'}</label>
                         <input 
                           type="text"
                           value={newCoupon.code}
                           onChange={(e) => setNewCoupon({...newCoupon, code: e.target.value.toUpperCase()})}
                           placeholder="PROMO2024"
                           className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                         />
                      </div>
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'نظام الخصم' : 'Discount Type'}</label>
                         <select 
                           value={newCoupon.type}
                           onChange={(e) => setNewCoupon({...newCoupon, type: e.target.value as any})}
                           className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none appearance-none"
                         >
                            <option value="percentage">{language === 'ar' ? 'نسبة مئوية (%)' : 'Percentage (%)'}</option>
                            <option value="fixed">{language === 'ar' ? 'مبلغ ثابت' : 'Fixed Amount'}</option>
                         </select>
                      </div>
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'قيمة الخصم' : 'Discount Value'}</label>
                         <input 
                           type="number"
                           value={newCoupon.value || ""}
                           onChange={(e) => setNewCoupon({...newCoupon, value: Number(e.target.value)})}
                           className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                         />
                      </div>
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'تاريخ الانتهاء' : 'Expiry Date'}</label>
                         <input 
                           type="date"
                           value={newCoupon.expiryDate}
                           onChange={(e) => setNewCoupon({...newCoupon, expiryDate: e.target.value})}
                           className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                         />
                      </div>
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'نوع الكوبون *' : 'Coupon Audience *'}</label>
                         <select 
                           value={newCoupon.audience}
                           onChange={(e) => setNewCoupon({...newCoupon, audience: e.target.value as CouponAudience})}
                           className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                         >
                            <option value="all_users">{language === 'ar' ? 'لكل العملاء (الجميع)' : 'All Customers'}</option>
                            <option value="first_order">{language === 'ar' ? 'لأول طلب فقط (لمن لم يطلب من قبل)' : 'First Order Only'}</option>
                            <option value="new_users">{language === 'ar' ? 'للجدد في التطبيق فقط (حسابات جديدة)' : 'New App Users Only'}</option>
                         </select>
                      </div>
                      <div className="space-y-2">
                         <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'حد الاستخدام' : 'Usage Limit'}</label>
                         <input 
                           type="number"
                           value={newCoupon.usageLimit || ""}
                           onChange={(e) => setNewCoupon({...newCoupon, usageLimit: Number(e.target.value)})}
                           placeholder="0 for unlimited"
                           className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                         />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <p className="text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3">
                          {language === 'ar' ? (
                            <>ملاحظة: جميع الكوبونات مقتصرة تلقائياً على <strong>استخدام واحد فقط</strong> لكل مستخدم.</>
                          ) : (
                            <>Note: All coupons are automatically restricted to <strong>one-time use</strong> per customer.</>
                          )}
                        </p>
                      </div>
                      <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-3">
                         <button 
                           onClick={createCoupon}
                           disabled={processingId === 'new-coupon'}
                           className="flex-1 bg-emerald-500 text-slate-950 py-3 rounded-xl font-black uppercase text-xs hover:bg-white transition-all shadow-lg"
                         >
                           {language === 'ar' ? 'تأكيد الحفظ' : 'Confirm Save'}
                         </button>
                         <button 
                           onClick={() => setIsAddingCoupon(false)}
                           className="p-3 bg-white/5 text-white/40 border border-white/10 rounded-xl hover:bg-white/10 transition-all font-black"
                         >
                           <X size={18} />
                         </button>
                      </div>
                   </div>
                </motion.div>
              )}

              <div className="grid gap-4">
                {coupons.length === 0 ? (
                  <div className="py-20 flex flex-col items-center justify-center text-white/20">
                     <Ticket size={64} className="opacity-10 mb-4" />
                     <p className="font-bold">{language === 'ar' ? 'لا توجد كوبونات حالياً' : 'No coupons found'}</p>
                  </div>
                ) : (
                  coupons.map((coupon) => {
                    const isExpired = coupon.expiryDate ? new Date(coupon.expiryDate) < new Date(new Date().setHours(0, 0, 0, 0)) : false;
                    
                    return (
                      <div key={coupon.id} className="bg-white/[0.02] border border-white/10 rounded-3xl p-6 hover:bg-white/[0.04] transition-all">
                         <div className="flex flex-col sm:flex-row justify-between items-center gap-6">
                          <div className="flex items-center gap-5">
                              <div className={`p-4 rounded-2xl ${coupon.active && !isExpired ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-500'} border border-white/5`}>
                                <Ticket size={24} />
                              </div>
                              <div className="text-start">
                                <div className="flex items-center gap-3">
                                    <h4 className="text-xl font-black text-white">{coupon.code}</h4>
                                    <div className="flex gap-2">
                                      <span className={`px-2 py-0.5 rounded-md text-[8px] font-black uppercase ${coupon.active ? (isExpired ? 'bg-amber-500 text-slate-950' : 'bg-emerald-500 text-slate-950') : 'bg-white/10 text-white/40'}`}>
                                        {coupon.active ? (language === 'ar' ? 'نشط' : 'Active') : (language === 'ar' ? 'معطل' : 'Disabled')}
                                      </span>
                                      {isExpired && (
                                        <span className="px-2 py-0.5 rounded-md text-[8px] font-black uppercase bg-red-500 text-white flex items-center gap-1">
                                          <Info size={8} />
                                          {language === 'ar' ? 'منتهي' : 'Expired'}
                                        </span>
                                      )}
                                    </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 mt-1">
                                  <p className="text-[10px] text-white/40 uppercase tracking-wider font-bold">
                                      {coupon.type === 'percentage' ? `${coupon.value}% Discount` : `${coupon.value} Fixed Discount`}
                                  </p>
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/20">
                                    {getCouponAudienceLabel(coupon.audience, language)}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/5 text-white/50 border border-white/10">
                                    {language === 'ar' ? 'استخدام واحد لكل مستخدم' : '1x / user'}
                                  </span>
                                </div>
                              </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-center gap-6">
                              <div className="text-center sm:text-start">
                                <p className="text-[8px] text-white/20 uppercase font-black tracking-widest mb-1">{language === 'ar' ? 'الاستخدام' : 'Usage'}</p>
                                <p className="text-xs font-bold text-white/60">
                                    {Math.max(coupon.usageCount || 0, coupon.usedBy?.length || 0)} / {coupon.usageLimit || '∞'}
                                </p>
                              </div>
                              <div className="text-center sm:text-start">
                                <p className="text-[8px] text-white/20 uppercase font-black tracking-widest mb-1">{language === 'ar' ? 'تنتهي في' : 'Expires'}</p>
                                <p className={`text-xs font-bold ${isExpired ? 'text-red-500' : 'text-white/60'}`}>{coupon.expiryDate}</p>
                              </div>
                              <div className="flex gap-2">
                              <button 
                                type="button"
                                onClick={() => {
                                  setEditingCouponId(coupon.id);
                                  setCouponDrawerMode("edit");
                                  setEditCoupon({
                                    code: coupon.code,
                                    type: coupon.type,
                                    value: coupon.value,
                                    audience: coupon.audience || "all_users",
                                    expiryDate: coupon.expiryDate,
                                    usageLimit: coupon.usageLimit
                                  });
                                }}
                                className="w-10 h-10 flex items-center justify-center bg-white/5 text-white/40 rounded-xl hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                                title={language === 'ar' ? 'تعديل' : 'Edit'}
                              >
                                  <Pencil size={16} />
                              </button>
                               <button
                                type="button"
                                disabled={processingId === coupon.id}
                                aria-label={language === 'ar' ? 'تفعيل أو إيقاف الكوبون' : 'Toggle coupon status'}
                                aria-pressed={coupon.active && !isExpired}
                                onClick={() => handleClockButtonClick(coupon)}
                                className={`w-10 h-10 flex items-center justify-center rounded-xl transition-all cursor-pointer disabled:opacity-50 ${coupon.active && !isExpired ? 'bg-amber-500/10 text-amber-500 hover:bg-amber-500 hover:text-white' : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500 hover:text-white'}`}
                                title={coupon.active && !isExpired ? (language === 'ar' ? 'إيقاف الكوبون' : 'Disable coupon') : (language === 'ar' ? 'تحديث وتفعيل الكوبون' : 'Update & activate coupon')}
                              >
                                 <Clock size={16} />
                              </button>
                              <button
                                type="button"
                                disabled={processingId === coupon.id}
                                aria-label={language === 'ar' ? 'حذف الكوبون' : 'Delete coupon'}
                                onClick={() => {
                                  if (couponToDelete === coupon.id) {
                                    deleteCoupon(coupon.id);
                                  } else {
                                    setCouponToDelete(coupon.id);
                                    setTimeout(() => {
                                      setCouponToDelete((current) => (current === coupon.id ? null : current));
                                    }, 4000);
                                  }
                                }}
                                className={`h-10 flex items-center justify-center rounded-xl transition-all cursor-pointer disabled:opacity-50 ${
                                  couponToDelete === coupon.id
                                    ? 'px-3 gap-1.5 bg-red-500 text-white text-[10px] font-black uppercase animate-pulse'
                                    : 'w-10 bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white'
                                }`}
                                title={couponToDelete === coupon.id ? (language === 'ar' ? 'تأكيد الحذف؟' : 'Confirm delete?') : (language === 'ar' ? 'حذف الكوبون' : 'Delete coupon')}
                              >
                                <Trash2 size={16} />
                                {couponToDelete === coupon.id && (
                                  <span>{language === 'ar' ? 'تأكيد الحذف؟' : 'Confirm?'}</span>
                                )}
                              </button>
                            </div>
                        </div>
                       </div>

                       {editingCouponId === coupon.id && (
                        <motion.div 
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          className="mt-6 pt-6 border-t border-white/5 space-y-6 overflow-hidden"
                        >
                          {couponDrawerMode === "activate" && (
                            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-bold">
                              <Clock size={14} className="shrink-0" />
                              <span>
                                {language === 'ar'
                                  ? 'تحديث تاريخ الانتهاء وقيمة الخصم لإعادة تفعيل الكوبون'
                                  : 'Update expiry date and discount value to reactivate this coupon'}
                              </span>
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                            <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'رمز الكوبون' : 'Coupon Code'}</label>
                               <input 
                                 type="text"
                                 value={editCoupon.code}
                                 onChange={(e) => setEditCoupon({...editCoupon, code: e.target.value.toUpperCase()})}
                                 className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                               />
                            </div>
                            <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'نظام الخصم' : 'Discount Type'}</label>
                               <select 
                                 value={editCoupon.type}
                                 onChange={(e) => setEditCoupon({...editCoupon, type: e.target.value as any})}
                                 className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none appearance-none"
                               >
                                  <option value="percentage">{language === 'ar' ? 'نسبة مئوية (%)' : 'Percentage (%)'}</option>
                                  <option value="fixed">{language === 'ar' ? 'مبلغ ثابت' : 'Fixed Amount'}</option>
                               </select>
                            </div>
                            <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'قيمة الخصم' : 'Discount Value'}</label>
                               <input 
                                 type="number"
                                 value={editCoupon.value || ""}
                                 onChange={(e) => setEditCoupon({...editCoupon, value: Number(e.target.value)})}
                                 className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                               />
                            </div>
                            <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'تاريخ الانتهاء' : 'Expiry Date'}</label>
                               <input 
                                 type="date"
                                 value={editCoupon.expiryDate}
                                 onChange={(e) => setEditCoupon({...editCoupon, expiryDate: e.target.value})}
                                 className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                               />
                            </div>
                            <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'نوع الكوبون *' : 'Coupon Audience *'}</label>
                               <select 
                                 value={editCoupon.audience}
                                 onChange={(e) => setEditCoupon({...editCoupon, audience: e.target.value as CouponAudience})}
                                 className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                               >
                                  <option value="all_users">{language === 'ar' ? 'لكل العملاء (الجميع)' : 'All Customers'}</option>
                                  <option value="first_order">{language === 'ar' ? 'لأول طلب فقط (لمن لم يطلب من قبل)' : 'First Order Only'}</option>
                                  <option value="new_users">{language === 'ar' ? 'للجدد في التطبيق فقط (حسابات جديدة)' : 'New App Users Only'}</option>
                               </select>
                            </div>
                            <div className="space-y-2">
                               <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'حد الاستخدام' : 'Usage Limit'}</label>
                               <input 
                                 type="number"
                                 value={editCoupon.usageLimit || ""}
                                 onChange={(e) => setEditCoupon({...editCoupon, usageLimit: Number(e.target.value)})}
                                 className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                               />
                            </div>
                            <div className="flex items-end gap-3">
                               <button 
                                 type="button"
                                 onClick={() => couponDrawerMode === "activate" ? activateCouponWithUpdates(coupon.id) : updateCoupon(coupon.id)}
                                 disabled={processingId === coupon.id}
                                 className="flex-1 bg-emerald-500 text-slate-950 py-3 rounded-xl font-black uppercase text-xs hover:bg-white transition-all shadow-lg cursor-pointer"
                               >
                                 {processingId === coupon.id
                                   ? (language === 'ar' ? 'جاري الحفظ...' : 'Saving...')
                                   : couponDrawerMode === "activate"
                                   ? (language === 'ar' ? 'حفظ وتفعيل الكوبون' : 'Save & Activate')
                                   : (language === 'ar' ? 'حفظ التعديلات' : 'Save Changes')}
                               </button>
                               <button 
                                 type="button"
                                 onClick={() => setEditingCouponId(null)}
                                 className="p-3 bg-white/5 text-white/40 border border-white/10 rounded-xl hover:bg-white/10 transition-all font-black cursor-pointer"
                               >
                                 <X size={18} />
                               </button>
                            </div>
                          </div>
                        </motion.div>
                       )}
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : viewMode === 'settings' ? (
            <div className="max-w-2xl mx-auto space-y-8 pb-10">
               <div className="bg-white/[0.02] border border-white/10 rounded-[2rem] p-8 space-y-6">
                 <div className="flex items-center gap-3 mb-2">
                   <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                     <Search size={18} />
                   </div>
                   <h3 className="text-lg font-black text-white">{language === 'ar' ? 'تحسين محركات البحث والتوثيق' : 'SEO & Site Verification'}</h3>
                 </div>

                 <div className="grid gap-4">
                   <div className="space-y-2">
                     <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'رابط الموقع الرئيسي (Canonical URL)' : 'Canonical Site URL'}</label>
                     <input 
                       type="text"
                       value={settings.siteUrl}
                       onChange={(e) => setSettings({...settings, siteUrl: e.target.value})}
                       className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                       placeholder="https://yourdomain.com"
                     />
                   </div>

                   <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                     <div className="space-y-2">
                       <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'كود توثيق قوقل (Search Console)' : 'Google Site Verification'}</label>
                       <input 
                         type="text"
                         value={settings.googleVerification}
                         onChange={(e) => setSettings({...settings, googleVerification: e.target.value})}
                         className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                       />
                     </div>
                     <div className="space-y-2">
                       <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'كود توثيق بينج (Bing)' : 'Bing Site Verification'}</label>
                       <input 
                         type="text"
                         value={settings.bingVerification}
                         onChange={(e) => setSettings({...settings, bingVerification: e.target.value})}
                         className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                       />
                     </div>
                   </div>

                   <div className="space-y-2">
                     <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'كود توثيق بنترست (Pinterest)' : 'Pinterest Verification'}</label>
                     <input 
                       type="text"
                       value={settings.pinterestVerification}
                       onChange={(e) => setSettings({...settings, pinterestVerification: e.target.value})}
                       className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                     />
                   </div>
                 </div>
               </div>

               <div className="bg-white/[0.02] border border-white/10 rounded-[2rem] p-8 space-y-6">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                      <MessageSquare size={18} />
                    </div>
                    <h3 className="text-lg font-black text-white">{language === 'ar' ? 'روابط التواصل' : 'Contact Links'}</h3>
                  </div>

                 <div className="grid gap-4">
                   <div className="space-y-2">
                     <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'رقم الواتساب (مع رمز الدولة)' : 'WhatsApp Number (with country code)'}</label>
                     <input 
                       type="text"
                       value={settings.whatsapp}
                       onChange={(e) => setSettings({...settings, whatsapp: e.target.value})}
                       className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                       placeholder="+966..."
                     />
                   </div>

                   <div className="space-y-2">
                     <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'البريد الإلكتروني' : 'Support Email'}</label>
                     <input 
                       type="email"
                       value={settings.email}
                       onChange={(e) => setSettings({...settings, email: e.target.value})}
                       className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                     />
                   </div>
                 </div>
              </div>

              <div className="bg-white/[0.02] border border-white/10 rounded-[2rem] p-8 space-y-6">
                <div className="flex items-center gap-3 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center text-red-500">
                    <ShieldCheck size={18} />
                  </div>
                  <h3 className="text-lg font-black text-white">{language === 'ar' ? 'التحكم في الوصول' : 'Access Control'}</h3>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-black text-white/20 uppercase tracking-widest">{language === 'ar' ? 'رمز التسجيل كادمن' : 'Admin Registration Code'}</label>
                  <p className="text-[9px] text-white/30 italic mb-2">{language === 'ar' ? 'هذا الرمز يستخدمه المستخدمون العاديون لترقية حساباتهم إلى أدمن.' : 'This code is used by regular users to upgrade their accounts to admin.'}</p>
                  <input 
                    type="text"
                    value={settings.adminCode}
                    onChange={(e) => setSettings({...settings, adminCode: e.target.value})}
                    className="w-full bg-slate-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white focus:border-emerald-500/50 outline-none"
                    placeholder="e.g. ADMIN_SECRET_2024"
                  />
                </div>
              </div>

              <div dir={language === 'ar' ? 'rtl' : 'ltr'} className="bg-white/[0.02] border border-white/10 rounded-[2rem] p-8 space-y-4">
                 <div className="flex items-center gap-3 mb-2">
                   <div className="w-8 h-8 rounded-lg bg-yellow-500/10 flex items-center justify-center text-yellow-500">
                     <Star size={18} />
                   </div>
                   <h4 className="text-sm font-bold text-white">
                     {language === 'ar' ? 'روابط التواصل الاجتماعي' : 'Social Media Links'}
                   </h4>
                 </div>

                 <div className="space-y-3">
                   <div>
                     <label className="block text-xs text-slate-400 mb-1">
                       {language === 'ar' ? 'رابط سناب شات' : 'Snapchat URL'}
                     </label>
                     <input
                       type="url"
                       value={settings.snapchat}
                       onChange={(e) => updateSocialField("snapchat", e.target.value)}
                       placeholder="https://www.snapchat.com/add/..."
                       className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-emerald-500/50 outline-none"
                     />
                   </div>

                   <div>
                     <label className="block text-xs text-slate-400 mb-1">
                       {language === 'ar' ? 'رابط إنستغرام' : 'Instagram URL'}
                     </label>
                     <input
                       type="url"
                       value={settings.instagram}
                       onChange={(e) => updateSocialField("instagram", e.target.value)}
                       placeholder="https://instagram.com/..."
                       className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-emerald-500/50 outline-none"
                     />
                   </div>

                   <div>
                     <label className="block text-xs text-slate-400 mb-1">
                       {language === 'ar' ? 'رابط تيك توك' : 'TikTok URL'}
                     </label>
                     <input
                       type="url"
                       value={settings.tiktok}
                       onChange={(e) => updateSocialField("tiktok", e.target.value)}
                       placeholder="https://tiktok.com/@..."
                       className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-emerald-500/50 outline-none"
                     />
                   </div>

                   <div>
                     <label className="block text-xs text-slate-400 mb-1">
                       {language === 'ar' ? 'رابط بوت تيليجرام' : 'Telegram Bot URL'}
                     </label>
                     <input
                       type="url"
                       value={settings.telegram}
                       onChange={(e) => updateSocialField("telegram", e.target.value)}
                       placeholder="https://t.me/YourBotUsername"
                       className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:border-emerald-500/50 outline-none"
                     />
                   </div>

                   <div className="space-y-2 pt-2 border-t border-white/10" dir={language === 'ar' ? 'rtl' : 'ltr'}>
                     <label
                       htmlFor="youtube-url"
                       className="flex items-center gap-2 text-sm font-bold text-slate-200"
                     >
                       <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" />
                       <span>
                         {language === 'ar'
                           ? 'رابط قناة اليوتيوب (YouTube)'
                           : 'YouTube Channel URL'}
                       </span>
                     </label>

                     <input
                       id="youtube-url"
                       type="url"
                       dir="ltr"
                       placeholder="https://youtube.com/channel/..."
                       value={
                         settings.youtube ??
                         "https://youtube.com/channel/UCuiMQ6fa5e1DaFLCZK6lBxw?si=fJ3p1tidCw5HeRE4"
                       }
                       onChange={(e) => updateSocialField("youtube", e.target.value)}
                       className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-left text-sm text-white placeholder-slate-500 focus:border-red-500 focus:outline-none"
                     />
                     <p className="text-xs text-slate-400">
                       {language === 'ar'
                         ? 'اترك الحقل فارغاً لإخفاء أيقونة اليوتيوب من المتجر، أو عدّل الرابط واضغط حفظ.'
                         : 'Leave empty to hide the YouTube icon from the store, or edit the link and press Save.'}
                     </p>
                   </div>
                 </div>
              </div>

              <button 
                onClick={saveSettings}
                disabled={savingSettings}
                className="w-full py-5 bg-emerald-500 text-slate-950 rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-emerald-500/20 hover:bg-white transition-all flex items-center justify-center gap-3"
              >
                {savingSettings ? <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="w-4 h-4 border-2 border-slate-900/20 border-t-slate-900 rounded-full" /> : <Save size={18} />}
                {language === 'ar' ? 'حفظ كافة الإعدادات' : 'Save All Settings'}
              </button>
            </div>
          ) : viewMode === 'admins' ? (
            <div className="space-y-6">
               <div className={`bg-white/5 border border-white/5 space-y-4 ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)}`}>
                 <div>
                    <h3 className="text-lg md:text-xl font-black text-white">{language === 'ar' ? 'إدارة المسؤولين' : 'Authorized Admins'}</h3>
                    <p className="text-xs md:text-sm text-white/40">{language === 'ar' ? 'قائمة المسؤولين الدائمين والمترقّين برمز الأدمن (تنتهي صلاحيتهم عند تسجيل الخروج أو الحذف).' : 'Permanent and secret-code promoted administrators.'}</p>
                 </div>
                 <div className="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-200 leading-relaxed space-y-1">
                   <p className="font-bold">
                     {language === 'ar'
                       ? '• المؤسس: أدمن مدى الحياة — لا تُزال عنه الصلاحية ولا يمكن لأحد حظره أبداً (بما فيهم المدير)، ويستطيع حظر المدير وإزالة أي أدمن مؤقت.'
                       : '• Founder: Lifetime permanent admin — cannot be removed or banned by anyone, and can ban Manager or revoke temporary admins.'}
                   </p>
                   <p className="font-bold text-amber-200">
                     {language === 'ar'
                       ? '• المدير: أدمن مدى الحياة — لا تُزال عنه الصلاحية، ويستطيع المؤسس حظره بينما المدير لا يستطيع حظر المؤسس.'
                       : '• Manager: Lifetime permanent admin — cannot have admin removed; Founder can ban Manager, while Manager cannot ban Founder.'}
                   </p>
                 </div>
               </div>

               {isPermanentAdminEmail(user?.email) && (
                 <div className={`bg-amber-500/[0.04] border border-amber-500/25 space-y-3 ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)}`}>
                   <div className="flex flex-wrap items-center justify-between gap-2">
                     <div className="flex items-center gap-2">
                       <Bell size={16} className="text-amber-400" />
                       <h4 className="text-sm font-black text-white">
                         {language === 'ar' ? 'تنبيهات دخول الأدمن بالرمز' : 'Secret-Code Admin Alerts'}
                       </h4>
                       {unreadPromotionAlertsCount > 0 && (
                         <span className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-black tabular-nums">
                           {unreadPromotionAlertsCount} {language === 'ar' ? 'جديد' : 'new'}
                         </span>
                       )}
                     </div>
                     {adminAlerts.length > 0 && unreadPromotionAlertsCount > 0 && (
                       <button
                         type="button"
                         onClick={() => setAdminAlerts(markAllAdminAlertsRead(user?.email))}
                         className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold hover:bg-amber-500/25 transition-all cursor-pointer"
                       >
                         {language === 'ar' ? 'تحديد الكل كمقروء' : 'Mark All Read'}
                       </button>
                     )}
                   </div>

                   {adminAlerts.length === 0 ? (
                     <p className="text-xs text-white/40">
                       {language === 'ar' ? 'لا توجد تنبيهات تفعيل بالرمز حتى الآن.' : 'No secret-code promotion alerts yet.'}
                     </p>
                   ) : (
                     <div className="space-y-2 max-h-56 overflow-y-auto no-scrollbar">
                       {adminAlerts.map((alertItem) => {
                         const reader = String(user?.email || "").trim().toLowerCase();
                         const isRead = reader ? (alertItem.readBy || []).includes(reader) : true;
                         return (
                           <div
                             key={alertItem.id}
                             className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                               isRead
                                 ? 'bg-white/[0.02] border-white/10 text-white/60'
                                 : 'bg-amber-500/10 border-amber-500/35 text-white'
                             }`}
                           >
                             <div className="min-w-0 space-y-0.5">
                               <p className="text-xs font-bold leading-relaxed break-words">{alertItem.message}</p>
                               <p className="text-[10px] text-white/40 tabular-nums">
                                 {new Date(alertItem.createdAt).toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US')}
                               </p>
                             </div>
                             {!isRead && (
                               <button
                                 type="button"
                                 onClick={() => setAdminAlerts(markAdminAlertRead(alertItem.id, user?.email))}
                                 className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-black text-amber-300 shrink-0 cursor-pointer"
                               >
                                 {language === 'ar' ? 'تحديد كمقروء' : 'Mark Read'}
                               </button>
                             )}
                           </div>
                         );
                       })}
                     </div>
                   )}
                 </div>
               )}

               <div className="grid gap-3 md:gap-4">
                  {(() => {
                    const mergedAdmins: any[] = [...authorizedAdmins];
                    const hasEmail = (email?: string) => {
                      const norm = String(email || "").trim().toLowerCase();
                      return Boolean(norm) && mergedAdmins.some((a) => String(a.email || "").trim().toLowerCase() === norm);
                    };

                    for (const promoted of promotedAdminsList) {
                      if (!mergedAdmins.some((a) => a.id === promoted.id) && !hasEmail(promoted.email)) {
                        mergedAdmins.push({
                          id: promoted.id,
                          email: promoted.email,
                          name: promoted.name,
                          promotedAt: promoted.promotedAt,
                          isSessionOnly: promoted.isSessionOnly,
                          isPermanent: promoted.isPermanent,
                        });
                      }
                    }

                    const hasFounder = mergedAdmins.some((a) => isFounderEmail(a.email));
                    const hasManager = mergedAdmins.some((a) => isManagerEmail(a.email));
                    if (!hasFounder) {
                      mergedAdmins.unshift({ id: "__permanent_founder__", email: FOUNDER_EMAIL, isPermanent: true });
                    }
                    if (!hasManager) {
                      mergedAdmins.splice(1, 0, { id: "__permanent_manager__", email: MANAGER_EMAIL, isPermanent: true });
                    }
                    mergedAdmins.sort((a, b) => {
                      const rank = (e?: string) => (isFounderEmail(e) ? 0 : isManagerEmail(e) ? 1 : 2);
                      return rank(a.email) - rank(b.email);
                    });
                    return mergedAdmins.map((admin) => {
                      const roleInfo = getUserRoleInfo(admin.email);
                      const displayIdentity = getDisplayIdentityForAdmin({ email: admin.email }, language);
                      const isPermanent = isPermanentAdminEmail(admin.email);
                      const grantedLabel = admin.grantedAt?.toDate
                        ? admin.grantedAt.toDate().toLocaleString()
                        : admin.promotedAt
                          ? new Date(admin.promotedAt).toLocaleString(language === 'ar' ? 'ar-SA' : 'en-US')
                          : 'N/A';

                      return (
                        <div key={admin.id} className={`bg-white/[0.02] border border-white/10 ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)} hover:bg-white/[0.04] transition-all`}>
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                             <div className="flex items-center gap-3 min-w-0">
                                <div className={`w-10 h-10 md:w-12 md:h-12 rounded-xl flex items-center justify-center border shrink-0 ${
                                  roleInfo.roleKey === 'founder'
                                    ? 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
                                    : roleInfo.roleKey === 'manager'
                                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                      : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                }`}>
                                  <ShieldCheck size={20} />
                                </div>
                                <div className="text-start min-w-0">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h4 className="text-white font-black truncate">{displayIdentity}</h4>
                                    {!isPermanent && (
                                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/25 text-emerald-300 text-[10px] font-bold">
                                        {language === 'ar' ? 'أدمن بالرمز • جلسة مؤقتة' : 'Code Admin • Session'}
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1">
                                    <Clock size={10} className="text-white/20 shrink-0" />
                                    <span className="text-[10px] text-white/40 font-bold">
                                      {isPermanent
                                        ? (language === 'ar' ? 'صلاحية دائمة مدى الحياة' : 'Lifetime Permanent Access')
                                        : grantedLabel}
                                    </span>
                                  </div>
                                </div>
                             </div>

                             <div className="flex flex-wrap items-center gap-3 shrink-0">
                                {roleInfo.roleKey === 'founder' ? (
                                  <span className="px-3 py-1.5 bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded-xl text-[10px] font-black">
                                    {language === 'ar' ? 'المؤسس • أدمن مدى الحياة (محمي من الحظر)' : 'Founder • Lifetime Admin (Protected)'}
                                  </span>
                                ) : roleInfo.roleKey === 'manager' ? (
                                  <span className="px-3 py-1.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-[10px] font-black">
                                    {language === 'ar' ? 'المدير • أدمن مدى الحياة' : 'Manager • Lifetime Admin'}
                                  </span>
                                ) : (
                                  <>
                                    <div className="text-end">
                                      <p className="text-[8px] text-white/20 font-black uppercase tracking-widest">{language === 'ar' ? 'رقم المعرف' : 'User ID'}</p>
                                      <p className="text-[10px] text-white/40 font-mono tracking-tight">{admin.id}</p>
                                    </div>
                                    {isFounderEmail(user?.email) && (
                                      <button 
                                        type="button"
                                        onClick={() => revokeAdmin(admin.id, admin.email)}
                                        disabled={processingId === admin.id}
                                        className="px-3 py-2 flex items-center justify-center gap-1.5 bg-red-500/15 border border-red-500/30 text-red-400 rounded-xl text-xs font-black hover:bg-red-500 hover:text-white transition-all cursor-pointer disabled:opacity-50"
                                        title={language === 'ar' ? 'حذف صلاحية الأدمن' : 'Revoke Access'}
                                      >
                                        {processingId === admin.id ? (
                                          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1 }} className="w-3.5 h-3.5 border-2 border-red-500/20 border-t-red-500 rounded-full" />
                                        ) : (
                                          <Trash2 size={14} />
                                        )}
                                        <span>{language === 'ar' ? 'حذف الصلاحية' : 'Remove'}</span>
                                      </button>
                                    )}
                                  </>
                                )}
                             </div>
                          </div>
                        </div>
                      );
                    });
                  })()}
               </div>
            </div>
           ) : viewMode === 'users' ? (
            <div className="space-y-4">
               <div className={`space-y-3 bg-white/5 ${sizeClass(RESPONSIVE_SIZES.adminPanel.containerMobile, RESPONSIVE_SIZES.adminPanel.containerDesktop)} border border-white/10`}>
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                    <div>
                       <h3 className="text-base md:text-lg font-black text-white">{language === 'ar' ? 'قائمة المستخدمين' : 'User List'}</h3>
                       <p className="text-xs md:text-sm text-white/40">
                         {language === 'ar'
                           ? `إجمالي المستخدمين: ${allUsers.length} • المحظورون: ${allUsers.filter(u => u.isBanned && !isFounderEmail(u.email)).length}`
                           : `Total users: ${allUsers.length} • Banned: ${allUsers.filter(u => u.isBanned && !isFounderEmail(u.email)).length}`}
                       </p>
                    </div>
                    <div className="relative w-full sm:w-60">
                       <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20" size={14} />
                       <input 
                         type="text"
                         placeholder={language === 'ar' ? 'بحث عن مستخدم...' : 'Search users...'}
                         value={userSearch}
                         onChange={(e) => setUserSearch(e.target.value)}
                         className="w-full bg-slate-950 border border-white/10 rounded-lg md:rounded-xl py-1.5 pr-9 pl-3 text-xs text-white focus:border-emerald-500/50 outline-none"
                       />
                    </div>
                  </div>

                  {/* Role & Ban Permissions Banner */}
                  <div className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)} bg-slate-950/60 border border-white/10 grid grid-cols-1 md:grid-cols-2 text-xs`}>
                    <div className="flex items-start gap-2 text-indigo-300">
                      <ShieldCheck size={15} className="shrink-0 mt-0.5 text-indigo-400" />
                      <div>
                        <span className="font-black block">{language === 'ar' ? 'صلاحية المؤسس:' : 'Founder Authority:'}</span>
                        <span className="text-white/60 text-[11px] leading-relaxed">
                          {language === 'ar'
                            ? 'أدمن مدى الحياة ومحصّن بالكامل — لا يمكن لأحد حظر المؤسس نهائياً (بما فيهم المدير)، ويمتلك المؤسس صلاحية حظر وفك حظر المدير.'
                            : 'Lifetime admin — nobody can ever ban the Founder (including Manager), and the Founder can ban/unban the Manager.'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-amber-300">
                      <ShieldAlert size={15} className="shrink-0 mt-0.5 text-amber-400" />
                      <div>
                        <span className="font-black block">{language === 'ar' ? 'صلاحية المدير:' : 'Manager Authority:'}</span>
                        <span className="text-white/60 text-[11px] leading-relaxed">
                          {language === 'ar'
                            ? 'أدمن مدى الحياة لا تُزال عنه صلاحية الأدمن — يستطيع المؤسس حظره، بينما المدير لا يستطيع حظر المؤسس.'
                            : 'Lifetime admin whose admin role cannot be removed — Founder can ban Manager, while Manager cannot ban Founder.'}
                        </span>
                      </div>
                    </div>
                  </div>
               </div>

               <div className="grid gap-3">
                  {(() => {
                    const normalizedUsers = enforcePermanentAdmins<UserProfile>(allUsers);
                    const hasFounderDoc = normalizedUsers.some((u) => isFounderEmail(u.email));
                    const hasManagerDoc = normalizedUsers.some((u) => isManagerEmail(u.email));

                    const displayList: UserProfile[] = [...normalizedUsers];
                    if (!hasFounderDoc) {
                      displayList.unshift({
                        uid: "__pending_founder__",
                        email: FOUNDER_EMAIL,
                        ownedBookIds: [],
                        isAdmin: true,
                        isPermanentAdmin: true,
                        role: "founder",
                        roleLabel: "المؤسس",
                        isBanned: false,
                      });
                    }
                    if (!hasManagerDoc) {
                      displayList.push({
                        uid: "__pending_manager__",
                        email: MANAGER_EMAIL,
                        ownedBookIds: [],
                        isAdmin: true,
                        isPermanentAdmin: true,
                        role: "manager",
                        roleLabel: "المدير",
                        isBanned: false,
                      });
                    }

                    displayList.sort((a, b) => {
                      const rank = (e?: string) => (isFounderEmail(e) ? 0 : isManagerEmail(e) ? 1 : 2);
                      return rank(a.email) - rank(b.email);
                    });

                    return displayList
                      .filter((u) => {
                        const q = userSearch.trim().toLowerCase();
                        if (!q) return true;
                        const displayIdentity = getDisplayIdentityForAdmin(u, language).toLowerCase();
                        if (isPermanentAdminEmail(u.email)) {
                          return displayIdentity.includes(q);
                        }
                        return displayIdentity.includes(q) || String(u.email || "").toLowerCase().includes(q);
                      })
                      .map((targetUser) => {
                        const displayIdentity = getDisplayIdentityForAdmin(targetUser, language);
                        const roleInfo = getUserRoleInfo(targetUser.email);
                        const { showEmailBan, showDeviceBan } = getUserBanOptionsForViewer(user?.email, targetUser);
                        const isPendingAccount = targetUser.uid.startsWith("__pending_");
                        const isEmailBanned = Boolean(targetUser.emailBanned && !isFounderEmail(targetUser.email));
                        const isDeviceBannedFlag = Boolean(targetUser.deviceBanned && !isFounderEmail(targetUser.email));
                        const banned = Boolean((targetUser.isBanned || isEmailBanned || isDeviceBannedFlag) && !isFounderEmail(targetUser.email));
                        const isConfirmingEmail = confirmBanTarget?.uid === targetUser.uid && confirmBanTarget.banType === "email";
                        const isConfirmingDevice = confirmBanTarget?.uid === targetUser.uid && confirmBanTarget.banType === "device";
                        const isProcessingEmail = banProcessingKey === `${targetUser.uid}:email`;
                        const isProcessingDevice = banProcessingKey === `${targetUser.uid}:device`;

                        return (
                          <div
                            key={targetUser.uid}
                            className={`border ${sizeClass(RESPONSIVE_SIZES.adminPanel.cardMobile, RESPONSIVE_SIZES.adminPanel.cardDesktop)} transition-all ${
                              banned
                                ? "bg-red-500/[0.04] border-red-500/30 hover:bg-red-500/[0.06]"
                                : roleInfo.roleKey === 'founder'
                                  ? "bg-indigo-500/[0.04] border-indigo-500/25 hover:bg-indigo-500/[0.06]"
                                  : roleInfo.roleKey === 'manager'
                                    ? "bg-amber-500/[0.04] border-amber-500/25 hover:bg-amber-500/[0.06]"
                                    : "bg-white/[0.02] border-white/10 hover:bg-white/[0.04]"
                            }`}
                          >
                            <div className="flex flex-col lg:flex-row gap-3 md:gap-4">
                               <div className="flex-1 flex items-start sm:items-center gap-3">
                                  <div className={`w-9 h-9 md:w-10 md:h-10 rounded-lg md:rounded-xl flex items-center justify-center border shrink-0 ${
                                    banned
                                      ? "bg-red-500/10 text-red-400 border-red-500/20"
                                      : roleInfo.roleKey === 'founder'
                                        ? "bg-indigo-500/15 text-indigo-400 border-indigo-500/30"
                                        : roleInfo.roleKey === 'manager'
                                          ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                                          : "bg-white/5 text-white/20 border-white/5"
                                  }`}>
                                    {banned ? <Ban size={16} /> : roleInfo.isPermanentAdmin ? <ShieldCheck size={16} /> : <User size={16} />}
                                  </div>
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <h4 className="text-white text-xs md:text-sm font-black truncate">{displayIdentity}</h4>
                                      {roleInfo.roleKey === 'founder' ? (
                                        <>
                                          <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 font-black`}>
                                            {language === 'ar' ? 'المؤسس • أدمن مدى الحياة' : 'Founder • Lifetime Admin'}
                                          </span>
                                          <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold`}>
                                            {language === 'ar' ? 'لا يمكن حظره أبداً' : 'Never Bannable'}
                                          </span>
                                        </>
                                      ) : roleInfo.roleKey === 'manager' ? (
                                        <>
                                          <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-amber-500/20 border border-amber-500/30 text-amber-300 font-black`}>
                                            {language === 'ar' ? 'المدير • أدمن مدى الحياة' : 'Manager • Lifetime Admin'}
                                          </span>
                                          <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-white/5 border border-white/10 text-white/60 font-bold`}>
                                            {language === 'ar' ? 'المؤسس يقدر يحظره • لا يقدر يحظر المؤسس' : 'Bannable by Founder • Cannot ban Founder'}
                                          </span>
                                        </>
                                      ) : targetUser.isAdmin ? (
                                        <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-amber-500/15 border border-amber-500/30 text-amber-400 font-black`}>
                                          {language === 'ar' ? 'أدمن' : 'Admin'}
                                        </span>
                                      ) : null}
                                      {isEmailBanned && (
                                        <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-red-500/15 border border-red-500/30 text-red-400 font-black flex items-center gap-1`}>
                                          <Mail size={10} />
                                          {language === 'ar' ? 'بريد محظور' : 'Email Banned'}
                                        </span>
                                      )}
                                      {isDeviceBannedFlag && (
                                        <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-orange-500/15 border border-orange-500/30 text-orange-300 font-black flex items-center gap-1`}>
                                          <Smartphone size={10} />
                                          {language === 'ar' ? 'الجوال محظور' : 'Device Banned'}
                                        </span>
                                      )}
                                      {banned && !isEmailBanned && !isDeviceBannedFlag && (
                                        <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-red-500/15 border border-red-500/30 text-red-400 font-black flex items-center gap-1`}>
                                          <ShieldAlert size={10} />
                                          {language === 'ar' ? 'محظور' : 'Banned'}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2.5">
                                      <div className="flex items-center gap-1">
                                        <Clock size={10} className="text-white/20" />
                                        <span className="text-[10px] text-white/40 font-bold">
                                          {isPendingAccount
                                            ? (language === 'ar' ? 'لم يسجل الدخول بعد' : 'Not signed in yet')
                                            : (
                                              <>
                                                {language === 'ar' ? 'تاريخ التسجيل: ' : 'Registered: '}
                                                {targetUser.createdAt?.toDate ? targetUser.createdAt.toDate().toLocaleString() : 'N/A'}
                                              </>
                                            )}
                                        </span>
                                      </div>
                                      {banned && targetUser.bannedAt && (
                                        <span className="text-[10px] text-red-400/80 font-bold">
                                          {language === 'ar' ? 'تاريخ الحظر: ' : 'Banned: '}
                                          {new Date(targetUser.bannedAt).toLocaleString()}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                               </div>

                               <div className="lg:w-4/12 space-y-2">
                                  <p className="text-[10px] text-white/20 font-black uppercase tracking-widest flex items-center gap-2">
                                    {language === 'ar' ? 'الكتب المملوكة' : 'Owned Books'}
                                    <span className="h-px flex-1 bg-white/5"></span>
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {(targetUser.ownedBookIds || []).length === 0 ? (
                                      <span className="text-[10px] text-white/10 font-bold">{language === 'ar' ? 'لا توجد كتب مشتراة' : 'No books purchased'}</span>
                                    ) : (
                                      targetUser.ownedBookIds.map(bookId => {
                                        const book = books.find(b => b.id === bookId);
                                        return (
                                          <div key={bookId} className="px-2 py-0.5 bg-emerald-500/10 rounded-md border border-emerald-500/20 flex items-center gap-1.5">
                                            <BookIcon size={11} className="text-emerald-400" />
                                            <span className="text-[10px] font-bold text-white/80">{book?.title || bookId}</span>
                                          </div>
                                        );
                                      })
                                    )}
                                  </div>
                               </div>

                               <div className="flex flex-col items-end justify-center lg:w-auto shrink-0 gap-1.5">
                                  {isPendingAccount ? (
                                    <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-white/5 border border-white/10 text-white/50 font-bold flex items-center gap-1.5`}>
                                      <ShieldCheck size={12} className={roleInfo.roleKey === 'founder' ? 'text-indigo-400' : 'text-amber-400'} />
                                      {roleInfo.roleKey === 'founder'
                                        ? (language === 'ar' ? 'حساب محمي • لا يمكن حظره' : 'Protected • Never Bannable')
                                        : isFounderEmail(user?.email)
                                          ? (language === 'ar' ? 'يمكن حظره بعد تسجيل دخوله' : 'Bannable after first login')
                                          : (language === 'ar' ? 'حساب المدير الدائم' : 'Permanent Manager')}
                                    </span>
                                  ) : !showEmailBan && !showDeviceBan ? (
                                    <span className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.badgeMobile, RESPONSIVE_SIZES.adminPanel.badgeDesktop)} bg-white/5 border border-white/10 text-white/50 font-bold flex items-center gap-1.5`}>
                                      <ShieldCheck size={12} className="text-emerald-400/70" />
                                      {isFounderEmail(targetUser.email)
                                        ? (language === 'ar' ? 'المؤسس محمي • لا يمكن لأحد حظره' : 'Founder Protected • Cannot Be Banned')
                                        : isManagerEmail(targetUser.email) && isManagerEmail(user?.email)
                                          ? (language === 'ar' ? 'حسابك (المدير)' : 'Your Account (Manager)')
                                          : (language === 'ar' ? 'حساب محمي' : 'Protected')}
                                    </span>
                                  ) : (
                                    <div className="flex flex-col items-end gap-1.5">
                                      {showEmailBan && (
                                        isConfirmingEmail ? (
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              onClick={() => handleUserBanControl(targetUser, "email")}
                                              disabled={isProcessingEmail}
                                              className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} font-black transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                                isEmailBanned
                                                  ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                                                  : "bg-red-500 text-white hover:bg-red-400"
                                              }`}
                                            >
                                              <Check size={12} />
                                              {isEmailBanned
                                                ? language === 'ar' ? 'تأكيد فك حظر البريد؟' : 'Confirm Email Unban?'
                                                : language === 'ar' ? 'تأكيد حظر البريد؟' : 'Confirm Email Ban?'}
                                            </button>
                                            <button
                                              onClick={() => setConfirmBanTarget(null)}
                                              disabled={isProcessingEmail}
                                              className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 font-bold cursor-pointer`}
                                            >
                                              {language === 'ar' ? 'إلغاء' : 'Cancel'}
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            onClick={() => setConfirmBanTarget({ uid: targetUser.uid, banType: "email" })}
                                            disabled={isProcessingEmail}
                                            className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} font-black border transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                              isEmailBanned
                                                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                                                : "bg-red-500/10 text-red-400 border-red-500/30 hover:bg-red-500/20"
                                            }`}
                                          >
                                            {isEmailBanned ? <ShieldCheck size={12} /> : <Mail size={12} />}
                                            {isEmailBanned
                                              ? (language === 'ar' ? 'فك حظر البريد الإلكتروني' : 'Unban Email')
                                              : (language === 'ar' ? 'حظر بريد إلكتروني' : 'Ban Email')}
                                          </button>
                                        )
                                      )}

                                      {showDeviceBan && (
                                        isConfirmingDevice ? (
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              onClick={() => handleUserBanControl(targetUser, "device")}
                                              disabled={isProcessingDevice}
                                              className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} font-black transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                                isDeviceBannedFlag
                                                  ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                                                  : "bg-orange-500 text-slate-950 hover:bg-orange-400"
                                              }`}
                                            >
                                              <Check size={12} />
                                              {isDeviceBannedFlag
                                                ? language === 'ar' ? 'تأكيد فك حظر الجوال؟' : 'Confirm Device Unban?'
                                                : language === 'ar' ? 'تأكيد حظر الجوال؟' : 'Confirm Device Ban?'}
                                            </button>
                                            <button
                                              onClick={() => setConfirmBanTarget(null)}
                                              disabled={isProcessingDevice}
                                              className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 font-bold cursor-pointer`}
                                            >
                                              {language === 'ar' ? 'إلغاء' : 'Cancel'}
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            onClick={() => setConfirmBanTarget({ uid: targetUser.uid, banType: "device" })}
                                            disabled={isProcessingDevice}
                                            className={`${sizeClass(RESPONSIVE_SIZES.adminPanel.actionBtnMobile, RESPONSIVE_SIZES.adminPanel.actionBtnDesktop)} font-black border transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                                              isDeviceBannedFlag
                                                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                                                : "bg-orange-500/10 text-orange-300 border-orange-500/30 hover:bg-orange-500/20"
                                            }`}
                                          >
                                            {isDeviceBannedFlag ? <ShieldCheck size={12} /> : <Smartphone size={12} />}
                                            {isDeviceBannedFlag
                                              ? (language === 'ar' ? 'فك حظر الجوال' : 'Unban Device')
                                              : (language === 'ar' ? 'حظر الجوال من دخول الموقع' : 'Ban Device from Site')}
                                          </button>
                                        )
                                      )}

                                      {isManagerEmail(targetUser.email) && isFounderEmail(user?.email) && (
                                        <span className="text-[10px] text-amber-300/80 font-bold">
                                          {language === 'ar' ? 'صلاحية المؤسس: يقدر يحظر المدير' : 'Founder can ban Manager'}
                                        </span>
                                      )}
                                    </div>
                                  )}
                               </div>
                            </div>
                          </div>
                        );
                      });
                  })()}
               </div>
            </div>
          ) : (
            <div className="grid gap-6">
              {reviews.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-white/20 space-y-4 py-20">
                  <MessageSquare size={64} className="opacity-20" />
                  <p className="text-xl font-bold">{language === 'ar' ? 'لا توجد تقييمات' : 'No reviews yet'}</p>
                </div>
              ) : (
                reviews.map((review) => (
                  <div key={review.id} className="bg-white/[0.02] border border-white/10 rounded-[2rem] p-8 hover:bg-white/[0.04] transition-all">
                    <div className="flex justify-between items-start mb-6">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400 font-black">
                          {review.userName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="text-white font-black">{review.userName}</h4>
                          <div className="flex gap-1">
                            {[...Array(5)].map((_, i) => (
                              <Star key={i} size={10} className={i < review.rating ? "fill-amber-500 text-amber-500" : "text-white/10"} />
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`px-3 py-1 rounded-full text-[8px] font-black uppercase ${
                          review.status === 'approved' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                          review.status === 'pending' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                          'bg-red-500/20 text-red-400 border border-red-500/30'
                        }`}>
                          {review.status}
                        </span>
                      </div>
                    </div>

                    <p className="text-white/60 text-sm mb-8 leading-relaxed italic">
                      "{review.comment}"
                    </p>

                    <div className="flex items-center gap-3 pt-6 border-t border-white/5">
                      {review.status === 'pending' && (
                        <>
                          <button
                            disabled={!!processingId}
                            onClick={() => updateReviewStatus(review.id, 'approved')}
                            className="bg-emerald-500 text-slate-950 px-4 py-2 rounded-xl text-[10px] font-black uppercase flex items-center gap-2 hover:bg-white transition-all"
                          >
                            <Check size={14} />
                            {language === 'ar' ? 'موافقة' : 'Approve'}
                          </button>
                          <button
                            disabled={!!processingId}
                            onClick={() => updateReviewStatus(review.id, 'rejected')}
                            className="bg-red-500/20 text-red-400 border border-red-500/30 px-4 py-2 rounded-xl text-[10px] font-black uppercase flex items-center gap-2 hover:bg-red-500 transition-all"
                          >
                            <X size={14} />
                            {language === 'ar' ? 'رفض' : 'Reject'}
                          </button>
                        </>
                      )}
                      
                      <button
                        disabled={!!processingId}
                        onClick={() => {
                          if (reviewToDelete === review.id) {
                            deleteReview(review.id);
                          } else {
                            setReviewToDelete(review.id);
                            setTimeout(() => setReviewToDelete(null), 3000);
                          }
                        }}
                        className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase flex items-center gap-2 transition-all ml-auto ${
                          reviewToDelete === review.id 
                            ? 'bg-red-500 text-white animate-pulse' 
                            : 'bg-white/5 text-white/40 hover:bg-red-500 hover:text-white'
                        }`}
                      >
                        <Trash2 size={14} />
                        {reviewToDelete === review.id 
                          ? (language === 'ar' ? 'تأكيد الحذف؟' : 'Confirm Delete?') 
                          : (language === 'ar' ? 'حذف' : 'Delete')}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
