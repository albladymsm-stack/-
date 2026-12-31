import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Star, MessageSquare, Send, CheckCircle, AlertCircle, X } from 'lucide-react';
import { collection, addDoc, query, where, orderBy, onSnapshot, serverTimestamp, doc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useFirebase } from '../context/FirebaseContext';
import { Language, Review } from '../types';
import { translations } from '../translations';
import { CompactReviewsSlider } from './CompactSliders';

interface CustomerReviewsProps {
  language: Language;
  autoOpenForm?: boolean;
  onFormClose?: () => void;
}

const CustomerReviews: React.FC<CustomerReviewsProps> = ({ language, autoOpenForm, onFormClose }) => {
  const { user } = useFirebase();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(autoOpenForm || false);

  useEffect(() => {
    if (autoOpenForm) {
      setShowForm(true);
      document.getElementById('customer-reviews')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [autoOpenForm]);

  const closeForm = () => {
    setShowForm(false);
    if (onFormClose) onFormClose();
  };
  const [name, setName] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string, type: 'success' | 'error' } | null>(null);

  const t = translations[language].reviews;

  useEffect(() => {
    const q = query(
      collection(db, 'reviews'),
      where('status', '==', 'approved'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedReviews = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Review[];
      setReviews(fetchedReviews);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'reviews');
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setMessage({
        text: language === 'ar' ? 'يجب تسجيل الدخول أولاً لإضافة تقييم.' : 'Please sign in first to submit a review.',
        type: 'error',
      });
      return;
    }
    if (!name || !comment) return;

    setSubmitting(true);
    setMessage(null);

    try {
      await addDoc(collection(db, 'reviews'), {
        userId: user.uid,
        userName: name,
        rating,
        comment,
        status: 'pending',
        createdAt: serverTimestamp()
      });
      setMessage({ text: t.form.success, type: 'success' });
      setName('');
      setComment('');
      setRating(5);
      setTimeout(() => {
        closeForm();
      }, 3000);
    } catch (error) {
      setMessage({ text: t.form.error, type: 'error' });
      handleFirestoreError(error, OperationType.CREATE, 'reviews');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setDeletingId(reviewId);
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
      setConfirmDeleteId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'reviews');
    } finally {
      setDeletingId(null);
    }
  };

  const stats = {
    average: reviews.length > 0 ? (reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length).toFixed(1) : "5.0",
    total: reviews.length
  };

  return (
    <section className="py-24 relative overflow-hidden" id="customer-reviews">
      <div className="absolute top-0 left-0 w-full h-full bg-grid-white/[0.02] pointer-events-none"></div>
      
      <div className="max-w-7xl mx-auto px-4 relative z-10">
        <div className="text-center mb-16">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="inline-flex items-center gap-2 bg-emerald-500/10 text-emerald-400 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest mb-6"
          >
            <Star size={14} className="fill-current" />
            {t.subtitle}
          </motion.div>
          
          <motion.h2 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-4xl sm:text-6xl font-black text-white mb-6 tracking-tight"
          >
            {t.title}
          </motion.h2>
          
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 }}
            className="flex items-center justify-center gap-8 bg-white/5 border border-white/10 backdrop-blur-xl p-8 rounded-[3rem] w-full max-w-2xl mx-auto"
          >
            <div className="text-center">
              <div className="text-4xl font-black text-white mb-1">{stats.average}</div>
              <div className="flex gap-1 mb-2 justify-center">
                {[...Array(5)].map((_, i) => (
                  <Star key={i} size={14} className={i < Math.round(Number(stats.average)) ? "fill-amber-500 text-amber-500" : "text-white/20"} />
                ))}
              </div>
              <div className="text-[10px] font-black text-white/30 uppercase tracking-widest">{t.stats.average}</div>
            </div>
            
            <div className="w-px h-12 bg-white/10"></div>
            
            <div className="text-center">
              <div className="text-4xl font-black text-white mb-1">{stats.total}</div>
              <div className="flex items-center gap-1 mb-2 justify-center text-emerald-400">
                <CheckCircle size={14} />
                <span className="text-[10px] font-black uppercase tracking-widest">Verified</span>
              </div>
              <div className="text-[10px] font-black text-white/30 uppercase tracking-widest">{t.stats.total}</div>
            </div>
          </motion.div>
        </div>

        {/* Compact Reviews Slider */}
        <div className="mb-12">
          {reviews.length > 0 ? (
            <CompactReviewsSlider
              reviews={reviews}
              language={language}
              currentUserId={user?.uid}
              deletingId={deletingId}
              confirmDeleteId={confirmDeleteId}
              onRequestDelete={(reviewId) => {
                if (confirmDeleteId === reviewId) {
                  handleDeleteReview(reviewId);
                } else {
                  setConfirmDeleteId(reviewId);
                  setTimeout(() => setConfirmDeleteId(null), 3000);
                }
              }}
            />
          ) : !loading ? (
            <div className="text-center py-12 text-white/40 italic">
              {t.noReviews}
            </div>
          ) : null}
        </div>

        {/* Write Review Button / Form Modal Toggle */}
        <div className="flex justify-center">
          {!showForm ? (
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => setShowForm(true)}
              className="bg-white text-slate-950 px-8 py-4 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center gap-2 hover:bg-emerald-400 transition-colors shadow-2xl shadow-white/5"
            >
              <MessageSquare size={18} />
              {t.addReview}
            </motion.button>
          ) : (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="w-full max-w-2xl bg-white/10 border border-white/20 backdrop-blur-2xl p-8 sm:p-12 rounded-[3.5rem] relative"
            >
              <button 
                onClick={closeForm}
                className="absolute top-6 right-6 p-2 text-white/40 hover:text-white transition-colors"
              >
                <X size={24} />
              </button>

              <h3 className="text-3xl font-black text-white mb-8">{t.form.title}</h3>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest block mb-2">{t.form.name}</label>
                    <input 
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your Name"
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-white/30 uppercase tracking-widest block mb-2">{t.form.rating}</label>
                    <div className="flex gap-2 bg-white/5 p-4 rounded-2xl border border-white/10">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className="transition-transform active:scale-90"
                        >
                          <Star 
                            size={24} 
                            className={star <= rating ? "fill-amber-500 text-amber-500" : "text-white/10"} 
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black text-white/30 uppercase tracking-widest block mb-2">{t.form.comment}</label>
                  <textarea 
                    required
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t.form.placeholder}
                    rows={4}
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 text-white outline-none focus:ring-2 focus:ring-emerald-500 transition-all font-bold resize-none"
                  />
                </div>

                {message && (
                  <motion.div 
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    className={`p-4 rounded-2xl flex items-center gap-3 ${message.type === 'success' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'}`}
                  >
                    {message.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
                    <span className="text-sm font-bold">{message.text}</span>
                  </motion.div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-emerald-500 text-slate-950 py-4 rounded-2xl font-black text-sm uppercase tracking-widest flex items-center justify-center gap-2 hover:bg-white transition-all shadow-xl shadow-emerald-500/20 disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <div className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin"></div>
                      {t.form.processing}
                    </>
                  ) : (
                    <>
                      <Send size={18} />
                      {t.form.submit}
                    </>
                  )}
                </button>
              </form>
            </motion.div>
          )}
        </div>
      </div>
    </section>
  );
};

export default CustomerReviews;
