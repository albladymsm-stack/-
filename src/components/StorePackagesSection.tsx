import React, { useMemo, useState } from "react";
import { BookPackage, Currency, Language } from "../types";
import { CURRENCY_CONFIG } from "../constants";

const DEFAULT_BOOK_PLACEHOLDER =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="420" viewBox="0 0 320 420"><rect width="320" height="420" rx="18" fill="#0f172a"/><rect x="24" y="24" width="272" height="372" rx="12" fill="#1e293b" stroke="#10b981" stroke-opacity="0.35" stroke-width="2"/><path d="M115 155h90M115 185h90M115 215h60" stroke="#10b981" stroke-width="8" stroke-linecap="round"/><text x="160" y="295" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="18" font-weight="bold">Programming Book</text></svg>`
  );

// دالة حماية: تتأكد أن قيمة الصورة رابط أو مسار صحيح وليست نص كود SVG خام
export function getSafeImageSrc(src: unknown, fallback = DEFAULT_BOOK_PLACEHOLDER): string {
  if (typeof src !== "string") return fallback;
  const trimmed = src.trim();
  if (!trimmed) return fallback;

  // إذا كان نص كود SVG خام يبدأ بـ <svg أو يحتوي على linearGradient / stop-color
  if (
    trimmed.startsWith("<svg") ||
    trimmed.includes("<linearGradient") ||
    trimmed.includes("stop-color")
  ) {
    return fallback;
  }

  return trimmed;
}

export interface BundleItem {
  id: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  price: number;
  oldPrice?: number;
  currency?: string;
  images: string[];
  bookTitles?: string[];
}

interface StorePackagesSectionProps {
  packages: BookPackage[];
  currency?: Currency;
  language?: Language;
  onOrderPackage: (pkg: BookPackage) => void;
}

const BundleCard: React.FC<{
  bundle: BundleItem;
  language?: Language;
  onBuyBundle?: () => void;
}> = ({ bundle, language = "ar", onBuyBundle }) => {
  const safeImages = useMemo(() => {
    const list = Array.isArray(bundle.images) ? bundle.images : [];
    const cleaned = list
      .map((img) => getSafeImageSrc(img, ""))
      .filter((img) => img.length > 0);
    return cleaned.length > 0 ? cleaned : [DEFAULT_BOOK_PLACEHOLDER];
  }, [bundle.images]);

  const [activeIndex, setActiveIndex] = useState(0);
  const currentImage = safeImages[activeIndex] || safeImages[0];
  const currencyLabel = bundle.currency || "ر.س";
  const activeTitle =
    bundle.bookTitles && bundle.bookTitles[activeIndex]
      ? bundle.bookTitles[activeIndex]
      : `${bundle.title} - ${activeIndex + 1}`;

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/90 p-4 text-right shadow-lg transition hover:border-emerald-500/50">
      <div>
        {/* شارة البكج */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="inline-block rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950">
            {bundle.badgeText ||
              (language === "ar"
                ? `${safeImages.length} كتب في بكج واحد`
                : `${safeImages.length} Books in 1 Bundle`)}
          </span>
          <span className="text-xs text-slate-400">
            {language === "ar"
              ? `صورة ${activeIndex + 1} من ${safeImages.length}`
              : `Image ${activeIndex + 1} of ${safeImages.length}`}
          </span>
        </div>

        {/* إطار الصورة الرئيسية - بدون قص زائد أو ارتفاع يحجب الأزرار */}
        <div className="relative mb-3 flex h-64 w-full items-center justify-center rounded-xl bg-slate-100 p-3">
          <img
            src={currentImage}
            alt={activeTitle}
            className="h-full w-full object-contain"
            onError={(e) => {
              const target = e.currentTarget;
              if (!target.dataset.fallbackApplied) {
                target.dataset.fallbackApplied = "true";
                target.src = DEFAULT_BOOK_PLACEHOLDER;
              }
            }}
          />
        </div>

        {/* شريط الصور المصغرة لبقية الكتب في البكج */}
        {safeImages.length > 1 && (
          <div className="mb-4 grid grid-cols-3 gap-2">
            {safeImages.map((imgSrc, idx) => {
              const isSelected = idx === activeIndex;
              const thumbTitle =
                bundle.bookTitles && bundle.bookTitles[idx]
                  ? bundle.bookTitles[idx]
                  : `${bundle.title} - ${idx + 1}`;
              return (
                <button
                  key={`${bundle.id}-thumb-${idx}`}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  title={thumbTitle}
                  className={`flex h-20 items-center justify-center rounded-lg border p-1.5 transition cursor-pointer ${
                    isSelected
                      ? "border-emerald-400 bg-slate-800 ring-2 ring-emerald-400/40"
                      : "border-slate-700 bg-slate-950/70 opacity-80 hover:opacity-100"
                  }`}
                >
                  <img
                    src={imgSrc}
                    alt={thumbTitle}
                    className="h-full w-full object-contain"
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (!target.dataset.fallbackApplied) {
                        target.dataset.fallbackApplied = "true";
                        target.src = DEFAULT_BOOK_PLACEHOLDER;
                      }
                    }}
                  />
                </button>
              );
            })}
          </div>
        )}

        {/* عنوان البكج والوصف */}
        <div className={language === "ar" ? "text-right" : "text-left"}>
          <h3 className="text-lg font-bold text-white">{bundle.title}</h3>
          {bundle.subtitle && (
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              {bundle.subtitle}
            </p>
          )}
        </div>
      </div>

      {/* السعر وزر الشراء - ثابت في أسفل البطاقة */}
      <div className="mt-5 border-t border-slate-800 pt-4">
        <div className="mb-3 flex items-baseline justify-between">
          <div className="flex items-center gap-2">
            <span className="text-xl font-extrabold text-emerald-400">
              {bundle.price} {currencyLabel}
            </span>
            {bundle.oldPrice && bundle.oldPrice > bundle.price && (
              <span className="text-sm text-slate-500 line-through">
                {bundle.oldPrice} {currencyLabel}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onBuyBundle}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 active:scale-[0.99] cursor-pointer"
        >
          <span>{language === "ar" ? "شراء البكج الآن" : "Buy Bundle Now"}</span>
        </button>
      </div>
    </div>
  );
}

export const StorePackagesSection: React.FC<StorePackagesSectionProps> = ({
  packages,
  currency = "SAR",
  language,
  onOrderPackage,
}) => {
  const activeLanguage: Language = language === "en" ? "en" : "ar";
  const validPackages = packages.filter((pkg) => pkg.books.length >= 2);
  if (validPackages.length === 0) return null;

  const rate = CURRENCY_CONFIG[currency]?.rate ?? 1;
  const symbol = currency === "SAR" ? (activeLanguage === "ar" ? "ر.س" : "SAR") : (CURRENCY_CONFIG[currency]?.symbol ?? "ر.س");

  return (
    <section
      id="packages"
      dir={activeLanguage === "ar" ? "rtl" : "ltr"}
      className="mx-auto max-w-6xl px-4 py-8"
    >
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-2xl font-extrabold text-white">
          {activeLanguage === "ar" ? "البكجات والعروض المجمّعة" : "Book Bundles & Packages"}
        </h2>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {validPackages.map((pkg) => {
          const convertedPrice = Number((pkg.price * rate).toFixed(2));
          const individualSum = pkg.books.reduce((sum, b) => sum + (Number(b.price) || 0), 0);
          const convertedOldPrice =
            individualSum > pkg.price ? Number((individualSum * rate).toFixed(2)) : undefined;

          const bundleItem: BundleItem = {
            id: pkg.id,
            title: pkg.name,
            subtitle: pkg.books.map((b) => b.title).join(" + "),
            badgeText:
              activeLanguage === "ar"
                ? `${pkg.books.length} كتب في بكج واحد`
                : `${pkg.books.length} Books in 1 Bundle`,
            price: convertedPrice,
            oldPrice: convertedOldPrice,
            currency: symbol,
            images: pkg.books.map((b) => b.coverImage),
            bookTitles: pkg.books.map((b) => b.title),
          };

          return (
            <BundleCard
              key={pkg.id}
              bundle={bundleItem}
              language={activeLanguage}
              onBuyBundle={() => onOrderPackage(pkg)}
            />
          );
        })}
      </div>
    </section>
  );
};

export default StorePackagesSection;
