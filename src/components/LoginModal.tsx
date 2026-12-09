import { motion, AnimatePresence } from "motion/react";
import { X, LogIn } from "lucide-react";
import React, { useState } from "react";
import { useFirebase } from "../context/FirebaseContext";
import { Language } from "../types";
import { translations } from "../translations";

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  showToast: (message: string, type: "success" | "error" | "info") => void;
}

export default function LoginModal({ isOpen, onClose, language, showToast }: LoginModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  
  const { 
    user,
    login
  } = useFirebase();

  const t = translations[language];

  const handleClose = () => {
    setIsLoading(false);
    onClose();
  };

  const handleGoogleLogin = async () => {
    setIsLoading(true);
    try {
      await login();
      handleClose();
    } catch (error: any) {
      console.error("Login component error:", error);
      const errorMessage = language === 'ar' 
        ? `فشل تسجيل الدخول: ${error.code || error.message}` 
        : `Login failed: ${error.code || error.message}`;
      showToast(errorMessage, "error");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-slate-900 border border-white/10 rounded-[2rem] sm:rounded-[3rem] shadow-2xl w-full max-w-md overflow-hidden relative max-h-[90vh] flex flex-col"
          dir={language === 'ar' ? 'rtl' : 'ltr'}
        >
          <div className={`absolute top-0 ${language === 'ar' ? 'right-0' : 'left-0'} w-32 h-32 bg-emerald-500/10 blur-[60px] pointer-events-none`}></div>

          <button onClick={handleClose} className="absolute top-4 right-4 sm:top-6 sm:right-6 z-20 w-10 h-10 flex items-center justify-center bg-white/5 border border-white/10 rounded-full text-white/40 hover:text-white transition-colors">
            <X size={20} />
          </button>

          <div className="p-6 sm:p-10 overflow-y-auto no-scrollbar relative z-10">
            <div className="flex flex-col items-center text-center space-y-6">
              <div className="w-16 h-16 sm:w-20 sm:h-20 bg-emerald-500/10 rounded-[1.5rem] sm:rounded-[2rem] flex items-center justify-center text-emerald-400 border border-emerald-500/20 transform rotate-3">
                <LogIn size={32} sm:size={40} />
              </div>
              <div className="space-y-2">
                <h3 className="text-xl sm:text-2xl font-black text-white">{language === 'ar' ? 'مرحباً بك مجدداً' : 'Welcome Back'}</h3>
                <p className="text-white/40 text-[10px] sm:text-sm leading-relaxed px-4">
                  {language === 'ar' ? 'سجل دخولك عبر جوجل للوصول لمكتبتك.' : 'Login with Google to access your library.'}
                </p>
              </div>

              <div className="w-full grid grid-cols-1 gap-3 pt-4">
                <button 
                  onClick={handleGoogleLogin} disabled={isLoading}
                  className="w-full h-12 sm:h-14 bg-white/5 border border-white/10 rounded-2xl flex items-center px-6 gap-4 hover:bg-white/10 transition-all group"
                >
                  <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5 grayscale group-hover:grayscale-0 transition-all" />
                  <span className="text-white font-bold text-xs sm:text-sm">{language === 'ar' ? 'تسجيل عبر جوجل' : 'Login with Google'}</span>
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
