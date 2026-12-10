export const STORE_SHARE_URL =
  "https://kotob-albarmaja-mahdi-58ff.vercel.app/";

export function isLegacyPreviewUrl(url?: string): boolean {
  const cleaned = (url || "").trim().toLowerCase();
  if (!cleaned) return true;
  return (
    cleaned.includes("ais-dev-") ||
    cleaned.includes("ais-pre-") ||
    cleaned.includes("europe-west2.run.app") ||
    cleaned.includes("kotob-albarmaja-q7o2n13tj-mahdi-58ff.vercel.app")
  );
}

export function resolveStoreSiteUrl(rawUrl?: string): string {
  const cleaned = (rawUrl || "").trim();
  if (!cleaned || isLegacyPreviewUrl(cleaned)) {
    return STORE_SHARE_URL;
  }
  return cleaned;
}

/**
 * ينسخ رابط المتجر الجديد إلى الحافظة
 */
export async function copyStoreLink(
  customUrl: string = STORE_SHARE_URL
): Promise<{ ok: boolean; url: string }> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(customUrl);
      return { ok: true, url: customUrl };
    }
  } catch {
    // Fallback below
  }

  if (typeof document !== "undefined") {
    try {
      const input = document.createElement("input");
      input.value = customUrl;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      input.setSelectionRange(0, customUrl.length);
      const copied = document.execCommand("copy");
      document.body.removeChild(input);
      return { ok: copied, url: customUrl };
    } catch {
      return { ok: false, url: customUrl };
    }
  }

  return { ok: false, url: customUrl };
}

/**
 * يفتح نافذة المشاركة بالرابط الجديد، أو ينسخه إذا لم يتوفر Web Share API
 */
export async function shareStoreLink(
  title: string = "كتب البرمجة",
  customUrl: string = STORE_SHARE_URL
): Promise<{ ok: boolean; shared?: boolean; cancelled?: boolean; url?: string }> {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url: customUrl });
      return { ok: true, shared: true, url: customUrl };
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === "AbortError") {
        return { ok: false, cancelled: true };
      }
    }
  }
  return copyStoreLink(customUrl);
}
