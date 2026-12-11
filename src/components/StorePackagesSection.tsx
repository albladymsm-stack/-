import React from "react";
import { BookPackage, Currency, Language } from "../types";
import { CURRENCY_CONFIG } from "../constants";

interface StorePackagesSectionProps {
  packages: BookPackage[];
  currency?: Currency;
  language?: Language;
  onOrderPackage: (pkg: BookPackage) => void;
}

export const StorePackagesSection: React.FC<StorePackagesSectionProps> = ({
  packages,
  currency = "SAR",
  language = "ar",
  onOrderPackage,
}) => {
  const validPackages = packages.filter((pkg) => pkg.books.length >= 2);
  if (validPackages.length === 0) return null;

  const rate = CURRENCY_CONFIG[currency]?.rate ?? 1;
  const symbol = CURRENCY_CONFIG[currency]?.symbol ?? "ر.س";

  return (
    <section
      id="packages"
      className="max-w-7xl mx-auto px-4 md:px-8 mt-6 mb-14 space-y-6"
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <div className="flex items-center gap-2.5">
        <span className="text-2xl">📦</span>
        <h2 className="text-2xl md:text-3xl font-black text-white">
          {language === "ar"
            ? "البكجات والعروض المجمّعة"
            : "Book Bundles & Packages"}
        </h2>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {validPackages.map((pkg) => {
          const convertedPrice = (pkg.price * rate).toFixed(2);
          return (
            <div
              key={pkg.id}
              className="bg-[#161e2e] border border-gray-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-emerald-500/50 transition shadow-xl"
            >
              <div>
                {/* صورة البكج المكونة من مجموع صور الكتب */}
                <div className="relative h-56 bg-[#0f172a] p-3 grid grid-cols-2 gap-1.5">
                  {pkg.books.slice(0, 4).map((book, idx) => (
                    <img
                      key={book.id}
                      src={book.coverImage}
                      alt={book.title}
                      className={`w-full h-full object-cover rounded-lg shadow ${
                        pkg.books.length === 3 && idx === 0 ? "col-span-2" : ""
                      }`}
                    />
                  ))}
                  <span className="absolute top-3 left-3 bg-emerald-500 text-slate-950 text-xs font-bold px-3 py-1 rounded-full shadow">
                    {language === "ar"
                      ? `${pkg.books.length} كتب في بكج واحد`
                      : `${pkg.books.length} Books in 1 Bundle`}
                  </span>
                </div>

                <div
                  className={`p-5 space-y-2 ${
                    language === "ar" ? "text-right" : "text-left"
                  }`}
                >
                  <h3 className="text-lg font-bold text-white">{pkg.name}</h3>
                  <ul className="text-xs text-gray-400 space-y-1 list-disc list-inside">
                    {pkg.books.map((b) => (
                      <li key={b.id}>{b.title}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="p-5 pt-0 flex items-center justify-between gap-3">
                <span className="text-lg font-bold text-emerald-400">
                  {currency === "SAR" ? `${pkg.price} SAR` : `${convertedPrice} ${symbol}`}
                </span>
                <button
                  type="button"
                  onClick={() => onOrderPackage(pkg)}
                  className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-sm transition cursor-pointer"
                >
                  {language === "ar" ? "اطلب البكج الآن" : "Order Bundle Now"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
