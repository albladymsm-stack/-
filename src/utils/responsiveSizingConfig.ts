/**
 * إعدادات المقاسات المتجاوبة للموقع ولوحة الإدارة:
 * - مقاس الجوال (شاشات أقل من 768px): مدمج ومرتب بدون تضخيم
 * - مقاس اللابتوب (شاشات 768px فأعلى): متوازن ومريح للعين بدون مبالغة
 */
export const RESPONSIVE_SIZES = {
  // 1) شريط الهيدر وأزرار لوحة التحكم والتنقل
  header: {
    mobile: "py-2 px-3 text-xs gap-1.5",
    desktop: "md:py-3 md:px-6 md:text-sm md:gap-3",
    adminBtnMobile: "px-2.5 py-1.5 text-[11px] rounded-lg",
    adminBtnDesktop: "md:px-3.5 md:py-2 md:text-xs md:rounded-xl",
  },

  // 2) قسم الترحيب الرئيسي ("استثمر في مستقبلك التقني")
  hero: {
    mobile: "py-6 px-4 text-center",
    desktop: "md:py-10 md:px-8",
    titleMobile: "text-2xl leading-snug",
    titleDesktop: "md:text-4xl md:leading-tight",
    descMobile: "text-xs leading-relaxed max-w-sm mx-auto",
    descDesktop: "md:text-sm md:max-w-xl",
    ctaMobile: "py-2.5 px-5 text-xs rounded-xl",
    ctaDesktop: "md:py-3 md:px-7 md:text-sm",
  },

  // 3) بطاقات الكتب (العادية والكتب الفاخرة)
  bookCard: {
    mobile: "w-36 rounded-xl p-2.5",
    desktop: "md:w-52 md:rounded-2xl md:p-3.5",
    imageMobile: "h-28 rounded-lg",
    imageDesktop: "md:h-40 md:rounded-xl",
    titleMobile: "text-xs font-bold line-clamp-1",
    titleDesktop: "md:text-sm",
    priceMobile: "text-xs font-extrabold",
    priceDesktop: "md:text-sm",
    btnMobile: "py-1.5 px-2 text-[11px] rounded-lg",
    btnDesktop: "md:py-2 md:px-3 md:text-xs",
  },

  // 4) بطاقات لوحة الإدارة وقسم المستخدمين
  adminPanel: {
    containerMobile: "p-3 rounded-2xl text-xs",
    containerDesktop: "md:p-5 md:rounded-3xl md:text-sm",
    cardMobile: "p-3 rounded-xl gap-2",
    cardDesktop: "md:p-4 md:rounded-2xl md:gap-3",
    badgeMobile: "px-2 py-0.5 text-[10px] rounded-md",
    badgeDesktop: "md:px-2.5 md:py-1 md:text-xs md:rounded-lg",
    actionBtnMobile: "px-2.5 py-1.5 text-[11px] rounded-lg",
    actionBtnDesktop: "md:px-3 md:py-1.5 md:text-xs",
  },

  // 5) الأزرار العائمة في الأسفل (تكون صغيرة ومرتبة ولا تغطي المحتوى)
  floatingButtons: {
    mobile: "w-11 h-11 text-base bottom-4",
    desktop: "md:w-12 md:h-12 md:text-lg md:bottom-5",
  },
};

/**
 * دالة مساعدة لدمج كلاسي الجوال والابتوب لأي عنصر
 */
export function sizeClass(mobileClasses = "", desktopClasses = ""): string {
  return `${mobileClasses} ${desktopClasses}`.trim();
}
