import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Link2, Copy, Check, Share2 } from "lucide-react";
import { Language } from "../types";
import { ToastType } from "./Toast";

interface ShareLinkSectionProps {
  language: Language;
  showToast: (message: string, type: ToastType) => void;
}

export default function ShareLinkSection({ language, showToast }: ShareLinkSectionProps) {
  const [currentUrl, setCurrentUrl] = useState<string>(() =>
    typeof window !== "undefined" ? window.location.href : ""
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setCurrentUrl(window.location.href);
    }
  }, []);

  const copyToClipboard = async () => {
    const urlToCopy = typeof window !== "undefined" ? window.location.href : currentUrl;
    let success = false;

    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(urlToCopy);
        success = true;
      } catch {
        success = false;
      }
    }

    if (!success && typeof document !== "undefined") {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = urlToCopy;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        success = document.execCommand("copy");
        document.body.removeChild(textarea);
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopied(true);
      showToast(language === "ar" ? "تم النسخ!" : "Copied!", "success");
      setTimeout(() => setCopied(false), 2500);
    } else {
      showToast(
        language === "ar" ? "تعذر نسخ الرابط" : "Could not copy link",
        "error"
      );
    }
  };

  const handleShare = async () => {
    const urlToShare = typeof window !== "undefined" ? window.location.href : currentUrl;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: document.title,
          url: urlToShare,
        });
        return;
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "AbortError") {
          return;
        }
        // Fallback to copying the link if Web Share fails
      }
    }

    await copyToClipboard();
  };

  return (
    <section id="share-link" className="py-8 sm:py-12 relative z-10">
      <div className="max-w-4xl mx-auto px-4">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="glass-card rounded-[2rem] p-5 sm:p-8 flex flex-col gap-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                <Link2 size={18} />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  {language === "ar" ? "مشاركة رابط الصفحة" : "Share Page Link"}
                </h3>
                <p className="text-xs text-white/40">
                  {language === "ar"
                    ? "انسخ الرابط أو شاركه مباشرة مع أصدقائك"
                    : "Copy the link or share it directly with others"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={currentUrl}
              onClick={(e) => (e.target as HTMLInputElement).select()}
              aria-label={language === "ar" ? "رابط الصفحة الحالية" : "Current page URL"}
              className="flex-1 min-w-0 bg-slate-950/70 border border-white/10 rounded-xl px-4 py-3 text-xs sm:text-sm font-mono text-white/80 focus:border-emerald-500/50 outline-none truncate"
            />

            <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2.5 shrink-0">
              <button
                type="button"
                onClick={copyToClipboard}
                className="brand-button px-5 py-3 rounded-xl text-xs sm:text-sm whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                <span>
                  {copied
                    ? language === "ar"
                      ? "تم النسخ!"
                      : "Copied!"
                    : language === "ar"
                    ? "نسخ الرابط"
                    : "Copy Link"}
                </span>
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="secondary-button px-5 py-3 rounded-xl text-xs sm:text-sm font-bold text-white hover:text-emerald-400 hover:border-emerald-500/30 whitespace-nowrap cursor-pointer"
              >
                <Share2 size={16} />
                <span>{language === "ar" ? "مشاركة" : "Share"}</span>
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
