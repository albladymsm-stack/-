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

export function isFounderOrManager(email?: string | null): boolean {
  return isFounderEmail(email) || isManagerEmail(email);
}

export function canGrantAdditionalAdmin(
  actorEmail?: string | null,
  targetEmail?: string | null,
  targetUid?: string | null,
  alreadyGranted = false
): boolean {
  return isFounderEmail(actorEmail) &&
    Boolean(targetUid && !targetUid.startsWith("__")) &&
    !isPermanentAdminEmail(targetEmail) &&
    !alreadyGranted;
}
