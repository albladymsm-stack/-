import React, { useState, useEffect, useRef } from "react";
import { auth } from "../lib/firebase";
import { Book, Language } from "../types";
import { RESPONSIVE_SIZES, sizeClass } from "../utils/responsiveSizingConfig";
import { isFounderEmail } from "../utils/roleAndBanGuard";
import { addAdminNotification, persistAdminNotificationToFirestore } from "../utils/adminNotifications";
import { clearTicketDraft, getTicketDraftStorageKey } from "./StoreTicketsSection";

export interface SupportTicket {
  id: string;
  customerEmail?: string;
  customerName?: string;
  issue: string;
  status: string;
  adminReply: string;
  repliedAt?: string;
  createdAt: string;
}

interface ChatMessage {
  id: number;
  sender: "ai" | "user";
  text: string;
  showTicketButton: boolean;
}

type ViewMode = "chat" | "ticket_form";

interface SiteSupportAIAssistantProps {
  books?: Book[];
  language?: Language;
  customerEmail?: string | null;
  customerName?: string | null;
  externalOpenTrigger?: number;
  onExternalOpenHandled?: () => void;
  onCreateTicket?: (ticket: SupportTicket) => void;
}

export default function SiteSupportAIAssistant({
  books = [],
  language = "ar",
  customerEmail = null,
  customerName = null,
  externalOpenTrigger = 0,
  onExternalOpenHandled,
  onCreateTicket,
}: SiteSupportAIAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("chat");
  const [input, setInput] = useState("");
  const activeEmail = String(customerEmail || auth.currentUser?.email || "").trim().toLowerCase();
  const prevEmailRef = useRef(activeEmail);
  const [ticketText, setTicketText] = useState("");
  const [ticketNotice, setTicketNotice] = useState("");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const prevEmail = prevEmailRef.current;
    if (prevEmail && prevEmail !== activeEmail && !activeEmail) {
      clearTicketDraft(prevEmail);
    }
    prevEmailRef.current = activeEmail;
    try {
      const key = getTicketDraftStorageKey(activeEmail);
      setTicketText(key ? localStorage.getItem(key) || sessionStorage.getItem(key) || "" : "");
    } catch {
      setTicketText("");
    }
    setTicketNotice("");
    setViewMode("chat");
  }, [activeEmail]);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      sender: "ai",
      text: "هلا بك في متجر كتب البرمجة! اسألني عن الكتب، الأسعار، أمان الدفع، التحميل، أو قل لي وشو مشكلتك.",
      showTicketButton: false,
    },
  ]);

  // فتح المساعد من زر "الدعم الفني" في القائمة الجانبية
  useEffect(() => {
    if (externalOpenTrigger > 0) {
      setIsOpen(true);
      setViewMode("chat");
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          sender: "ai",
          text: "هلا بك في الدعم الفني! اشرح لي وشو مشكلتك بالتفصيل عشان أساعدك.",
          showTicketButton: false,
        },
      ]);
      if (typeof onExternalOpenHandled === "function") {
        onExternalOpenHandled();
      }
    }
  }, [externalOpenTrigger, onExternalOpenHandled]);

  useEffect(() => {
    if (isOpen && viewMode === "chat") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen, viewMode]);

  const allowedTopics = [
    "كتاب",
    "كتب",
    "البرمجة",
    "برمجة",
    "الذكاء",
    "الاصطناعي",
    "الامن",
    "الأمن",
    "السيبراني",
    "فاخر",
    "الفاخرة",
    "سعر",
    "اسعار",
    "أسعار",
    "كم",
    "بكم",
    "ريال",
    "دفع",
    "امن",
    "آمن",
    "امنة",
    "آمنة",
    "حماية",
    "حوالة",
    "تحويل",
    "ايصال",
    "إيصال",
    "مدى",
    "mada",
    "visa",
    "ابل",
    "apple",
    "تسليم",
    "تحميل",
    "رابط",
    "سلة",
    "شراء",
    "طلب",
    "طلباتي",
    "حساب",
    "تسجيل",
    "دخول",
    "قوقل",
    "جوجل",
    "تواصل",
    "دعم",
    "تذكرة",
    "تذاكر",
    "مشكلة",
    "مشكله",
    "خربان",
    "ما يشتغل",
    "مايشتغل",
    "تعليق",
    "انخصم",
    "خصم",
    "ما وصل",
    "ماوصل",
    "رفض",
    "متجر",
    "موقع",
    "عروض",
    "تقييم",
    "السلام",
    "مرحبا",
    "هلا",
    "اهلا",
    "أهلا",
    "شكرا",
    "شكراً",
    "يعطيك",
  ];

  const generateSiteOnlyReply = (
    userText: string
  ): { text: string; showTicketButton: boolean } => {
    const q = userText.trim().toLowerCase();

    // تحية وشكر
    if (/^(السلام|مرحبا|هلا|اهلا|أهلا)/.test(q)) {
      return {
        text: "هلا والله! حياك الله في متجر كتب البرمجة. وش تحب أساعدك فيه؟",
        showTicketButton: false,
      };
    }

    if (/^(شكرا|شكراً|يعطيك العافية|مشكور)/.test(q)) {
      return {
        text: "العفو يا غالي، بالخدمة دائماً!",
        showTicketButton: false,
      };
    }

    // رفض الأسئلة خارج المتجر
    const isRelatedToSite = allowedTopics.some((word) => q.includes(word));
    if (!isRelatedToSite) {
      return {
        text: "المعذرة منك، أنا مساعد مخصص فقط لمتجر كتب البرمجة (الكتب، الأسعار، الدفع، التحميل، والطلبات)، وما أقدر أجاوب على أسئلة خارج الموقع.",
        showTicketButton: false,
      };
    }

    // 1. أسئلة عامة وسهلة (مثل: هل الدفع آمن؟ وش وسائل الدفع؟) -> يجيب مباشرة بدون زر تذكرة
    if (
      q.includes("امن") ||
      q.includes("آمن") ||
      q.includes("امنة") ||
      q.includes("آمنة") ||
      q.includes("حماية") ||
      q.includes("وسيلة الدفع") ||
      q.includes("طرق الدفع") ||
      q.includes("طريقة الدفع")
    ) {
      return {
        text: "نعم، الدفع في متجر كتب البرمجة آمن ومشفّر بالكامل، ونراجع كل عملية دفع ونتأكد منها قبل تسليم الكتاب لضمان حقك 100%.",
        showTicketButton: false,
      };
    }

    // 2. مشاكل صغيرة وبسيطة -> يحلها الذكاء الاصطناعي مباشرة بدون فتح تذكرة
    if (
      (q.includes("دخول") || q.includes("تسجيل") || q.includes("قوقل") || q.includes("جوجل")) &&
      !q.includes("انخصم") &&
      !q.includes("مشكلة كبيرة") &&
      !q.includes("مشكله كبيره")
    ) {
      return {
        text: "حلها بسيط: اضغط على زر الدخول عبر جوجل في أعلى الصفحة، وإذا علّقت معك حدّث الصفحة أو جرّب متصفح ثاني وبيشتغل معك على طول.",
        showTicketButton: false,
      };
    }

    if (
      q.includes("سلة") &&
      !q.includes("انخصم") &&
      !q.includes("مشكلة كبيرة") &&
      !q.includes("مشكله كبيره")
    ) {
      return {
        text: "إذا السلة علّقت معك: حدّث الصفحة وأعد الضغط على (أضف للسلة) وبتنضاف معك مباشرة.",
        showTicketButton: false,
      };
    }

    // 3. طلب عام للدعم أو سؤال عن مشكلة بدون توضيح -> يسأل وشو مشكلتك أولاً بدون إظهار زر التذكرة
    const isGeneralProblem =
      (q.includes("مشكلة") ||
        q.includes("مشكله") ||
        q.includes("دعم") ||
        q.includes("خربان") ||
        q.includes("ما يشتغل") ||
        q.includes("مايشتغل")) &&
      !q.includes("انخصم") &&
      !q.includes("خصم") &&
      !q.includes("ما وصل") &&
      !q.includes("ماوصل") &&
      !q.includes("رفض") &&
      !q.includes("مشكلة كبيرة") &&
      !q.includes("مشكله كبيره");

    if (isGeneralProblem) {
      return {
        text: "أبشر، وشو مشكلتك بالضبط؟ اكتب لي وش صار معك عشان أحلها لك الحين.",
        showTicketButton: false,
      };
    }

    // 4. المشاكل الكبيرة فقط (خصم مبلغ بدون تسليم، رفض إيصال صحيح، تعذر التحميل بعد الدفع، أو تصريح بمشكلة كبيرة)
    const isBigProblem =
      q.includes("مشكلة كبيرة") ||
      q.includes("مشكله كبيره") ||
      q.includes("انخصم") ||
      q.includes("خصم") ||
      q.includes("ما وصل") ||
      q.includes("ماوصل") ||
      q.includes("رفض") ||
      q.includes("تذكرة") ||
      q.includes("تذاكر") ||
      q.includes("ما انحلت") ||
      q.includes("مانحلت");

    if (isBigProblem) {
      return {
        text: "هذي مشكلة تحتاج تدخل مباشر من صاحب المتجر. اضغط على (فتح تذكرة) واكتب مشكلتك، وراح تنحل بعد 24 ساعة أو يرد عليك صاحب المتجر.",
        showTicketButton: true,
      };
    }

    // البحث عن كتاب محدد
    const matchedBook = Array.isArray(books)
      ? books.find((b) => {
          if (!b?.title) return false;
          const cleanTitle = String(b.title).trim().toLowerCase();
          const snippet = cleanTitle.slice(0, Math.min(10, cleanTitle.length));
          return snippet.length >= 3 && q.includes(snippet);
        })
      : null;

    if (matchedBook) {
      const priceText = matchedBook.price ?? "موضح في الصفحة";
      return {
        text: `كتاب "${matchedBook.title}" متوفر في المتجر بسعر ${priceText} ر.س، تقدر تضيفه للسلة وتطلبه مباشرة.`,
        showTicketButton: false,
      };
    }

    // الأسعار
    if (
      q.includes("سعر") ||
      q.includes("اسعار") ||
      q.includes("أسعار") ||
      q.includes("كم") ||
      q.includes("بكم") ||
      q.includes("ريال")
    ) {
      const count = Array.isArray(books) ? books.length : 0;
      return {
        text:
          count > 0
            ? `متوفر عندنا ${count} كتب تقنية وكل كتاب مكتوب سعره بالريال السعودي تحته مباشرة.`
            : "الأسعار موضحة بالريال السعودي تحت كل كتاب في المتجر.",
        showTicketButton: false,
      };
    }

    // التحميل والطلبات
    if (
      q.includes("تسليم") ||
      q.includes("تحميل") ||
      q.includes("رابط") ||
      q.includes("طلب") ||
      q.includes("طلباتي")
    ) {
      return {
        text: "بعد إتمام الطلب والموافقة عليه يوصلك الكتاب مباشرة وتلقاه في قسم (طلباتي) بحسابك.",
        showTicketButton: false,
      };
    }

    if (
      q.includes("دفع") ||
      q.includes("حوالة") ||
      q.includes("تحويل") ||
      q.includes("ايصال") ||
      q.includes("إيصال")
    ) {
      return {
        text: "تقدر تدفع بسهولة وتضغط إتمام الطلب مع إرفاق صورة إيصال الحوالة الواضحة، ويتم التحقق منها وتأكيد طلبك.",
        showTicketButton: false,
      };
    }

    return {
      text: "متجر كتب البرمجة يوفر كتب رقمية في البرمجة والذكاء الاصطناعي والأمن السيبراني. اسألني عن أي كتاب أو قل لي وشو مشكلتك!",
      showTicketButton: false,
    };
  };

  const handleSend = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) return;

    const reply = generateSiteOnlyReply(trimmed);
    const now = Date.now();

    const userMsg: ChatMessage = {
      id: now,
      sender: "user",
      text: trimmed,
      showTicketButton: false,
    };

    const aiMsg: ChatMessage = {
      id: now + 1,
      sender: "ai",
      text: reply.text,
      showTicketButton: reply.showTicketButton,
    };

    setMessages((prev) => [...prev, userMsg, aiMsg]);
    setInput("");
  };

  const handleSubmitTicket = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanIssue = ticketText.trim().slice(0, 2000);
    if (!cleanIssue) return;

    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      setTicketNotice("يجب تسجيل الدخول في الموقع أولاً لفتح تذكرة دعم فني.");
      return;
    }

    const normalizedEmail = currentUser.email.trim().toLowerCase();
    try {
      const idToken = await currentUser.getIdToken();
      const response = await fetch("/api/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          issue: cleanIssue,
          customerName: (customerName || currentUser.displayName || "").trim().slice(0, 120),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok || !data?.ticket) {
        if (isFounderEmail(normalizedEmail)) {
          console.error("[FOUNDER DEBUG] AI assistant POST /api/tickets failed:", {
            status: response.status,
            code: data?.code,
            error: data?.error,
            debug: data?.debug,
          });
        }
        setTicketNotice(data?.error || "تعذر إرسال التذكرة حالياً. يرجى المحاولة لاحقاً.");
        return;
      }

      const newTicket = data.ticket as SupportTicket;
      clearTicketDraft(normalizedEmail);

      if (typeof onCreateTicket === "function") {
        onCreateTicket(newTicket);
      }

      const notif = addAdminNotification({
        type: "ticket",
        title: `تذكرة دعم فني جديدة (${newTicket.id})`,
        message: `فتح العميل (${normalizedEmail}) التذكرة رقم ${newTicket.id}: ${newTicket.issue}`,
        meta: { ticketId: newTicket.id, customerEmail: normalizedEmail },
      });
      void persistAdminNotificationToFirestore(notif);

      setTicketNotice(
        `تم إنشاء التذكرة (${newTicket.id}). المشكلة سوف تنحل بعد 24 ساعة أو سوف يرد عليك صاحب المتجر.`
      );
      setTicketText("");
    } catch (err) {
      if (isFounderEmail(normalizedEmail)) {
        console.error("[FOUNDER DEBUG] AI assistant ticket exception:", err);
      }
      setTicketNotice("تعذر إرسال التذكرة حالياً. يرجى المحاولة لاحقاً.");
    }
  };

  const sideClass = language === "ar" ? "left-3 md:left-5" : "right-3 md:right-5";

  return (
    <>
      {/* الدائرة الخضراء في أسفل اليسار */}
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          setViewMode("chat");
        }}
        aria-label="مساعد الذكاء الاصطناعي للموقع"
        className={`fixed ${sideClass} z-50 ${sizeClass(
          RESPONSIVE_SIZES.floatingButtons.mobile,
          RESPONSIVE_SIZES.floatingButtons.desktop
        )} rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-xl shadow-emerald-500/30 flex items-center justify-center transition-all hover:scale-105 active:scale-95 cursor-pointer group overflow-visible`}
      >
        <div className="absolute inset-0 bg-emerald-500 rounded-full animate-ping opacity-20 pointer-events-none" />
        <svg
          viewBox="0 0 24 24"
          className="w-5 h-5 md:w-6 md:h-6 fill-none stroke-current relative z-10"
          strokeWidth="2"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z"
          />
        </svg>
        <div
          className={`absolute bottom-full mb-2.5 ${
            language === "ar" ? "left-0" : "right-0"
          } bg-slate-900 border border-white/10 px-2.5 py-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap text-[10px] font-black text-emerald-400 shadow-xl`}
        >
          مساعد المتجر الذكي
        </div>
      </button>

      {/* نافذة محادثة المساعد بدون أي تبويبات علوية */}
      {isOpen && (
        <div
          dir="rtl"
          className={`fixed bottom-18 md:bottom-20 ${sideClass} z-50 w-72 sm:w-84 rounded-2xl bg-[#111827] border border-emerald-500/30 shadow-2xl overflow-hidden flex flex-col`}
        >
          <div className="px-3.5 py-2.5 bg-[#0b111e] border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="text-xs font-bold text-white">
                {viewMode === "chat"
                  ? "مساعد متجر كتب البرمجة"
                  : "فتح تذكرة دعم فني"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="إغلاق المساعد"
              className="text-slate-400 hover:text-white text-xs px-1.5 py-0.5 rounded cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* وضع المحادثة */}
          {viewMode === "chat" && (
            <>
              <div className="p-3 h-64 overflow-y-auto space-y-2.5 text-xs">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl leading-relaxed ${
                      m.sender === "user"
                        ? "bg-emerald-500 text-slate-950 font-semibold mr-6"
                        : "bg-white/5 text-slate-200 border border-white/10 ml-4"
                    }`}
                  >
                    <div>{m.text}</div>
                    {/* زر فتح التذكرة يظهر هنا فقط إذا اكتشف الذكاء الاصطناعي مشكلة كبيرة */}
                    {m.sender === "ai" && m.showTicketButton && (
                      <button
                        type="button"
                        onClick={() => {
                          setTicketNotice("");
                          setViewMode("ticket_form");
                        }}
                        className="mt-2 inline-block px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                      >
                        فتح تذكرة
                      </button>
                    )}
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-2 bg-[#0b111e] border-t border-white/10 flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="اسأل أو اشرح مشكلتك..."
                  className="flex-1 bg-white/5 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  إرسال
                </button>
              </form>
            </>
          )}

          {/* نموذج فتح تذكرة (يُفتح فقط عند ضغط العميل على زر فتح تذكرة للمشاكل الكبيرة) */}
          {viewMode === "ticket_form" && (
            <div className="p-3 h-72 overflow-y-auto text-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-semibold">
                  اكتب مشكلتك:
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode("chat")}
                  className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                >
                  رجوع للمساعد
                </button>
              </div>

              <form key={activeEmail || "guest"} onSubmit={handleSubmitTicket} className="space-y-2.5">
                <textarea
                  rows={4}
                  value={ticketText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTicketText(val);
                    const key = getTicketDraftStorageKey(activeEmail);
                    if (key) {
                      try {
                        if (val) localStorage.setItem(key, val);
                        else localStorage.removeItem(key);
                      } catch {
                        // ignore storage errors
                      }
                    }
                  }}
                  placeholder="اكتب مشكلتك هنا..."
                  required
                  className="w-full bg-white/5 border border-white/10 rounded-xl p-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 resize-none"
                />
                <button
                  type="submit"
                  className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  إرسال
                </button>
              </form>

              {ticketNotice && (
                <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold leading-relaxed">
                  {ticketNotice}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
