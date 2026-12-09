import React, { useRef, useState } from "react";
import { Send, CheckCircle, AlertCircle } from "lucide-react";
import { Language } from "../types";
import { ToastType } from "./Toast";

interface ContactFormProps {
  language: Language;
  showToast: (message: string, type: ToastType) => void;
}

export default function ContactForm({ language, showToast }: ContactFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const renderedAtRef = useRef<number>(Date.now());

  const isAr = language === "ar";

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setStatus(null);

    const payload = {
      name: name.trim(),
      email: email.trim(),
      message: message.trim(),
      website,
      elapsedMs: Date.now() - renderedAtRef.current,
    };

    if (!payload.name || !payload.email || !payload.message) {
      setStatus({
        type: "error",
        text: isAr ? "يرجى تعبئة جميع الحقول المطلوبة." : "Please fill in all required fields.",
      });
      return;
    }

    if (payload.name.length < 2) {
      setStatus({
        type: "error",
        text: isAr ? "الاسم قصير جداً (حرفان على الأقل)." : "Name is too short (at least 2 characters).",
      });
      return;
    }

    if (payload.message.length < 5) {
      setStatus({
        type: "error",
        text: isAr ? "الرسالة قصيرة جداً (5 أحرف على الأقل)." : "Message is too short (at least 5 characters).",
      });
      return;
    }

    setSubmitting(true);

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };

      if (!res.ok) {
        const errorText =
          data.error ||
          (isAr ? "تعذر إرسال الرسالة، تحقق من المدخلات." : "Could not send message. Please check your input.");
        setStatus({ type: "error", text: errorText });
        showToast(errorText, "error");
        return;
      }

      setName("");
      setEmail("");
      setMessage("");
      setWebsite("");
      renderedAtRef.current = Date.now();

      const successText = isAr ? "تم استلام رسالتك بنجاح." : "Your message has been received successfully.";
      setStatus({ type: "success", text: successText });
      showToast(successText, "success");
    } catch {
      const networkError = isAr ? "حدث خطأ في الاتصال بالخادم." : "Network error while contacting server.";
      setStatus({ type: "error", text: networkError });
      showToast(networkError, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white/[0.02] border border-white/10 rounded-[2rem] p-6 sm:p-8 backdrop-blur-2xl">
      <div className="mb-6">
        <h3 className="text-xl sm:text-2xl font-black text-white mb-1">
          {isAr ? "تواصل معنا" : "Send Us a Message"}
        </h3>
        <p className="text-xs sm:text-sm text-white/50">
          {isAr ? "أرسل رسالتك وسنرد عليك في أقرب وقت ممكن." : "Send your message and we will reply as soon as possible."}
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4 relative">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="contact-name" className="block text-xs font-bold text-white/70">
              {isAr ? "الاسم" : "Name"}
            </label>
            <input
              id="contact-name"
              name="name"
              type="text"
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAr ? "اسمك الكامل" : "Your name"}
              className="w-full bg-slate-950/80 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/25 focus:border-emerald-500 focus:outline-none transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="contact-email" className="block text-xs font-bold text-white/70">
              {isAr ? "البريد الإلكتروني" : "Email"}
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              maxLength={120}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full bg-slate-950/80 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/25 focus:border-emerald-500 focus:outline-none transition-colors"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="contact-message" className="block text-xs font-bold text-white/70">
              {isAr ? "الرسالة" : "Message"}
            </label>
            <span className="text-[11px] text-white/35 tabular-nums">
              {message.length} / 1500
            </span>
          </div>
          <textarea
            id="contact-message"
            name="message"
            maxLength={1500}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={isAr ? "اكتب رسالتك هنا..." : "Write your message here..."}
            className="w-full min-h-[130px] resize-y bg-slate-950/80 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/25 focus:border-emerald-500 focus:outline-none transition-colors leading-relaxed"
          />
        </div>

        {/* Honeypot field: hidden from human visitors */}
        <div
          aria-hidden="true"
          className="absolute -left-[9999px] w-px h-px opacity-0 pointer-events-none overflow-hidden"
        >
          <label htmlFor="contact-website">{isAr ? "الموقع الإلكتروني" : "Website"}</label>
          <input
            id="contact-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full min-h-[44px] py-3 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/20 cursor-pointer"
        >
          <Send size={16} />
          <span>
            {submitting
              ? isAr
                ? "جارٍ الإرسال..."
                : "Sending..."
              : isAr
              ? "إرسال الرسالة"
              : "Send Message"}
          </span>
        </button>

        {status && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-3 p-3 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 border ${
              status.type === "success"
                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                : "bg-red-500/10 text-red-300 border-red-500/30"
            }`}
          >
            {status.type === "success" ? (
              <CheckCircle size={16} className="shrink-0" />
            ) : (
              <AlertCircle size={16} className="shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}
      </form>
    </div>
  );
}
