import { Language, UserProfile } from "../types";
import { FOUNDER_EMAIL, MANAGER_EMAIL } from "./roleAndBanGuard";

export type BanType = "email" | "device";

function normEmail(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

export function getOrCreateDeviceId(): string {
  const storageKey = "kutub_device_id";
  try {
    const existing = localStorage.getItem(storageKey);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `dev_${crypto.randomUUID().replace(/-/g, "")}`
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return `dev_${Date.now().toString(36)}`;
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
}): { ok: boolean; message: string; updatedTarget?: T } {
  const options = getUserBanOptionsForViewer(viewerEmail, targetUser);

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
  let updatedTarget: T | undefined;

  const updatedUsers = users.map((u) => {
    if (normEmail(u.email) !== targetEmail) return u;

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

  if (typeof setUsers === "function") {
    setUsers(updatedUsers);
  }

  try {
    localStorage.setItem("users", JSON.stringify(updatedUsers));
  } catch (err) {
    console.error("تعذر حفظ حالة الحظر:", err);
  }

  if (banType === "device" && typeof onBanDevice === "function") {
    onBanDevice(updatedTarget || targetUser, unban);
  }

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
    message: unban
      ? language === "ar"
        ? "تم فك حظر الجوال بنجاح."
        : "Device unbanned successfully."
      : language === "ar"
        ? "تم حظر الجوال من دخول الموقع بنجاح."
        : "Device banned from entering the site successfully.",
  };
}
