import React, { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Book, Currency, Language, Review } from "../types";
import { CURRENCY_CONFIG } from "../constants";
import { RESPONSIVE_SIZES, sizeClass } from "../utils/responsiveSizingConfig";

export interface CompactReviewItem extends Omit<Partial<Review>, "id"> {
  id?: string | number;
  name?: string;
  text?: string;
  rating?: number;
  comment?: string;
  userName?: string;
  userId?: string;
}

interface CompactReviewsSliderProps {
  reviews?: CompactReviewItem[];
  language?: Language;
  currentUserId?: string;
  deletingId?: string | null;
  confirmDeleteId?: string | null;
  onRequestDelete?: (reviewId: string) => void;
}

/**
 * شريط تقييمات العملاء المدمج (يتحرك يميناً ويساراً + سحب يدوي بدون مساحة كبيرة)
 */
export function CompactReviewsSlider({
  reviews = [],
  language = "ar",
  currentUserId,
  deletingId,
  confirmDeleteId,
  onRequestDelete,
}: CompactReviewsSliderProps) {
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const dragState = useRef({ isDown: false, startX: 0, scrollLeft: 0, moved: false });

  const list = Array.isArray(reviews) ? reviews : [];
  const isRtl = language === "ar";

  useEffect(() => {
    if (isPaused || list.length <= 1) return;

    const timer = setInterval(() => {
      const el = sliderRef.current;
      if (!el) return;

      const step = 280;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;

      const current = Math.abs(el.scrollLeft);
      if (current + step >= maxScroll - 8) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollBy({ left: isRtl ? -step : step, behavior: "smooth" });
      }
    }, 3500);

    return () => clearInterval(timer);
  }, [isPaused, list.length, isRtl]);

  const slide = (dir: "left" | "right") => {
    const el = sliderRef.current;
    if (!el) return;
    el.scrollBy({ left: dir === "left" ? -280 : 280, behavior: "smooth" });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = sliderRef.current;
    if (!el) return;
    dragState.current = {
      isDown: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsPaused(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = sliderRef.current;
    if (!dragState.current.isDown || !el) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const walk = x - dragState.current.startX;
    if (Math.abs(walk) > 4) {
      dragState.current.moved = true;
    }
    el.scrollLeft = dragState.current.scrollLeft - walk;
  };

  const stopDragging = () => {
    dragState.current.isDown = false;
    setIsPaused(false);
  };

  if (list.length === 0) return null;

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="w-full"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={stopDragging}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      <div className="flex items-center justify-end gap-1.5 mb-2.5">
        <button
          type="button"
          onClick={() => slide("right")}
          aria-label={isRtl ? "تقييم سابق" : "Previous review"}
          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-emerald-500/20 text-white text-xs flex items-center justify-center cursor-pointer transition-colors"
        >
          →
        </button>
        <button
          type="button"
          onClick={() => slide("left")}
          aria-label={isRtl ? "تقييم تالي" : "Next review"}
          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-emerald-500/20 text-white text-xs flex items-center justify-center cursor-pointer transition-colors"
        >
          ←
        </button>
      </div>

      <div
        ref={sliderRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDragging}
        className="flex items-stretch gap-3 overflow-x-auto pb-2 scroll-smooth snap-x snap-mandatory cursor-grab active:cursor-grabbing no-scrollbar select-none"
      >
        {list.map((rev, idx) => {
          const stars = Math.min(5, Math.max(1, Number(rev.rating || 5)));
          const authorName = rev.userName || rev.name || (isRtl ? "عميل" : "Customer");
          const reviewText = rev.comment || rev.text || "";
          const canDelete = Boolean(
            currentUserId && rev.userId && rev.userId === currentUserId && rev.id && onRequestDelete
          );
          const revIdStr = rev.id ? String(rev.id) : "";

          return (
            <div
              key={rev.id ?? idx}
              className={`snap-start flex-shrink-0 w-60 md:w-72 rounded-xl md:rounded-2xl bg-[#131a26] border border-white/10 p-3 md:p-4 flex flex-col justify-between ${
                isRtl ? "text-right" : "text-left"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs md:text-sm font-bold text-white truncate">
                    {authorName}
                  </span>
                  <span className="text-amber-400 text-[11px] md:text-xs tracking-tight flex-shrink-0">
                    {"★".repeat(stars)}
                  </span>
                </div>
                <p className="text-[11px] md:text-xs text-slate-300 leading-relaxed line-clamp-3">
                  “{reviewText}”
                </p>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-emerald-400 font-medium">
                  VERIFIED READER
                </span>
                {canDelete && revIdStr && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestDelete?.(revIdStr);
                    }}
                    disabled={deletingId === revIdStr}
                    className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                      confirmDeleteId === revIdStr
                        ? "bg-red-500 text-white animate-pulse"
                        : "bg-white/5 text-white/40 hover:bg-red-500/20 hover:text-red-400"
                    }`}
                    title={isRtl ? "حذف تقييمي" : "Delete my review"}
                  >
                    {deletingId === revIdStr ? (
                      <div className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Trash2 size={13} />
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface CompactBooksCarouselProps {
  books?: Book[];
  currency?: Currency;
  language?: Language;
  onSelectBook?: (book: Book) => void;
  onAddToCart?: (book: Book) => void;
}

/**
 * شريط الكتب المدمج (يتحرك يميناً ويساراً + يمكن سحبه وتقليبه يميناً ويساراً)
 */
export function CompactBooksCarousel({
  books = [],
  currency = "SAR",
  language = "ar",
  onSelectBook,
  onAddToCart,
}: CompactBooksCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const dragState = useRef({ isDown: false, startX: 0, scrollLeft: 0, moved: false });

  const list = Array.isArray(books) ? books : [];
  const isRtl = language === "ar";
  const currencyConf = CURRENCY_CONFIG[currency] || CURRENCY_CONFIG.SAR;

  useEffect(() => {
    if (isPaused || list.length <= 1) return;

    const timer = setInterval(() => {
      const el = trackRef.current;
      if (!el) return;

      const step = 210;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 0) return;

      const current = Math.abs(el.scrollLeft);
      if (current + step >= maxScroll - 8) {
        el.scrollTo({ left: 0, behavior: "smooth" });
      } else {
        el.scrollBy({ left: isRtl ? -step : step, behavior: "smooth" });
      }
    }, 3200);

    return () => clearInterval(timer);
  }, [isPaused, list.length, isRtl]);

  const scrollBooks = (dir: "left" | "right") => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir === "left" ? -230 : 230, behavior: "smooth" });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el) return;
    dragState.current = {
      isDown: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsPaused(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!dragState.current.isDown || !el) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const walk = x - dragState.current.startX;
    if (Math.abs(walk) > 4) {
      dragState.current.moved = true;
    }
    el.scrollLeft = dragState.current.scrollLeft - walk;
  };

  const stopDragging = () => {
    dragState.current.isDown = false;
    setIsPaused(false);
  };

  if (list.length === 0) return null;

  return (
    <div
      dir={isRtl ? "rtl" : "ltr"}
      className="w-full"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={stopDragging}
      onTouchStart={() => setIsPaused(true)}
      onTouchEnd={() => setIsPaused(false)}
    >
      <div className="flex items-center justify-end gap-1.5 mb-2.5">
        <button
          type="button"
          onClick={() => scrollBooks("right")}
          aria-label={isRtl ? "تحريك الكتب لليمين" : "Scroll books right"}
          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-emerald-500/20 text-white text-xs flex items-center justify-center cursor-pointer transition-colors"
        >
          →
        </button>
        <button
          type="button"
          onClick={() => scrollBooks("left")}
          aria-label={isRtl ? "تحريك الكتب لليسار" : "Scroll books left"}
          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-emerald-500/20 text-white text-xs flex items-center justify-center cursor-pointer transition-colors"
        >
          ←
        </button>
      </div>

      <div
        ref={trackRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={stopDragging}
        className="flex items-stretch gap-3 overflow-x-auto pb-2 scroll-smooth snap-x snap-mandatory cursor-grab active:cursor-grabbing no-scrollbar select-none"
      >
        {list.map((book, idx) => {
          const rawPrice = Number(book.price ?? 0) * currencyConf.rate;
          const formattedPrice =
            rawPrice % 1 === 0 ? rawPrice.toFixed(0) : rawPrice.toFixed(2);
          const symbol = isRtl && currency === "SAR" ? "ر.س" : currencyConf.symbol;

          return (
            <div
              key={book.id ?? idx}
              className={`snap-start flex-shrink-0 ${sizeClass(
                RESPONSIVE_SIZES.bookCard.mobile,
                RESPONSIVE_SIZES.bookCard.desktop
              )} bg-[#131a26] border border-white/10 hover:border-emerald-500/40 transition-colors flex flex-col justify-between shadow-lg ${
                isRtl ? "text-right" : "text-left"
              }`}
            >
              <div
                onClick={() => {
                  if (!dragState.current.moved) {
                    onSelectBook?.(book);
                  }
                }}
                className="cursor-pointer group"
              >
                <div
                  className={`${sizeClass(
                    RESPONSIVE_SIZES.bookCard.imageMobile,
                    RESPONSIVE_SIZES.bookCard.imageDesktop
                  )} w-full bg-[#1a2436] overflow-hidden mb-2 flex items-center justify-center`}
                >
                  {book.coverImage ? (
                    <img
                      src={book.coverImage}
                      alt={book.title}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <span className="text-[11px] font-bold text-slate-300 px-2 text-center line-clamp-2">
                      {book.title}
                    </span>
                  )}
                </div>

                <h4
                  className={`${sizeClass(
                    RESPONSIVE_SIZES.bookCard.titleMobile,
                    RESPONSIVE_SIZES.bookCard.titleDesktop
                  )} text-white leading-snug`}
                >
                  {book.title}
                </h4>
              </div>

              <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-1.5">
                <span
                  className={`${sizeClass(
                    RESPONSIVE_SIZES.bookCard.priceMobile,
                    RESPONSIVE_SIZES.bookCard.priceDesktop
                  )} text-emerald-400 tabular-nums whitespace-nowrap`}
                >
                  {formattedPrice} {symbol}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onAddToCart) {
                      onAddToCart(book);
                    } else {
                      onSelectBook?.(book);
                    }
                  }}
                  className={`${sizeClass(
                    RESPONSIVE_SIZES.bookCard.btnMobile,
                    RESPONSIVE_SIZES.bookCard.btnDesktop
                  )} bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer transition-colors whitespace-nowrap`}
                >
                  {isRtl ? "أضف للسلة" : "Add"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
