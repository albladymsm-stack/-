import React from 'react';
import { motion } from 'motion/react';
import { RefreshCw, XCircle, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { Language } from '../types';
import { translations } from '../translations';

interface PolicySectionProps {
  language: Language;
}

const PolicySection: React.FC<PolicySectionProps> = ({ language }) => {
  const t = translations[language].policy;

  return (
    <section className="py-24 relative overflow-hidden" id="policy">
      <div className="max-w-7xl mx-auto px-4 relative z-10">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <h2 className="text-4xl sm:text-6xl font-black text-white mb-6 tracking-tight">
            {t.title}
          </h2>
          <div className="w-24 h-1 bg-emerald-500 mx-auto rounded-full"></div>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
          {/* Exchange Policy */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="bg-white/5 border border-white/10 backdrop-blur-xl p-8 sm:p-12 rounded-[3rem] group hover:border-emerald-500/30 transition-colors"
          >
            <div className="w-16 h-16 bg-emerald-500/10 rounded-2xl flex items-center justify-center text-emerald-400 mb-8 group-hover:scale-110 transition-transform">
              <RefreshCw size={32} />
            </div>
            <h3 className="text-2xl font-black text-white mb-4">{t.exchange.title}</h3>
            <p className="text-white/60 leading-relaxed text-lg">
              {t.exchange.content}
            </p>
          </motion.div>

          {/* Refund Policy */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="bg-white/5 border border-white/10 backdrop-blur-xl p-8 sm:p-12 rounded-[3rem] group hover:border-red-500/30 transition-colors"
          >
            <div className="w-16 h-16 bg-red-500/10 rounded-2xl flex items-center justify-center text-red-400 mb-8 group-hover:scale-110 transition-transform">
              <XCircle size={32} />
            </div>
            <h3 className="text-2xl font-black text-white mb-4">{t.refund.title}</h3>
            <p className="text-white/60 leading-relaxed text-lg">
              {t.refund.content}
            </p>
          </motion.div>
        </div>

        {/* Rules & Terms */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="bg-gradient-to-br from-indigo-500/10 to-emerald-500/10 border border-white/10 backdrop-blur-3xl p-8 sm:p-12 rounded-[3rem]"
        >
          <div className="flex items-center gap-4 mb-8">
            <ShieldAlert className="text-amber-500" size={32} />
            <h3 className="text-3xl font-black text-white">{t.terms.title}</h3>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="flex items-start gap-4 bg-white/5 p-6 rounded-2xl">
              <div className="w-8 h-8 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-black shrink-0">1</div>
              <p className="text-white/80 font-bold">{t.terms.item1}</p>
            </div>
            <div className="flex items-start gap-4 bg-white/5 p-6 rounded-2xl">
              <div className="w-8 h-8 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-black shrink-0">2</div>
              <p className="text-white/80 font-bold">{t.terms.item2}</p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default PolicySection;
