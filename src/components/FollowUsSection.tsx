import React from "react";
import { Language } from "../types";

export interface SocialLinks {
  snapchat: string;
  instagram: string;
  tiktok: string;
  telegram: string;
  youtube: string;
}

export const SOCIAL_LINKS_STORAGE_KEY = "programming_books_social_links_v1";
export const SOCIAL_LINKS_EVENT = "programming_books_social_links_updated";

const LEGACY_SNAPCHAT_DEFAULT = "https://www.snapchat.com/add/ktblbrmj";
const LEGACY_TELEGRAM_PLACEHOLDERS = new Set(["https://t.me/", "https://t.me"]);

export const DEFAULT_YOUTUBE_URL =
  "https://youtube.com/channel/UCuiMQ6fa5e1DaFLCZK6lBxw?si=fJ3p1tidCw5HeRE4";

export const DEFAULT_SOCIAL_LINKS: SocialLinks = {
  snapchat:
    "https://www.snapchat.com/add/ktb_lbrmj?share_id=xZNb_KMuROw&locale=ar-SA",
  instagram: "https://instagram.com",
  tiktok: "https://tiktok.com",
  telegram: "https://t.me/kutub_albarmaja_bot",
  youtube: DEFAULT_YOUTUBE_URL,
};

function sanitizeSocialUrl(value: unknown, fallback: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return fallback;
  if (trimmed === LEGACY_SNAPCHAT_DEFAULT) {
    return DEFAULT_SOCIAL_LINKS.snapchat;
  }
  if (LEGACY_TELEGRAM_PLACEHOLDERS.has(trimmed)) {
    return DEFAULT_SOCIAL_LINKS.telegram;
  }
  const withProtocol =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function sanitizeOptionalSocialUrl(value: unknown, fallback: string): string {
  if (value === undefined || value === null) return fallback;
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (!trimmed) return "";
  const withProtocol =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export function resolveSocialLinks(
  partial?: Partial<SocialLinks> | null
): SocialLinks {
  return {
    snapchat: sanitizeSocialUrl(partial?.snapchat, DEFAULT_SOCIAL_LINKS.snapchat),
    instagram: sanitizeSocialUrl(
      partial?.instagram,
      DEFAULT_SOCIAL_LINKS.instagram
    ),
    tiktok: sanitizeSocialUrl(partial?.tiktok, DEFAULT_SOCIAL_LINKS.tiktok),
    telegram: sanitizeSocialUrl(partial?.telegram, DEFAULT_SOCIAL_LINKS.telegram),
    youtube: sanitizeOptionalSocialUrl(
      partial?.youtube,
      DEFAULT_SOCIAL_LINKS.youtube
    ),
  };
}

export function readStoredSocialLinks(): SocialLinks {
  try {
    const raw = localStorage.getItem(SOCIAL_LINKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SocialLinks>;
      return resolveSocialLinks(parsed);
    }
  } catch (err) {
    console.error("Failed to read social links from localStorage:", err);
  }
  return { ...DEFAULT_SOCIAL_LINKS };
}

export function saveStoredSocialLinks(
  links: Partial<SocialLinks>,
  emitEvent = true
): SocialLinks {
  const resolved = resolveSocialLinks(links);
  try {
    localStorage.setItem(SOCIAL_LINKS_STORAGE_KEY, JSON.stringify(resolved));
    if (emitEvent && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent<SocialLinks>(SOCIAL_LINKS_EVENT, { detail: resolved })
      );
    }
  } catch (err) {
    console.error("Failed to save social links to localStorage:", err);
  }
  return resolved;
}

export function YouTubeSocialButton({
  url,
  language = "ar",
}: {
  url?: string;
  language?: Language;
}) {
  const youtubeUrl =
    url === undefined
      ? DEFAULT_YOUTUBE_URL
      : sanitizeOptionalSocialUrl(url, "");

  if (!youtubeUrl) return null;

  return (
    <a
      href={youtubeUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={
        language === "ar"
          ? "قناة اليوتيوب - كتب البرمجة"
          : "YouTube Channel - Programming Books"
      }
      title={language === "ar" ? "تابعنا على يوتيوب" : "Follow us on YouTube"}
      className="w-12 h-12 rounded-2xl border border-red-500/30 bg-[#FF0000] text-white hover:scale-105 hover:bg-red-600 transition-all flex items-center justify-center shadow-lg shadow-red-600/25"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="currentColor"
        className="w-6 h-6"
      >
        <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    </a>
  );
}

interface FollowUsSectionProps {
  socialLinks?: Partial<SocialLinks>;
  language?: Language;
}

export default function FollowUsSection({
  socialLinks = DEFAULT_SOCIAL_LINKS,
  language = "ar",
}: FollowUsSectionProps) {
  const links = resolveSocialLinks(socialLinks);

  return (
    <div dir={language === "ar" ? "rtl" : "ltr"} className="text-center space-y-4">
      <h3 className="text-sm font-bold text-slate-300">
        {language === "ar" ? "تابعنا" : "Follow Us"}
      </h3>

      <div className="flex items-center justify-center gap-3.5 flex-wrap">
        {/* 1. سناب شات الرسمي */}
        <a
          href={links.snapchat}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={language === "ar" ? "سناب شات" : "Snapchat"}
          className="w-12 h-12 rounded-2xl bg-[#FFFC00] hover:scale-105 transition-transform flex items-center justify-center shadow-lg shadow-yellow-400/20"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-7 h-7 fill-black stroke-black"
            strokeWidth="0.6"
          >
            <path d="M12 2.5c-2.9 0-4.9 2.1-4.9 5.1 0 .7.1 1.4.2 2-.2.1-.5.2-.8.2-.4 0-.8-.2-1.1-.4-.3-.2-.6-.1-.8.1-.2.3-.2.7.1.9.4.4 1 .7 1.6.9.1.1.1.3 0 .5-.4 1.1-1.3 2.1-2.5 2.6-.3.1-.5.4-.4.8.1.3.4.5.7.6.7.2 1.4.3 2.1.4.1.2.2.6.3.9.1.3.4.5.7.5.2 0 .5-.1.8-.1.5-.1 1-.2 1.6-.1.7.1 1.3.5 2.1 1 .7.4 1.4.7 2.2.7s1.5-.3 2.2-.7c.8-.5 1.4-.9 2.1-1 .6-.1 1.1 0 1.6.1.3 0 .6.1.8.1.3 0 .6-.2.7-.5.1-.3.2-.7.3-.9.7-.1 1.4-.2 2.1-.4.3-.1.6-.3.7-.6.1-.4-.1-.7-.4-.8-1.2-.5-2.1-1.5-2.5-2.6-.1-.2-.1-.4 0-.5.6-.2 1.2-.5 1.6-.9.3-.2.3-.6.1-.9-.2-.2-.5-.3-.8-.1-.3.2-.7.4-1.1.4-.3 0-.6-.1-.8-.2.1-.6.2-1.3.2-2 0-3-2-5.1-4.9-5.1z" />
          </svg>
        </a>

        {/* 2. إنستغرام الرسمي */}
        <a
          href={links.instagram}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={language === "ar" ? "إنستغرام" : "Instagram"}
          className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] hover:scale-105 transition-transform flex items-center justify-center shadow-lg shadow-pink-500/20"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-6 h-6 fill-none stroke-white"
            strokeWidth="2"
          >
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17.5" cy="6.5" r="1" className="fill-white stroke-none" />
          </svg>
        </a>

        {/* 3. تيك توك الرسمي */}
        <a
          href={links.tiktok}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={language === "ar" ? "تيك توك" : "TikTok"}
          className="w-12 h-12 rounded-2xl bg-[#0b0f17] border border-white/15 hover:scale-105 transition-transform flex items-center justify-center shadow-lg"
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6">
            <path
              fill="#25F4EE"
              d="M15.8 3h-2.5v11.2a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.1a5.1 5.1 0 1 0 4.3 5V8.4c1 .8 2.2 1.3 3.6 1.3V7.2c-2 0-3.6-1.6-3.6-4.2z"
              transform="translate(-0.7, -0.5)"
            />
            <path
              fill="#FE2C55"
              d="M15.8 3h-2.5v11.2a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.1a5.1 5.1 0 1 0 4.3 5V8.4c1 .8 2.2 1.3 3.6 1.3V7.2c-2 0-3.6-1.6-3.6-4.2z"
              transform="translate(0.7, 0.5)"
            />
            <path
              fill="#FFFFFF"
              d="M15.8 3h-2.5v11.2a2.6 2.6 0 1 1-2.6-2.6c.3 0 .5 0 .8.1V9.1a5.1 5.1 0 1 0 4.3 5V8.4c1 .8 2.2 1.3 3.6 1.3V7.2c-2 0-3.6-1.6-3.6-4.2z"
            />
          </svg>
        </a>

        {/* 4. بوت تيليجرام الرسمي */}
        <a
          href={links.telegram}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={language === "ar" ? "بوت تيليجرام" : "Telegram Bot"}
          className="w-12 h-12 rounded-2xl bg-[#229ED9] hover:scale-105 transition-transform flex items-center justify-center shadow-lg shadow-sky-500/25"
        >
          <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white">
            <path d="M20.665 3.717l-17.73 6.837c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l.002.001-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" />
          </svg>
        </a>

        {/* 5. قناة اليوتيوب الرسمية */}
        <YouTubeSocialButton url={links.youtube} language={language} />
      </div>
    </div>
  );
}
