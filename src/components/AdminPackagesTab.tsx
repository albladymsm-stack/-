import React, { useState } from "react";
import { deleteDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { Trash2, Package, Check } from "lucide-react";
import { Book, BookPackage, Language } from "../types";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { getSafeImageSrc } from "./StorePackagesSection";

interface AdminPackagesTabProps {
  books: Book[];
  packages: BookPackage[];
  setPackages: React.Dispatch<React.SetStateAction<BookPackage[]>>;
  language?: Language;
  showToast: (message: string, type: "success" | "error" | "info") => void;
}

export const AdminPackagesTab: React.FC<AdminPackagesTabProps> = ({
  books,
  packages,
  setPackages,
  language = "ar",
  showToast,
}) => {
  const [packageName, setPackageName] = useState("");
  const [packagePrice, setPackagePrice] = useState("");
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const toggleBookSelection = (id: string) => {
    setSelectedBookIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedBooks = books.filter((b) => selectedBookIds.includes(b.id));

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = packageName.trim();
    const numericPrice = Number(packagePrice);

    if (
      !trimmedName ||
      packagePrice.trim() === "" ||
      Number.isNaN(numericPrice) ||
      numericPrice < 0 ||
      selectedBooks.length < 2
    ) {
      showToast(
        language === "ar"
          ? "يرجى إدخال اسم البكج والسعر واختيار كتابين على الأقل"
          : "Please enter a package name, valid price, and select at least 2 books",
        "error"
      );
      return;
    }

    if (trimmedName.length > 200) {
      showToast(
        language === "ar"
          ? "اسم البكج يجب ألا يتجاوز 200 حرف"
          : "Package name must not exceed 200 characters",
        "error"
      );
      return;
    }

    const packageId = `PKG_${Date.now()}`;
    const newPackage: BookPackage = {
      id: packageId,
      name: trimmedName,
      price: numericPrice,
      bookIds: selectedBooks.map((b) => b.id),
      books: selectedBooks,
    };

    const prevPackages = packages;
    setSaving(true);
    setPackages((prev) => [newPackage, ...prev]);

    try {
      await setDoc(doc(db, "packages", packageId), {
        name: trimmedName,
        price: numericPrice,
        bookIds: newPackage.bookIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setPackageName("");
      setPackagePrice("");
      setSelectedBookIds([]);
      showToast(
        language === "ar"
          ? "تم حفظ وإضافة البكج بنجاح"
          : "Package saved and added successfully",
        "success"
      );
    } catch (error) {
      setPackages(prevPackages);
      handleFirestoreError(error, OperationType.CREATE, `packages/${packageId}`);
      showToast(
        language === "ar" ? "فشل حفظ البكج" : "Failed to save package",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePackage = async (id: string) => {
    const prevPackages = packages;
    setDeletingId(id);
    setPackages((prev) => prev.filter((pkg) => pkg.id !== id));
    setConfirmDeleteId(null);

    try {
      await deleteDoc(doc(db, "packages", id));
      showToast(
        language === "ar" ? "تم حذف البكج بنجاح" : "Package deleted",
        "success"
      );
    } catch (error) {
      setPackages(prevPackages);
      handleFirestoreError(error, OperationType.DELETE, `packages/${id}`);
      showToast(
        language === "ar" ? "فشل حذف البكج" : "Failed to delete package",
        "error"
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6 text-right" dir="rtl">
      {/* نموذج إنشاء بكج جديد */}
      <form
        onSubmit={handleCreatePackage}
        className="bg-[#161e2e] border border-gray-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Package size={18} className="text-emerald-400" />
          <h3 className="text-lg font-bold text-emerald-400">
            {language === "ar" ? "إنشاء بكج جديد" : "Create New Package"}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm text-gray-300 mb-1">
              {language === "ar" ? "اسم البكج *" : "Package Name *"}
            </label>
            <input
              type="text"
              maxLength={200}
              placeholder={
                language === "ar"
                  ? "مثال: بكج احتراف البرمجة الشامل"
                  : "e.g. Complete Programming Bundle"
              }
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              className="w-full bg-[#0f172a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-300 mb-1">
              {language === "ar" ? "سعر البكج (SAR) *" : "Package Price (SAR) *"}
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              placeholder="50"
              value={packagePrice}
              onChange={(e) => setPackagePrice(e.target.value)}
              className="w-full bg-[#0f172a] border border-gray-700 rounded-xl px-4 py-3 text-white text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        {/* اختيار الكتب المدمجة */}
        <div>
          <label className="block text-sm text-gray-300 mb-2">
            {language === "ar"
              ? "اختر الكتب لدمجها في البكج (كتابين أو أكثر):"
              : "Select books to bundle (2 or more):"}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto p-1">
            {books.map((book) => {
              const isSelected = selectedBookIds.includes(book.id);
              return (
                <div
                  key={book.id}
                  onClick={() => toggleBookSelection(book.id)}
                  className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                    isSelected
                      ? "bg-emerald-500/15 border-emerald-500 text-white"
                      : "bg-[#0f172a] border-gray-800 text-gray-300 hover:border-gray-600"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                      isSelected
                        ? "bg-emerald-500 border-emerald-500 text-slate-950"
                        : "border-gray-600 bg-slate-900"
                    }`}
                  >
                    {isSelected && <Check size={12} strokeWidth={3} />}
                  </div>
                  <img
                    src={getSafeImageSrc(book.coverImage)}
                    alt={book.title}
                    className="w-10 h-12 object-cover rounded shrink-0 bg-slate-900"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{book.title}</p>
                    <p className="text-xs text-emerald-400">{book.price} SAR</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* معاينة صورة البكج المجمّعة تلقائياً */}
        {selectedBooks.length > 0 && (
          <div className="bg-[#0f172a] p-4 rounded-xl border border-gray-800">
            <p className="text-xs text-gray-400 mb-2">
              {language === "ar"
                ? "معاينة صورة البكج المجمّعة:"
                : "Combined Package Cover Preview:"}
            </p>
            <div className="w-40 h-48 mx-auto grid grid-cols-2 gap-1 bg-slate-900 p-1.5 rounded-xl overflow-hidden border border-gray-700">
              {selectedBooks.slice(0, 4).map((b, idx) => (
                <img
                  key={b.id}
                  src={getSafeImageSrc(b.coverImage)}
                  alt={b.title}
                  className={`w-full h-full object-cover rounded ${
                    selectedBooks.length === 3 && idx === 0 ? "col-span-2" : ""
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold py-3 rounded-xl transition cursor-pointer disabled:opacity-50"
        >
          {saving
            ? language === "ar"
              ? "جاري الحفظ..."
              : "Saving..."
            : language === "ar"
              ? "حفظ وإضافة البكج"
              : "Save & Add Package"}
        </button>
      </form>

      {/* قائمة البكجات الحالية في لوحة الإدارة */}
      <div className="space-y-3">
        <h4 className="text-md font-bold text-white">
          {language === "ar"
            ? `البكجات المضافة (${packages.length})`
            : `Added Packages (${packages.length})`}
        </h4>
        {packages.length === 0 ? (
          <div className="bg-[#161e2e] border border-gray-800 rounded-2xl p-6 text-center text-sm text-gray-400">
            {language === "ar"
              ? "لا توجد بكجات مضافة حتى الآن."
              : "No packages added yet."}
          </div>
        ) : (
          packages.map((pkg) => (
            <div
              key={pkg.id}
              className="bg-[#161e2e] border border-gray-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                {/* صورة مجمعة مصغرة */}
                <div className="w-14 h-16 grid grid-cols-2 gap-0.5 bg-slate-900 p-1 rounded-lg shrink-0 overflow-hidden">
                  {pkg.books.slice(0, 4).map((b, idx) => (
                    <img
                      key={b.id}
                      src={getSafeImageSrc(b.coverImage)}
                      alt={b.title}
                      className={`w-full h-full object-cover rounded-xs ${
                        pkg.books.length === 3 && idx === 0 ? "col-span-2" : ""
                      }`}
                    />
                  ))}
                </div>
                <div className="min-w-0">
                  <h5 className="font-bold text-white truncate">{pkg.name}</h5>
                  <p className="text-xs text-gray-400 line-clamp-2">
                    {language === "ar" ? "يحتوي على: " : "Includes: "}
                    {pkg.books.map((b) => b.title).join(" + ")}
                  </p>
                  <span className="inline-block mt-1 text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-md">
                    {language === "ar" ? `السعر: ${pkg.price} SAR` : `Price: ${pkg.price} SAR`}
                  </span>
                </div>
              </div>

              {confirmDeleteId === pkg.id ? (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={deletingId === pkg.id}
                    onClick={() => handleDeletePackage(pkg.id)}
                    className="bg-red-600 hover:bg-red-500 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={13} />
                    <span>{language === "ar" ? "تأكيد الحذف؟" : "Confirm?"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === pkg.id}
                    onClick={() => setConfirmDeleteId(null)}
                    className="bg-white/5 hover:bg-white/10 text-gray-300 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer"
                  >
                    {language === "ar" ? "إلغاء" : "Cancel"}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={deletingId === pkg.id}
                  onClick={() => setConfirmDeleteId(pkg.id)}
                  className="bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 transition shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  <span>{language === "ar" ? "حذف" : "Delete"}</span>
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
