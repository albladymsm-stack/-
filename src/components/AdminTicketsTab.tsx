import React, { useState, useEffect } from "react";
import { notifyCustomerTicketReply } from "../utils/adminNotifications";

export const TICKETS_STORAGE_KEY = "store_support_tickets_v1";
export const LEGACY_TICKETS_STORAGE_KEY = "programming_books_support_tickets_v1";
export const TICKETS_UPDATED_EVENT = "support_tickets_updated";

export interface SupportTicketRecord {
  id: string;
  customerEmail?: string;
  customerName?: string;
  issue: string;
  status: string;
  adminReply: string;
  repliedAt?: string;
  createdAt: string;
}

export function readStoredSupportTickets(): SupportTicketRecord[] {
  try {
    const primaryRaw = localStorage.getItem(TICKETS_STORAGE_KEY);
    if (primaryRaw !== null) {
      const parsed = JSON.parse(primaryRaw);
      if (Array.isArray(parsed)) return parsed;
    }

    const legacyRaw = localStorage.getItem(LEGACY_TICKETS_STORAGE_KEY);
    if (legacyRaw !== null) {
      const parsedLegacy = JSON.parse(legacyRaw);
      if (Array.isArray(parsedLegacy)) {
        localStorage.setItem(TICKETS_STORAGE_KEY, JSON.stringify(parsedLegacy));
        return parsedLegacy;
      }
    }
  } catch (err) {
    console.error("Failed to load tickets:", err);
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
    localStorage.setItem(LEGACY_TICKETS_STORAGE_KEY, serialized);
    if (emitEvent && typeof window !== "undefined") {
      window.dispatchEvent(new Event(TICKETS_UPDATED_EVENT));
    }
  } catch (err) {
    console.error("Failed to save tickets:", err);
  }
}

export function appendSupportTicket(issue: string): SupportTicketRecord {
  const existing = readStoredSupportTickets();
  const newTicket: SupportTicketRecord = {
    id: "TKT-" + Math.floor(1000 + Math.random() * 9000),
    issue,
    status: "بانتظار الرد",
    adminReply: "",
    createdAt: new Date().toISOString(),
  };
  writeStoredSupportTickets([newTicket, ...existing]);
  return newTicket;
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
  const [tickets, setTickets] = useState<SupportTicketRecord[]>(() =>
    readStoredSupportTickets()
  );
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  const loadTickets = () => {
    setTickets(readStoredSupportTickets());
  };

  useEffect(() => {
    loadTickets();

    const handleStorageUpdate = () => loadTickets();
    window.addEventListener("storage", handleStorageUpdate);
    window.addEventListener(TICKETS_UPDATED_EVENT, handleStorageUpdate);

    return () => {
      window.removeEventListener("storage", handleStorageUpdate);
      window.removeEventListener(TICKETS_UPDATED_EVENT, handleStorageUpdate);
    };
  }, []);

  const saveTickets = (updatedList: SupportTicketRecord[]) => {
    setTickets(updatedList);
    writeStoredSupportTickets(updatedList, true);
  };

  const handleSaveReply = async (
    e: React.FormEvent<HTMLFormElement>,
    ticket: SupportTicketRecord
  ) => {
    e.preventDefault();
    const replyText = (replies[ticket.id] || "").trim();
    if (!replyText) return;

    const updated = tickets.map((item) =>
      item.id === ticket.id
        ? {
            ...item,
            adminReply: replyText,
            repliedAt: new Date().toISOString(),
            status: "تم الرد من صاحب المتجر",
          }
        : item
    );

    saveTickets(updated);
    setReplies((prev) => ({ ...prev, [ticket.id]: "" }));

    if (!ticket.customerEmail) {
      setFeedback((prev) => ({
        ...prev,
        [ticket.id]: {
          ok: true,
          text: `تم حفظ الرد على التذكرة ${ticket.id} في قسم ردود التذاكر.`,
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
          text: `تم حفظ الرد على التذكرة ${ticket.id} محلياً، لكن فشل إرسال البريد: ${errReason}`,
        },
      }));
    }
  };

  const handleToggleClosed = (ticketId: string) => {
    const updated = tickets.map((ticket) =>
      ticket.id === ticketId
        ? {
            ...ticket,
            status:
              ticket.status === "مغلقة"
                ? "تم الرد من صاحب المتجر"
                : "مغلقة",
          }
        : ticket
    );
    saveTickets(updated);
  };

  const handleDeleteTicket = (ticketId: string) => {
    const updated = tickets.filter((ticket) => ticket.id !== ticketId);
    saveTickets(updated);
  };

  return (
    <div dir="rtl" className="space-y-4 text-white">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold">تذاكر الدعم الفني</h3>
          <p className="text-xs text-slate-400">
            استعراض رقم التذكرة وإيميل العميل والرد عليها وإرسال إشعار لبريد العميل.
          </p>
        </div>
        <button
          type="button"
          onClick={loadTickets}
          className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer"
        >
          تحديث
        </button>
      </div>

      {tickets.length === 0 ? (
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
                  {ticket.status || "مغلقة"}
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
                onSubmit={(e) => handleSaveReply(e, ticket)}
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
                  onClick={() => handleToggleClosed(ticket.id)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] text-slate-200 cursor-pointer"
                >
                  {ticket.status === "مغلقة"
                    ? "إعادة فتح للرد"
                    : "إغلاق التذكرة"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteTicket(ticket.id)}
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
