import React, { useState, useEffect } from "react";
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../lib/firebase";
import { isFounderEmail } from "../utils/roleAndBanGuard";
import { notifyCustomerTicketReply } from "../utils/adminNotifications";

export const TICKETS_STORAGE_KEY = "store_support_tickets_v1";
export const LEGACY_TICKETS_STORAGE_KEY = "programming_books_support_tickets_v1";
export const TICKETS_UPDATED_EVENT = "support_tickets_updated";

export interface SupportTicketRecord {
  id: string;
  userId?: string;
  customerEmail?: string;
  customerName?: string;
  issue: string;
  status: string;
  adminReply: string;
  repliedAt?: string;
  createdAt: string;
}

export function normalizeTicketDoc(id: string, data: Record<string, any>): SupportTicketRecord {
  const createdIso =
    data.createdAt?.toDate?.()?.toISOString?.() ||
    (typeof data.createdAt === "string" ? data.createdAt : new Date().toISOString());
  return {
    id,
    userId: typeof data.userId === "string" ? data.userId : undefined,
    customerEmail: typeof data.customerEmail === "string" ? data.customerEmail : "",
    customerName: typeof data.customerName === "string" ? data.customerName : "",
    issue: String(data.issue || ""),
    status: String(data.status || "مفتوحة"),
    adminReply: String(data.adminReply || ""),
    repliedAt: typeof data.repliedAt === "string" ? data.repliedAt : "",
    createdAt: createdIso,
  };
}

export function readStoredSupportTickets(): SupportTicketRecord[] {
  try {
    const primaryRaw = localStorage.getItem(TICKETS_STORAGE_KEY);
    if (primaryRaw !== null) {
      const parsed = JSON.parse(primaryRaw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.error("Failed to load cached tickets:", err);
  }
  return [];
}

export function writeStoredSupportTickets(
  updatedList: SupportTicketRecord[],
  emitEvent = true
): void {
  try {
    const serialized = JSON.stringify(updatedList);
    localStorage.setItem(TICKETS_STORAGE_KEY, serialized);
    if (emitEvent && typeof window !== "undefined") {
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
    }
  } catch (err) {
    console.error("Failed to cache tickets:", err);
  }
}

function formatTicketDate(value?: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString("ar-SA");
}

interface AdminTicketsTabProps {
  customerReplyEmailEndpoint?: string;
}

export default function AdminTicketsTab({
  customerReplyEmailEndpoint = "/api/notifications/ticket-reply-email",
}: AdminTicketsTabProps) {
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  useEffect(() => {
    let unsubscribeSnapshot: (() => void) | null = null;
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }
      if (!currentUser) {
        setTickets([]);
        setLoadError("");
        setLoading(false);
        return;
      }
      setLoading(true);
      const q = query(
        collection(db, "tickets"),
        orderBy("createdAt", "desc"),
        limit(100)
      );
      unsubscribeSnapshot = onSnapshot(
        q,
        (snapshot) => {
          const items = snapshot.docs.map((snap) =>
            normalizeTicketDoc(snap.id, snap.data() as Record<string, any>)
          );
          setTickets(items);
          setLoadError("");
          setLoading(false);
          writeStoredSupportTickets(items, false);
        },
        (err) => {
          if (isFounderEmail(currentUser.email)) {
            console.error("[FOUNDER DEBUG] Tickets Firestore load error:", {
              code: (err as { code?: string })?.code,
              message: err?.message,
              name: err?.name,
            });
          }
          setLoadError("تعذر تحميل التذاكر من قاعدة البيانات حالياً.");
          setLoading(false);
        }
      );
    });
    return () => {
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      unsubscribeAuth();
    };
  }, []);

  const handleSaveReply = async (
    e: React.FormEvent<HTMLFormElement>,
    ticket: SupportTicketRecord
  ) => {
    e.preventDefault();
    const replyText = (replies[ticket.id] || "").trim();
    if (!replyText) return;

    const repliedAtIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, "tickets", ticket.id), {
        adminReply: replyText,
        repliedAt: repliedAtIso,
        status: "تم الرد من صاحب المتجر",
        updatedAt: serverTimestamp(),
      });
      setReplies((prev) => ({ ...prev, [ticket.id]: "" }));
    } catch (err) {
      console.error("Failed saving ticket reply to Firestore:", err);
      setFeedback((prev) => ({
        ...prev,
        [ticket.id]: {
          ok: false,
          text: `تعذر حفظ الرد على التذكرة ${ticket.id} في قاعدة البيانات.`,
        },
      }));
      return;
    }

    if (!ticket.customerEmail) {
      setFeedback((prev) => ({
        ...prev,
        [ticket.id]: {
          ok: true,
          text: `تم حفظ الرد على التذكرة ${ticket.id} في قاعدة البيانات.`,
        },
      }));
      return;
    }

    const emailRes = await notifyCustomerTicketReply(
      ticket,
      replyText,
      customerReplyEmailEndpoint
    );

    if (emailRes.ok) {
      setFeedback((prev) => ({
        ...prev,
        [ticket.id]: {
          ok: true,
          text: `تم الرد على رقم التذكرة ${ticket.id} وإرسال الإشعار إلى ${ticket.customerEmail}.`,
        },
      }));
    } else {
      const errReason =
        emailRes.data?.message ||
        emailRes.data?.notifyResult?.error ||
        emailRes.error ||
        "تعذر إرسال البريد الإلكتروني";
      setFeedback((prev) => ({
        ...prev,
        [ticket.id]: {
          ok: false,
          text: `تم حفظ الرد على التذكرة ${ticket.id} في قاعدة البيانات، لكن فشل إرسال البريد: ${errReason}`,
        },
      }));
    }
  };

  const handleToggleClosed = async (ticket: SupportTicketRecord) => {
    try {
      await updateDoc(doc(db, "tickets", ticket.id), {
        status: ticket.status === "مغلقة" ? "مفتوحة" : "مغلقة",
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error("Failed toggling ticket status:", err);
    }
  };

  const handleDeleteTicket = async (ticketId: string) => {
    try {
      await deleteDoc(doc(db, "tickets", ticketId));
    } catch (err) {
      console.error("Failed deleting ticket:", err);
    }
  };

  return (
    <div dir="rtl" className="space-y-4 text-white">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold">تذاكر الدعم الفني (Firestore)</h3>
          <p className="text-xs text-slate-400">
            مزامنة فورية لجميع التذاكر عبر الأجهزة مع إرسال إشعار لبريد العميل عند الرد.
          </p>
        </div>
      </div>

      {loadError && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-[#111b24] border border-white/10 p-6 text-center text-xs text-slate-400">
          جاري تحميل التذاكر...
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-2xl bg-[#111b24] border border-white/10 p-6 text-center text-xs text-slate-400">
          لا توجد تذاكر دعم فني حالياً.
        </div>
      ) : (
        <div className="space-y-3">
          {tickets.map((ticket) => (
            <div
              key={ticket.id}
              className="rounded-2xl bg-[#111b24] border border-white/10 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-400">
                  رقم التذكرة: {ticket.id}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/5 text-slate-300 text-[11px]">
                  {ticket.status || "مفتوحة"}
                </span>
              </div>

              <div className="text-xs text-slate-300 bg-[#0b1218] px-3 py-2 rounded-xl border border-white/5">
                البريد الإلكتروني للعميل:{" "}
                <span dir="ltr" className="text-emerald-300 font-semibold">
                  {ticket.customerEmail || "غير مسجل"}
                </span>
              </div>

              <div className="text-xs text-slate-200 leading-relaxed bg-[#0b1218] p-3 rounded-xl border border-white/5">
                {ticket.issue}
              </div>

              {ticket.createdAt && (
                <div className="text-[11px] text-slate-400">
                  التاريخ: {formatTicketDate(ticket.createdAt)}
                </div>
              )}

              {ticket.adminReply && (
                <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 p-2.5 rounded-xl">
                  <strong>رد صاحب المتجر:</strong> {ticket.adminReply}
                </div>
              )}

              <form
                onSubmit={(e) => void handleSaveReply(e, ticket)}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={replies[ticket.id] || ""}
                  onChange={(e) =>
                    setReplies((prev) => ({
                      ...prev,
                      [ticket.id]: e.target.value,
                    }))
                  }
                  placeholder="اكتب ردك على العميل..."
                  className="flex-1 rounded-xl bg-[#0b1218] border border-white/10 px-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  إرسال الرد
                </button>
              </form>

              {feedback[ticket.id] && (
                <div
                  className={`text-[11px] ${
                    feedback[ticket.id].ok
                      ? "text-emerald-300"
                      : "text-amber-300"
                  }`}
                >
                  {feedback[ticket.id].text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleToggleClosed(ticket)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] text-slate-200 cursor-pointer"
                >
                  {ticket.status === "مغلقة"
                    ? "إعادة فتح للرد"
                    : "إغلاق التذكرة"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteTicket(ticket.id)}
                  className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-[11px] text-red-300 cursor-pointer"
                >
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
