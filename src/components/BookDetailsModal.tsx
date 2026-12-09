import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle,
  Clock,
  Heart,
  LogIn,
  ShoppingCart,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { translateCategory } from "../utils/productCleaner";
import { isPermanentAdminEmail } from "../utils/roleAndBanGuard";
import { useFirebase } from "../context/FirebaseContext";
import { Book, BookRating, Currency, Language } from "../types";
import { CURRENCY_CONFIG } from "../constants";
import { translations } from "../translations";
import { ToastType } from "./Toast";

interface BookDetailsModalProps {
  book: Book | null;
  onClose: () => void;
  onAddToCart: (book: Book) => void;
  currency: Currency;
  language: Language;
  isOwned: boolean;
  isPending: boolean;
  isInWishlist: boolean;
  onToggleWishlist: (bookId: string) => void;
  onRequestLogin: () => void;
  onOpenMyBooks: () => void;
  showToast: (message: string, type: ToastType) => void;
}

export default function BookDetailsModal({
  book,
  onClose,
  onAddToCart,
  currency,
  language,
  isOwned,
  isPending,
  isInWishlist,
  onToggleWishlist,
  onRequestLogin,
  onOpenMyBooks,
  showToast,
}: BookDetailsModalProps) {
  const { user, profile } = useFirebase();
  const [ratings, setRatings] = useState<BookRating[]>([]);
  const [loadingRatings, setLoadingRatings] = useState(true);
  const [coverFailed, setCoverFailed] = useState(false);

  const [selectedRating, setSelectedRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [confirmDeleteSelf, setConfirmDeleteSelf] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [ownRatingDoc, setOwnRatingDoc] = useState<BookRating | null>(null);

  const t = translations[language];
  const bd = t.bookDetails;
  const isRtl = t.dir === "rtl";
  const isAdmin =
    Boolean(profile?.isAdmin) ||
    isPermanentAdminEmail(user?.email);

  useEffect(() => {
    setCoverFailed(false);
    setConfirmDeleteSelf(false);
    setConfirmDeleteId(null);
  }, [book?.id]);

  // Close on Escape key
  useEffect(() => {
    if (!book) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [book, onClose]);

  // Listen to ratings for this book (bounded single-field query, sorted client-side to avoid composite index requirement)
  useEffect(() => {
    if (!book) {
      setRatings([]);
      return;
    }

    setLoadingRatings(true);
    const q = query(
      collection(db, "book_ratings"),
      where("bookId", "==", book.id),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as BookRating[];

        items.sort((a, b) => {
          const aMs = a.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
          const bMs = b.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
          return bMs - aMs;
        });

        setRatings(items);
        setLoadingRatings(false);
      },
      (error) => {
        setLoadingRatings(false);
        handleFirestoreError(error, OperationType.LIST, "book_ratings");
      }
    );

    return () => unsubscribe();
  }, [book?.id]);

  // Ensure the current user's rating is loaded even if >50 ratings exist
  useEffect(() => {
    if (!book || !user) {
      setOwnRatingDoc(null);
      setSelectedRating(0);
      setComment("");
      return;
    }

    const ratingId = `${book.id}_${user.uid}`;
    const fromList = ratings.find((r) => r.id === ratingId || r.userId === user.uid);
    if (fromList) {
      setOwnRatingDoc(fromList);
      setSelectedRating(fromList.rating);
      setComment(fromList.comment || "");
      return;
    }

    let cancelled = false;
    getDoc(doc(db, "book_ratings", ratingId))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() } as BookRating;
          setOwnRatingDoc(data);
          setSelectedRating(data.rating);
          setComment(data.comment || "");
        } else {
          setOwnRatingDoc(null);
          setSelectedRating(0);
          setComment("");
        }
      })
      .catch(() => {
        // Ignore non-critical prefill read error
      });

    return () => {
      cancelled = true;
    };
  }, [book?.id, user?.uid, ratings]);

  const stats = useMemo(() => {
    const count = ratings.length;
    if (count === 0) {
      return {
        average: 0,
        count: 0,
        breakdown: [5, 4, 3, 2, 1].map((stars) => ({ stars, count: 0, percent: 0 })),
      };
    }

    const sum = ratings.reduce((acc, item) => acc + item.rating, 0);
    const average = sum / count;
    const breakdown = [5, 4, 3, 2, 1].map((stars) => {
      const bucketCount = ratings.filter((r) => Math.round(r.rating) === stars).length;
      return {
        stars,
        count: bucketCount,
        percent: Math.round((bucketCount / count) * 100),
      };
    });

    return { average, count, breakdown };
  }, [ratings]);

  if (!book) return null;

  const convertedPrice = book.price * CURRENCY_CONFIG[currency].rate;
  const convertedOriginalPrice = book.originalPrice
    ? book.originalPrice * CURRENCY_CONFIG[currency].rate
    : null;
  const symbol = CURRENCY_CONFIG[currency].symbol;
  const isSaleActive = book.originalPrice
    ? book.saleEndDate
      ? new Date() < new Date(book.saleEndDate)
      : true
    : false;

  const categoryLabel = translateCategory(book.category, language);

  const handleSaveRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isOwned) return;

    const intRating = Math.round(selectedRating);
    if (intRating < 1 || intRating > 5) {
      showToast(bd.selectStarPrompt, "error");
      return;
    }

    const trimmedComment = comment.trim().slice(0, 500);
    const safeUserName = (
      user.displayName ||
      user.email?.split("@")[0] ||
      (language === "ar" ? "قارئ موثق" : "Verified Reader")
    )
      .trim()
      .slice(0, 100);

    const ratingId = `${book.id}_${user.uid}`;
    const ratingRef = doc(db, "book_ratings", ratingId);
    const isUpdating = Boolean(ownRatingDoc);

    setSubmitting(true);
    try {
      if (isUpdating) {
        await updateDoc(ratingRef, {
          rating: intRating,
          comment: trimmedComment,
          updatedAt: serverTimestamp(),
        });
        showToast(bd.ratingUpdated, "success");
      } else {
        const payload: Record<string, unknown> = {
          bookId: book.id,
          userId: user.uid,
          userName: safeUserName,
          rating: intRating,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (trimmedComment.length > 0) {
          payload.comment = trimmedComment;
        }
        await setDoc(ratingRef, payload);
        showToast(bd.ratingSaved, "success");
      }
    } catch (error) {
      showToast(bd.ratingError, "error");
      handleFirestoreError(
        error,
        isUpdating ? OperationType.UPDATE : OperationType.CREATE,
        `book_ratings/${ratingId}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRating = async (targetRatingId: string) => {
    setDeleting(true);
    try {
      await deleteDoc(doc(db, "book_ratings", targetRatingId));
      if (ownRatingDoc?.id === targetRatingId) {
        setOwnRatingDoc(null);
        setSelectedRating(0);
        setComment("");
        setConfirmDeleteSelf(false);
      }
      setConfirmDeleteId(null);
      showToast(bd.ratingDeleted, "info");
    } catch (error) {
      showToast(bd.ratingError, "error");
      handleFirestoreError(error, OperationType.DELETE, `book_ratings/${targetRatingId}`);
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp?.toDate) return "";
    return timestamp.toDate().toLocaleDateString(language === "ar" ? "ar-SA" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-xl overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-details-title"
      >
        {/* Top Bar */}
        <div className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur-xl border-b border-white/10">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-white/70 hover:text-emerald-400 transition-colors min-h-[40px] px-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isRtl ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
              <span>{bd.backToStore}</span>
            </button>

            <p className="text-xs font-bold text-white/40 truncate max-w-[200px] sm:max-w-md">
              {book.title}
            </p>

            <button
              type="button"
              onClick={onClose}
              aria-label={language === "ar" ? "إغلاق" : "Close"}
              className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-white/70 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
          {/* Contiguous Two-Column Product Detail Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Media Column */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="relative aspect-[3/4] w-full rounded-[2rem] overflow-hidden border border-white/10 bg-slate-900">
                {!coverFailed && book.coverImage ? (
                  <img
                    src={book.coverImage}
                    alt={book.title}
                    referrerPolicy="no-referrer"
                    onError={() => setCoverFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950/60 flex flex-col items-center justify-center p-8 text-center gap-4">
                    <BookOpen size={48} className="text-emerald-400/70" />
                    <span className="text-lg font-black text-white/80">{book.title}</span>
                  </div>
                )}
              </div>

              {/* Unboxed Metadata */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/50 px-1">
                <span>{categoryLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{book.author}</span>
                <span aria-hidden="true">·</span>
                <span>{bd.verifiedEdition}</span>
              </div>
            </div>

            {/* Contiguous Purchase Module */}
            <div className="lg:col-span-7 flex flex-col justify-between bg-white/5 border border-white/10 rounded-[2rem] p-6 sm:p-10 space-y-6">
              <div className="space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-emerald-400">{book.author}</p>
                  <h1
                    id="book-details-title"
                    className="text-2xl sm:text-4xl font-black text-white leading-tight text-balance"
                  >
                    {book.title}
                  </h1>
                </div>

                {/* Live Rating Summary Link */}
                <a
                  href="#book-ratings-panel"
                  className="inline-flex items-center gap-2.5 text-sm text-white/70 hover:text-white transition-colors group w-fit"
                >
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((starIndex) => (
                      <Star
                        key={starIndex}
                        size={16}
                        className={
                          stats.count > 0 && starIndex <= Math.round(stats.average)
                            ? "fill-amber-400 text-amber-400"
                            : "text-white/20"
                        }
                      />
                    ))}
                  </div>
                  {stats.count > 0 ? (
                    <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-white">
                      {stats.average.toFixed(1)}{" "}
                      <span className="text-white/40 font-sans font-normal">
                        ({stats.count} {bd.ratingsUnit})
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs text-white/40 group-hover:text-white/60">
                      {t.bookCard.noRatings}
                    </span>
                  )}
                </a>

                <div className="border-t border-white/10 pt-5 flex flex-wrap items-baseline gap-4">
                  <span className="text-3xl sm:text-4xl font-black font-mono tabular-nums text-emerald-400">
                    {convertedPrice % 1 === 0
                      ? convertedPrice.toFixed(0)
                      : convertedPrice.toFixed(2)}{" "}
                    {symbol}
                  </span>
                  {convertedOriginalPrice && isSaleActive && (
                    <span className="text-base font-mono tabular-nums text-white/35 line-through">
                      {convertedOriginalPrice.toFixed(2)} {symbol}
                    </span>
                  )}
                </div>

                <p className="text-sm sm:text-base text-white/70 leading-relaxed">
                  {book.description}
                </p>

                <div className="flex flex-wrap items-center gap-3 text-xs text-white/50 pt-2">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-emerald-400" />
                    {bd.instantDownload}
                  </span>
                  {isOwned && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                        <CheckCircle size={14} />
                        {bd.ownedBadge}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {isOwned ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMyBooks();
                    }}
                    className="brand-button flex-1 min-h-[48px] rounded-2xl text-sm cursor-pointer"
                  >
                    <CheckCircle size={18} />
                    <span>{bd.openLibrary}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => !isPending && onAddToCart(book)}
                    className="brand-button flex-1 min-h-[48px] rounded-2xl text-sm disabled:opacity-50 disabled:grayscale cursor-pointer"
                  >
                    {isPending ? <Clock size={18} /> : <ShoppingCart size={18} />}
                    <span>
                      {isPending
                        ? language === "ar"
                          ? "طلبك قيد المراجعة"
                          : "Order Pending"
                        : t.bookCard.addToCart}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleWishlist(book.id)}
                  aria-label={language === "ar" ? "إضافة للمفضلة" : "Toggle wishlist"}
                  className={`min-h-[48px] px-5 rounded-2xl border flex items-center justify-center gap-2 text-sm font-bold transition-colors cursor-pointer ${
                    isInWishlist
                      ? "bg-red-500/10 border-red-500/30 text-red-400"
                      : "bg-white/5 border-white/10 text-white/70 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Heart size={18} className={isInWishlist ? "fill-current" : ""} />
                  <span className="sm:hidden">
                    {language === "ar" ? "المفضلة" : "Wishlist"}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* Book Ratings & Reviews Panel */}
          <section
            id="book-ratings-panel"
            className="border-t border-white/10 pt-10 space-y-8"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-black text-white">
                  {bd.ratingsTitle}
                </h2>
                <p className="text-sm text-white/50 mt-1">{bd.ratingsSubtitle}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Rating Summary & Form Column */}
              <div className="lg:col-span-5 space-y-6">
                {/* Summary Box */}
                <div className="bg-white/5 border border-white/10 rounded-[2rem] p-6 space-y-5">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-4xl font-black font-mono tabular-nums text-white">
                        {stats.count > 0 ? stats.average.toFixed(1) : "0.0"}
                      </div>
                      <div className="flex items-center gap-1 mt-2">
                        {[1, 2, 3, 4, 5].map((starIndex) => (
                          <Star
                            key={starIndex}
                            size={16}
                            className={
                              stats.count > 0 && starIndex <= Math.round(stats.average)
                                ? "fill-amber-400 text-amber-400"
                                : "text-white/20"
                            }
                          />
                        ))}
                      </div>
                      <p className="text-xs text-white/40 mt-2">
                        {bd.basedOn}{" "}
                        <span className="font-mono tabular-nums text-white/70">
                          {stats.count}
                        </span>{" "}
                        {bd.ratingsUnit}
                      </p>
                    </div>
                  </div>

                  {/* Breakdown Bars */}
                  <div className="space-y-2 pt-4 border-t border-white/10">
                    {stats.breakdown.map((row) => (
                      <div key={row.stars} className="flex items-center gap-3 text-xs">
                        <span className="w-8 font-mono tabular-nums text-white/60 flex items-center gap-1">
                          {row.stars}
                          <Star size={11} className="fill-amber-400 text-amber-400" />
                        </span>
                        <div className="flex-1 h-2 bg-white/5 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-full transition-all duration-300"
                            style={{ width: `${row.percent}%` }}
                          />
                        </div>
                        <span className="w-8 text-end font-mono tabular-nums text-white/40">
                          {row.count}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Rating Submission / Eligibility Gate */}
                <div className="bg-white/5 border border-white/10 rounded-[2rem] p-6">
                  {!user ? (
                    <div className="space-y-4">
                      <h3 className="text-base font-black text-white">
                        {bd.signInToRateTitle}
                      </h3>
                      <p className="text-xs sm:text-sm text-white/50 leading-relaxed">
                        {bd.signInToRateDesc}
                      </p>
                      <button
                        type="button"
                        onClick={onRequestLogin}
                        className="brand-button w-full min-h-[44px] rounded-xl text-xs sm:text-sm cursor-pointer"
                      >
                        <LogIn size={16} />
                        <span>{bd.signInBtn}</span>
                      </button>
                    </div>
                  ) : !isOwned ? (
                    <div className="space-y-2">
                      <h3 className="text-base font-black text-white">
                        {bd.purchaseRequiredTitle}
                      </h3>
                      <p className="text-xs sm:text-sm text-white/50 leading-relaxed">
                        {bd.purchaseRequiredDesc}
                      </p>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveRating} className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-black text-white">
                          {ownRatingDoc ? bd.editYourRating : bd.yourRating}
                        </h3>
                        {ownRatingDoc && (
                          <button
                            type="button"
                            disabled={deleting}
                            onClick={() => {
                              if (confirmDeleteSelf) {
                                handleDeleteRating(ownRatingDoc.id);
                              } else {
                                setConfirmDeleteSelf(true);
                                setTimeout(() => setConfirmDeleteSelf(false), 3000);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                              confirmDeleteSelf
                                ? "bg-red-500 text-white"
                                : "bg-white/5 text-white/50 hover:text-red-400 hover:bg-red-500/10"
                            }`}
                          >
                            <Trash2 size={13} />
                            <span>
                              {confirmDeleteSelf ? bd.confirmDelete : bd.deleteRating}
                            </span>
                          </button>
                        )}
                      </div>

                      <div>
                        <p className="text-xs text-white/50 mb-2">{bd.selectStars}</p>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((starValue) => {
                            const active =
                              (hoverRating || selectedRating) >= starValue;
                            return (
                              <button
                                key={starValue}
                                type="button"
                                onMouseEnter={() => setHoverRating(starValue)}
                                onMouseLeave={() => setHoverRating(0)}
                                onClick={() => setSelectedRating(starValue)}
                                aria-label={`${starValue} / 5`}
                                className="w-11 h-11 rounded-xl bg-slate-950/60 border border-white/10 flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer"
                              >
                                <Star
                                  size={22}
                                  className={
                                    active
                                      ? "fill-amber-400 text-amber-400"
                                      : "text-white/25"
                                  }
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label
                            htmlFor="book-rating-comment"
                            className="text-xs text-white/50"
                          >
                            {bd.commentLabel}
                          </label>
                          <span className="text-[11px] font-mono tabular-nums text-white/30">
                            {comment.length}/500
                          </span>
                        </div>
                        <textarea
                          id="book-rating-comment"
                          rows={3}
                          maxLength={500}
                          value={comment}
                          onChange={(e) => setComment(e.target.value)}
                          placeholder={bd.commentPlaceholder}
                          className="w-full bg-slate-950/70 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-white/25 focus:border-emerald-500/50 outline-none resize-none"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || selectedRating < 1}
                        className="brand-button w-full min-h-[44px] rounded-xl text-sm disabled:opacity-50 cursor-pointer"
                      >
                        {submitting
                          ? bd.saving
                          : ownRatingDoc
                          ? bd.updateRating
                          : bd.submitRating}
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {/* Ratings List Column */}
              <div className="lg:col-span-7 space-y-4">
                {loadingRatings ? (
                  <div className="space-y-4">
                    {[1, 2].map((skeleton) => (
                      <div
                        key={skeleton}
                        className="bg-white/5 border border-white/10 rounded-[1.5rem] p-6 animate-pulse space-y-3"
                      >
                        <div className="h-4 w-32 bg-white/10 rounded" />
                        <div className="h-3 w-24 bg-white/10 rounded" />
                        <div className="h-12 w-full bg-white/5 rounded" />
                      </div>
                    ))}
                  </div>
                ) : ratings.length === 0 ? (
                  <div className="bg-white/5 border border-white/10 rounded-[2rem] p-10 text-center space-y-2">
                    <Star size={32} className="mx-auto text-white/20" />
                    <h3 className="text-base font-bold text-white/80">
                      {bd.noRatingsYet}
                    </h3>
                    <p className="text-xs sm:text-sm text-white/40">
                      {bd.beFirstBuyer}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {ratings.map((item) => {
                      const canDelete =
                        (user && item.userId === user.uid) || isAdmin;
                      const formattedDate = formatDate(item.updatedAt || item.createdAt);
                      return (
                        <div
                          key={item.id}
                          className="bg-white/5 border border-white/10 rounded-[1.5rem] p-5 sm:p-6 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-black text-white">
                                  {item.userName}
                                </span>
                                <span className="text-xs text-white/40">·</span>
                                <span className="text-xs text-emerald-400 font-semibold">
                                  {bd.verifiedBuyer}
                                </span>
                                {formattedDate && (
                                  <>
                                    <span className="text-xs text-white/40">·</span>
                                    <span className="text-xs text-white/40 font-mono tabular-nums">
                                      {formattedDate}
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((starIndex) => (
                                  <Star
                                    key={starIndex}
                                    size={14}
                                    className={
                                      starIndex <= item.rating
                                        ? "fill-amber-400 text-amber-400"
                                        : "text-white/20"
                                    }
                                  />
                                ))}
                              </div>
                            </div>

                            {canDelete && (
                              <button
                                type="button"
                                disabled={deleting}
                                onClick={() => {
                                  if (confirmDeleteId === item.id) {
                                    handleDeleteRating(item.id);
                                  } else {
                                    setConfirmDeleteId(item.id);
                                    setTimeout(() => setConfirmDeleteId(null), 3000);
                                  }
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                                  confirmDeleteId === item.id
                                    ? "bg-red-500 text-white"
                                    : "bg-white/5 text-white/40 hover:text-red-400 hover:bg-red-500/10"
                                }`}
                              >
                                <Trash2 size={13} />
                                {confirmDeleteId === item.id && (
                                  <span>{bd.confirmDelete}</span>
                                )}
                              </button>
                            )}
                          </div>

                          {item.comment && (
                            <p className="text-sm text-white/75 leading-relaxed">
                              {item.comment}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
