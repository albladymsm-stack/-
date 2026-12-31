import { Language, UserProfile } from "../types";
import { FOUNDER_EMAIL, MANAGER_EMAIL, canActorBanTarget } from "./roleAndBanGuard";

export type BanType = "email" | "device";

function normEmail(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

function readCookieValue(name: string): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

function writeCookieValue(name: string, value: string): void {
  if (typeof document === "undefined") return;
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax`;
  } catch {
    // ignore cookie errors in restricted contexts
  }
}

export function getOrCreateDeviceId(): string {
  const storageKey = "kutub_device_id";
  const validId = (val?: string | null): val is string =>
    Boolean(val && /^[a-zA-Z0-9_-]{8,128}$/.test(val));

  try {
    const fromStorage = localStorage.getItem(storageKey);
    if (validId(fromStorage)) {
      writeCookieValue(storageKey, fromStorage);
      return fromStorage;
    }
    const fromCookie = readCookieValue(storageKey);
    if (validId(fromCookie)) {
      localStorage.setItem(storageKey, fromCookie);
      return fromCookie;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `dev_${crypto.randomUUID().replace(/-/g, "")}`
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(storageKey, generated);
    writeCookieValue(storageKey, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

function fnv1aHex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * بصمة متصفح/جهاز خفيفة (بدون بيانات شخصية) لتصعيب تجاوز حظر الجهاز عبر مسح localStorage.
 */
export function getDeviceFingerprint(): string {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "";
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const screenInfo =
      typeof screen !== "undefined"
        ? `${screen.width}x${screen.height}x${screen.colorDepth}`
        : "";
    const langs = Array.isArray(navigator.languages)
      ? navigator.languages.join(",")
      : navigator.language || "";
    const raw = [
      navigator.userAgent || "",
      navigator.platform || "",
      langs,
      tz,
      screenInfo,
      String((navigator as { hardwareConcurrency?: number }).hardwareConcurrency || ""),
      String((navigator as { deviceMemory?: number }).deviceMemory || ""),
      String(navigator.maxTouchPoints || 0),
    ].join("|");
    return `fp_${fnv1aHex(raw, 0x811c9dc5)}${fnv1aHex(raw, 0x9e3779b9)}`;
  } catch {
    return "";
  }
}

/**
 * يحدد خيارات الحظر المسموح عرضها تحت صف/بطاقة مستخدم معيّن في قسم "المستخدمون"
 * بناءً على هوية الشخص الفاتح للوحة التحكم (viewerEmail) وهوية المستخدم المستهدف (targetUser)
 */
export function getUserBanOptionsForViewer(
  viewerEmail?: string | null,
  targetUser?: { email?: string | null } | null
): { showEmailBan: boolean; showDeviceBan: boolean } {
  const viewer = normEmail(viewerEmail);
  const target = normEmail(targetUser?.email);

  const isViewerFounder = viewer === normEmail(FOUNDER_EMAIL);
  const isViewerManager = viewer === normEmail(MANAGER_EMAIL);

  const isTargetFounder = target === normEmail(FOUNDER_EMAIL);
  const isTargetManager = target === normEmail(MANAGER_EMAIL);

  // لا يظهر أي حظر تحت المؤسس أبداً (لا للمؤسس ولا للمدير)
  if (isTargetFounder) {
    return {
      showEmailBan: false,
      showDeviceBan: false,
    };
  }

  // إذا كان الفاتح هو المؤسس: يظهر حظر البريد وحظر الجوال للمستخدم العادي وللمدير فقط
  if (isViewerFounder) {
    return {
      showEmailBan: true,
      showDeviceBan: true,
    };
  }

  // إذا كان الفاتح هو المدير: يظهر حظر البريد وحظر الجوال للمستخدم العادي فقط، ولا يظهر تحت المدير ولا تحت المؤسس
  if (isViewerManager) {
    if (isTargetManager) {
      return {
        showEmailBan: false,
        showDeviceBan: false,
      };
    }
    return {
      showEmailBan: true,
      showDeviceBan: true,
    };
  }

  // أي مستخدم آخر غير مخوّل
  return {
    showEmailBan: false,
    showDeviceBan: false,
  };
}

/**
 * تنفيذ حظر/فك حظر البريد الإلكتروني أو الجوال مع التحقق الصارم من الصلاحيات
 */
export function executeBanAction<T extends UserProfile>({
  viewerEmail,
  targetUser,
  banType,
  unban = false,
  users = [],
  setUsers,
  onBanDevice,
  language = "ar",
}: {
  viewerEmail?: string | null;
  targetUser: T;
  banType: BanType;
  unban?: boolean;
  users?: T[];
  setUsers?: (updated: T[]) => void;
  onBanDevice?: (targetUser: T, unban: boolean) => void;
  language?: Language;
}): { ok: boolean; message: string; updatedTarget?: T; missingDeviceIdentifiers?: boolean } {
  const options = getUserBanOptionsForViewer(viewerEmail, targetUser);
  const authCheck = canActorBanTarget(viewerEmail, targetUser?.email, language);
  if (!authCheck.allowed) {
    return {
      ok: false,
      message: authCheck.reason,
    };
  }

  if (banType === "email" && !options.showEmailBan) {
    return {
      ok: false,
      message:
        language === "ar"
          ? "غير مسموح بحظر هذا الحساب."
          : "Banning this account is not allowed.",
    };
  }

  if (banType === "device" && !options.showDeviceBan) {
    return {
      ok: false,
      message:
        language === "ar"
          ? "غير مسموح بحظر جوال هذا الحساب."
          : "Banning this device is not allowed.",
    };
  }

  const targetEmail = normEmail(targetUser?.email);
  const targetUid = targetUser?.uid;
  let updatedTarget: T | undefined;

  const updatedUsers = users.map((u) => {
    const isMatch = targetUid && u.uid ? u.uid === targetUid : normEmail(u.email) === targetEmail;
    if (!isMatch) return u;

    const nextEmailBanned =
      banType === "email" ? !unban : Boolean(u.emailBanned);
    const nextDeviceBanned =
      banType === "device" ? !unban : Boolean(u.deviceBanned);
    const nextIsBanned = nextEmailBanned || nextDeviceBanned;

    const nextUser: T = {
      ...u,
      emailBanned: nextEmailBanned,
      deviceBanned: nextDeviceBanned,
      isBanned: nextIsBanned,
      bannedAt: nextIsBanned ? u.bannedAt || new Date().toISOString() : null,
    };
    updatedTarget = nextUser;
    return nextUser;
  });

  if (!updatedTarget) {
    const nextEmailBanned =
      banType === "email" ? !unban : Boolean(targetUser.emailBanned);
    const nextDeviceBanned =
      banType === "device" ? !unban : Boolean(targetUser.deviceBanned);
    const nextIsBanned = nextEmailBanned || nextDeviceBanned;
    updatedTarget = {
      ...targetUser,
      emailBanned: nextEmailBanned,
      deviceBanned: nextDeviceBanned,
      isBanned: nextIsBanned,
      bannedAt: nextIsBanned ? targetUser.bannedAt || new Date().toISOString() : null,
    };
  }

  if (typeof setUsers === "function") {
    setUsers(updatedUsers);
  }

  if (banType === "device" && typeof onBanDevice === "function") {
    onBanDevice(updatedTarget || targetUser, unban);
  }

  const missingDeviceIdentifiers =
    banType === "device" && !targetUser.deviceId && !targetUser.deviceFingerprint;

  if (banType === "email") {
    return {
      ok: true,
      updatedTarget,
      message: unban
        ? language === "ar"
          ? "تم فك حظر البريد الإلكتروني بنجاح."
          : "Email unbanned successfully."
        : language === "ar"
          ? "تم حظر البريد الإلكتروني بنجاح."
          : "Email banned successfully.",
    };
  }

  return {
    ok: true,
    updatedTarget,
    missingDeviceIdentifiers,
    message: missingDeviceIdentifiers
      ? unban
        ? language === "ar"
          ? "تم فك حظر الجهاز من الحساب (لا يوجد معرّف جهاز محفوظ)."
          : "Device ban lifted on account (no device ID was stored)."
        : language === "ar"
          ? "تم تفعيل حظر الجهاز على الحساب، لكن لا يوجد معرّف جهاز محفوظ بعد؛ سيُمنع الحساب من الدخول."
          : "Device ban saved on account, but no device ID was stored yet; account access is blocked."
      : unban
        ? language === "ar"
          ? "تم فك حظر الجوال بنجاح."
          : "Device unbanned successfully."
        : language === "ar"
          ? "تم حظر الجوال من دخول الموقع بنجاح."
          : "Device banned from entering the site successfully.",
  };
}
