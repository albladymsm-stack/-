import React, { useState, useEffect } from "react";
import {
  SupportTicketRecord,
  TICKETS_UPDATED_EVENT,
  readStoredSupportTickets,
  writeStoredSupportTickets,
} from "./AdminTicketsTab";
import { notifyNewTicketCreated } from "../utils/adminNotifications";

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getUserDailyLimitKey(email?: string | null): string {
  const cleanEmail = (email || "").trim().toLowerCase();
  return cleanEmail ? `store_last_ticket_date_${cleanEmail}` : "";
}

function generateTicketNumber(): string {
  const randomDigits = Math.floor(1000 + Math.random() * 9000);
  return `TKT-${randomDigits}`;
}

export interface TicketCurrentUser {
  email?: string | null;
  name?: string | null;
}

interface CustomerTicketRepliesPanelProps {
  currentUser?: TicketCurrentUser | null;
}

export function CustomerTicketRepliesPanel({
  currentUser = null,
}: CustomerTicketRepliesPanelProps) {
  const userEmail = (currentUser?.email || "").trim();
  const isLoggedIn = Boolean(userEmail);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>(() =>
    readStoredSupportTickets()
  );

  useEffect(() => {
    const syncTickets = () => {
      setTickets(readStoredSupportTickets());
    };
    syncTickets();
    window.addEventListener("storage", syncTickets);
    window.addEventListener(TICKETS_UPDATED_EVENT, syncTickets);
    return () => {
      window.removeEventListener("storage", syncTickets);
      window.removeEventListener(TICKETS_UPDATED_EVENT, syncTickets);
    };
  }, []);

  const myTickets = isLoggedIn
    ? tickets.filter(
        (t) =>
          (t.customerEmail || "").toLowerCase() === userEmail.toLowerCase()
      )
    : [];

  return (
    <div dir="rtl" className="rounded-2xl bg-[#111b24] border border-white/10 p-4 space-y-3 text-white">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold">ردود التذاكر</h3>
        <span className="text-xs text-slate-400">{myTickets.length} تذكرة</span>
      </div>

      {!isLoggedIn ? (
        <div className="rounded-xl bg-[#0b1218] border border-white/5 p-4 text-xs text-slate-400">
          سجّل دخولك لعرض تذاكرك وردود الدعم الفني عليها.
        </div>
      ) : myTickets.length === 0 ? (
        <div className="rounded-xl bg-[#0b1218] border border-white/5 p-4 text-xs text-slate-400">
          لا توجد تذاكر مسجلة لبريدك ({userEmail}) حتى الآن.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-80 overflow-y-auto">
          {myTickets.map((ticket) => (
            <div
              key={ticket.id}
              className="rounded-xl bg-[#0b1218] border border-white/10 p-3 space-y-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-emerald-400">
                  رقم التذكرة: {ticket.id}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/5 text-slate-300 text-[11px]">
                  {ticket.status || "مغلقة"}
                </span>
              </div>

              <div className="text-slate-300">
                <span className="text-slate-400">المشكلة: </span>
                {ticket.issue}
              </div>

              {ticket.adminReply ? (
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-emerald-200 space-y-1">
                  <div className="font-bold text-emerald-300">
                    تم الرد على رقم التذكرة {ticket.id}
                  </div>
                  <div>{ticket.adminReply}</div>
                </div>
              ) : (
                <div className="text-[11px] text-amber-300/90">
                  بانتظار رد صاحب المتجر على التذكرة رقم {ticket.id}.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface StoreTicketsSectionProps {
  currentUser?: TicketCurrentUser | null;
  onRequireLogin?: () => void;
  onTicketCreated?: (ticket: SupportTicketRecord) => void;
  ownerNotifyEndpoint?: string;
}

export default function StoreTicketsSection({
  currentUser = null,
  onRequireLogin,
  onTicketCreated,
  ownerNotifyEndpoint = "/api/notifications/owner-email",
}: StoreTicketsSectionProps) {
  const userEmail = (currentUser?.email || "").trim();
  const isLoggedIn = Boolean(userEmail);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [issueText, setIssueText] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>(() =>
    readStoredSupportTickets()
  );

  const checkHasTicketTodayForUser = (email?: string | null): boolean => {
    const key = getUserDailyLimitKey(email);
    if (!key) return false;
    try {
      return localStorage.getItem(key) === getTodayKey();
    } catch {
      return false;
    }
  };

  const [hasTicketToday, setHasTicketToday] = useState<boolean>(() =>
    checkHasTicketTodayForUser(userEmail)
  );

  const loadTickets = () => {
    setTickets(readStoredSupportTickets());
  };

  useEffect(() => {
    loadTickets();
    setHasTicketToday(checkHasTicketTodayForUser(userEmail));
    setStatusMessage("");
    setIsFormOpen(false);
    setIsError(false);
  }, [userEmail]);

  useEffect(() => {
    const checkDayAndTickets = () => {
      loadTickets();
      setHasTicketToday(checkHasTicketTodayForUser(userEmail));
    };
    window.addEventListener("storage", checkDayAndTickets);
    window.addEventListener(TICKETS_UPDATED_EVENT, checkDayAndTickets);
    const timer = setInterval(checkDayAndTickets, 60000);

    return () => {
      window.removeEventListener("storage", checkDayAndTickets);
      window.removeEventListener(TICKETS_UPDATED_EVENT, checkDayAndTickets);
      clearInterval(timer);
    };
  }, [userEmail]);

  const handleOpenTicketClick = () => {
    setIsError(false);

    if (!isLoggedIn) {
      setIsFormOpen(false);
      setStatusMessage("يجب تسجيل الدخول في الموقع أولاً لفتح تذكرة دعم فني.");
      if (typeof onRequireLogin === "function") {
        onRequireLogin();
      }
      return;
    }

    const alreadyOpenedToday = checkHasTicketTodayForUser(userEmail);
    setHasTicketToday(alreadyOpenedToday);

    if (alreadyOpenedToday) {
      setIsError(true);
      setIsFormOpen(false);
      setStatusMessage(
        "عذراً، مسموح بفتح تذكرة دعم فني واحدة فقط في اليوم الواحد لهذا البريد. يمكنك فتح تذكرة جديدة غداً."
      );
      return;
    }

    setStatusMessage("");
    setIsFormOpen(true);
  };

  const notifyOwnersByEmail = async (ticket: SupportTicketRecord) => {
    await notifyNewTicketCreated(ticket, ownerNotifyEndpoint);
  };

  const handleSubmitTicket = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsError(false);

    if (!isLoggedIn) {
      setIsFormOpen(false);
      setStatusMessage("يجب تسجيل الدخول في الموقع أولاً لفتح تذكرة دعم فني.");
      if (typeof onRequireLogin === "function") {
        onRequireLogin();
      }
      return;
    }

    if (checkHasTicketTodayForUser(userEmail)) {
      setIsError(true);
      setHasTicketToday(true);
      setIsFormOpen(false);
      setStatusMessage(
        "عذراً، مسموح بفتح تذكرة دعم فني واحدة فقط في اليوم الواحد لهذا البريد."
      );
      return;
    }

    const cleanIssue = issueText.trim();
    if (!cleanIssue) return;

    const newTicket: SupportTicketRecord = {
      id: generateTicketNumber(),
      customerEmail: userEmail,
      customerName: currentUser?.name || "",
      issue: cleanIssue,
      status: "مغلقة",
      adminReply: "",
      repliedAt: "",
      createdAt: new Date().toISOString(),
    };

    try {
      const existing = readStoredSupportTickets();
      const updated = [newTicket, ...existing];
      const limitKey = getUserDailyLimitKey(userEmail);
      if (limitKey) {
        localStorage.setItem(limitKey, getTodayKey());
      }
      writeStoredSupportTickets(updated, true);
      setTickets(updated);
    } catch (err) {
      console.error("Failed to save ticket:", err);
    }

    setHasTicketToday(true);
    setIssueText("");
    setIsFormOpen(false);
    setStatusMessage(
      `تم إنشاء التذكرة رقم (${newTicket.id}) لبريدك (${userEmail}). المشكلة سوف تنحل بعد 24 ساعة أو سوف يرد عليك صاحب المتجر.`
    );

    if (typeof onTicketCreated === "function") {
      onTicketCreated(newTicket);
    }

    await notifyOwnersByEmail(newTicket);
  };

  const myTickets = isLoggedIn
    ? tickets.filter(
        (t) =>
          (t.customerEmail || "").toLowerCase() === userEmail.toLowerCase()
      )
    : [];

  return (
    <div dir="rtl" className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-white">
      {/* بطاقة فتح التذكرة */}
      <div className="rounded-2xl bg-[#111b24] border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold">فتح تذكرة دعم فني</h3>
          {isLoggedIn && (
            <span
              dir="ltr"
              className="text-[11px] px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"
            >
              {userEmail}
            </span>
          )}
        </div>

        {!isLoggedIn ? (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-300 leading-relaxed">
              لفتح تذكرة دعم فني ومتابعة الردود، يجب تسجيل الدخول بحسابك أولاً.
            </p>
            <button
              type="button"
              onClick={handleOpenTicketClick}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              تسجيل الدخول لفتح تذكرة
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={handleOpenTicketClick}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
            >
              فتح تذكرة
            </button>

            {isFormOpen && !hasTicketToday && (
              <form onSubmit={handleSubmitTicket} className="space-y-3 pt-1">
                <div className="text-xs text-slate-300">
                  البريد المسجل للتذكرة:{" "}
                  <span dir="ltr" className="text-emerald-300 font-semibold">
                    {userEmail}
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={issueText}
                  onChange={(e) => setIssueText(e.target.value)}
                  placeholder="اكتب مشكلتك هنا..."
                  required
                  className="w-full rounded-xl bg-[#0b1218] border border-white/10 p-3 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 resize-none"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  إرسال
                </button>
              </form>
            )}
          </>
        )}

        {statusMessage && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold leading-relaxed border ${
              isError || !isLoggedIn
                ? "bg-amber-500/10 border-amber-500/40 text-amber-300"
                : "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
            }`}
          >
            {statusMessage}
          </div>
        )}
      </div>

      {/* قسم "ردود التذاكر" */}
      <div className="rounded-2xl bg-[#111b24] border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">ردود التذاكر</h3>
          <span className="text-xs text-slate-400">{myTickets.length} تذكرة</span>
        </div>

        {!isLoggedIn ? (
          <div className="rounded-xl bg-[#0b1218] border border-white/5 p-4 text-xs text-slate-400">
            سجّل دخولك لعرض تذاكرك وردود الدعم الفني عليها.
          </div>
        ) : myTickets.length === 0 ? (
          <div className="rounded-xl bg-[#0b1218] border border-white/5 p-4 text-xs text-slate-400">
            لا توجد تذاكر مسجلة لبريدك ({userEmail}) حتى الآن.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {myTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="rounded-xl bg-[#0b1218] border border-white/10 p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-emerald-400">
                    رقم التذكرة: {ticket.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/5 text-slate-300 text-[11px]">
                    {ticket.status || "مغلقة"}
                  </span>
                </div>

                <div className="text-slate-300">
                  <span className="text-slate-400">المشكلة: </span>
                  {ticket.issue}
                </div>

                {ticket.adminReply ? (
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-emerald-200 space-y-1">
                    <div className="font-bold text-emerald-300">
                      تم الرد على رقم التذكرة {ticket.id}
                    </div>
                    <div>{ticket.adminReply}</div>
                  </div>
                ) : (
                  <div className="text-[11px] text-amber-300/90">
                    بانتظار رد صاحب المتجر على التذكرة رقم {ticket.id}.
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
