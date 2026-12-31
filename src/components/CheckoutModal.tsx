import { motion, AnimatePresence } from "motion/react";
import { X, CreditCard, CheckCircle2, ShieldCheck, LogIn, Upload, Check, Ticket, ArrowRight, ArrowLeft, Smartphone } from "lucide-react";
import { BookPackage, CartItem, Currency, Language, Coupon } from "../types";
import { CURRENCY_CONFIG } from "../constants";
import React, { useState, useRef } from "react";
import { translations } from "../translations";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { updateDoc, doc, increment, arrayUnion, serverTimestamp } from "firebase/firestore";
import { useFirebase } from "../context/FirebaseContext";
import { ToastType } from "./Toast";
import { ConfirmationResult } from "firebase/auth";
import { paymentService } from "../services/paymentService";
import { verifyBankReceipt } from "../services/geminiService";
import { notifyNewBookOrderPending } from "../utils/adminNotifications";

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  cartItems: CartItem[];
  activePackage?: BookPackage | null;
  total: number;
  currency: Currency;
  language: Language;
  showToast: (message: string, type: ToastType) => void;
  agreedToPolicy: boolean;
  onPolicyAgreedChange: (agreed: boolean) => void;
}

export default function CheckoutModal({ isOpen, onClose, onSuccess, cartItems, activePackage, total, currency, language, showToast, agreedToPolicy, onPolicyAgreedChange }: CheckoutModalProps) {
  const [step, setStep] = useState<"auth" | "details" | "processing" | "success">("auth");
  const [paymentMethod, setPaymentMethod] = useState<"bank">("bank");
  const [showPolicyOverlay, setShowPolicyOverlay] = useState(false);
  const [formData, setFormData] = useState({ fullName: "", email: "", cardNumber: "", expiry: "", cvc: "" });
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [cardError, setCardError] = useState("");
  const [receiptImage, setReceiptImage] = useState<File | null>(null);
  const [isVerifyingReceipt, setIsVerifyingReceipt] = useState(false);
  const [aiRejectionMessage, setAiRejectionMessage] = useState("");
  const [savedOrderStatus, setSavedOrderStatus] = useState<"pending" | "pending_manual_review">("pending");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { user, profile, myOrders, login, createOrder, requestNotificationPermission } = useFirebase();
  const t = translations[language];

  const convert = (price: number) => {
    return price * CURRENCY_CONFIG[currency].rate;
  };

  const symbol = CURRENCY_CONFIG[currency].symbol;

  // Reset state when modal opens
  React.useEffect(() => {
    if (isOpen) {
      if (user) {
        setStep("details");
        setFormData(prev => ({ ...prev, email: user.email || "" }));
      } else {
        setStep("auth");
      }
      setCardError("");
      setAiRejectionMessage("");
      setSavedOrderStatus("pending");
      setReceiptImage(null);
      setCouponInput("");
      setAppliedCoupon(null);
      setIsValidatingCoupon(false);
      onPolicyAgreedChange(false);
    }
  }, [isOpen, user]);

  const handleGoogleLogin = async () => {
    setIsAuthLoading(true);
    try {
      await login();
      setStep("details");
    } finally {
      setIsAuthLoading(false);
    }
  };

  const formatCardNumber = (value: string) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
    const matches = v.match(/\d{4,16}/g);
    const match = matches && matches[0] || '';
    const parts = [];

    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4));
    }

    if (parts.length) {
      return parts.join(' ');
    } else {
      return v;
    }
  };

  const formatExpiry = (value: string) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
    if (v.length >= 2) {
      return v.substring(0, 2) + '/' + v.substring(2, 4);
    }
    return v;
  };

  const getCardType = (number: string) => {
    const cleanNum = number.replace(/\s/g, '');
    if (cleanNum.startsWith('4')) return 'Visa';
    if (cleanNum.startsWith('5')) return 'MasterCard';
    if (cleanNum.startsWith('34') || cleanNum.startsWith('37')) return 'Amex';
    if (cleanNum.match(/^6/)) return 'Mada';
    return '';
  };

  const cardType = getCardType(formData.cardNumber);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type || !file.type.startsWith("image/")) {
        showToast("يرجى إرفاق ملف صورة صالح فقط (JPG, PNG, WebP).", "error");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast("حجم الصورة كبير جداً (الحد الأقصى 5 ميجابايت).", "error");
        return;
      }
      setAiRejectionMessage("");
      setReceiptImage(file);
      showToast("تم إرفاق صورة الإيصال بنجاح.", "success");
    }
  };

  const validateCard = () => {
    if (paymentMethod === 'bank') return true;
    const cleanNum = formData.cardNumber.replace(/\s/g, '');
    
    // Basic presence checks
    if (!formData.fullName || (!user?.email && !formData.email) || !formData.cardNumber || !formData.expiry || !formData.cvc) {
      setCardError(language === 'ar' ? "يرجى إكمال جميع الحقول" : "Please complete all fields");
      return false;
    }

    if (formData.fullName.trim().length < 3) {
      setCardError(language === 'ar' ? "يرجى كتابة الاسم الموجود على البطاقة" : "Please enter the name on the card");
      return false;
    }

    const englishNameRegex = /^[a-zA-Z\s]+$/;
    if (!englishNameRegex.test(formData.fullName)) {
      setCardError(language === 'ar' ? "يجب كتابة اسم حامل البطاقة باللغة الإنجليزية فقط" : "Cardholder name must be in English only");
      return false;
    }

    // Luhn Algorithm
    let sum = 0;
    let shouldDouble = false;
    for (let i = cleanNum.length - 1; i >= 0; i--) {
      let digit = parseInt(cleanNum.charAt(i));
      if (shouldDouble) {
        if ((digit *= 2) > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }

    const isCardValid = (sum % 10) === 0 && cleanNum.length === 16 && /^[0-9]+$/.test(cleanNum);
    
    if (!isCardValid) {
      setCardError(language === 'ar' ? "رقم البطاقة يجب أن يكون 16 رقماً (بالأرقام الإنجليزية)" : "Card number must be exactly 16 digits (English numbers only)");
      return false;
    }

    // Expiry validation
    const expiryRegex = /^(0[1-9]|1[0-2])\/([0-9]{2})$/;
    const match = formData.expiry.match(expiryRegex);
    if (!match) {
      setCardError(language === 'ar' ? "تاريخ الانتهاء غير صالح (MM/YY)" : "Invalid expiry date (MM/YY)");
      return false;
    }

    const month = parseInt(match[1]);
    const year = parseInt(match[2]) + 2000;
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    if (year < currentYear || (year === currentYear && month < currentMonth)) {
      setCardError(language === 'ar' ? "تاريخ انتهاء البطاقة منتهي" : "Card has expired");
      return false;
    }

    // CVV validation
    if (formData.cvc.length < 3) {
      setCardError(language === 'ar' ? "رمز الأمان غير صالح" : "Invalid CVC");
      return false;
    }

    setCardError("");
    return true;
  };

  const handleApplyCoupon = async () => {
    if (!couponInput.trim()) return;
    if (!user) {
      showToast("يرجى تسجيل الدخول أولاً للتحقق من الكوبون.", "error");
      return;
    }
    setIsValidatingCoupon(true);
    try {
      const idToken = await user.getIdToken();
      const response = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          code: couponInput.trim().toUpperCase(),
          subtotal: convert(activePackage ? activePackage.price : total),
          currency,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.valid !== true || !result?.coupon) {
        showToast(result?.error || "كود الخصم غير صحيح أو غير متاح لهذا الحساب.", "error");
        setAppliedCoupon(null);
        return;
      }
      setAppliedCoupon(result.coupon as Coupon);
      showToast("تم تطبيق الكوبون والتحقق منه بأمان.", "success");
    } catch (error) {
      console.error("Coupon validation error:", error);
      showToast("تعذر التحقق من كود الخصم حالياً.", "error");
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const effectiveTotal = activePackage ? activePackage.price : total;

  const calculateDiscount = () => {
    if (!appliedCoupon) return 0;
    const subtotal = convert(effectiveTotal);
    if (appliedCoupon.type === 'percentage') {
      return Math.min(subtotal, (subtotal * appliedCoupon.value) / 100);
    } else {
      return Math.min(subtotal, convert(appliedCoupon.value));
    }
  };

  const finalTotal = Math.max(0, convert(effectiveTotal) - calculateDiscount());

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const base64String = (reader.result as string).split(',')[1];
        resolve(base64String);
      };
      reader.onerror = error => reject(error);
    });
  };

  const compressReceiptPreview = (file: File): Promise<string | null> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 960;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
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
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          let dataUrl = canvas.toDataURL("image/jpeg", 0.7);
          if (dataUrl.length > 350000) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.45);
          }
          resolve(dataUrl.length <= 380000 ? dataUrl : null);
        };
        img.onerror = () => resolve(null);
        img.src = reader.result as string;
      };
      reader.onerror = () => resolve(null);
    });
  };

  const formatAiFailureReasonInArabic = (aiErr: unknown): string => {
    const rawMsg = aiErr instanceof Error ? aiErr.message : String(aiErr || "");
    const lower = rawMsg.toLowerCase();

    if (lower.includes("gemini_api_key") || lower.includes("not configured") || lower.includes("api key")) {
      return "تعذر الفحص الآلي بسبب عدم توفر مفتاح خدمة الذكاء الاصطناعي، يرجى المراجعة اليدوية.";
    }
    if (
      lower.includes("failed to fetch") ||
      lower.includes("network") ||
      lower.includes("timeout") ||
      lower.includes("econnreset") ||
      lower.includes("load failed")
    ) {
      return "تعذر الفحص الآلي بسبب خطأ في الاتصال بالشبكة، يرجى المراجعة اليدوية.";
    }
    if (lower.includes("429") || lower.includes("quota") || lower.includes("resource_exhausted")) {
      return "تعذر الفحص الآلي بسبب تجاوز حد الطلبات المؤقت، يرجى المراجعة اليدوية.";
    }
    if (lower.includes("500") || lower.includes("502") || lower.includes("503") || lower.includes("504")) {
      return "تعذر الفحص الآلي بسبب عطل مؤقت في خدمة الذكاء الاصطناعي، يرجى المراجعة اليدوية.";
    }
    if (/[\u0600-\u06FF]/.test(rawMsg)) {
      return `تعذر إتمام الفحص الآلي (${rawMsg.slice(0, 180)})، يرجى المراجعة اليدوية.`;
    }
    return "تعذر الاتصال بخدمة الفحص الذكي حالياً، تم تحويل الطلب للمراجعة اليدوية.";
  };

  const formatArabicRejectionReason = (rawNote?: string): string => {
    const cleaned = (rawNote || "").trim();
    if (cleaned && /[\u0600-\u06FF]/.test(cleaned)) {
      return cleaned.slice(0, 480);
    }
    return "تم رفض الإيصال لعدم تطابق المبلغ أو بيانات التحويل البنكي مع الطلب.";
  };

  const handleOrderSubmission = (orderFormData: {
    customerEmail: string;
    receiptImage: File | null;
    agreedToTerms: boolean;
  }) => {
    if (!orderFormData.receiptImage) {
      return {
        success: false,
        message: "يرجى إرفاق صورة إيصال التحويل لإتمام الطلب.",
      };
    }

    if (!orderFormData.agreedToTerms) {
      return {
        success: false,
        message: "يرجى الموافقة على الشروط والأحكام أولاً.",
      };
    }

    return {
      success: true,
      status: "pending" as const,
      email: orderFormData.customerEmail,
      title: "تم استلام طلبك بنجاح (قيد الانتظار)",
      message:
        "طلبك قيد الانتظار حالياً لمراجعة الحوالة. سيتم إرسال تفاصيل المنتج إلى بريدك الإلكتروني فور الموافقة على الطلب.",
    };
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user) {
      setStep("auth");
      showToast("يجب تسجيل الدخول عبر جوجل أولاً لإتمام الدفع.", "error");
      return;
    }

    const submissionCheck = handleOrderSubmission({
      customerEmail: user.email || formData.email || "",
      receiptImage,
      agreedToTerms: agreedToPolicy,
    });

    if (!submissionCheck.success) {
      showToast(submissionCheck.message, "error");
      return;
    }

    if (appliedCoupon) {
      try {
        const token = await user.getIdToken();
        const couponResponse = await fetch("/api/coupons/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            code: appliedCoupon.code,
            subtotal: convert(activePackage ? activePackage.price : total),
          }),
        });
        const couponResult = await couponResponse.json().catch(() => ({}));
        if (!couponResponse.ok || couponResult?.valid !== true) {
          setAppliedCoupon(null);
          showToast(couponResult?.error || "لم يعد هذا الكوبون صالحاً للاستخدام.", "error");
          return;
        }
      } catch {
        showToast("تعذر إعادة التحقق من الكوبون. حاول مرة أخرى.", "error");
        return;
      }
    }

    setAiRejectionMessage("");
    setStep("processing");

    try {
      const expandedBookIds = activePackage
        ? activePackage.books.map((b) => b.id)
        : cartItems.flatMap((item) =>
            Array.from({ length: Math.max(1, item.quantity || 1) }, () => item.id)
          );
      const idToken = await user.getIdToken();

      let transactionId = "BANK_TRANSFER_PENDING";
      let orderStatus: "pending" | "pending_manual_review" | "rejected" = "pending";
      let aiNote = "";
      let rejectionReason = "";
      let manualReviewReason = "";
      let verifiedTotal = finalTotal;
      let receiptPreview: string | null = null;

      if (paymentMethod === "bank" && receiptImage) {
        setIsVerifyingReceipt(true);
        try {
          receiptPreview = await compressReceiptPreview(receiptImage);
          const base64 = await fileToBase64(receiptImage);

          const verification = await verifyBankReceipt(
            base64,
            finalTotal,
            currency,
            "ar",
            receiptImage.type || "image/jpeg",
            {
              idToken,
              bookIds: expandedBookIds,
              packageId: activePackage?.id || null,
              couponCode: appliedCoupon?.code || null,
            }
          );

          if (typeof verification.expectedAmount === "number" && verification.expectedAmount > 0) {
            verifiedTotal = verification.expectedAmount;
          }

          if (verification.accepted || (verification.isValid && verification.confidence > 0.8)) {
            orderStatus = "pending";
            transactionId = verification.transactionId || "AI_VERIFIED_" + Date.now();
            aiNote = formatArabicRejectionReason(verification.note || verification.reason);
            if (!verification.note && !verification.reason) {
              aiNote = "تم التحقق من الإيصال مبدئياً بنجاح.";
            }
          } else {
            orderStatus = "rejected";
            transactionId = verification.transactionId || "AI_REJECTED_" + Date.now();
            rejectionReason = formatArabicRejectionReason(verification.note || verification.reason);
            aiNote = rejectionReason;
          }
        } catch (aiErr: unknown) {
          console.error("AI Verification failed, falling back to manual review:", aiErr);
          orderStatus = "pending_manual_review";
          transactionId = "MANUAL_REVIEW_" + Date.now();
          manualReviewReason = formatAiFailureReasonInArabic(aiErr);
          aiNote = manualReviewReason;
        } finally {
          setIsVerifyingReceipt(false);
        }
      }

      const createdOrderId = await createOrder(
        {
          customerName: user.displayName || "عميل",
          customerEmail: user.email || "",
          bookIds: Array.from(new Set(expandedBookIds)),
          total: verifiedTotal,
          subtotal: convert(effectiveTotal),
          discountAmount: calculateDiscount(),
          couponCode: appliedCoupon?.code || null,
          currency,
          paymentMethod: "bank",
          transactionId,
          aiNote,
          ...(rejectionReason ? { rejectionReason } : {}),
          ...(manualReviewReason ? { manualReviewReason } : {}),
          ...(receiptPreview ? { receiptImage: receiptPreview } : {}),
        },
        orderStatus
      );

      if (orderStatus === "pending" || orderStatus === "pending_manual_review") {
        const productNameSummary = activePackage
          ? `بكج: ${activePackage.name}`.slice(0, 280)
          : cartItems
              .map((item) => item.title)
              .filter(Boolean)
              .join("، ")
              .slice(0, 280) || "منتج رقمي";

        void notifyNewBookOrderPending(
          {
            id: createdOrderId || transactionId,
            customerName: user.displayName || user.email || "عميل",
            customerEmail: user.email || "",
            bookTitle: productNameSummary,
            amount: verifiedTotal,
            currency,
          },
          idToken
        );
      }

      if (orderStatus === "rejected") {
        const rejectText = `تم رفض الإيصال: ${rejectionReason} تم حفظ الطلب في قسم الطلبات المرفوضة.`;
        setAiRejectionMessage(rejectText);
        setStep("details");
        showToast(rejectText, "error");
        return;
      }

      // Redeem coupon usage on the server in an atomic transaction.
      if (appliedCoupon) {
        const redeemToken = await user.getIdToken();
        const redeemResponse = await fetch("/api/coupons/redeem", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${redeemToken}`,
          },
          body: JSON.stringify({ orderId: createdOrderId }),
        });
        const redeemResult = await redeemResponse.json().catch(() => ({}));
        if (!redeemResponse.ok || redeemResult?.redeemed !== true) {
          setStep("details");
          showToast(redeemResult?.error || "تعذر تسجيل استخدام الكوبون. تواصل مع الدعم قبل إعادة الطلب.", "error");
          return;
        }
      }

      // Clear cart on success
      onSuccess();

      setSavedOrderStatus(orderStatus);
      setStep("success");
      showToast(
        orderStatus === "pending_manual_review"
          ? "تم إرسال طلبك بنجاح وحفظه بحالة قيد المراجعة اليدوية بسبب تعذر الفحص الآلي حالياً."
          : "تم تحليل الإيصال بنجاح، ووصل طلبك للمراجعة وتأكيد الدفع.",
        "success"
      );
    } catch (error) {
      console.error("Payment submission failed:", error);
      setStep("details");
      showToast("فشل إرسال الطلب. يرجى المحاولة مرة أخرى.", "error");
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <motion.div
          initial={{ opacity: 0, scale: 0.9, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 20 }}
          className="bg-slate-900 border border-white/10 rounded-[2rem] sm:rounded-[3rem] shadow-2xl w-full max-w-lg overflow-hidden relative max-h-[90vh] flex flex-col"
          dir={t.dir}
        >
          <div className={`absolute top-0 ${t.dir === 'rtl' ? 'right-0' : 'left-0'} w-64 h-64 bg-emerald-500/10 blur-[100px] pointer-events-none`}></div>

          <div className="p-6 sm:p-8 flex justify-between items-center border-b border-white/5 relative z-10 shrink-0">
            <h2 className="text-xl sm:text-2xl font-black text-white px-2">
              {language === 'ar' ? 'إتمام الشراء ' : 'Secure '} 
              <span className="text-emerald-400">{language === 'ar' ? 'الآمن' : 'Checkout'}</span>
            </h2>
            <button onClick={onClose} className="w-10 h-10 flex items-center justify-center bg-white/5 border border-white/10 rounded-full text-white/40 hover:text-white transition-colors">
              <X size={20} />
            </button>
          </div>

          <div className="p-6 sm:p-10 relative z-10 overflow-y-auto no-scrollbar">
            {step === "auth" && !user && (
              <div className="py-4 sm:py-8 flex flex-col items-center text-center space-y-6">
                <div className="w-16 h-16 sm:w-20 sm:h-20 bg-emerald-500/10 rounded-full flex items-center justify-center text-emerald-400 border border-emerald-500/20">
                  <LogIn className="w-8 h-8 sm:w-10 sm:h-10" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-black text-white">{language === 'ar' ? 'تسجيل الدخول للمتابعة' : 'Login to Continue'}</h3>
                  <p className="text-white/40 text-[10px] sm:text-sm leading-relaxed px-4">
                    {language === 'ar' ? 'سجل دخولك عبر جوجل للوصول لمكتبتك.' : 'Login with Google to access your library.'}
                  </p>
                </div>

                <div className="w-full grid grid-cols-1 gap-3 px-2">
                  <button 
                    onClick={handleGoogleLogin} disabled={isAuthLoading}
                    className="w-full h-12 sm:h-14 bg-white/5 border border-white/10 rounded-2xl flex items-center px-6 gap-4 hover:bg-white/10 transition-all group"
                  >
                    <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5 grayscale group-hover:grayscale-0 transition-all" />
                    <span className="text-white font-bold text-xs sm:text-sm">{language === 'ar' ? 'الدخول عبر جوجل' : 'Login with Google'}</span>
                  </button>
                </div>
              </div>
            )}

            {(step === "details" || (step === "auth" && user)) && (
              <div className="space-y-6">
                {paymentMethod === "bank" && (
                  <div className="space-y-6">
                    <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-[1.5rem] sm:rounded-[2rem] p-6 sm:p-8 space-y-6">
                      <div className="flex items-center justify-between border-b border-emerald-500/10 pb-4">
                        <span className="text-white/40 text-[10px] sm:text-xs font-bold uppercase tracking-widest">{language === 'ar' ? 'البنك' : 'Bank'}</span>
                        <span className="text-emerald-400 font-black italic text-xs sm:text-base text-end">مصرف الإنماء - ALINMA</span>
                      </div>
                      <div className="flex flex-col gap-2">
                        <span className="text-white/40 text-[10px] font-bold uppercase tracking-widest">{language === 'ar' ? 'رقم الحساب' : 'Account Number'}</span>
                        <div className="bg-black/20 p-4 rounded-xl flex items-center justify-between group">
                          <p className="text-emerald-400 font-mono font-bold tracking-tighter text-xs sm:text-sm">68200775168000</p>
                          <button onClick={() => {navigator.clipboard.writeText("68200775168000"); showToast("تم نسخ رقم الحساب.", "info")}} className="text-[10px] text-white/20 hover:text-white uppercase font-black transition-colors">{language === 'ar' ? 'نسخ' : 'Copy'}</button>
                        </div>
                      </div>
                      <div className="flex flex-col gap-2">
                        <span className="text-white/40 text-[10px] font-bold uppercase tracking-widest">{language === 'ar' ? 'الاسم المختصر' : 'Short Name'}</span>
                        <p className="text-white font-bold text-base sm:text-lg">مهدي صالح البلادي</p>
                      </div>
                      <div className="flex flex-col gap-2">
                        <span className="text-white/40 text-[10px] font-bold uppercase tracking-widest">{t.checkout.iban}</span>
                        <div className="bg-black/20 p-4 rounded-xl flex items-center justify-between group">
                          <p className="text-emerald-400 font-mono font-bold tracking-tighter text-[10px] sm:text-sm">SA67 0500 0068 2007 7516 8000</p>
                          <button onClick={() => {navigator.clipboard.writeText("SA67 0500 0068 2007 7516 8000"); showToast("تم نسخ الآيبان.", "info")}} className="text-[10px] text-white/20 hover:text-white uppercase font-black transition-colors">{t.checkout.copy}</button>
                        </div>
                      </div>

                      {/* Receipt Upload */}
                      <div className="flex flex-col gap-2 mt-4">
                        <span className="text-white/40 text-[10px] font-bold uppercase tracking-widest">{t.checkout.uploadReceipt}</span>
                        <div 
                          onClick={() => fileInputRef.current?.click()}
                          className={`bg-black/20 p-6 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center gap-3 group ${receiptImage ? 'border-emerald-500/50 bg-emerald-500/5' : 'border-white/10 hover:border-emerald-500/30 hover:bg-white/5'}`}
                        >
                          {receiptImage ? (
                            <div className="flex flex-col items-center gap-2">
                              <CheckCircle2 size={32} className="text-emerald-400" />
                              <span className="text-emerald-400 text-xs font-bold">{t.checkout.uploadSuccess}</span>
                              <span className="text-white/20 text-[8px] font-black uppercase tracking-widest">{receiptImage.name}</span>
                            </div>
                          ) : (
                            <>
                              <div className="w-12 h-12 bg-white/5 rounded-full flex items-center justify-center text-white/20 group-hover:text-emerald-400 transition-colors">
                                <Upload size={24} />
                              </div>
                              <p className="text-[10px] text-white/20 group-hover:text-white/40 transition-colors font-bold uppercase tracking-widest text-center">
                                {language === 'ar' ? 'انقر لإرفاق صورة التحويل' : 'Click to attach transfer receipt'}
                              </p>
                            </>
                          )}
                          <input 
                            type="file" 
                            ref={fileInputRef} 
                            onChange={handleFileChange} 
                            accept="image/*" 
                            className="hidden" 
                          />
                        </div>
                      </div>
                    </div>
                    
                    <div className="p-4 sm:p-6 bg-white/5 rounded-2xl border border-white/5">
                      <p className="text-white/40 text-[10px] sm:text-xs leading-relaxed">
                        {t.checkout.labels.bankNote}
                      </p>
                    </div>

                    {/* Short Conditions Display */}
                    <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl mb-4">
                      <div className="flex items-center gap-2 mb-2 text-amber-400">
                        <ShieldCheck size={14} />
                        <span className="text-[10px] font-black uppercase tracking-widest">{translations[language].policy.terms.title}</span>
                      </div>
                      <ul className="space-y-1.5">
                        <li className="text-[10px] sm:text-xs text-white/70 flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[8px] font-bold shrink-0">1</span>
                          {translations[language].policy.terms.item1}
                        </li>
                        <li className="text-[10px] sm:text-xs text-white/70 flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[8px] font-bold shrink-0">2</span>
                          {translations[language].policy.terms.item2}
                        </li>
                      </ul>
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3 py-4 text-[10px] text-white/30 bg-white/5 rounded-2xl px-6 mt-4 border border-white/5">
                  <ShieldCheck size={16} className="text-emerald-400" />
                  <span className={`uppercase ${language === 'ar' ? 'tracking-normal' : 'tracking-widest'} font-bold`}>{t.checkout.labels.secureNote}</span>
                </div>

              <div className="pt-8 flex flex-col gap-2 border-t border-white/5 mt-4">
                  <div className="bg-white/5 p-4 rounded-2xl border border-white/5 mb-4 space-y-4">
                    <div className="flex items-center gap-2 mb-1">
                      <Ticket size={14} className="text-emerald-400" />
                      <span className="text-[10px] font-black text-white/30 uppercase tracking-widest">{language === 'ar' ? 'كود الخصم' : 'Coupon Code'}</span>
                    </div>
                    <div className="flex gap-2">
                       <input 
                         type="text"
                         value={couponInput}
                         onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                         placeholder="PROMO2024"
                         className="flex-1 bg-slate-950 border border-white/10 rounded-xl px-4 py-2 text-xs text-white focus:border-emerald-500/50 outline-none"
                       />
                       <button 
                         onClick={handleApplyCoupon}
                         disabled={isValidatingCoupon || !couponInput}
                         className="px-4 py-2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl text-[10px] font-black uppercase hover:bg-emerald-500 hover:text-slate-950 transition-all disabled:opacity-50"
                       >
                         {isValidatingCoupon ? '...' : (language === 'ar' ? 'تطبيق' : 'Apply')}
                       </button>
                    </div>
                    {appliedCoupon && (
                      <motion.div 
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="flex items-center justify-between bg-emerald-500/20 px-3 py-2 rounded-lg border border-emerald-500/30"
                      >
                         <span className="text-[10px] text-emerald-400 font-bold uppercase">تم تطبيق الكود {appliedCoupon.code}</span>
                         <button onClick={() => setAppliedCoupon(null)} className="text-emerald-400 hover:text-white"><X size={12} /></button>
                      </motion.div>
                    )}
                  </div>

                  {activePackage && (
                    <div className="bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl mb-3 space-y-1.5">
                      <p className="text-xs font-black text-emerald-400">
                        {language === 'ar' ? `البكج المختار: ${activePackage.name}` : `Selected Bundle: ${activePackage.name}`}
                      </p>
                      <p className="text-[11px] text-white/60">
                        {activePackage.books.map((b) => b.title).join(" + ")}
                      </p>
                    </div>
                  )}

                  <div className="space-y-2 px-2 pb-2">
                    <div className="flex justify-between items-center opacity-50">
                      <p className="text-[10px] font-bold text-white/40 uppercase tracking-widest">{language === 'ar' ? 'المجموع الفرعي' : 'Subtotal'}</p>
                      <p className="text-sm font-bold text-white">{convert(effectiveTotal).toFixed(2)} {symbol}</p>
                    </div>
                    {appliedCoupon && (
                      <div className="flex justify-between items-center text-emerald-400">
                        <p className="text-[10px] font-bold uppercase tracking-widest">{language === 'ar' ? 'الخصم' : 'Discount'}</p>
                        <p className="text-sm font-bold">-{calculateDiscount().toFixed(2)} {symbol}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center px-2">
                    <p className="text-[10px] sm:text-sm font-bold text-white/40 uppercase tracking-widest">{t.nav.total}</p>
                    <p className="text-2xl sm:text-3xl font-black text-emerald-400">{finalTotal.toFixed(2)} {symbol}</p>
                  </div>

                  {/* Policy Checkbox */}
                  <div className="p-6 bg-white/5 rounded-2xl border border-white/5 mt-4">
                    <div 
                      className="flex items-center gap-4 cursor-pointer group"
                      onClick={() => onPolicyAgreedChange(!agreedToPolicy)}
                    >
                      <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all shrink-0 ${agreedToPolicy ? 'bg-emerald-500 border-emerald-500 shadow-lg shadow-emerald-500/20' : 'border-white/10 group-hover:border-emerald-500/50'}`}>
                        {agreedToPolicy && <Check size={14} className="text-slate-950 stroke-[4]" />}
                      </div>
                      <p className="text-[11px] sm:text-xs font-bold text-white/50 group-hover:text-white transition-colors leading-relaxed">
                        {language === 'ar' ? (
                          <>
                            لقد قرأت <span 
                              onClick={(e) => { e.stopPropagation(); setShowPolicyOverlay(true); }}
                              className="text-emerald-400 underline decoration-emerald-500/30 hover:decoration-emerald-500 cursor-pointer"
                            >الشروط وسياسة الاستبدال والاسترجاع</span> وأوافق عليها
                          </>
                        ) : (
                          <>
                            I have read and agree to the <span 
                              onClick={(e) => { e.stopPropagation(); setShowPolicyOverlay(true); }}
                              className="text-emerald-400 underline decoration-emerald-500/30 hover:decoration-emerald-500 cursor-pointer"
                            >terms and the refund/exchange policy</span>
                          </>
                        )}
                      </p>
                    </div>
                    {!agreedToPolicy && (
                      <p className="text-[9px] text-red-500 mt-3 font-black uppercase tracking-widest flex items-center gap-2 px-2">
                        <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"></span>
                        {language === 'ar' ? 'يجب الموافقة على الشروط للمتابعة' : 'Agreement required'}
                      </p>
                    )}
                  </div>

                  {aiRejectionMessage && (
                    <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold leading-relaxed mt-3">
                      {aiRejectionMessage}
                    </div>
                  )}

                  <button 
                    onClick={handleSubmit}
                    disabled={!agreedToPolicy}
                    className={`brand-button w-full h-14 sm:h-16 text-lg sm:text-xl transition-all mt-4 ${!agreedToPolicy ? 'opacity-50 grayscale cursor-not-allowed' : ''}`}
                  >
                    {language === 'ar' ? 'إرسال طلب التأكيد' : 'Send Confirmation'}
                  </button>
                </div>
              </div>
            )}

            {(step === "processing" || isVerifyingReceipt) && (
              <div className="py-20 flex flex-col items-center justify-center text-center space-y-8">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                  className="w-20 h-20 border-4 border-emerald-500/10 border-t-emerald-500 rounded-full flex items-center justify-center"
                >
                   {isVerifyingReceipt && (
                     <div className="w-10 h-10 bg-emerald-500/20 rounded-full animate-pulse" />
                   )}
                </motion.div>
                <div className="space-y-3">
                  <h3 className="text-2xl font-black text-white">
                    {isVerifyingReceipt 
                      ? (language === 'ar' ? 'جاري فحص الإيصال بالذكاء الاصطناعي...' : 'AI Checking Receipt...')
                      : (language === 'ar' ? 'جاري التحقق...' : 'Processing...')}
                  </h3>
                  <p className="text-white/30 text-xs font-bold uppercase tracking-widest">{language === 'ar' ? 'يرجى عدم إغلاق هذه النافذة' : "Please don't close this window"}</p>
                </div>
              </div>
            )}

            {step === "success" && (
              <div className="py-12 flex flex-col items-center justify-center text-center space-y-8">
                <motion.div
                  initial={{ scale: 0, rotate: -45 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", damping: 10 }}
                  className="w-24 h-24 bg-emerald-500/20 rounded-full flex items-center justify-center border border-emerald-500/30"
                >
                  <CheckCircle2 size={48} className="text-emerald-400" />
                </motion.div>
                <div className="space-y-3">
                  <h3 className="text-2xl sm:text-3xl font-black text-white">
                    {savedOrderStatus === "pending_manual_review"
                      ? "تم استلام طلبك بنجاح (قيد المراجعة اليدوية)"
                      : "تم استلام طلبك بنجاح (قيد الانتظار)"}
                  </h3>
                  <div className="bg-white/5 border border-white/10 p-6 rounded-2xl space-y-2">
                    <p className="text-amber-400 font-black uppercase text-[10px] tracking-widest">
                      {savedOrderStatus === "pending_manual_review"
                        ? "قيد المراجعة اليدوية"
                        : "قيد الانتظار لمراجعة الحوالة"}
                    </p>
                    <p className="text-white/70 text-sm leading-relaxed">
                      {savedOrderStatus === "pending_manual_review"
                        ? "تعذر فحص الإيصال آلياً في الوقت الحالي، وتم حفظ طلبك مع صورة الإيصال ليقوم فريق الإدارة بمراجعته يدوياً وإرسال التفاصيل لبريدك فور الموافقة."
                        : "طلبك قيد الانتظار حالياً لمراجعة الحوالة. سيتم إرسال تفاصيل المنتج إلى بريدك الإلكتروني فور الموافقة على الطلب."}
                    </p>
                  </div>
                </div>
                
                <div className="flex flex-col w-full gap-3 pt-4">
                  {Notification.permission === 'default' && (
                    <button
                      onClick={async () => {
                        await requestNotificationPermission();
                        showToast("تم تفعيل التنبيهات بنجاح.", "success");
                      }}
                      className="w-full h-14 bg-indigo-500/10 border border-indigo-500/30 rounded-2xl flex items-center justify-center gap-3 text-indigo-400 font-black hover:bg-indigo-500/20 transition-all"
                    >
                      <Smartphone size={20} />
                      تفعيل تنبيهات القبول/الرفض
                    </button>
                  )}
                  <button
                    onClick={onClose}
                    className="brand-button w-full h-16 text-xl"
                  >
                    {language === 'ar' ? 'العودة للمتجر' : 'Back to Store'}
                  </button>
                  <p className="text-[10px] text-white/20 uppercase font-black tracking-widest italic">{language === 'ar' ? 'بإمكانك متابعة حالة الطلب من ملفك الشخصي' : 'Follow order status in your profile'}</p>
                </div>
              </div>
            )}
          </div>

          {/* Policy Overlay */}
          <AnimatePresence>
            {showPolicyOverlay && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-[60] bg-slate-900 flex flex-col pt-12"
              >
                <div className="flex justify-between items-center px-8 mb-8">
                  <h3 className="text-xl font-black text-white">{translations[language].policy.title}</h3>
                  <button 
                    onClick={() => setShowPolicyOverlay(false)}
                    className="w-10 h-10 flex items-center justify-center bg-white/5 rounded-full text-white/40 hover:text-white transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
                
                <div className="flex-1 overflow-y-auto px-8 pb-12 space-y-8 no-scrollbar">
                  <div className="space-y-4">
                    <h4 className="text-emerald-400 font-black text-xs uppercase tracking-[0.2em]">{translations[language].policy.exchange.title}</h4>
                    <p className="text-white/60 text-sm leading-relaxed">{translations[language].policy.exchange.content}</p>
                  </div>
                  
                  <div className="space-y-4">
                    <h4 className="text-red-400 font-black text-xs uppercase tracking-[0.2em]">{translations[language].policy.refund.title}</h4>
                    <p className="text-white/60 text-sm leading-relaxed">{translations[language].policy.refund.content}</p>
                  </div>

                  <div className="space-y-6 pt-6 border-t border-white/5">
                    <h4 className="text-white font-black text-xs uppercase tracking-[0.2em]">{translations[language].policy.terms.title}</h4>
                    <div className="space-y-4">
                      <div className="flex gap-4 items-start bg-white/5 p-4 rounded-xl">
                        <span className="w-5 h-5 bg-emerald-500 rounded-full text-[10px] flex items-center justify-center text-slate-950 font-black shrink-0">1</span>
                        <p className="text-white/80 text-xs font-bold">{translations[language].policy.terms.item1}</p>
                      </div>
                      <div className="flex gap-4 items-start bg-white/5 p-4 rounded-xl">
                        <span className="w-5 h-5 bg-emerald-500 rounded-full text-[10px] flex items-center justify-center text-slate-950 font-black shrink-0">2</span>
                        <p className="text-white/80 text-xs font-bold">{translations[language].policy.terms.item2}</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-8 border-t border-white/5">
                  <button 
                    onClick={() => setShowPolicyOverlay(false)}
                    className="brand-button w-full h-14 text-sm"
                  >
                    {language === 'ar' ? 'فهمت ذلك' : 'Got it'}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
