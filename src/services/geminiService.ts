export interface ReceiptVerificationResult {
  accepted: boolean;
  isValid: boolean;
  status?: "pending" | "pending_manual_review" | "rejected" | "ai_rejected";
  isTransferReceipt?: boolean;
  amountMatches?: boolean;
  accountMatches?: boolean;
  within30Minutes?: boolean;
  amount?: number;
  currency?: string;
  transactionId?: string;
  date?: string;
  confidence: number;
  reason?: string;
  note?: string;
  expectedAmount?: number;
  expectedCurrency?: string;
  customerName?: string;
  customerEmail?: string;
  requireLogin?: boolean;
}

export async function verifyBankReceipt(
  imageBase64: string,
  expectedAmount: number,
  expectedCurrency: string,
  language: "ar" | "en" = "ar",
  mimeType: string = "image/jpeg",
  options?: {
    idToken?: string;
    bookIds?: string[];
    packageId?: string | null;
    couponCode?: string | null;
  }
): Promise<ReceiptVerificationResult> {
  const response = await fetch("/api/gemini/verify-receipt", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(options?.idToken ? { Authorization: `Bearer ${options.idToken}` } : {}),
    },
    body: JSON.stringify({
      imageBase64,
      mimeType,
      bookIds: options?.bookIds,
      ...(options?.packageId ? { packageId: options.packageId } : {}),
      couponCode: options?.couponCode ?? null,
      expectedAmount,
      expectedCurrency,
      language,
    }),
  });

  if (!response.ok) {
    let errorMessage = "تعذر الاتصال بخدمة الفحص الذكي حالياً.";
    try {
      const errorData = (await response.json()) as { error?: string; message?: string };
      if (errorData?.error || errorData?.message) {
        errorMessage = errorData.error || errorData.message || errorMessage;
      }
    } catch {
      // Ignore JSON parse errors on non-JSON error responses
    }
    throw new Error(errorMessage);
  }

  return (await response.json()) as ReceiptVerificationResult;
}
