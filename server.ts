import "dotenv/config";
import crypto from "crypto";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "path";
import { z } from "zod";
import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import firebaseConfig from "./firebase-applet-config.json";
import { verifyBankReceiptOnServer } from "./server/gemini";
import {
  TICKET_DAILY_LIMIT_MESSAGE_AR,
  buildDailyTicketLockId,
  getRiyadhDateKey,
  isFounderTicketBypassEnabled,
  isUserRecordBanned,
  normalizeTicketEmail,
} from "./server/ticketLock";
import {
  notifyPendingOrderByEmail,
  onOrderApproved,
  onSupportTicketCreated,
  sendPromoOfferEmails,
  sendTicketReplyEmail,
  verifySmtpConnection,
} from "./server/notifications";
import { books as staticBooks } from "./src/data/books";
import { CURRENCY_CONFIG } from "./src/constants";
import type { Currency } from "./src/types";

function getFirebaseAdminApp() {
  if (!firebaseConfig.projectId || firebaseConfig.projectId === "remixed-project-id") {
    return null;
  }
  if (getApps().length) return getApp();

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    const serviceAccount = JSON.parse(serviceAccountJson);
    return initializeApp({
      credential: cert(serviceAccount),
      projectId: firebaseConfig.projectId,
    });
  }

  // On Google Cloud, Application Default Credentials are used automatically.
  return initializeApp({ projectId: firebaseConfig.projectId });
}

function getFirebaseAdminAuth() {
  const app = getFirebaseAdminApp();
  return app ? getAuth(app) : null;
}

function getFirebaseAdminDb() {
  const app = getFirebaseAdminApp();
  return app ? getFirestore(app, firebaseConfig.firestoreDatabaseId || "(default)") : null;
}

async function verifyAdminBearerToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "يجب تسجيل الدخول بصلاحية الإدارة" });
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return res.status(401).json({ error: "رمز التحقق مفقود" });
  }

  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) {
    return res.status(503).json({ error: "خدمة التحقق من الهوية غير مهيأة" });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const normalizedEmail = String(decoded.email || "").toLowerCase();
    if (!normalizedEmail || decoded.email_verified !== true) {
      return res.status(403).json({ error: "يجب استخدام بريد إلكتروني موثّق." });
    }

    const isFounderAccount = normalizedEmail === "albladymsm@gmail.com";
    const isPrimaryManager = normalizedEmail === "bjh788822@gmail.com";
    const projectId = firebaseConfig.projectId;
    const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";

    if (!isFounderAccount) {
      const userUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(decoded.uid)}`;
      const userResponse = await fetch(userUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (userResponse.status !== 404 && !userResponse.ok) {
        return res.status(503).json({ error: "تعذر التحقق من حالة صلاحية الحساب" });
      }
      if (userResponse.ok) {
        const userDocument = await userResponse.json() as {
          fields?: Record<string, { booleanValue?: boolean }>;
        };
        const userFields = userDocument.fields || {};
        if (
          userFields.isBanned?.booleanValue === true ||
          userFields.emailBanned?.booleanValue === true ||
          userFields.deviceBanned?.booleanValue === true
        ) {
          return res.status(403).json({ error: "تم تعليق صلاحية الإدارة لهذا الحساب" });
        }
      }
    }

    if (!isFounderAccount && !isPrimaryManager) {
      const adminUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/admins/${encodeURIComponent(decoded.uid)}`;
      const adminResponse = await fetch(adminUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!adminResponse.ok) {
        return res.status(403).json({ error: "هذا الحساب لا يملك صلاحية الإدارة" });
      }
      const adminDocument = await adminResponse.json() as {
        fields?: Record<string, { stringValue?: string }>;
      };
      const adminFields = adminDocument.fields || {};
      if (
        adminFields.role?.stringValue !== "admin" ||
        String(adminFields.email?.stringValue || "").toLowerCase() !== normalizedEmail
      ) {
        return res.status(403).json({ error: "وثيقة صلاحية الإدارة غير صالحة" });
      }
    }
    return next();
  } catch {
    return res.status(401).json({ error: "رمز الجلسة غير صالحة أو منتهي الصلاحية" });
  }
}

interface AuthenticatedRequest extends Request {
  verifiedUser?: {
    uid: string;
    name: string;
    email: string;
  };
  bearerToken?: string;
}

async function requireGoogleAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";

  if (!token) {
    return res.status(401).json({
      accepted: false,
      requireLogin: true,
      error: "يجب تسجيل الدخول عبر جوجل أولاً لإتمام الدفع.",
    });
  }

  const adminAuth = getFirebaseAdminAuth();
  if (!adminAuth) {
    return res.status(503).json({ error: "خدمة التحقق من الهوية غير مهيأة" });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const normalizedEmail = String(decoded.email || "").toLowerCase();
    if (normalizedEmail !== "albladymsm@gmail.com") {
      const projectId = firebaseConfig.projectId;
      const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
      const userUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(decoded.uid)}`;
      const userResponse = await fetch(userUrl, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (userResponse.status !== 404 && !userResponse.ok) {
        return res.status(503).json({ accepted: false, error: "تعذر التحقق من حالة الحساب." });
      }
      if (userResponse.ok) {
        const userDocument = await userResponse.json() as {
          fields?: Record<string, { booleanValue?: boolean }>;
        };
        const userFields = userDocument.fields || {};
        if (
          userFields.isBanned?.booleanValue === true ||
          userFields.emailBanned?.booleanValue === true ||
          userFields.deviceBanned?.booleanValue === true
        ) {
          return res.status(403).json({ accepted: false, error: "هذا الحساب موقوف عن استخدام خدمات المتجر." });
        }
      }
    }
    req.verifiedUser = {
      uid: decoded.uid,
      name: String(decoded.name || decoded.email || "عميل"),
      email: String(decoded.email || ""),
    };
    req.bearerToken = token;
    return next();
  } catch {
    return res.status(401).json({
      accepted: false,
      requireLogin: true,
      error: "جلسة تسجيل الدخول غير صالحة، يرجى تسجيل الدخول عبر جوجل.",
    });
  }
}

function requireGoogleAuthForPendingOrder(req: Request, res: Response, next: NextFunction) {
  if (req.body?.type !== "pending_order") return next();
  return requireGoogleAuth(req as AuthenticatedRequest, res, next);
}

function readFirestoreNumber(field: Record<string, unknown> | undefined): number | null {
  if (!field) return null;
  if (typeof field.doubleValue === "number") return field.doubleValue;
  if (typeof field.integerValue === "string" || typeof field.integerValue === "number") {
    const n = Number(field.integerValue);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

async function fetchServerBookPriceSar(bookId: string): Promise<number | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(bookId)) return null;

  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";

  if (projectId && projectId !== "remixed-project-id") {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(databaseId)}/documents/books/${encodeURIComponent(bookId)}`;
      const resp = await fetch(url);
      if (resp.ok) {
        const docJson = (await resp.json()) as {
          fields?: Record<string, Record<string, unknown>>;
        };
        const priceVal = readFirestoreNumber(docJson?.fields?.price);
        if (priceVal !== null && priceVal >= 0) {
          return priceVal;
        }
      }
    } catch {
      // Fallback to bundled staticBooks below
    }
  }

  const staticBook = staticBooks.find((b) => b.id === bookId);
  return staticBook ? staticBook.price : null;
}

async function fetchServerPackagePriceSar(packageId: string): Promise<number | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(packageId)) return null;

  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";
  if (!projectId || projectId === "remixed-project-id") return null;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents/packages/${encodeURIComponent(packageId)}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const docJson = (await resp.json()) as {
      fields?: Record<string, Record<string, unknown>>;
    };
    const priceVal = readFirestoreNumber(docJson?.fields?.price);
    return priceVal !== null && priceVal >= 0 ? priceVal : null;
  } catch {
    return null;
  }
}

async function hasUserPreviousOrders(
  projectId: string,
  databaseId: string,
  userId: string,
  bearerToken: string
): Promise<boolean> {
  if (!userId) return true;
  try {
    const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;
    const resp = await fetch(queryUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "orders" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "userId" },
              op: "EQUAL",
              value: { stringValue: userId },
            },
          },
          limit: 10,
        },
      }),
    });
    if (!resp.ok) return true;
    const rows = await resp.json() as Array<{
      document?: { fields?: Record<string, { stringValue?: string }> };
    }>;
    return rows.some((row) =>
      ["approved", "pending", "pending_manual_review"].includes(row.document?.fields?.status?.stringValue || "")
    );
  } catch {
    return true;
  }
}

async function fetchValidCouponDiscount(
  couponCode: string,
  subtotalInCurrency: number,
  bearerToken: string,
  userId?: string,
  currencyRate = 1
): Promise<number> {
  const normalized = couponCode.trim().toUpperCase();
  if (!normalized || normalized.length > 64) return 0;

  try {
    const adminDb = getFirebaseAdminDb();
    if (!adminDb) return 0;

    // Use the Admin SDK so customer coupon checks do not require public
    // collection reads or expose private usedBy/customer data.
    const snapshot = await adminDb.collection("coupons")
      .where("code", "==", normalized)
      .limit(5)
      .get();
    const couponDoc = snapshot.docs.find((doc) => doc.data().active === true);
    if (!couponDoc) return 0;
    const fields = couponDoc.data();

    const expiryStr = typeof fields.expiryDate === "string" ? fields.expiryDate : "";
    if (expiryStr && new Date(expiryStr) < new Date(new Date().setHours(0, 0, 0, 0))) return 0;

    const usageLimit = typeof fields.usageLimit === "number" ? fields.usageLimit : 0;
    const usageCount = typeof fields.usageCount === "number" ? fields.usageCount : 0;
    if (usageLimit > 0 && usageCount >= usageLimit) return 0;

    const usedByValues = Array.isArray(fields.usedBy) ? fields.usedBy : [];
    if (userId && usedByValues.includes(userId)) return 0;

    const audience = typeof fields.audience === "string" ? fields.audience : "all_users";
    if ((audience === "first_order" || audience === "new_users") && userId) {
      if (await hasUserPreviousOrders(firebaseConfig.projectId, firebaseConfig.firestoreDatabaseId || "(default)", userId, bearerToken)) return 0;
    }

    const couponValue = typeof fields.value === "number" ? fields.value : 0;
    if (couponValue <= 0) return 0;

    if (fields.type === "percentage") {
      return Math.min(subtotalInCurrency, (subtotalInCurrency * couponValue) / 100);
    }
    return Math.min(subtotalInCurrency, couponValue * currencyRate);
  } catch (error) {
    console.error("Coupon validation failed:", error);
    return 0;
  }
}

async function fetchCouponForCheckout(
  couponCode: string,
  subtotalInCurrency: number,
  bearerToken: string,
  userId: string,
  currencyRate = 1
): Promise<{ id: string; code: string; type: "percentage" | "fixed"; value: number; expiryDate: string; usageLimit: number; usageCount: number; active: boolean; audience: string; discount: number } | null> {
  const normalized = couponCode.trim().toUpperCase();
  if (!normalized || normalized.length > 64) return null;

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON or Google Cloud credentials are required for private coupon validation.");

  const snapshot = await adminDb.collection("coupons").where("code", "==", normalized).limit(5).get();
  const couponDoc = snapshot.docs.find((doc) => doc.data().active === true);
  if (!couponDoc) return null;
  const fields = couponDoc.data();

  const expiryDate = typeof fields.expiryDate === "string" ? fields.expiryDate : "";
  if (expiryDate && new Date(expiryDate) < new Date(new Date().setHours(0, 0, 0, 0))) return null;

  const usageLimit = typeof fields.usageLimit === "number" ? fields.usageLimit : 0;
  const usageCount = typeof fields.usageCount === "number" ? fields.usageCount : 0;
  if (usageLimit > 0 && usageCount >= usageLimit) return null;

  const usedBy = Array.isArray(fields.usedBy) ? fields.usedBy : [];
  if (userId && usedBy.includes(userId)) return null;

  const audience = typeof fields.audience === "string" ? fields.audience : "all_users";
  if ((audience === "first_order" || audience === "new_users") &&
      await hasUserPreviousOrders(firebaseConfig.projectId, firebaseConfig.firestoreDatabaseId || "(default)", userId, bearerToken)) {
    return null;
  }

  const type = fields.type === "percentage" ? "percentage" : fields.type === "fixed" ? "fixed" : null;
  const value = typeof fields.value === "number" ? fields.value : 0;
  if (!type || value <= 0) return null;
  const discount = type === "percentage"
    ? Math.min(subtotalInCurrency, (subtotalInCurrency * value) / 100)
    : Math.min(subtotalInCurrency, value * currencyRate);

  return {
    id: couponDoc.id,
    code: String(fields.code || normalized),
    type,
    value,
    expiryDate,
    usageLimit,
    usageCount,
    active: true,
    audience,
    discount,
  };
}

const SESSION_COOKIE_NAME = "session_id";
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24; // 1 day
const SESSION_SECRET = process.env.SESSION_SECRET || (process.env.NODE_ENV === "production" ? "" : crypto.randomBytes(32).toString("hex"));
if (!SESSION_SECRET) throw new Error("SESSION_SECRET must be configured in production.");

function signSessionId(sessionId: string, issuedAt: number): string {
  const payload = `${sessionId}.${issuedAt}`;
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySignedSessionToken(token: string): { sessionId: string; issuedAt: number } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [sessionId, issuedAtStr, providedSig] = parts;
  const issuedAt = Number(issuedAtStr);
  if (!sessionId || !Number.isFinite(issuedAt)) return null;
  if (Date.now() - issuedAt > SESSION_MAX_AGE_MS) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(`${sessionId}.${issuedAtStr}`)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  return { sessionId, issuedAt };
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

function verifySameOriginCsrf(req: Request, res: Response, next: NextFunction) {
  const origin = req.get("origin");
  const expectedHost = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (!expectedHost || originHost !== expectedHost) {
        return res.status(403).json({ error: "طلب مرفوض: مصدر غير مصرح به" });
      }
      return next();
    } catch {
      return res.status(403).json({ error: "طلب مرفوض: مصدر غير صالح" });
    }
  }

  return res.status(403).json({ error: "طلب مرفوض: تعذر التحقق من مصدر الطلب" });
}

const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "none" as const, // Required for AI Studio preview iframe; paired with Origin CSRF check
  partitioned: true,
  path: "/",
  maxAge: SESSION_MAX_AGE_MS,
};

const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "الاسم قصير جداً")
    .max(80, "الاسم طويل جداً")
    .refine((val) => !/[\r\n]/.test(val), "الاسم لا يجب أن يحتوي على أسطر جديدة"),
  email: z.string().trim().email("البريد الإلكتروني غير صالح").max(120),
  message: z
    .string()
    .trim()
    .min(5, "الرسالة قصيرة جداً")
    .max(1500, "الرسالة تتجاوز الحد المسموح"),
  website: z.string().max(200).optional().default(""),
  elapsedMs: z.number().int().min(0).max(86_400_000).optional().default(5000),
});

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function looksLikeLinkSpam(text: string): boolean {
  const links = text.match(/https?:\/\/\S+/gi) || [];
  return links.length > 3;
}

const approveOrderParamsSchema = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
});

const approveOrderNotifySchema = z.object({
  customerName: z.string().trim().max(100).optional(),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  notificationSent: z.boolean().optional().default(false),
});

const createTicketSchema = z.object({
  issue: z.string().trim().min(1, "نص التذكرة مطلوب").max(2000, "نص التذكرة طويل جداً"),
  customerName: z.string().trim().max(120).optional().default(""),
});

const ticketEmailSchema = z.object({
  type: z.string().trim().max(40).optional(),
  ticketId: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  customerEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
  issue: z.string().trim().min(1, "نص التذكرة مطلوب").max(2000),
  createdAt: z.string().trim().max(64).optional(),
});

const ownerPendingOrderSchema = z.object({
  type: z.literal("pending_order"),
  order: z.object({
    id: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
    customerName: z.string().trim().max(100).optional(),
    customerEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
    bookTitle: z.string().trim().min(1).max(300).optional(),
    productName: z.string().trim().min(1).max(300).optional(),
    amount: z.union([z.number().finite().nonnegative(), z.string().trim().min(1).max(32)]),
    currency: z.string().trim().min(1).max(12).optional().default("SAR"),
  }),
});

const pendingOrderEmailSchema = z.object({
  orderId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  productName: z.string().trim().min(1).max(300),
  amount: z.union([z.number().finite().nonnegative(), z.string().trim().min(1).max(32)]),
  currency: z.string().trim().min(1).max(12).optional().default("SAR"),
});

const ticketReplyEmailSchema = z.object({
  to: z.string().trim().email("البريد الإلكتروني للعميل غير صالح").max(200),
  ticketId: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/),
  issue: z.string().trim().max(2000).optional(),
  reply: z.string().trim().min(1, "نص الرد مطلوب").max(2000),
  subject: z.string().trim().max(200).optional(),
});

const apiNewOrderEmailSchema = z.object({
  orderId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  customerEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
  customerName: z.string().trim().max(100).optional(),
  bookTitle: z.string().trim().min(1).max(300).optional(),
  amount: z.union([z.number().finite().nonnegative(), z.string().trim().min(1).max(32)]).optional(),
  currency: z.string().trim().min(1).max(12).optional().default("SAR"),
});

const apiOrderApprovedEmailSchema = z.object({
  to: z.string().trim().email("بريد الزبون غير صالح").max(200),
  orderId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  customerName: z.string().trim().max(100).optional(),
  bookTitle: z.string().trim().max(300).optional(),
  amount: z.union([z.number().finite().nonnegative(), z.string().trim().max(32)]).optional(),
});

const promoOfferEmailSchema = z.object({
  offerTitle: z.string().trim().min(1, "عنوان العرض مطلوب").max(150),
  offerDetails: z.string().trim().min(1, "تفاصيل العرض مطلوبة").max(2500),
  recipients: z.array(z.string().trim().max(200)).min(1, "لا توجد إيميلات زبائن محفوظة").max(1000),
});

const couponValidationSchema = z.object({
  code: z.string().trim().min(1).max(64),
  subtotal: z.number().finite().positive().max(1_000_000),
  currency: z.string().trim().max(10).optional().default("SAR"),
});

const couponRedeemSchema = z.object({
  orderId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
});

const verifyReceiptSchema = z.object({
  imageBase64: z
    .string()
    .trim()
    .min(1, "بيانات صورة الإيصال مطلوبة")
    .max(8_000_000, "حجم صورة الإيصال يتجاوز الحد المسموح"),
  mimeType: z
    .string()
    .trim()
    .max(100)
    .regex(/^image\/[a-zA-Z0-9.+-]+$/, "نوع صورة الإيصال غير مدعوم")
    .optional(),
  bookIds: z
    .array(z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/))
    .min(1)
    .max(100)
    .optional(),
  packageId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  couponCode: z.string().trim().max(64).nullable().optional(),
  expectedAmount: z
    .number()
    .finite("المبلغ المتوقع غير صالح")
    .nonnegative("المبلغ المتوقع غير صالح")
    .optional(),
  expectedCurrency: z
    .string()
    .trim()
    .min(1, "العملة المتوقعة مطلوبة")
    .max(10),
  language: z.enum(["ar", "en"]).optional().default("ar"),
});

async function startServer() {
  const app = express();
  const PORT = 3000;
  const isProduction = process.env.NODE_ENV === "production";

  // Trust first proxy (Cloud Run / reverse proxy) for accurate client IP rate limiting
  app.set("trust proxy", 1);

  // 1. Security headers & CSP (compatible with AI Studio iframe, Google Fonts, and Firebase Auth/Firestore)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: isProduction
            ? ["'self'", "https://apis.google.com", "https://www.gstatic.com"]
            : ["'self'", "'unsafe-inline'", "https://apis.google.com", "https://www.gstatic.com"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: ["'self'", "data:", "blob:", "https:"],
          connectSrc: [
            "'self'",
            "https://*.googleapis.com",
            "https://*.firebaseio.com",
            "https://*.firebaseapp.com",
            "https://accounts.google.com",
          ],
          frameSrc: [
            "'self'",
            "https://*.firebaseapp.com",
            "https://accounts.google.com",
          ],
          frameAncestors: [
            "'self'",
            "https://aistudio.google.com",
            "https://*.google.com",
            "https://*.googleusercontent.com",
          ],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: isProduction ? [] : null,
        },
      },
      frameguard: false, // Handled via CSP frame-ancestors so AI Studio preview iframe works
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" }, // Required for Firebase Google Sign-In popup
      crossOriginEmbedderPolicy: false, // Allow HTTPS book cover images without CORP headers
    })
  );

  app.use((req, res, next) => {
    if (!req.path.startsWith("/api/")) {
      res.setHeader("X-Robots-Tag", "all");
    }
    next();
  });

  const resolvePublicSiteBaseUrl = (req: Request): string => {
    const rawHost = String(req.get("x-forwarded-host") || req.get("host") || "").trim().toLowerCase();
    if (
      rawHost === "kotob-albarmaja-mahdi-58ff.vercel.app" ||
      rawHost === "kotob-alarmaja-mahdi-58ff.vercel.app"
    ) {
      return `https://${rawHost}`;
    }
    return "https://kotob-albarmaja-mahdi-58ff.vercel.app";
  };

  app.get("/robots.txt", (req, res) => {
    const baseUrl = resolvePublicSiteBaseUrl(req);
    res.type("text/plain; charset=utf-8").send(
      `User-agent: *\nAllow: /\n\nSitemap: ${baseUrl}/sitemap.xml\n`
    );
  });

  app.get("/sitemap.xml", (req, res) => {
    const baseUrl = resolvePublicSiteBaseUrl(req);
    const lastMod = new Date().toISOString().split("T")[0];
    res.type("application/xml; charset=utf-8").send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${baseUrl}/</loc>\n    <lastmod>${lastMod}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`
    );
  });

  // 2. Rate limiting for API endpoints against brute-force and flooding
  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Max 100 requests per IP per window
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "تم تجاوز الحد المسموح من الطلبات، حاول لاحقاً." },
  });

  app.use("/api/", apiLimiter);

  const contactLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // 5 attempts per IP per 15 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "تم تجاوز الحد المسموح للإرسال، يرجى المحاولة لاحقاً." },
  });

  const couponLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "تم تجاوز عدد محاولات التحقق من الكوبون." },
  });

  const receiptLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "تم تجاوز عدد محاولات فحص الإيصال. حاول لاحقاً." },
  });

  // 3. Strict 10kb JSON body limit globally; allow up to 10mb only on base64 receipt verification
  const defaultJsonParser = express.json({ limit: "10kb" });
  const receiptJsonParser = express.json({ limit: "10mb" });
  app.use((req, res, next) => {
    if (req.path === "/api/gemini/verify-receipt") {
      return receiptJsonParser(req, res, next);
    }
    return defaultJsonParser(req, res, next);
  });

  // API routes FIRST
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/session", verifySameOriginCsrf, (req, res) => {
    const rawSessionId = crypto.randomBytes(32).toString("hex");
    const signedToken = signSessionId(rawSessionId, Date.now());
    res.cookie(SESSION_COOKIE_NAME, signedToken, sessionCookieOptions);
    return res.status(200).json({ ok: true, expiresInMs: SESSION_MAX_AGE_MS });
  });

  app.get("/api/session", (req, res) => {
    const rawCookie = readCookie(req, SESSION_COOKIE_NAME);
    const verified = rawCookie ? verifySignedSessionToken(rawCookie) : null;
    if (!verified) {
      return res.status(200).json({ active: false });
    }
    return res.status(200).json({ active: true });
  });

  app.delete("/api/session", verifySameOriginCsrf, (req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      partitioned: true,
      path: "/",
    });
    return res.status(200).json({ ok: true });
  });

  app.post("/api/contact", contactLimiter, (req, res) => {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "يرجى التأكد من صحة البيانات المدخلة.",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const { name, email, message, website, elapsedMs } = parsed.data;

    // Honeypot check: return apparent success so bots do not learn detection
    if (website.trim().length > 0) {
      return res.status(200).json({ ok: true });
    }

    // Timing & excessive link-spam checks
    if (elapsedMs < 1500 || looksLikeLinkSpam(message)) {
      return res.status(400).json({
        error: "تعذر قبول الرسالة حالياً، يرجى المحاولة مرة أخرى.",
      });
    }

    const safePayload = {
      name: escapeHtml(name),
      email: escapeHtml(email),
      message: escapeHtml(message),
    };

    console.log("رسالة تواصل موثقة:", {
      nameLength: safePayload.name.length,
      messageLength: safePayload.message.length,
    });

    return res.status(200).json({ ok: true });
  });

  app.post("/api/gemini/verify-receipt", receiptLimiter, requireGoogleAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const parsed = verifyReceiptSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          accepted: false,
          error: "بيانات غير صالحة",
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const { imageBase64, mimeType, bookIds, packageId, couponCode, expectedAmount, expectedCurrency, language } = parsed.data;

      let authoritativeAmount = typeof expectedAmount === "number" ? expectedAmount : 0;

      if (packageId) {
        const packagePriceSar = await fetchServerPackagePriceSar(packageId);
        if (packagePriceSar === null) {
          return res.status(400).json({
            accepted: false,
            error: "البكج المطلوب غير موجود في المتجر.",
          });
        }
        const currencyRate =
          (CURRENCY_CONFIG[expectedCurrency as Currency]?.rate) ?? 1;
        const subtotalInCurrency = packagePriceSar * currencyRate;
        const discount = couponCode
          ? await fetchValidCouponDiscount(couponCode, subtotalInCurrency, req.bearerToken || "", req.verifiedUser?.uid, currencyRate)
          : 0;
        authoritativeAmount = Math.max(0, Number((subtotalInCurrency - discount).toFixed(2)));
      } else if (bookIds && bookIds.length > 0) {
        const pricesSar = await Promise.all(bookIds.map((id) => fetchServerBookPriceSar(id)));
        if (pricesSar.some((p) => p === null)) {
          return res.status(400).json({
            accepted: false,
            error: "أحد الكتب المطلوبة غير موجود في المتجر.",
          });
        }
        const subtotalSar = pricesSar.reduce<number>((sum, val) => sum + (val ?? 0), 0);
        const currencyRate =
          (CURRENCY_CONFIG[expectedCurrency as Currency]?.rate) ?? 1;
        const subtotalInCurrency = subtotalSar * currencyRate;
        const discount = couponCode
          ? await fetchValidCouponDiscount(couponCode, subtotalInCurrency, req.bearerToken || "", req.verifiedUser?.uid, currencyRate)
          : 0;
        authoritativeAmount = Math.max(0, Number((subtotalInCurrency - discount).toFixed(2)));
      } else {
        return res.status(400).json({
          accepted: false,
          error: "يجب تحديد الكتب أو البكج المطلوب لحساب المبلغ الصحيح من الخادم.",
        });
      }

      const result = await verifyBankReceiptOnServer({
        imageBase64,
        mimeType,
        expectedAmount: authoritativeAmount,
        expectedCurrency,
        language,
      });

      return res.json({
        ...result,
        status: result.accepted ? "pending" : "rejected",
        customerName: req.verifiedUser?.name,
        customerEmail: req.verifiedUser?.email,
      });
    } catch (error: unknown) {
      console.error("Gemini Verification Error:", error);
      const errObj = error as { status?: number; statusCode?: number; message?: string };
      const rawStatus = errObj?.status ?? errObj?.statusCode;
      const status = typeof rawStatus === "number" && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
      return res.status(status).json({
        accepted: false,
        error: errObj?.message || "تعذر الاتصال بخدمة الفحص الذكي حالياً.",
      });
    }
  });

  app.post("/api/coupons/validate", couponLimiter, requireGoogleAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = couponValidationSchema.safeParse(req.body ?? {});
    if (!parsed.success || !req.verifiedUser || !req.bearerToken) {
      return res.status(400).json({ ok: false, error: "بيانات الكوبون غير صالحة." });
    }
    try {
      const currencyRate =
        (CURRENCY_CONFIG[parsed.data.currency as Currency]?.rate) ?? 1;
      const coupon = await fetchCouponForCheckout(
        parsed.data.code,
        parsed.data.subtotal,
        req.bearerToken,
        req.verifiedUser.uid,
        currencyRate
      );
      if (!coupon) return res.status(200).json({ ok: false, valid: false, error: "رمز الكوبون غير صالح أو غير متاح لهذا الحساب." });
      const { discount, ...safeCoupon } = coupon;
      return res.status(200).json({ ok: true, valid: true, coupon: safeCoupon, discount });
    } catch (error) {
      console.error("Coupon validation endpoint failed:", error);
      return res.status(503).json({ ok: false, error: "تعذر التحقق الآمن من الكوبون حالياً." });
    }
  });

  // Redeem a validated coupon on the server only. The order and coupon are
  // updated in one transaction so usage limits cannot be raced by clients.
  app.post("/api/coupons/redeem", couponLimiter, requireGoogleAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = couponRedeemSchema.safeParse(req.body ?? {});
    if (!parsed.success || !req.verifiedUser) {
      return res.status(400).json({ ok: false, error: "بيانات استهلاك الكوبون غير صالحة." });
    }

    const adminDb = getFirebaseAdminDb();
    if (!adminDb) return res.status(503).json({ ok: false, error: "خدمة الكوبونات غير مهيأة." });

    try {
      const orderRef = adminDb.collection("orders").doc(parsed.data.orderId);
      const orderSnapshot = await orderRef.get();
      if (!orderSnapshot.exists) return res.status(404).json({ ok: false, error: "الطلب غير موجود." });
      const order = orderSnapshot.data()!;
      if (order.userId !== req.verifiedUser.uid) return res.status(403).json({ ok: false, error: "لا تملك صلاحية هذا الطلب." });
      const normalizedCode = String(order.couponCode || "").trim().toUpperCase();
      if (!normalizedCode) return res.status(400).json({ ok: false, error: "الطلب لا يحتوي على كوبون." });
      if (!["pending", "pending_manual_review"].includes(String(order.status))) {
        return res.status(409).json({ ok: false, error: "لا يمكن استهلاك كوبون لهذا الطلب." });
      }

      const couponQuery = await adminDb.collection("coupons").where("code", "==", normalizedCode).limit(1).get();
      if (couponQuery.empty) return res.status(409).json({ ok: false, error: "الكوبون لم يعد متاحاً." });
      const couponRef = couponQuery.docs[0].ref;

      const result = await adminDb.runTransaction(async (transaction) => {
        const [freshOrderSnapshot, couponSnapshot] = await Promise.all([
          transaction.get(orderRef),
          transaction.get(couponRef),
        ]);
        if (!freshOrderSnapshot.exists || !couponSnapshot.exists) throw new Error("COUPON_OR_ORDER_NOT_FOUND");
        const freshOrder = freshOrderSnapshot.data()!;
        const coupon = couponSnapshot.data()!;
        if (freshOrder.userId !== req.verifiedUser!.uid ||
            String(freshOrder.couponCode || "").trim().toUpperCase() !== normalizedCode ||
            !["pending", "pending_manual_review"].includes(String(freshOrder.status))) {
          throw new Error("ORDER_NOT_ELIGIBLE");
        }
        if (freshOrder.couponRedemptionCompleted === true) return { alreadyRedeemed: true };

        const now = new Date();
        const expiryDate = typeof coupon.expiryDate === "string" ? new Date(coupon.expiryDate) : null;
        const usageLimit = typeof coupon.usageLimit === "number" ? coupon.usageLimit : 0;
        const usageCount = typeof coupon.usageCount === "number" ? coupon.usageCount : 0;
        const usedBy = Array.isArray(coupon.usedBy) ? coupon.usedBy : [];
        const couponType = coupon.type === "percentage" ? "percentage" : coupon.type === "fixed" ? "fixed" : null;
        const couponValue = typeof coupon.value === "number" ? coupon.value : 0;
        const subtotal = typeof freshOrder.subtotal === "number" ? freshOrder.subtotal : NaN;
        const recordedDiscount = typeof freshOrder.discountAmount === "number" ? freshOrder.discountAmount : NaN;
        const expectedDiscount = couponType === "percentage"
          ? Math.min(subtotal, (subtotal * couponValue) / 100)
          : couponType === "fixed" ? Math.min(subtotal, couponValue) : NaN;
        if (coupon.active !== true ||
            !couponType || !Number.isFinite(couponValue) || couponValue <= 0 ||
            !Number.isFinite(subtotal) || subtotal <= 0 ||
            !Number.isFinite(recordedDiscount) || recordedDiscount <= 0 ||
            Math.abs(recordedDiscount - expectedDiscount) > 0.02 ||
            (expiryDate && Number.isFinite(expiryDate.getTime()) && expiryDate < new Date(now.setHours(0, 0, 0, 0))) ||
            (usageLimit > 0 && usageCount >= usageLimit) ||
            usedBy.includes(req.verifiedUser!.uid)) {
          throw new Error("COUPON_NO_LONGER_AVAILABLE");
        }

        const audience = typeof coupon.audience === "string" ? coupon.audience : "all_users";
        if (audience === "first_order" || audience === "new_users") {
          const userOrders = await transaction.get(
            adminDb.collection("orders").where("userId", "==", req.verifiedUser!.uid)
          );
          const hasEarlierOrder = userOrders.docs.some((candidate) =>
            candidate.id !== orderRef.id &&
            !["rejected", "ai_rejected"].includes(String(candidate.data().status))
          );
          if (hasEarlierOrder) throw new Error("COUPON_NO_LONGER_AVAILABLE");
        }

        transaction.update(couponRef, {
          usageCount: usageCount + 1,
          usedBy: [...usedBy, req.verifiedUser!.uid],
          updatedAt: new Date().toISOString(),
        });
        transaction.update(orderRef, {
          couponRedemptionCompleted: true,
          couponRedeemedAt: new Date().toISOString(),
        });
        return { alreadyRedeemed: false };
      });

      return res.status(200).json({ ok: true, redeemed: true, alreadyRedeemed: result.alreadyRedeemed });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const status = message === "ORDER_NOT_ELIGIBLE" ? 409 : message === "COUPON_NO_LONGER_AVAILABLE" ? 409 : message === "COUPON_OR_ORDER_NOT_FOUND" ? 404 : 503;
      return res.status(status).json({
        ok: false,
        error: status === 409 ? "تعذر استهلاك الكوبون لهذا الطلب؛ تحقق من صلاحية الكوبون." : "تعذر تسجيل استخدام الكوبون بأمان.",
      });
    }
  });

  app.post("/api/orders/:id/approve", verifyAdminBearerToken, async (req, res) => {
    const paramsParsed = approveOrderParamsSchema.safeParse(req.params);
    if (!paramsParsed.success) {
      return res.status(400).json({ error: "معرّف الطلب غير صالح" });
    }

    const bodyParsed = approveOrderNotifySchema.safeParse(req.body ?? {});
    if (!bodyParsed.success) {
      return res.status(400).json({
        error: "بيانات الإشعار غير صالحة",
        details: bodyParsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await onOrderApproved({
      id: paramsParsed.data.id,
      customerName: bodyParsed.data.customerName,
      email: bodyParsed.data.email || undefined,
      notificationSent: bodyParsed.data.notificationSent,
    });

    return res.status(200).json({ ok: true, status: "approved", notifyResult });
  });

  const handleTicketEmailNotification = async (req: Request, res: Response) => {
    const parsed = ticketEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: "نص التذكرة مطلوب",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await onSupportTicketCreated({
      ticketId: parsed.data.ticketId,
      customerEmail: parsed.data.customerEmail,
      issue: parsed.data.issue,
      createdAt: parsed.data.createdAt,
    });

    if (!notifyResult.sent) {
      const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار التذكرة بالبريد الإلكتروني.";
      return res.status(200).json({
        ok: false,
        message: errMsg,
        error: errMsg,
        notifyResult,
      });
    }

    return res.status(200).json({
      ok: true,
      message: "تم إرسال الإشعار إلى البريد الإلكتروني.",
      notifyResult,
    });
  };

  app.post("/api/tickets", contactLimiter, requireGoogleAuth, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createTicketSchema.safeParse(req.body ?? {});
    if (!parsed.success || !req.verifiedUser) {
      return res.status(400).json({
        ok: false,
        error: "يرجى كتابة وصف المشكلة بشكل صحيح.",
        details: parsed.success ? undefined : parsed.error.flatten().fieldErrors,
      });
    }

    const adminDb = getFirebaseAdminDb();
    if (!adminDb) {
      return res.status(503).json({
        ok: false,
        error: "خدمة التذاكر غير مهيأة على الخادم حالياً.",
      });
    }

    const uid = req.verifiedUser.uid;
    const emailLower = normalizeTicketEmail(req.verifiedUser.email);
    if (!emailLower) {
      return res.status(400).json({
        ok: false,
        error: "لا يوجد بريد إلكتروني موثّق مرتبط بالحساب.",
      });
    }

    const customerName = (parsed.data.customerName || req.verifiedUser.name || "").trim().slice(0, 120);
    const issue = parsed.data.issue.trim().slice(0, 2000);
    const now = new Date();
    const dateKey = getRiyadhDateKey(now);
    const lockId = buildDailyTicketLockId(emailLower, now);
    const bypassDailyLock = isFounderTicketBypassEnabled(emailLower);
    const ticketId = `TKT-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;

    try {
      await adminDb.runTransaction(async (transaction) => {
        const userRef = adminDb.collection("users").doc(uid);
        const lockRef = adminDb.collection("ticket_daily_locks").doc(lockId);
        const ticketRef = adminDb.collection("tickets").doc(ticketId);

        const [userSnap, lockSnap] = await Promise.all([
          transaction.get(userRef),
          bypassDailyLock ? Promise.resolve(null) : transaction.get(lockRef),
        ]);

        if (emailLower !== "albladymsm@gmail.com" && userSnap.exists) {
          const userData = userSnap.data() as Record<string, unknown> | undefined;
          if (isUserRecordBanned(userData)) {
            throw new Error("USER_BANNED");
          }
        }

        if (!bypassDailyLock && lockSnap && lockSnap.exists) {
          throw new Error("DAILY_LIMIT_REACHED");
        }

        transaction.set(ticketRef, {
          id: ticketId,
          userId: uid,
          customerEmail: emailLower,
          customerName,
          issue,
          status: "مفتوحة",
          adminReply: "",
          createdAt: FieldValue.serverTimestamp(),
        });

        if (!bypassDailyLock) {
          transaction.set(lockRef, {
            email: emailLower,
            userId: uid,
            dateKey,
            ticketId,
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      });

      const createdAtIso = now.toISOString();
      const ticket = {
        id: ticketId,
        userId: uid,
        customerEmail: emailLower,
        customerName,
        issue,
        status: "مفتوحة",
        adminReply: "",
        repliedAt: "",
        createdAt: createdAtIso,
      };

      void onSupportTicketCreated({
        ticketId,
        customerEmail: emailLower,
        issue,
        createdAt: createdAtIso,
      }).catch((err) => {
        console.error("Failed to send new ticket email notification:", err);
      });

      return res.status(201).json({
        ok: true,
        ticket,
        bypassedDailyLock: bypassDailyLock,
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "USER_BANNED") {
        return res.status(403).json({
          ok: false,
          code: "USER_BANNED",
          error: "هذا الحساب موقوف عن استخدام خدمات المتجر.",
        });
      }
      if (code === "DAILY_LIMIT_REACHED") {
        return res.status(429).json({
          ok: false,
          code: "DAILY_LIMIT_REACHED",
          error: TICKET_DAILY_LIMIT_MESSAGE_AR,
        });
      }
      console.error("Failed creating ticket transaction:", error);
      return res.status(503).json({
        ok: false,
        code: "TICKET_CREATE_FAILED",
        error: "تعذر حفظ التذكرة حالياً. يرجى المحاولة لاحقاً.",
        ...(emailLower === "albladymsm@gmail.com"
          ? { debug: error instanceof Error ? error.message : String(error) }
          : {}),
      });
    }
  });

  app.post("/api/notifications/ticket-email", contactLimiter, handleTicketEmailNotification);

  app.post("/api/notifications/owner-email", contactLimiter, requireGoogleAuthForPendingOrder, async (req: Request, res: Response) => {
    if (req.body?.type === "pending_order") {
      const parsedOrder = ownerPendingOrderSchema.safeParse(req.body);
      if (!parsedOrder.success) {
        return res.status(400).json({
          ok: false,
          error: "بيانات إشعار الطلب غير صالحة",
          details: parsedOrder.error.flatten().fieldErrors,
        });
      }

      const { order } = parsedOrder.data;
      const notifyResult = await notifyPendingOrderByEmail({
        id: order.id,
        customerName: order.customerName || order.customerEmail || "عميل",
        customerEmail: order.customerEmail || "-",
        productName: order.bookTitle || order.productName || "منتج رقمي",
        amount: order.amount,
        currency: order.currency,
      });

      if (!notifyResult.sent) {
        const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار الطلب الجديد.";
        return res.status(200).json({ ok: false, message: errMsg, error: errMsg, notifyResult });
      }

      return res.status(200).json({
        ok: true,
        message: "تم إرسال الإشعار إلى البريد الإلكتروني.",
        notifyResult,
      });
    }

    return handleTicketEmailNotification(req, res);
  });

  app.post("/api/notifications/ticket-reply-email", verifyAdminBearerToken, contactLimiter, async (req: Request, res: Response) => {
    const parsed = ticketReplyEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: "بيانات بريد الرد على التذكرة غير صالحة",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await sendTicketReplyEmail({
      to: parsed.data.to,
      ticketId: parsed.data.ticketId,
      issue: parsed.data.issue,
      reply: parsed.data.reply,
      subject: parsed.data.subject,
    });

    if (!notifyResult.sent) {
      const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار الرد إلى بريد العميل.";
      return res.status(200).json({ ok: false, message: errMsg, error: errMsg, notifyResult });
    }

    return res.status(200).json({
      ok: true,
      message: `تم الرد على رقم التذكرة ${parsed.data.ticketId}`,
      notifyResult,
    });
  });

  app.post(
    "/api/notifications/pending-order-email",
    requireGoogleAuth,
    contactLimiter,
    async (req: AuthenticatedRequest, res) => {
      const parsed = pendingOrderEmailSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({
          ok: false,
          error: "بيانات إشعار الطلب غير صالحة",
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const notifyResult = await notifyPendingOrderByEmail({
        id: parsed.data.orderId,
        customerName: req.verifiedUser?.name || "عميل",
        customerEmail: req.verifiedUser?.email || "-",
        productName: parsed.data.productName,
        amount: parsed.data.amount,
        currency: parsed.data.currency,
      });

      if (!notifyResult.sent) {
        const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار الطلب.";
        return res.status(200).json({ ok: false, message: errMsg, error: errMsg, notifyResult });
      }

      return res.status(200).json({ ok: true, notifyResult });
    }
  );

  // Unified /api/email/* endpoints
  app.get("/api/email/verify", verifyAdminBearerToken, async (_req: Request, res: Response) => {
    const status = await verifySmtpConnection();
    return res.status(status.ok ? 200 : 500).json(status);
  });

  app.post("/api/email/new-ticket", contactLimiter, handleTicketEmailNotification);

  app.post("/api/email/new-order", requireGoogleAuth, contactLimiter, async (req: AuthenticatedRequest, res: Response) => {
    const parsed = apiNewOrderEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        message: "بيانات الطلب غير صالحة",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await notifyPendingOrderByEmail({
      id: parsed.data.orderId,
      customerName: parsed.data.customerName || parsed.data.customerEmail || "عميل",
      customerEmail: parsed.data.customerEmail || "-",
      productName: parsed.data.bookTitle || "منتج رقمي",
      amount: parsed.data.amount ?? "-",
      currency: parsed.data.currency,
    });

    if (!notifyResult.sent) {
      const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار الطلب الجديد.";
      return res.status(200).json({ ok: false, message: errMsg, error: errMsg, notifyResult });
    }

    return res.status(200).json({ ok: true, notifyResult });
  });

  app.post("/api/email/order-approved", verifyAdminBearerToken, contactLimiter, async (req: Request, res: Response) => {
    const parsed = apiOrderApprovedEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        message: "بريد الزبون غير متوفر أو غير صالح",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await onOrderApproved({
      id: parsed.data.orderId,
      email: parsed.data.to,
      customerName: parsed.data.customerName,
      bookTitle: parsed.data.bookTitle,
      amount: parsed.data.amount,
      notificationSent: false,
    });

    if (!notifyResult.sent) {
      const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار الموافقة للزبون.";
      return res.status(200).json({ ok: false, message: errMsg, error: errMsg, notifyResult });
    }

    return res.status(200).json({ ok: true, notifyResult });
  });

  app.post("/api/email/ticket-reply", verifyAdminBearerToken, contactLimiter, async (req: Request, res: Response) => {
    const parsed = ticketReplyEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        message: "بيانات الرد ناقصة أو غير صالحة",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await sendTicketReplyEmail({
      to: parsed.data.to,
      ticketId: parsed.data.ticketId,
      issue: parsed.data.issue,
      reply: parsed.data.reply,
      subject: parsed.data.subject,
    });

    if (!notifyResult.sent) {
      const errMsg = notifyResult.error || notifyResult.reason || "فشل إرسال إشعار الرد إلى بريد العميل.";
      return res.status(200).json({ ok: false, message: errMsg, error: errMsg, notifyResult });
    }

    return res.status(200).json({
      ok: true,
      message: `تم الرد على رقم التذكرة ${parsed.data.ticketId}`,
      notifyResult,
    });
  });

  app.post("/api/email/promo-offer", verifyAdminBearerToken, contactLimiter, async (req: Request, res: Response) => {
    const parsed = promoOfferEmailSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        message: "يرجى إدخال عنوان العرض وتفاصيله ووجود بريد زبون واحد على الأقل.",
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const notifyResult = await sendPromoOfferEmails({
      offerTitle: parsed.data.offerTitle,
      offerDetails: parsed.data.offerDetails,
      recipients: parsed.data.recipients,
    });

    if (notifyResult.count === 0) {
      return res.status(400).json({
        ok: false,
        message: "لا توجد إيميلات زبائن محفوظة",
      });
    }

    if (!notifyResult.sent) {
      const errMsg = notifyResult.error || notifyResult.reason || "تعذر إرسال البريد الإلكتروني.";
      return res.status(200).json({
        ok: false,
        count: notifyResult.count,
        message: errMsg,
        error: errMsg,
        notifyResult,
      });
    }

    return res.status(200).json({
      ok: true,
      count: notifyResult.count,
      message: `تم إرسال إشعار العرض الجديد إلى ${notifyResult.count} بريد بنجاح.`,
      notifyResult,
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // In production, server.cjs is in the dist folder, and we run from root.
    const distPath = path.resolve(process.cwd(), "dist");
    
    // Serve static files from dist
    app.use(express.static(distPath));
    
    // SPA fallback: Serve index.html for ALL other routes in production
    // For Express 5, use *all for catch-all
    app.get("*all", (req, res) => {
      // Logic for SPA: send index.html if file not found
      const indexPath = path.join(distPath, "index.html");
      res.sendFile(indexPath, (err) => {
        if (err) {
          console.error(`Error serving index.html from ${indexPath}. Error:`, err);
          if (!res.headersSent) {
            res.status(500).send("Server Error: Missing index.html");
          }
        }
      });
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
  });
}

startServer();
