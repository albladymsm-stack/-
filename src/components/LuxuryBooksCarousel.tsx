import React, { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, Crown, ShoppingCart, Star } from "lucide-react";
import { Book, BookRatingSummary, Currency, Language } from "../types";
import { CURRENCY_CONFIG } from "../constants";
import { translateCategory } from "../utils/productCleaner";
import { RESPONSIVE_SIZES, sizeClass } from "../utils/responsiveSizingConfig";

interface LuxuryBooksCarouselProps {
  products?: Book[];
  currency: Currency;
  language: Language;
  ratingSummaries?: Record<string, BookRatingSummary>;
  onSelectBook?: (book: Book) => void;
  onAddToCart?: (book: Book) => void;
  onViewAll?: () => void;
}

export function LuxuryBooksCarousel({
  products = [],
  currency,
  language,
  ratingSummaries,
  onSelectBook,
  onAddToCart,
  onViewAll,
}: LuxuryBooksCarouselProps) {
  const markedLuxury = products.filter((book) => Boolean(book.isLuxury));
  const luxuryBooks = markedLuxury.length > 0 ? markedLuxury : products;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const isRtl = language === "ar";
  const symbol = CURRENCY_CONFIG[currency].symbol;
  const rate = CURRENCY_CONFIG[currency].rate;

  useEffect(() => {
    if (isPaused || luxuryBooks.length <= 1) return;

    const timer = setInterval(() => {
      const el = trackRef.current;
      if (!el) return;

      const step = 220;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;

      const current = Math.abs(el.scrollLeft);
      if (current + step >= maxScroll - 10) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollBy({ left: isRtl ? -step : step, behavior: "smooth" });
      }
    }, 3200);

    return () => clearInterval(timer);
  }, [isPaused, luxuryBooks.length, isRtl]);

  const scrollTrack = (direction: "left" | "right") => {
    const el = trackRef.current;
    if (!el) return;
    const distance = direction === "left" ? -220 : 220;
    el.scrollBy({ left: distance, behavior: "smooth" });
  };

  if (luxuryBooks.length === 0) return null;

  return (
    <section
      dir={isRtl ? "rtl" : "ltr"}
      className="w-full max-w-full pt-4 md:pt-6 pb-2 relative z-10 overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-3.5 md:mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 md:w-7 md:h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Crown size={14} />
            </span>
            <h2 className="text-base md:text-xl font-black text-white truncate">
              {isRtl ? "الكتب الفاخرة" : "Luxury Books"}
            </h2>
          </div>
          <p className="text-[11px] md:text-xs text-white/50 mt-1 line-clamp-1">
            {isRtl
              ? "اطلب نسختك الفاخرة الآن واستمتع بأفضل الإصدارات المختارة"
              : "Order your luxury edition now and enjoy our finest curated releases"}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollTrack("right")}
            aria-label={isRtl ? "تحريك لليمين" : "Scroll right"}
            className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-white/10 hover:bg-emerald-500/20 border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight size={15} />
          </button>
          <button
            type="button"
            onClick={() => scrollTrack("left")}
            aria-label={isRtl ? "تحريك لليسار" : "Scroll left"}
            className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-white/10 hover:bg-emerald-500/20 border border-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft size={15} />
          </button>
          {typeof onViewAll === "function" && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-[11px] md:text-xs font-bold text-emerald-400 hover:underline px-1.5 cursor-pointer whitespace-nowrap"
            >
              {isRtl ? "عرض الكل" : "View All"}
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Carousel Track */}
      <div
        ref={trackRef}
        className="w-full flex items-stretch gap-2.5 md:gap-4 overflow-x-auto pb-2 scroll-smooth snap-x snap-mandatory cursor-grab active:cursor-grabbing no-scrollbar"
      >
        {luxuryBooks.map((book) => {
          const rating = ratingSummaries?.[book.id];
          const convertedPrice = book.price * rate;
          const formattedPrice =
            convertedPrice % 1 === 0
              ? convertedPrice.toFixed(0)
              : convertedPrice.toFixed(2);

          return (
            <div
              key={book.id}
              className={`snap-start flex-shrink-0 ${sizeClass(
                RESPONSIVE_SIZES.bookCard.mobile,
                RESPONSIVE_SIZES.bookCard.desktop
              )} bg-slate-900/90 border border-amber-500/30 overflow-hidden flex flex-col justify-between shadow-lg hover:border-emerald-400 transition-colors`}
            >
              <div
                onClick={() => onSelectBook?.(book)}
                className={`relative w-full ${sizeClass(
                  RESPONSIVE_SIZES.bookCard.imageMobile,
                  RESPONSIVE_SIZES.bookCard.imageDesktop
                )} bg-slate-800 overflow-hidden cursor-pointer group mb-2`}
              >
                {book.coverImage ? (
                  <img
                    src={book.coverImage}
                    alt={book.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-white/50 text-xs p-2 text-center gap-1.5">
                    <BookOpen size={22} className="text-amber-400/70" />
                    <span className="line-clamp-2 font-bold">{book.title}</span>
                  </div>
                )}

                <span
                  className={`absolute top-1.5 ${isRtl ? "right-1.5" : "left-1.5"} px-1.5 py-0.5 rounded text-[9px] md:text-[10px] font-black bg-amber-500/95 text-slate-950 flex items-center gap-1 shadow-md`}
                >
                  <Crown size={9} />
                  {isRtl ? "فاخر" : "Luxury"}
                </span>

                {rating && rating.count > 0 && (
                  <span
                    className={`absolute bottom-1.5 ${isRtl ? "right-1.5" : "left-1.5"} px-1.5 py-0.5 rounded text-[10px] font-bold bg-black/75 text-amber-400 flex items-center gap-0.5`}
                  >
                    <Star size={10} className="fill-amber-400 text-amber-400" />
                    {rating.average.toFixed(1)}
                  </span>
                )}
              </div>

              <div
                className={`flex flex-col gap-1 ${isRtl ? "text-right" : "text-left"} flex-1 justify-between`}
              >
                <div className="space-y-0.5">
                  <h3
                    onClick={() => onSelectBook?.(book)}
                    className={`${sizeClass(
                      RESPONSIVE_SIZES.bookCard.titleMobile,
                      RESPONSIVE_SIZES.bookCard.titleDesktop
                    )} text-white cursor-pointer hover:text-emerald-400 transition-colors`}
                  >
                    {book.title}
                  </h3>
                  {book.category && (
                    <span className="text-[10px] md:text-[11px] text-white/40 block truncate">
                      {translateCategory(book.category, language)}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 pt-1">
                  <div
                    className={`${sizeClass(
                      RESPONSIVE_SIZES.bookCard.priceMobile,
                      RESPONSIVE_SIZES.bookCard.priceDesktop
                    )} text-emerald-400 font-mono tabular-nums`}
                  >
                    {formattedPrice} {symbol}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAddToCart ? onAddToCart(book) : onSelectBook?.(book)
                    }
                    className={`w-full ${sizeClass(
                      RESPONSIVE_SIZES.bookCard.btnMobile,
                      RESPONSIVE_SIZES.bookCard.btnDesktop
                    )} bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black transition-colors cursor-pointer flex items-center justify-center gap-1`}
                  >
                    <ShoppingCart size={12} />
                    {isRtl ? "أضف للسلة" : "Add to Cart"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default LuxuryBooksCarousel;
