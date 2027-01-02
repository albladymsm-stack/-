import { readFileSync } from "node:fs";
import path from "node:path";
import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { z } from "zod";

const FOUNDER_EMAIL = "albladymsm@gmail.com";
const DEFAULT_PROJECT_ID = "gen-lang-client-0925689310";
const DEFAULT_DATABASE_ID = "ai-studio-33e0a5c3-d98f-4bb6-a0b3-1e06569f2763";
const TICKET_DAILY_TIMEZONE = "Asia/Riyadh";
const TICKET_DAILY_LIMIT_MESSAGE_AR =
  "عذراً، مسموح بفتح تذكرة دعم فني واحدة فقط يومياً لكل بريد إلكتروني (بتوقيت الرياض). يمكنك المحاولة غداً.";

function getRiyadhDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TICKET_DAILY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function normalizeTicketEmail(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

function buildDailyTicketLockId(email: string, date: Date = new Date()): string {
  return `${normalizeTicketEmail(email)}_${getRiyadhDateKey(date)}`;
}

function isFounderTicketBypassEnabled(email: string): boolean {
  return (
    normalizeTicketEmail(email) === FOUNDER_EMAIL &&
    String(process.env.TICKET_DAILY_LIMIT_BYPASS_FOUNDER || "").trim().toLowerCase() === "true"
  );
}

function isUserRecordBanned(userData?: Record<string, unknown> | null): boolean {
  if (!userData) return false;
  return (
    userData.isBanned === true ||
    userData.emailBanned === true ||
    userData.deviceBanned === true
  );
}

interface ServerlessRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ServerlessResponse {
  status: (code: number) => ServerlessResponse;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

const createTicketSchema = z.object({
  issue: z.string().trim().min(1, "نص التذكرة مطلوب").max(2000, "نص التذكرة طويل جداً"),
  customerName: z.string().trim().max(120).optional().default(""),
});

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  let fileConfig: FirebaseAppletConfig = {};
  try {
    const raw = readFileSync(path.join(process.cwd(), "firebase-applet-config.json"), "utf8");
    fileConfig = JSON.parse(raw) as FirebaseAppletConfig;
  } catch {
    // Fallback to environment variables or hardcoded project defaults
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    fileConfig.projectId?.trim() ||
    DEFAULT_PROJECT_ID;
  const databaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    fileConfig.firestoreDatabaseId?.trim() ||
    DEFAULT_DATABASE_ID;

  return { projectId, databaseId };
}

function parseServiceAccount(rawValue: string): Record<string, unknown> {
  const trimmed = rawValue.trim();
  const unwrapped =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1)
      : trimmed;

  const parsed = JSON.parse(unwrapped) as Record<string, unknown>;
  if (typeof parsed.private_key === "string") {
    parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  }
  return parsed;
}

function getFirebaseAdminResources() {
  const { projectId, databaseId } = loadFirebaseConfig();
  if (!projectId || projectId === "remixed-project-id") {
    throw new Error("MISSING_FIREBASE_PROJECT_ID");
  }

  const app = getApps().length
    ? getApp()
    : (() => {
        const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
        if (!serviceAccountJson || !serviceAccountJson.trim()) {
          throw new Error("MISSING_FIREBASE_SERVICE_ACCOUNT_JSON");
        }
        const serviceAccount = parseServiceAccount(serviceAccountJson);
        return initializeApp({
          credential: cert(serviceAccount as Parameters<typeof cert>[0]),
          projectId,
        });
      })();

  return {
    adminAuth: getAuth(app),
    adminDb: getFirestore(app, databaseId),
  };
}

function getHeader(req: ServerlessRequest, name: string): string {
  const target = name.toLowerCase();
  const value = req.headers[target] ?? req.headers[name];
  if (Array.isArray(value)) return value[0] || "";
  return typeof value === "string" ? value : "";
}

function parseJsonBody(body: unknown): unknown {
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return null;
    }
  }
  return body ?? {};
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      ok: false,
      code: "METHOD_NOT_ALLOWED",
      error: "الطريقة غير مدعومة.",
    });
  }

  const authHeader = getHeader(req, "authorization");
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
  if (!token) {
    return res.status(401).json({
      ok: false,
      code: "MISSING_AUTH_TOKEN",
      requireLogin: true,
      error: "يجب تسجيل الدخول عبر جوجل أولاً لفتح تذكرة دعم فني.",
    });
  }

  let resources: ReturnType<typeof getFirebaseAdminResources>;
  try {
    resources = getFirebaseAdminResources();
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "INIT_ERROR";
    const safeCode =
      errMsg === "MISSING_FIREBASE_SERVICE_ACCOUNT_JSON" || errMsg === "MISSING_FIREBASE_PROJECT_ID"
        ? errMsg
        : "FIREBASE_ADMIN_INIT_FAILED";
    console.error("Failed initializing Firebase Admin in /api/tickets:", safeCode);
    return res.status(503).json({
      ok: false,
      code: safeCode,
      error: "خدمة التذاكر غير مهيأة على الخادم حالياً.",
    });
  }

  const { adminAuth, adminDb } = resources;

  let uid = "";
  let emailLower = "";
  let tokenName = "";
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    uid = decoded.uid;
    emailLower = normalizeTicketEmail(decoded.email);
    tokenName = String(decoded.name || decoded.email || "عميل");
  } catch (err) {
    const errCode = (err as { code?: string })?.code || "INVALID_ID_TOKEN";
    console.error("verifyIdToken failed in /api/tickets:", errCode);
    return res.status(401).json({
      ok: false,
      code: errCode,
      requireLogin: true,
      error: "جلسة تسجيل الدخول غير صالحة، يرجى تسجيل الدخول عبر جوجل.",
    });
  }

  if (!emailLower) {
    return res.status(400).json({
      ok: false,
      code: "MISSING_VERIFIED_EMAIL",
      error: "لا يوجد بريد إلكتروني موثّق مرتبط بالحساب.",
    });
  }

  const parsed = createTicketSchema.safeParse(parseJsonBody(req.body));
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
      code: "INVALID_TICKET_BODY",
      error: "يرجى كتابة وصف المشكلة بشكل صحيح.",
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const customerName = (parsed.data.customerName || tokenName).trim().slice(0, 120);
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

      if (emailLower !== FOUNDER_EMAIL && userSnap.exists) {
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

    return res.status(201).json({
      ok: true,
      ticket: {
        id: ticketId,
        userId: uid,
        customerEmail: emailLower,
        customerName,
        issue,
        status: "مفتوحة",
        adminReply: "",
        repliedAt: "",
        createdAt: now.toISOString(),
      },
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
    const firestoreCode = String((error as { code?: unknown })?.code || "TICKET_CREATE_FAILED");
    console.error("Failed creating ticket transaction in /api/tickets:", firestoreCode);
    return res.status(503).json({
      ok: false,
      code: firestoreCode,
      error: "تعذر حفظ التذكرة حالياً. يرجى المحاولة لاحقاً.",
      ...(emailLower === FOUNDER_EMAIL
        ? { debug: (error instanceof Error ? error.message : String(error)).slice(0, 180) }
        : {}),
    });
  }
}
