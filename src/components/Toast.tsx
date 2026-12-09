import { motion, AnimatePresence } from "motion/react";
import { CheckCircle, AlertCircle, Info, X } from "lucide-react";
import React, { useEffect } from "react";

export type ToastType = "success" | "error" | "info";

interface ToastProps {
  message: string;
  type: ToastType;
  isVisible: boolean;
  onClose: () => void;
}

export default function Toast({ message, type, isVisible, onClose }: ToastProps) {
  useEffect(() => {
    if (isVisible) {
      const timer = setTimeout(onClose, 5000);
      return () => clearTimeout(timer);
    }
  }, [isVisible, onClose]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
           initial={{ opacity: 0, y: 50, scale: 0.9 }}
           animate={{ opacity: 1, y: 0, scale: 1 }}
           exit={{ opacity: 0, y: 20, scale: 0.9 }}
           className="fixed bottom-10 left-1/2 -translate-x-1/2 z-[100] min-w-[300px]"
        >
          <div className={`
            p-1 rounded-3xl backdrop-blur-xl shadow-2xl border flex items-center gap-4
            ${type === 'success' ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' : 
              type === 'error' ? 'bg-red-500/10 border-red-500/20 text-red-500' : 
              'bg-blue-500/10 border-blue-500/20 text-blue-400'}
          `}>
             <div className={`
               w-12 h-12 rounded-2xl flex items-center justify-center shrink-0
               ${type === 'success' ? 'bg-emerald-500 text-slate-950' : 
                 type === 'error' ? 'bg-red-500 text-slate-950' : 
                 'bg-blue-500 text-slate-950'}
             `}>
                {type === 'success' && <CheckCircle size={20} />}
                {type === 'error' && <AlertCircle size={20} />}
                {type === 'info' && <Info size={20} />}
             </div>
             <div className="flex-1 pr-4">
                <p className="text-sm font-black tracking-tight">{message}</p>
             </div>
             <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors opacity-50 hover:opacity-100">
               <X size={16} />
             </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
