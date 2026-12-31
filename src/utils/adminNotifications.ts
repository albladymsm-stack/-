import { auth, db } from "../lib/firebase";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
export const ADMIN_NOTIFICATIONS_KEY = "store_admin_notifications_v1";
export const ADMIN_NOTIFICATIONS_UPDATED_EVENT = "admin_notifications_updated";
export const OWNER_EMAILS = [
  "albladymsm@gmail.com",
  "bjh788822@gmail.com",
];
export const OWNER_ALERT_EMAILS = OWNER_EMAILS;

const API_BASE = "/api/email";

export type AdminNotificationType = "ticket" | "book_order";

export interface StoreAdminNotification {
  id: string;
  type: AdminNotificationType;
  title: string;
  message: string;
  meta: Record<string, string | number | undefined>;
  read: boolean;
  createdAt: string;
}

export interface EmailActionResponse {
  ok: boolean;
  data?: {
    ok?: boolean;
    count?: number;
    message?: string;
    notifyResult?: {
      sent?: boolean;
      skipped?: boolean;
      reason?: string;
      error?: string;
    };
  };
  error?: string;
}

async function getCurrentAdminToken(): Promise<string | undefined> {
  const currentUser = auth.currentUser;
  return currentUser ? currentUser.getIdToken() : undefined;
}

async function postEmailAction(
  path: string,
  payload: Record<string, unknown>,
  authBearerToken?: string
): Promise<EmailActionResponse> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(authBearerToken ? { Authorization: `Bearer ${authBearerToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data?.ok !== false, data };
  } catch (err: unknown) {
    const errObj = err as { message?: string };
    console.error("Email request failed:", err);
    return { ok: false, error: errObj?.message || "Network error" };
  }
}

// 1. عند فتح تذكرة جديدة -> يرسل للمالكين فقط
export function sendNewTicketEmailToOwners(ticket: {
  id: string;
  customerEmail?: string;
  issue: string;
  createdAt?: string;
}) {
  return postEmailAction("/new-ticket", {
    to: OWNER_EMAILS,
    ticketId: ticket.id,
    customerEmail: ticket.customerEmail || "",
    issue: ticket.issue,
    createdAt: ticket.createdAt || new Date().toISOString(),
  });
}

// 2. عند وصول طلب كتاب جديد -> يرسل للمالكين فقط
export function sendNewBookOrderEmailToOwners(
  order: {
    id: string;
    customerName?: string;
    customerEmail?: string;
    email?: string;
    bookTitle?: string;
    title?: string;
    amount?: number | string;
    currency?: string;
  },
  authBearerToken?: string
) {
  return postEmailAction(
    "/new-order",
    {
      to: OWNER_EMAILS,
      orderId: order.id,
      customerName: order.customerName || "",
      customerEmail: order.customerEmail || order.email || "",
      bookTitle: order.bookTitle || order.title || "منتج رقمي",
      amount: order.amount ?? "-",
      currency: order.currency || "SAR",
    },
    authBearerToken
  );
}

// 3. عند موافقة صاحب المتجر على طلب كتاب للزبون -> يرسل إيميل للزبون
export async function sendOrderApprovedEmailToCustomer(order: {
  id: string;
  customerEmail?: string;
  email?: string;
  customerName?: string;
  bookTitle?: string;
  title?: string;
  amount?: number | string;
}) {
  const recipient = (order.customerEmail || order.email || "").trim();
  if (!recipient) {
    return Promise.resolve<EmailActionResponse>({
      ok: false,
      error: "بريد الزبون غير متوفر",
    });
  }
  const token = await getCurrentAdminToken();
  if (!token) return { ok: false, error: "يجب تسجيل الدخول بحساب إداري موثّق." };
  return postEmailAction("/order-approved", {
    to: recipient,
    orderId: order.id,
    customerName: order.customerName || "",
    bookTitle: order.bookTitle || order.title || "كتاب رقمي",
    amount: order.amount ?? "-",
  }, token);
}

// 4. عند الرد على تذكرة -> يرسل إيميل للزبون برقم التذكرة
export async function sendTicketReplyEmailToCustomer(
  ticket: { id: string; customerEmail?: string; issue?: string },
  replyText: string,
  customEndpoint?: string
) {
  if (!ticket?.customerEmail) {
    return Promise.resolve<EmailActionResponse>({
      ok: false,
      error: "لا يوجد بريد إلكتروني للعميل",
    });
  }
  const token = await getCurrentAdminToken();
  if (!token) return { ok: false, error: "يجب تسجيل الدخول بحساب إداري موثّق." };
  const payload = {
    to: ticket.customerEmail,
    ticketId: ticket.id,
    issue: ticket.issue || "",
    reply: replyText,
    subject: `تم الرد على رقم التذكرة ${ticket.id}`,
  };
  if (customEndpoint && customEndpoint !== "/api/notifications/ticket-reply-email") {
    return {
      ok: false,
      error: "تم تعطيل عناوين البريد المخصصة لأسباب أمنية. استخدم مسار الخادم الداخلي.",
    };
  }

  return postEmailAction("/ticket-reply", payload, token);
}

// 5. عند إطلاق عرض جديد -> يرسل لكل الزبائن المسجلين (BCC)
export async function sendOfferEmailToAllCustomers({
  offerTitle,
  offerDetails,
  customerEmails,
}: {
  offerTitle: string;
  offerDetails: string;
  customerEmails: string[];
}) {
  const token = await getCurrentAdminToken();
  if (!token) return { ok: false, error: "يجب تسجيل الدخول بحساب إداري موثّق." };
  return postEmailAction("/promo-offer", {
    recipients: customerEmails,
    offerTitle,
    offerDetails,
  }, token);
}

export function getAdminNotifications(): StoreAdminNotification[] {
  try {
    const raw = localStorage.getItem(ADMIN_NOTIFICATIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function addAdminNotification({
  type,
  title,
  message,
  meta = {},
}: {
  type: AdminNotificationType;
  title: string;
  message: string;
  meta?: Record<string, string | number | undefined>;
}): StoreAdminNotification {
  const newNotification: StoreAdminNotification = {
    id: `NTF-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    type,
    title,
    message,
    meta,
    read: false,
    createdAt: new Date().toISOString(),
  };

  try {
    const current = getAdminNotifications();
    const updated = [newNotification, ...current];
    localStorage.setItem(ADMIN_NOTIFICATIONS_KEY, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_UPDATED_EVENT));
    }
  } catch (err) {
    console.error("Failed to save admin notification:", err);
  }

  return newNotification;
}

export function markAdminNotificationRead(id: string): StoreAdminNotification[] {
  try {
    const updated = getAdminNotifications().map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    localStorage.setItem(ADMIN_NOTIFICATIONS_KEY, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_UPDATED_EVENT));
    }
    return updated;
  } catch (err) {
    console.error("Failed to mark notification read:", err);
    return getAdminNotifications();
  }
}

export function markAllNotificationsRead(): StoreAdminNotification[] {
  try {
    const updated = getAdminNotifications().map((n) => ({ ...n, read: true }));
    localStorage.setItem(ADMIN_NOTIFICATIONS_KEY, JSON.stringify(updated));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_UPDATED_EVENT));
    }
    return updated;
  } catch (err) {
    console.error("Failed to mark notifications read:", err);
    return getAdminNotifications();
  }
}

export function clearAdminNotifications(): StoreAdminNotification[] {
  try {
    localStorage.setItem(ADMIN_NOTIFICATIONS_KEY, JSON.stringify([]));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_UPDATED_EVENT));
    }
  } catch (err) {
    console.error("Failed to clear notifications:", err);
  }
  return [];
}

export interface NewTicketNotificationInput {
  id: string;
  customerEmail?: string;
  issue: string;
  createdAt?: string;
}

export async function persistAdminNotificationToFirestore(
  notif: StoreAdminNotification
): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await setDoc(doc(db, "admin_notifications", notif.id), {
      type: notif.type,
      title: notif.title.slice(0, 200),
      message: notif.message.slice(0, 1000),
      meta: notif.meta || {},
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn("Could not persist admin notification to Firestore:", err);
  }
}

export function subscribeAdminNotificationsFromFirestore(
  onUpdate: (items: StoreAdminNotification[]) => void
): () => void {
  const q = query(
    collection(db, "admin_notifications"),
    orderBy("createdAt", "desc"),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items: StoreAdminNotification[] = snapshot.docs.map((snap) => {
        const data = snap.data() as Record<string, any>;
        const createdIso =
          data.createdAt?.toDate?.()?.toISOString?.() ||
          (typeof data.createdAt === "string" ? data.createdAt : new Date().toISOString());
        return {
          id: snap.id,
          type: data.type === "book_order" ? "book_order" : "ticket",
          title: String(data.title || ""),
          message: String(data.message || ""),
          meta: (data.meta && typeof data.meta === "object" ? data.meta : {}) as Record<string, string | number | undefined>,
          read: Boolean(data.read),
          createdAt: createdIso,
        };
      });
      onUpdate(items);
    },
    (err) => {
      console.warn("Admin notifications Firestore listener warning:", err);
    }
  );
}

export async function markAdminNotificationReadInFirestore(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, "admin_notifications", id), { read: true });
  } catch (err) {
    console.warn("Could not mark admin notification read in Firestore:", err);
  }
}

export async function markAllAdminNotificationsReadInFirestore(): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, "admin_notifications"), limit(200)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => {
      if (!d.data()?.read) batch.update(d.ref, { read: true });
    });
    await batch.commit();
  } catch (err) {
    console.warn("Could not mark all admin notifications read in Firestore:", err);
  }
}

export async function clearAdminNotificationsInFirestore(): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, "admin_notifications"), limit(200)));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  } catch (err) {
    console.warn("Could not clear admin notifications in Firestore:", err);
  }
}

/**
 * عند فتح تذكرة جديدة: يضيف إشعاراً داخل التطبيق وفي Firestore ويرسل إيميل للمالكين فقط (بدون تيليجرام).
 */
export async function notifyNewTicketCreated(
  ticket: NewTicketNotificationInput,
  ownerNotifyEndpoint?: string
): Promise<StoreAdminNotification> {
  const emailLabel = ticket.customerEmail || "غير مسجل";
  const notif = addAdminNotification({
    type: "ticket",
    title: `تذكرة دعم فني جديدة (${ticket.id})`,
    message: `فتح العميل (${emailLabel}) التذكرة رقم ${ticket.id}: ${ticket.issue}`,
    meta: { ticketId: ticket.id, customerEmail: emailLabel },
  });
  void persistAdminNotificationToFirestore(notif);

  if (ownerNotifyEndpoint && ownerNotifyEndpoint !== "/api/notifications/owner-email") {
    try {
      await fetch(ownerNotifyEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "new_ticket",
          ticketId: ticket.id,
          customerEmail: ticket.customerEmail || "",
          issue: ticket.issue,
          createdAt: ticket.createdAt,
        }),
      });
    } catch (err) {
      console.error("Ticket email error:", err);
    }
  } else {
    await sendNewTicketEmailToOwners(ticket);
  }

  return notif;
}

export interface PendingBookOrderInput {
  id?: string;
  bookTitle?: string;
  title?: string;
  customerName?: string;
  customerEmail?: string;
  email?: string;
  amount?: number | string;
  currency?: string;
}

/**
 * عند طلب كتاب جديد بانتظار الموافقة: يضيف إشعاراً داخل التطبيق ويرسل إيميل للمالكين فقط (بدون تيليجرام).
 */
export async function notifyNewBookOrderPending(
  order: PendingBookOrderInput,
  authBearerToken?: string
): Promise<StoreAdminNotification> {
  const orderId = order.id || `ORD-${Math.floor(1000 + Math.random() * 9000)}`;
  const bookTitle = order.bookTitle || order.title || "كتاب";
  const customerEmail = order.customerEmail || order.email || "غير محدد";

  const notif = addAdminNotification({
    type: "book_order",
    title: `طلب كتاب بانتظار الموافقة (${orderId})`,
    message: `طلب العميل (${customerEmail}) شراء "${bookTitle}" برقم طلب ${orderId}.`,
    meta: {
      orderId,
      bookTitle,
      customerEmail,
      amount: order.amount,
      currency: order.currency,
    },
  });
  void persistAdminNotificationToFirestore(notif);

  await sendNewBookOrderEmailToOwners(
    {
      id: orderId,
      customerName: order.customerName || customerEmail,
      customerEmail: customerEmail === "غير محدد" ? "" : customerEmail,
      bookTitle,
      amount: order.amount ?? 0,
      currency: order.currency || "SAR",
    },
    authBearerToken
  );

  return notif;
}

/**
 * عند رد صاحب المتجر على تذكرة: يرسل إشعاراً لبريد العميل يتضمن "تم الرد على رقم التذكرة [رقم التذكرة]".
 */
export async function notifyCustomerTicketReply(
  ticket: { id: string; customerEmail?: string; issue?: string },
  replyText: string,
  customerReplyEmailEndpoint?: string
): Promise<EmailActionResponse> {
  return sendTicketReplyEmailToCustomer(
    ticket,
    replyText,
    customerReplyEmailEndpoint
  );
}
