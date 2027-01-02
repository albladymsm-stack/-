export const FOUNDER_EMAIL = "albladymsm@gmail.com";
export const TICKET_DAILY_TIMEZONE = "Asia/Riyadh";
export const TICKET_DAILY_LIMIT_MESSAGE_AR =
  "عذراً، مسموح بفتح تذكرة دعم فني واحدة فقط يومياً لكل بريد إلكتروني (بتوقيت الرياض). يمكنك المحاولة غداً.";

export function getRiyadhDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TICKET_DAILY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function normalizeTicketEmail(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

export function buildDailyTicketLockId(email: string, date: Date = new Date()): string {
  const normalized = normalizeTicketEmail(email);
  return `${normalized}_${getRiyadhDateKey(date)}`;
}

export function isFounderTicketBypassEnabled(
  email: string,
  env: Record<string, string | undefined> = process.env
): boolean {
  return (
    normalizeTicketEmail(email) === FOUNDER_EMAIL &&
    String(env.TICKET_DAILY_LIMIT_BYPASS_FOUNDER || "").trim().toLowerCase() === "true"
  );
}

export function isUserRecordBanned(userData?: Record<string, unknown> | null): boolean {
  if (!userData) return false;
  return (
    userData.isBanned === true ||
    userData.emailBanned === true ||
    userData.deviceBanned === true
  );
}
