import { Language } from "../types";

export const FOUNDER_EMAIL = "albladymsm@gmail.com";
export const MANAGER_EMAIL = "bjh788822@gmail.com";

export const PERMANENT_ADMINS = [
  FOUNDER_EMAIL.toLowerCase(),
  MANAGER_EMAIL.toLowerCase(),
];

export type UserRoleKey = "founder" | "manager" | "user";

export interface UserRoleInfo {
  roleKey: UserRoleKey;
  roleLabel: string;
  isPermanentAdmin: boolean;
  isAdmin: boolean;
  canBeBanned: boolean;
}

export function isFounderEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase() === FOUNDER_EMAIL.toLowerCase();
}

export function isManagerEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase() === MANAGER_EMAIL.toLowerCase();
}

export function isPermanentAdminEmail(email?: string | null): boolean {
  const normalized = String(email || "").trim().toLowerCase();
  return PERMANENT_ADMINS.includes(normalized);
}

/**
 * تحديد دور المستخدم وصلاحياته الدائمة
 */
export function getUserRoleInfo(email?: string | null): UserRoleInfo {
  const normalized = String(email || "").trim().toLowerCase();

  if (normalized === FOUNDER_EMAIL.toLowerCase()) {
    return {
      roleKey: "founder",
      roleLabel: "المؤسس",
      isPermanentAdmin: true,
      isAdmin: true,
      canBeBanned: false, // لا يمكن لأحد حظر المؤسس أبداً
    };
  }

  if (normalized === MANAGER_EMAIL.toLowerCase()) {
    return {
      roleKey: "manager",
      roleLabel: "المدير",
      isPermanentAdmin: true,
      isAdmin: true,
      canBeBanned: true, // يمكن للمؤسس حظر المدير، بينما المدير لا يقدر يحظر المؤسس
    };
  }

  return {
    roleKey: "user",
    roleLabel: "مستخدم",
    isPermanentAdmin: false,
    isAdmin: false,
    canBeBanned: true,
  };
}

/**
 * ترجِع الاسم المعروض للمستخدم في لوحة التحكم وتبويب المستخدمين:
 * - للمؤسس يظهر "المؤسس" (بدون إظهار الإيميل)
 * - للمدير يظهر "المدير" (بدون إظهار الإيميل)
 * - لبقية المستخدمين يظهر البريد أو الاسم المعتاد
 */
export function getDisplayIdentityForAdmin(
  user?: { email?: string | null; name?: string | null } | null,
  language: Language = "ar"
): string {
  const email = String(user?.email || "").trim().toLowerCase();

  if (email === FOUNDER_EMAIL.toLowerCase()) {
    return language === "ar" ? "المؤسس" : "Founder";
  }

  if (email === MANAGER_EMAIL.toLowerCase()) {
    return language === "ar" ? "المدير" : "Manager";
  }

  return user?.name || user?.email || (language === "ar" ? "مستخدم" : "User");
}

/**
 * التحقق مما إذا كان المستخدم الحالي يملك صلاحية الأدمن (بشكل دائم للمؤسس والمدير)
 */
export function hasAdminAccess(
  user?: { email?: string | null; isAdmin?: boolean; role?: string } | null
): boolean {
  const email = String(user?.email || "").trim().toLowerCase();
  if (PERMANENT_ADMINS.includes(email)) return true;
  return Boolean(user?.isAdmin || user?.role === "admin");
}

/**
 * منع إزالة صلاحية الأدمن عن المؤسس والمدير مدى الحياة
 */
export function enforcePermanentAdmins<T extends object>(
  users: T[] = []
): T[] {
  return users.map((u): T => {
    const email = String((u as { email?: string })?.email || "").trim().toLowerCase();
    if (email === FOUNDER_EMAIL.toLowerCase()) {
      return {
        ...u,
        role: "founder",
        roleLabel: "المؤسس",
        isAdmin: true,
        isPermanentAdmin: true,
        isBanned: false, // المؤسس لا يُحظر أبداً
        bannedAt: null,
      } as T;
    }
    if (email === MANAGER_EMAIL.toLowerCase()) {
      return {
        ...u,
        role: "manager",
        roleLabel: "المدير",
        isAdmin: true,
        isPermanentAdmin: true,
      } as T;
    }
    return u;
  });
}

/**
 * فحص إمكانية حظر مستهدف بواسطة الفاعل الحالي:
 * - لا يمكن حظر المؤسس أبداً من أي شخص (بما فيهم المدير)
 * - المؤسس يستطيع حظر المدير، لكن المدير لا يستطيع حظر المؤسس
 */
export function canActorBanTarget(
  actorEmail?: string | null,
  targetEmail?: string | null,
  language: Language = "ar"
): { allowed: boolean; reason: string } {
  const actor = String(actorEmail || "").trim().toLowerCase();
  const target = String(targetEmail || "").trim().toLowerCase();

  if (!target) {
    return {
      allowed: false,
      reason: language === "ar" ? "بريد غير صالح." : "Invalid email.",
    };
  }

  // حماية المؤسس من الحظر من أي أحد
  if (target === FOUNDER_EMAIL.toLowerCase()) {
    return {
      allowed: false,
      reason:
        language === "ar"
          ? "لا يمكن حظر المؤسس نهائياً."
          : "The Founder cannot be banned.",
    };
  }

  // منع حظر النفس
  if (actor && target === actor) {
    return {
      allowed: false,
      reason:
        language === "ar"
          ? "لا يمكنك حظر حسابك."
          : "You cannot ban your own account.",
    };
  }

  // حماية المدير من الحظر من غير المؤسس
  if (
    target === MANAGER_EMAIL.toLowerCase() &&
    actor !== FOUNDER_EMAIL.toLowerCase()
  ) {
    return {
      allowed: false,
      reason:
        language === "ar"
          ? "المؤسس فقط يمتلك صلاحية حظر المدير."
          : "Only the Founder can ban the Manager.",
    };
  }

  // فقط المؤسس أو المدير (الأدمن المخوّل) يمكنه الحظر
  const actorInfo = getUserRoleInfo(actor);
  if (!actorInfo.isAdmin) {
    return {
      allowed: false,
      reason:
        language === "ar"
          ? "غير مصرح لك بتنفيذ الحظر."
          : "You are not authorized to ban users.",
    };
  }

  return { allowed: true, reason: "" };
}

export const ADMIN_SECRET_CODE = "ADMIN2026";
export const MAX_WRONG_ADMIN_ATTEMPTS = 2;

/**
 * تحديد ما إذا كان الحساب هو المؤسس أو المدير
 */
export function isFounderOrManager(email?: string | null): boolean {
  const e = String(email || "").trim().toLowerCase();
  return (
    e === FOUNDER_EMAIL.toLowerCase() || e === MANAGER_EMAIL.toLowerCase()
  );
}

/**
 * إخفاء زر رمز الأدمن للمستخدم العادي (يُعرض فقط للمؤسس والمدير)
 */
export function shouldShowAdminCodeButton(
  user?: { email?: string | null } | null
): boolean {
  return isFounderOrManager(user?.email);
}

export interface SearchAdminUserState {
  email?: string | null;
  role?: string;
  isAdmin?: boolean;
  isBanned?: boolean;
  banReason?: string;
  wrongAdminAttempts?: number;
  pendingAdminAttempt?: boolean;
}

export interface SearchWithAdminCodeResult {
  mode: "search" | "admin_granted" | "wrong_code" | "banned";
  query: string;
  blocked: boolean;
  promoted: boolean;
  attempts?: number;
  remaining?: number;
  message?: string;
}

/**
 * معالجة البحث:
 * - إذا كتب رمز الأدمن الصحيح -> يترقى إلى أدمن وتظهر لوحة التحكم
 * - إذا كان يحاول كتابة رمز أدمن خاطئ -> يحسب المحاولات وبعد محاولتين خاطئتين يُحظر من الموقع
 * - وإلا -> بحث عادي عن الكتب
 */
export function handleSearchWithAdminCode({
  query,
  user,
  setUser,
  onBanUser,
  onOpenAdminPanel,
  extraValidCode,
  language = "ar",
}: {
  query: string;
  user?: SearchAdminUserState | null;
  setUser?: (updated: SearchAdminUserState) => void;
  onBanUser?: (bannedUser: SearchAdminUserState) => void;
  onOpenAdminPanel?: () => void;
  extraValidCode?: string;
  language?: Language;
}): SearchWithAdminCodeResult {
  const trimmed = String(query || "").trim();
  if (!trimmed) {
    return { mode: "search", query: "", blocked: false, promoted: false };
  }

  const isExactSecret =
    trimmed === ADMIN_SECRET_CODE ||
    (Boolean(extraValidCode) && trimmed === String(extraValidCode).trim());

  // 1. إدخال رمز الأدمن الصحيح
  if (isExactSecret) {
    const updatedUser: SearchAdminUserState = {
      ...(user || {}),
      isAdmin: true,
      role: isFounderOrManager(user?.email) ? user?.role : "admin",
      wrongAdminAttempts: 0,
    };

    if (typeof setUser === "function") {
      setUser(updatedUser);
    }

    try {
      localStorage.setItem("currentUser", JSON.stringify(updatedUser));
    } catch (err) {
      console.error("تعذر حفظ صلاحية الأدمن:", err);
    }

    if (typeof onOpenAdminPanel === "function") {
      onOpenAdminPanel();
    }

    return {
      mode: "admin_granted",
      query: "",
      blocked: false,
      promoted: true,
      message:
        language === "ar"
          ? "تم تفعيل صلاحية الأدمن وظهور لوحة التحكم."
          : "Admin access activated. Dashboard is now visible.",
    };
  }

  // 2. محاولة إدخال رمز شبيه برمز الأدمن (أو فشل التحقق من رمز الأدمن)
  const looksLikeAdminCodeAttempt =
    /^(admin|adm|رمز|كود)/i.test(trimmed) ||
    Boolean(user?.pendingAdminAttempt);

  if (looksLikeAdminCodeAttempt && !isFounderOrManager(user?.email)) {
    const currentAttempts = Number(user?.wrongAdminAttempts || 0) + 1;
    const remaining = Math.max(0, MAX_WRONG_ADMIN_ATTEMPTS - currentAttempts);

    if (currentAttempts >= MAX_WRONG_ADMIN_ATTEMPTS) {
      const bannedUser: SearchAdminUserState = {
        ...(user || {}),
        isBanned: true,
        banReason: "إدخال رمز الأدمن بشكل خاطئ مرتين في البحث.",
        wrongAdminAttempts: currentAttempts,
      };

      if (typeof setUser === "function") {
        setUser(bannedUser);
      }

      try {
        localStorage.setItem("currentUser", JSON.stringify(bannedUser));
        localStorage.setItem("siteBanned", "true");
      } catch (err) {
        console.error("تعذر تطبيق الحظر:", err);
      }

      if (typeof onBanUser === "function") {
        onBanUser(bannedUser);
      }

      return {
        mode: "banned",
        query: "",
        blocked: true,
        promoted: false,
        attempts: currentAttempts,
        remaining: 0,
        message:
          language === "ar"
            ? "تم حظرك من الموقع بسبب إدخال رمز الأدمن مرتين بشكل خاطئ."
            : "You have been banned from the site after 2 wrong admin code attempts.",
      };
    }

    const updatedUser: SearchAdminUserState = {
      ...(user || {}),
      wrongAdminAttempts: currentAttempts,
    };

    if (typeof setUser === "function") {
      setUser(updatedUser);
    }

    try {
      localStorage.setItem("currentUser", JSON.stringify(updatedUser));
    } catch (err) {
      console.error("تعذر تحديث عدد المحاولات:", err);
    }

    return {
      mode: "wrong_code",
      query: "",
      blocked: false,
      promoted: false,
      attempts: currentAttempts,
      remaining,
      message:
        language === "ar"
          ? `رمز الأدمن غير صحيح. المحاولة ${currentAttempts} من ${MAX_WRONG_ADMIN_ATTEMPTS} (متبقي ${remaining}).`
          : `Incorrect admin code. Attempt ${currentAttempts} of ${MAX_WRONG_ADMIN_ATTEMPTS} (${remaining} remaining).`,
    };
  }

  // 3. بحث طبيعي في الكتب
  return {
    mode: "search",
    query: trimmed,
    blocked: false,
    promoted: false,
  };
}

