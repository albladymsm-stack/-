import { Coupon, CouponAudience, Language, Order, UserProfile } from "../types";

export interface CouponUserContext {
  userId: string;
  email?: string;
  isNewAppUser: boolean;
  hasPreviousOrders: boolean;
}

const NEW_USER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function buildCouponUserContext(params: {
  uid?: string | null;
  email?: string | null;
  creationTime?: string | null;
  myOrders?: Order[];
  profile?: UserProfile | null;
}): CouponUserContext {
  const userId = String(params.uid || "").trim();
  const normalizedEmail = String(params.email || "").trim().toLowerCase();
  const orders = params.myOrders || [];
  const ownedCount = params.profile?.ownedBookIds?.length ?? 0;

  const hasPreviousOrders =
    orders.some(
      (o) =>
        o.status === "approved" ||
        o.status === "pending" ||
        o.status === "pending_manual_review"
    ) || ownedCount > 0;

  const creationMs = params.creationTime
    ? new Date(params.creationTime).getTime()
    : NaN;

  const isRecentAccount = Number.isFinite(creationMs)
    ? Date.now() - creationMs <= NEW_USER_WINDOW_MS
    : true;

  const isNewAppUser = !hasPreviousOrders && isRecentAccount;

  return {
    userId,
    email: normalizedEmail,
    isNewAppUser,
    hasPreviousOrders,
  };
}

export function validateCouponForUser(
  coupon: Coupon | undefined,
  user: CouponUserContext
): { valid: boolean; message: string } {
  if (!coupon || !coupon.active) {
    return { valid: false, message: "رمز الكوبون غير صحيح أو غير مفعل." };
  }

  if (coupon.expiryDate && new Date(coupon.expiryDate) < new Date(new Date().setHours(0, 0, 0, 0))) {
    return { valid: false, message: "هذا الكود منتهي الصلاحية." };
  }

  if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
    return { valid: false, message: "وصل هذا الكود للحد الأقصى للاستخدام." };
  }

  const usedList = Array.isArray(coupon.usedBy) ? coupon.usedBy : [];
  const alreadyUsed =
    (user.userId && usedList.includes(user.userId)) ||
    (user.email && usedList.some((entry) => entry.toLowerCase() === user.email));

  // قاعدة إلزامية: استخدام الكوبون مرة واحدة فقط لكل مستخدم
  if (alreadyUsed) {
    return {
      valid: false,
      message: "لقد قمت باستخدام هذا الكوبون مسبقاً، ولا يمكن استخدامه أكثر من مرة.",
    };
  }

  const audience: CouponAudience = coupon.audience || "all_users";

  if (audience === "new_users" && !user.isNewAppUser) {
    return {
      valid: false,
      message: "هذا الكوبون مخصص للعملاء الجدد في التطبيق فقط.",
    };
  }

  if (audience === "first_order" && user.hasPreviousOrders) {
    return {
      valid: false,
      message: "هذا الكوبون مخصص لأول طلب في المتجر فقط.",
    };
  }

  return { valid: true, message: "تم تطبيق الكوبون بنجاح." };
}

export function markCouponAsUsed(
  coupons: Coupon[],
  couponId: string,
  userId: string
): Coupon[] {
  return coupons.map((c) => {
    const usedList = Array.isArray(c.usedBy) ? c.usedBy : [];
    return c.id === couponId && !usedList.includes(userId)
      ? { ...c, usedBy: [...usedList, userId] }
      : c;
  });
}

export function getCouponAudienceLabel(
  audience: CouponAudience | undefined,
  language: Language = "ar"
): string {
  const resolved: CouponAudience = audience || "all_users";
  if (language === "en") {
    if (resolved === "first_order") return "First Order Only";
    if (resolved === "new_users") return "New App Users Only";
    return "All Customers";
  }
  if (resolved === "first_order") return "لأول طلب فقط";
  if (resolved === "new_users") return "للجدد في التطبيق فقط";
  return "لكل العملاء";
}
