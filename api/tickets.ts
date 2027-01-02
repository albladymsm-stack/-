import { readFileSync } from "node:fs";
import path from "node:path";
import { cert, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { z } from "zod";
import {
  FOUNDER_EMAIL,
  TICKET_DAILY_LIMIT_MESSAGE_AR,
  buildDailyTicketLockId,
  getRiyadhDateKey,
  isFounderTicketBypassEnabled,
  isUserRecordBanned,
  normalizeTicketEmail,
} from "../server/ticketLock";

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
    // Fallback to environment variables when running outside repo root
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    fileConfig.projectId ||
    "";
  const databaseId =
    process.env.FIREBASE_DATABASE_ID ||
    fileConfig.firestoreDatabaseId ||
    "(default)";

  return { projectId, databaseId };
}

function getFirebaseAdminResources() {
  const { projectId, databaseId } = loadFirebaseConfig();
  if (!projectId || projectId === "remixed-project-id") {
    return null;
  }

  const app = getApps().length
    ? getApp()
    : (() => {
        const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
        if (serviceAccountJson) {
          const serviceAccount = JSON.parse(serviceAccountJson);
          return initializeApp({
            credential: cert(serviceAccount),
            projectId,
          });
        }
        return initializeApp({ projectId });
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
      error: "الطريقة غير مدعومة.",
    });
  }

  const authHeader = getHeader(req, "authorization");
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
  if (!token) {
    return res.status(401).json({
      ok: false,
      requireLogin: true,
      error: "يجب تسجيل الدخول عبر جوجل أولاً لفتح تذكرة دعم فني.",
    });
  }

  let resources: ReturnType<typeof getFirebaseAdminResources>;
  try {
    resources = getFirebaseAdminResources();
  } catch (err) {
    console.error("Failed initializing Firebase Admin in /api/tickets:", err);
    return res.status(503).json({
      ok: false,
      error: "خدمة التذاكر غير مهيأة على الخادم حالياً.",
    });
  }

  if (!resources) {
    return res.status(503).json({
      ok: false,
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
  } catch {
    return res.status(401).json({
      ok: false,
      requireLogin: true,
      error: "جلسة تسجيل الدخول غير صالحة، يرجى تسجيل الدخول عبر جوجل.",
    });
  }

  if (!emailLower) {
    return res.status(400).json({
      ok: false,
      error: "لا يوجد بريد إلكتروني موثّق مرتبط بالحساب.",
    });
  }

  const parsed = createTicketSchema.safeParse(parseJsonBody(req.body));
  if (!parsed.success) {
    return res.status(400).json({
      ok: false,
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
    console.error("Failed creating ticket transaction in /api/tickets:", error);
    return res.status(503).json({
      ok: false,
      code: "TICKET_CREATE_FAILED",
      error: "تعذر حفظ التذكرة حالياً. يرجى المحاولة لاحقاً.",
      ...(emailLower === FOUNDER_EMAIL
        ? { debug: error instanceof Error ? error.message : String(error) }
        : {}),
    });
  }
}
