import { motion } from "motion/react";
import { ShoppingCart, Star, CheckCircle, Clock, Heart, BookOpen } from "lucide-react";
import { Book, BookRatingSummary, Currency, Language } from "../types";
import { CURRENCY_CONFIG } from "../constants";
import { translations } from "../translations";
import React, { useState, useEffect } from "react";
import { RESPONSIVE_SIZES, sizeClass } from "../utils/responsiveSizingConfig";

interface BookCardProps {
  book: Book;
  onAddToCart: (book: Book) => void;
  onSelectBook?: (book: Book) => void;
  ratingSummary?: BookRatingSummary;
  currency: Currency;
  language: Language;
  isOwned?: boolean;
  isPending?: boolean;
  isInWishlist?: boolean;
  onToggleWishlist?: (bookId: string) => void;
}

const BookCard: React.FC<BookCardProps> = ({
  book,
  onAddToCart,
  onSelectBook,
  ratingSummary,
  currency,
  language,
  isOwned,
  isPending,
  isInWishlist,
  onToggleWishlist,
}) => {
  const [timeLeft, setTimeLeft] = useState<{
    days: number;
    hours: number;
    minutes: number;
    seconds: number;
  } | null>(null);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [book.coverImage]);

  useEffect(() => {
    if (!book.saleEndDate) {
      setTimeLeft(null);
      return;
    }

    const calculateTimeLeft = () => {
      const difference = +new Date(book.saleEndDate!) - +new Date();
      let timeLeftValues: {
        days: number;
        hours: number;
        minutes: number;
        seconds: number;
      } | null = null;

      if (difference > 0) {
        timeLeftValues = {
          days: Math.floor(difference / (1000 * 60 * 60 * 24)),
          hours: Math.floor((difference / (1000 * 60 * 60)) % 24),
          minutes: Math.floor((difference / 1000 / 60) % 60),
          seconds: Math.floor((difference / 1000) % 60),
        };
      }
      return timeLeftValues;
    };

    const timer = setInterval(() => {
      const newTimeLeft = calculateTimeLeft();
      setTimeLeft(newTimeLeft);
      if (!newTimeLeft) {
        clearInterval(timer);
      }
    }, 1000);

    setTimeLeft(calculateTimeLeft());

    return () => clearInterval(timer);
  }, [book.saleEndDate]);

  const isSaleActive = book.originalPrice
    ? book.saleEndDate
      ? new Date() < new Date(book.saleEndDate)
      : true
    : false;
  const convertedPrice = book.price * CURRENCY_CONFIG[currency].rate;
  const convertedOriginalPrice = book.originalPrice
    ? book.originalPrice * CURRENCY_CONFIG[currency].rate
    : null;
  const symbol = CURRENCY_CONFIG[currency].symbol;
  const t = translations[language];
  const hasRatings = Boolean(ratingSummary && ratingSummary.count > 0);
  const roundedStars = hasRatings ? Math.round(ratingSummary!.average) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      className="glass-card rounded-xl md:rounded-2xl overflow-hidden flex flex-col h-full group transition-all"
    >
      <div
        onClick={() => onSelectBook?.(book)}
        className="relative h-40 md:h-48 overflow-hidden cursor-pointer bg-slate-900"
      >
        {!imageError && book.coverImage ? (
          <img
            src={book.coverImage}
            alt={book.title}
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950/60 flex flex-col items-center justify-center p-6 text-center gap-3">
            <BookOpen size={40} className="text-emerald-400/70" />
            <span className="text-sm font-black text-white/80 line-clamp-2">
              {book.title}
            </span>
          </div>
        )}

        <div
          className={`absolute top-4 ${t.dir === "rtl" ? "right-4" : "left-4"} flex flex-col gap-1 items-end`}
        >
          {convertedOriginalPrice && (
            <div className="flex flex-col items-end gap-1">
              <div className="bg-red-500 text-white px-2 py-0.5 rounded-full text-[10px] font-black shadow-lg flex items-center gap-1.5">
                <span className="opacity-70 line-through">
                  {convertedOriginalPrice.toFixed(2)} {symbol}
                </span>
                <span className="text-[8px] bg-white/20 px-1 rounded uppercase">
                  {t.categories.beforeOffer}
                </span>
              </div>
              <div className="bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-tight shadow-lg">
                {language === "ar" ? "تم الخصم" : "Discount Applied"}
              </div>
            </div>
          )}
          <div className="bg-emerald-500/90 backdrop-blur text-slate-950 px-3 py-1.5 rounded-full text-xs font-black font-mono tabular-nums shadow-lg">
            {convertedPrice % 1 === 0
              ? convertedPrice.toFixed(0)
              : convertedPrice.toFixed(2)}{" "}
            {symbol}
          </div>
        </div>
        {convertedOriginalPrice && (
          <div
            className={`absolute top-4 ${t.dir === "rtl" ? "left-4" : "right-4"} flex flex-col gap-2 items-end`}
          >
            <div className="bg-amber-500 text-slate-950 px-2 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest shadow-xl flex items-center gap-1">
              <Star size={8} fill="currentColor" />
              {language === "ar" ? "عرض خاص" : "SPECIAL OFFER"}
            </div>
          </div>
        )}

        {/* Wishlist Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist?.(book.id);
          }}
          aria-label={language === "ar" ? "المفضلة" : "Wishlist"}
          className={`absolute bottom-4 ${t.dir === "rtl" ? "left-4" : "right-4"} w-10 h-10 rounded-full frosted-glass border border-white/10 flex items-center justify-center transition-all active:scale-95 group/heart z-10 cursor-pointer ${
            isInWishlist
              ? "text-red-500 bg-red-500/10"
              : "text-white/40 hover:text-red-400 hover:bg-white/5"
          }`}
        >
          <Heart
            size={20}
            className={
              isInWishlist
                ? "fill-current"
                : "group-hover/heart:scale-110 transition-transform"
            }
          />
        </button>

        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-60 pointer-events-none" />
        {isPending && (
          <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-6 text-center">
            <div
              className={`bg-emerald-500 text-slate-950 px-4 py-2 rounded-xl text-xs font-black uppercase ${
                language === "ar" ? "tracking-normal" : "tracking-widest"
              } shadow-xl`}
            >
              {language === "ar" ? "قيد المراجعة" : "Pending Review"}
            </div>
          </div>
        )}
      </div>

      <div className="p-3 md:p-4 flex-grow flex flex-col relative">
        <button
          type="button"
          onClick={() => onSelectBook?.(book)}
          className="flex items-center gap-1.5 mb-2 w-fit cursor-pointer text-start"
        >
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((i) => (
              <Star
                key={i}
                size={11}
                className={
                  hasRatings && i <= roundedStars
                    ? "fill-amber-400 text-amber-400"
                    : "text-white/20"
                }
              />
            ))}
          </div>
          {hasRatings ? (
            <span className="text-[10px] md:text-[11px] text-white/70 font-mono tabular-nums">
              {ratingSummary!.average.toFixed(1)} ·{" "}
              <span className="text-white/40 font-sans">
                {ratingSummary!.count} {t.bookCard.reviewsCount}
              </span>
            </span>
          ) : (
            <span className="text-[10px] md:text-[11px] text-white/35">
              {t.bookCard.noRatings}
            </span>
          )}
        </button>

        <h3
          onClick={() => onSelectBook?.(book)}
          className={`${sizeClass(
            RESPONSIVE_SIZES.bookCard.titleMobile,
            RESPONSIVE_SIZES.bookCard.titleDesktop
          )} text-white mb-1 group-hover:text-emerald-400 transition-colors cursor-pointer ${
            language === "ar" ? "tracking-normal" : "uppercase tracking-tight"
          }`}
        >
          {book.title}
        </h3>
        <p
          className={`text-[10px] md:text-[11px] font-bold text-white/40 mb-2 ${
            language === "ar" ? "tracking-normal" : "tracking-widest"
          } uppercase`}
        >
          {book.author}
        </p>

        {timeLeft && isSaleActive && (
          <div className="mb-2.5 flex items-center gap-1.5">
            <div className="bg-emerald-500/10 border border-emerald-500/20 px-2 py-1 rounded-lg flex items-center gap-1.5">
              <Clock size={12} className="text-emerald-400 animate-pulse" />
              <div className="flex gap-1 font-mono text-[10px] font-black text-white">
                <span className="text-emerald-400">{timeLeft.days}d</span>
                <span className="text-white/20">:</span>
                <span>{String(timeLeft.hours).padStart(2, "0")}h</span>
                <span className="text-white/20">:</span>
                <span>{String(timeLeft.minutes).padStart(2, "0")}m</span>
                <span className="text-white/20">:</span>
                <span className="text-white/40">
                  {String(timeLeft.seconds).padStart(2, "0")}s
                </span>
              </div>
            </div>
            <span className="text-[10px] font-black text-emerald-400/60 uppercase">
              {language === "ar" ? "ينتهي العرض" : "Sale Ends"}
            </span>
          </div>
        )}

        <p className="text-[11px] md:text-xs text-white/50 line-clamp-2 mb-3 flex-grow leading-relaxed">
          {book.description}
        </p>

        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => !isPending && onAddToCart(book)}
            disabled={isPending}
            className={`brand-button w-full ${sizeClass(
              RESPONSIVE_SIZES.bookCard.btnMobile,
              RESPONSIVE_SIZES.bookCard.btnDesktop
            )} group-hover:scale-[1.01] disabled:opacity-50 disabled:grayscale disabled:hover:scale-100 transition-all cursor-pointer`}
          >
            {isPending ? <CheckCircle size={14} /> : <ShoppingCart size={14} />}
            <span className={t.dir === "rtl" ? "mr-1.5" : "ml-1.5"}>
              {isPending
                ? language === "ar"
                  ? "طلبك قيد المراجعة"
                  : "Order Pending"
                : t.bookCard.addToCart}
            </span>
          </button>

          {onSelectBook && (
            <button
              type="button"
              onClick={() => onSelectBook(book)}
              className="w-full py-1 text-[11px] md:text-xs font-bold text-white/50 hover:text-emerald-400 transition-colors cursor-pointer"
            >
              {isOwned
                ? language === "ar"
                  ? "تفاصيل الكتاب والتقييم"
                  : "Details & Rate"
                : t.bookCard.viewDetails}
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default BookCard;
