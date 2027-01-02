import React, { useState, useEffect, useRef } from "react";
import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { isFounderEmail } from "../utils/roleAndBanGuard";
import {
  SupportTicketRecord,
  normalizeTicketDoc,
} from "./AdminTicketsTab";
import { addAdminNotification, persistAdminNotificationToFirestore } from "../utils/adminNotifications";

const TICKET_DAILY_TIMEZONE = "Asia/Riyadh";

function getRiyadhTodayKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TICKET_DAILY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getTicketDraftStorageKey(email?: string | null): string {
  const normalized = String(email || "").trim().toLowerCase();
  return normalized ? `ticket_draft_${normalized}` : "";
}

function purgeAllTicketDrafts(storage: Storage): void {
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (key && key.startsWith("ticket_draft_")) {
        storage.removeItem(key);
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function clearTicketDraft(_email?: string | null): void {
  try {
    purgeAllTicketDrafts(localStorage);
    purgeAllTicketDrafts(sessionStorage);
  } catch {
    // ignore storage errors
  }
}

export interface TicketCurrentUser {
  uid?: string | null;
  email?: string | null;
  name?: string | null;
}

function useUserTicketsFromFirestore(currentUser?: TicketCurrentUser | null) {
  const uid = currentUser?.uid || auth.currentUser?.uid || "";
  const userEmail = (currentUser?.email || auth.currentUser?.email || "").trim();
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);

  useEffect(() => {
    if (!uid) {
      setTickets([]);
      return;
    }
    const q = query(
      collection(db, "tickets"),
      where("userId", "==", uid),
      limit(50)
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs
          .map((snap) => normalizeTicketDoc(snap.id, snap.data() as Record<string, any>))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setTickets(items);
      },
      (err) => {
        if (isFounderEmail(userEmail)) {
          console.error("[FOUNDER DEBUG] User tickets listener error:", {
            code: (err as { code?: string })?.code,
            message: err?.message,
            name: err?.name,
          });
        }
      }
    );
    return () => unsubscribe();
  }, [uid, userEmail]);

  return tickets;
}

interface CustomerTicketRepliesPanelProps {
  currentUser?: TicketCurrentUser | null;
}

export function CustomerTicketRepliesPanel({
  currentUser = null,
}: CustomerTicketRepliesPanelProps) {
  const userEmail = (currentUser?.email || auth.currentUser?.email || "").trim();
  const isLoggedIn = Boolean(userEmail && (currentUser?.uid || auth.currentUser?.uid));
  const myTickets = useUserTicketsFromFirestore(currentUser);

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
                  {ticket.status || "مفتوحة"}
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
}: StoreTicketsSectionProps) {
  const activeUid = currentUser?.uid || auth.currentUser?.uid || "";
  const userEmail = (currentUser?.email || auth.currentUser?.email || "").trim();
  const normalizedEmail = userEmail.toLowerCase();
  const isLoggedIn = Boolean(activeUid && normalizedEmail);
  const isFounder = isFounderEmail(normalizedEmail);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [issueText, setIssueText] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const prevEmailRef = useRef(normalizedEmail);
  const myTickets = useUserTicketsFromFirestore(currentUser);

  const hasTicketToday = !isFounder && myTickets.some((t) => {
    if (!t.createdAt) return false;
    const d = new Date(t.createdAt);
    if (Number.isNaN(d.getTime())) return false;
    return getRiyadhTodayKey(d) === getRiyadhTodayKey();
  });

  // Always clear legacy stored ticket drafts on mount, logout, or account switch
  useEffect(() => {
    clearTicketDraft(prevEmailRef.current);
    prevEmailRef.current = normalizedEmail;
    setIssueText("");
    setStatusMessage("");
    setIsFormOpen(false);
    setIsError(false);
  }, [normalizedEmail]);

  const handleOpenTicketClick = () => {
    setIsError(false);
    clearTicketDraft(normalizedEmail);
    setIssueText("");

    if (!isLoggedIn) {
      setIsFormOpen(false);
      setStatusMessage("يجب تسجيل الدخول في الموقع أولاً لفتح تذكرة دعم فني.");
      if (typeof onRequireLogin === "function") {
        onRequireLogin();
      }
      return;
    }

    if (hasTicketToday) {
      setIsError(true);
      setIsFormOpen(false);
      setStatusMessage(
        "عذراً، مسموح بفتح تذكرة دعم فني واحدة فقط يومياً لكل بريد إلكتروني (بتوقيت الرياض). يمكنك المحاولة غداً."
      );
      return;
    }

    setStatusMessage("");
    setIsFormOpen(true);
  };

  const handleSubmitTicket = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsError(false);

    if (!isLoggedIn || !activeUid || !auth.currentUser) {
      setIsFormOpen(false);
      setStatusMessage("يجب تسجيل الدخول في الموقع أولاً لفتح تذكرة دعم فني.");
      if (typeof onRequireLogin === "function") {
        onRequireLogin();
      }
      return;
    }

    const cleanIssue = issueText.trim().slice(0, 2000);
    if (!cleanIssue) return;

    setSubmitting(true);

    try {
      const idToken = await auth.currentUser.getIdToken();
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          issue: cleanIssue,
          customerName: (currentUser?.name || auth.currentUser?.displayName || "").slice(0, 120),
        }),
      });

      const rawText = await response.text().catch(() => "");
      let data: Record<string, any> = {};
      let parsedAsJson = false;
      try {
        data = rawText ? (JSON.parse(rawText) as Record<string, any>) : {};
        parsedAsJson = true;
      } catch {
        data = {};
      }
      const vercelError = response.headers.get("x-vercel-error") || "";

      if (!response.ok || !data?.ok || !data?.ticket) {
        if (isFounder) {
          console.error("[FOUNDER DEBUG] POST /api/tickets failed:", {
            status: response.status,
            vercelError,
            code: data?.code,
            error: data?.error,
            debug: data?.debug,
            rawPreview: parsedAsJson ? undefined : rawText.slice(0, 120),
          });
        }
        const baseError =
          data?.error || "تعذر حفظ التذكرة حالياً. تأكد من تسجيل الدخول وعدم حظر الحساب.";
        const founderDetail = isFounder
          ? parsedAsJson
            ? ` [HTTP ${response.status}${vercelError ? ` | ${vercelError}` : ""}${
                data?.code ? ` | ${data.code}` : ""
              }${data?.debug ? ` | ${String(data.debug).slice(0, 120)}` : ""}]`
            : ` [HTTP ${response.status}${vercelError ? ` | ${vercelError}` : ""}${
                rawText ? ` | ${rawText.replace(/\s+/g, " ").trim().slice(0, 120)}` : ""
              }]`
          : "";
        setIsError(true);
        setStatusMessage(`${baseError}${founderDetail}`);
        return;
      }

      const newTicket = data.ticket as SupportTicketRecord;
      clearTicketDraft(normalizedEmail);
      setIssueText("");
      setIsFormOpen(false);
      setStatusMessage(
        `تم إنشاء التذكرة رقم (${newTicket.id}) وحفظها لبريدك (${userEmail}). المشكلة سوف تنحل بعد 24 ساعة أو سوف يرد عليك صاحب المتجر.`
      );

      if (typeof onTicketCreated === "function") {
        onTicketCreated(newTicket);
      }

      const notif = addAdminNotification({
        type: "ticket",
        title: `تذكرة دعم فني جديدة (${newTicket.id})`,
        message: `فتح العميل (${userEmail}) التذكرة رقم ${newTicket.id}: ${newTicket.issue}`,
        meta: { ticketId: newTicket.id, customerEmail: userEmail },
      });
      void persistAdminNotificationToFirestore(notif);
    } catch (err) {
      if (isFounder) {
        console.error("[FOUNDER DEBUG] Ticket submit exception:", err);
      }
      setIsError(true);
      setStatusMessage("تعذر حفظ التذكرة حالياً. تأكد من اتصال الإنترنت ثم أعد المحاولة.");
    } finally {
      setSubmitting(false);
    }
  };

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
              <form
                key={userEmail || "guest"}
                autoComplete="off"
                onSubmit={(e) => void handleSubmitTicket(e)}
                className="space-y-3 pt-1"
              >
                <div className="text-xs text-slate-300">
                  البريد المسجل للتذكرة:{" "}
                  <span dir="ltr" className="text-emerald-300 font-semibold">
                    {userEmail}
                  </span>
                </div>
                <textarea
                  name="ticket_issue_message"
                  autoComplete="off"
                  rows={4}
                  maxLength={2000}
                  value={issueText}
                  onChange={(e) => setIssueText(e.target.value)}
                  placeholder="اكتب مشكلتك هنا..."
                  required
                  className="w-full rounded-xl bg-[#0b1218] border border-white/10 p-3 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 resize-none"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-60"
                >
                  {submitting ? "جاري الإرسال..." : "إرسال"}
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
      <CustomerTicketRepliesPanel currentUser={currentUser} />
    </div>
  );
}
