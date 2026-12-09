import { Language } from "../types";

/**
 * قاموس تحويل الفئات/التصنيفات من الإنجليزية إلى العربية
 */
export const CATEGORY_AR_MAP: Record<string, string> = {
  programming: "البرمجة",
  design: "التصميم",
  networks: "الشبكات",
  security: "الأمن السيبراني",
  cybersecurity: "الأمن السيبراني",
  databases: "قواعد البيانات",
  ai: "الذكاء الاصطناعي",
  web: "تطوير الويب",
  mobile: "تطوير التطبيقات",
  marketing: "التسويق",
  books: "الكتب",
  offers: "العروض الخاصة",
  general: "عام",
};

const CATEGORY_EN_MAP: Record<string, string> = {
  programming: "Programming",
  design: "Design",
  networks: "Networks",
  security: "Cybersecurity",
  cybersecurity: "Cybersecurity",
  databases: "Databases",
  ai: "AI",
  web: "Web Development",
  mobile: "Mobile Development",
  marketing: "Marketing",
  books: "Books",
  offers: "Special Offers",
  general: "General",
};

const AR_TO_CANONICAL_KEY: Record<string, string> = {
  "البرمجة": "programming",
  "التصميم": "design",
  "الشبكات": "networks",
  "الأمن السيبراني": "cybersecurity",
  "قواعد البيانات": "databases",
  "الذكاء الاصطناعي": "ai",
  "تطوير الويب": "web",
  "تطوير التطبيقات": "mobile",
  "التسويق": "marketing",
  "الكتب": "books",
  "العروض الخاصة": "offers",
  "عام": "general",
};

/**
 * تُرجع المفتاح الموحّد للفئة (سواء كانت عربية أو إنجليزية) لاستخدامه في الفلترة والمطابقة
 */
export function normalizeCategoryKey(category?: string | null): string {
  if (!category || typeof category !== "string") return "general";
  const trimmed = category.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "security" || lower === "cybersecurity") return "cybersecurity";
  if (CATEGORY_EN_MAP[lower]) return lower;
  if (AR_TO_CANONICAL_KEY[trimmed]) return AR_TO_CANONICAL_KEY[trimmed];
  return lower;
}

/**
 * تحوّل اسم الفئة من الإنجليزية إلى العربية (أو تعيده كما هو إذا كان عربياً بالفعل)
 */
export function translateCategoryToArabic(category?: string | null): string {
  if (!category || typeof category !== "string") return "عام";
  const trimmed = category.trim();
  if (!trimmed) return "عام";
  const key = trimmed.toLowerCase();
  return CATEGORY_AR_MAP[key] || trimmed;
}

/**
 * تُرجع اسم الفئة المترجم حسب لغة الواجهة الحالية
 */
export function translateCategory(
  category?: string | null,
  language: Language = "ar"
): string {
  if (language === "ar") {
    return translateCategoryToArabic(category);
  }
  const canonical = normalizeCategoryKey(category);
  return CATEGORY_EN_MAP[canonical] || (category ? category.trim() : "General");
}

/**
 * تنظيف بيانات المنتج: إزالة السعر الأصلي وتاريخ انتهاء العرض، وتعريب الفئة
 */
export function cleanProductData<T extends Record<string, any>>(product: T): T {
  if (!product || typeof product !== "object") return product;

  const {
    originalPrice: _originalPrice,
    compareAtPrice: _compareAtPrice,
    oldPrice: _oldPrice,
    discountEndDate: _discountEndDate,
    offerEndDate: _offerEndDate,
    saleEndDate: _saleEndDate,
    expiryDate: _expiryDate,
    offerExpiryDate: _offerExpiryDate,
    ...rest
  } = product;

  const rawCategory =
    rest.category ?? rest.categoryName ?? rest.type ?? "general";

  return {
    ...rest,
    price: Number(rest.price ?? rest.currentPrice ?? 0),
    category: translateCategoryToArabic(rawCategory),
  } as unknown as T;
}

/**
 * تنظيف قائمة المنتجات بالكامل وحفظها
 */
export function cleanAllProducts<T extends Record<string, any>>(
  products: T[] = [],
  setProducts?: (cleaned: T[]) => void
): T[] {
  const cleaned = products.map(cleanProductData);

  if (typeof setProducts === "function") {
    setProducts(cleaned);
  }

  try {
    localStorage.setItem("products", JSON.stringify(cleaned));
  } catch (err) {
    console.error("تعذر حفظ المنتجات بعد التنظيف:", err);
  }

  return cleaned;
}
