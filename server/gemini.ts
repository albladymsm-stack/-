import { GoogleGenAI, Type } from "@google/genai";

export interface ReceiptVerificationResult {
  accepted: boolean;
  isValid: boolean;
  isTransferReceipt: boolean;
  amountMatches: boolean;
  accountMatches: boolean;
  within30Minutes: boolean;
  amount?: number;
  currency?: string;
  transactionId?: string;
  date?: string;
  confidence: number;
  reason?: string;
  note?: string;
  orderCreatedAtISO?: string;
  expectedAmount?: number;
  expectedCurrency?: string;
}

const DEFAULT_BANK_IBAN = "SA67 0500 0068 2007 7516 8000";
const DEFAULT_BANK_ACCOUNT_NUMBER = "68200775168000";
const DEFAULT_ACCOUNT_NAME = "مهدي صالح البلادي";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

function normalizeMimeType(mimeType?: string): string {
  const normalized = (mimeType || "image/jpeg").toLowerCase().trim();
  if (normalized === "image/jpg") return "image/jpeg";
  if (ALLOWED_IMAGE_MIME_TYPES.has(normalized)) return normalized;
  return "image/jpeg";
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY is not configured on the server");
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isRetryableError(error: unknown): boolean {
  const status =
    (error as { status?: number; statusCode?: number })?.status ??
    (error as { status?: number; statusCode?: number })?.statusCode;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("network") || message.includes("timeout") || message.includes("econnreset");
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryableError(error) || attempt === maxAttempts) {
        throw error;
      }
      const delayMs = 400 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function verifyBankReceiptOnServer(params: {
  imageBase64: string;
  mimeType?: string;
  expectedAmount: number;
  expectedCurrency: string;
  language: "ar" | "en";
}): Promise<ReceiptVerificationResult> {
  const { imageBase64, mimeType, expectedAmount, expectedCurrency, language } = params;
  const ai = getAiClient();
  const preferredModel = (process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
  const modelsToTry =
    preferredModel === "gemini-2.5-flash"
      ? ["gemini-2.5-flash", "gemini-2.5-flash-lite"]
      : [preferredModel];
  const resolvedMimeType = normalizeMimeType(mimeType);
  const orderCreatedAtISO = new Date().toISOString();

  const configuredIban = (process.env.MY_BANK_IBAN || "").trim();
  const configuredName = (process.env.MY_ACCOUNT_NAME || DEFAULT_ACCOUNT_NAME).trim();
  const ibanCandidates = configuredIban
    ? `${configuredIban} (أو الحساب البديل للمتجر: ${DEFAULT_BANK_IBAN} / رقم الحساب ${DEFAULT_BANK_ACCOUNT_NUMBER})`
    : `${DEFAULT_BANK_IBAN} (أو رقم الحساب: ${DEFAULT_BANK_ACCOUNT_NUMBER})`;

  const prompt = `أنت مساعد فحص إيصالات تحويل بنكي. افحص الصورة بشكل عملي وميسّر دون تدقيق مفرط في التفاصيل الشكلية البسيطة، لأن صاحب المتجر سيؤكد وصول المبلغ بنفسه:

البيانات المرجعية للتحقق:
- وقت إنشاء الطلب الآن (UTC/ISO): ${orderCreatedAtISO}
- المبلغ المطلوب: ${expectedAmount} ${expectedCurrency}
- الحساب البنكي أو الآيبان المطلوب: ${ibanCandidates}
- اسم المستفيد (إن وُجد): ${configuredName}

القواعد:
1. isTransferReceipt: هل الصورة تبدو كإيصال تحويل بنكي؟ (إذا كانت صورة عشوائية لا علاقة لها بالتحويل البنكي اجعلها false).
2. amountMatches: هل المبلغ المحوّل يطابق ${expectedAmount} ${expectedCurrency} (أو قريباً جداً منه دون نقص واضح)؟
3. accountMatches: هل الحساب/الآيبان المحوّل إليه يطابق آيبان/رقم حساب المتجر أو اسم المستفيد ${configuredName}؟ (إذا لم يظهر رقم الآيبان في الإيصال لكن ظهر اسم المستفيد مطابقاً بوضوح أو رقم الحساب مطابق، اجعلها true؛ أما إذا ظهر رقم حساب/آيبان أو مستفيد مختلف بوضوح فاجعلها false).
4. within30Minutes: هل وقت التحويل الظاهر في الإيصال قريب من وقت إنشاء الطلب بفارق لا يتجاوز 30 دقيقة (قبل أو بعد وقت الطلب بـ 30 دقيقة)؟ إذا لم يظهر وقت/ساعة في الإيصال وكان التاريخ منطقياً لليوم، لا تشدد كثيراً واجعلها true ما لم يكن الوقت أو التاريخ بعيداً بوضوح عن 30 دقيقة.
5. extractedAmount: المبلغ الرقمي المستخرج من الإيصال.
6. transactionId: رقم المرجع أو العملية إن وُجد.
7. note: اكتب ملاحظة مختصرة وواضحة باللغة العربية فقط توضح سبب القبول المبدئي أو سبب الرفض بدقة (مثل عدم تطابق المبلغ أو بيانات الحساب أو انتهاء الوقت).`;

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | undefined;
  let lastModelError: unknown;
  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    try {
      response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { mimeType: resolvedMimeType, data: imageBase64 } },
              { text: prompt },
            ],
          },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isTransferReceipt: { type: Type.BOOLEAN },
                amountMatches: { type: Type.BOOLEAN },
                accountMatches: { type: Type.BOOLEAN },
                within30Minutes: { type: Type.BOOLEAN },
                extractedAmount: { type: Type.NUMBER },
                transactionId: { type: Type.STRING },
                date: { type: Type.STRING },
                note: { type: Type.STRING },
              },
              required: [
                "isTransferReceipt",
                "amountMatches",
                "accountMatches",
                "within30Minutes",
                "note",
              ],
            },
          },
        })
      );
      break;
    } catch (err) {
      lastModelError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (i < modelsToTry.length - 1 && (msg.includes("404") || msg.includes("NOT_FOUND"))) {
        continue;
      }
      throw err;
    }
  }
  if (!response) {
    throw lastModelError instanceof Error ? lastModelError : new Error("Gemini verification failed");
  }

  const raw = JSON.parse((response.text ?? "{}").trim()) as {
    isTransferReceipt?: boolean;
    amountMatches?: boolean;
    accountMatches?: boolean;
    within30Minutes?: boolean;
    extractedAmount?: number;
    transactionId?: string;
    date?: string;
    note?: string;
  };

  const isTransferReceipt = Boolean(raw.isTransferReceipt);
  let amountMatches = Boolean(raw.amountMatches);
  const accountMatches = Boolean(raw.accountMatches);
  const within30Minutes = Boolean(raw.within30Minutes);

  const rawNote = (raw.note || "").trim();
  const hasArabicText = /[\u0600-\u06FF]/.test(rawNote);
  let note = hasArabicText ? rawNote : "تم فحص الإيصال.";

  if (
    typeof raw.extractedAmount === "number" &&
    Number.isFinite(raw.extractedAmount) &&
    expectedAmount - raw.extractedAmount > 1
  ) {
    amountMatches = false;
    note = `المبلغ المستخرج (${raw.extractedAmount}) أقل من المبلغ المطلوب (${expectedAmount} ${expectedCurrency}).`;
  }

  const accepted =
    isTransferReceipt &&
    amountMatches &&
    accountMatches &&
    within30Minutes;

  if (!accepted) {
    const reasons: string[] = [];
    if (!isTransferReceipt) {
      reasons.push("الصورة المرفقة لا تبدو كإيصال تحويل بنكي صحيح");
    }
    if (!amountMatches && !(typeof raw.extractedAmount === "number" && expectedAmount - raw.extractedAmount > 1)) {
      reasons.push(`عدم تطابق المبلغ مع قيمة الطلب (${expectedAmount} ${expectedCurrency})`);
    }
    if (!accountMatches) {
      reasons.push("عدم تطابق بيانات الحساب البنكي أو الآيبان أو اسم المستفيد");
    }
    if (!within30Minutes) {
      reasons.push("وقت أو تاريخ التحويل خارج المدة المسموح بها (30 دقيقة)");
    }

    if (!hasArabicText) {
      note = reasons.length > 0
        ? reasons.join("، ") + "."
        : "تم رفض الإيصال لعدم تطابق بيانات التحويل مع الطلب.";
    }
  } else if (!hasArabicText) {
    note = "تم التحقق من الإيصال مبدئياً بنجاح وبانتظار اعتماد الإدارة.";
  }

  // Keep unused variable lint-clean if needed
  void language;

  return {
    accepted,
    isValid: accepted,
    isTransferReceipt,
    amountMatches,
    accountMatches,
    within30Minutes,
    amount: raw.extractedAmount,
    currency: expectedCurrency,
    transactionId: raw.transactionId,
    date: raw.date,
    confidence: accepted ? 0.95 : 0.25,
    reason: note,
    note,
    orderCreatedAtISO,
    expectedAmount,
    expectedCurrency,
  };
}
