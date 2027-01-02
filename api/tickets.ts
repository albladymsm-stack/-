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
  status?: (code: number) => ServerlessResponse;
  json?: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
  statusCode?: number;
  end?: (chunk?: string) => void;
}

function sendJson(res: ServerlessResponse, statusCode: number, payload: Record<string, unknown>) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  if (typeof res.end === "function") {
    res.end(JSON.stringify(payload));
  }
}

function getHeader(req: ServerlessRequest, name: string): string {
  const headers = req.headers || {};
  const target = name.toLowerCase();
  const value = headers[target] ?? headers[name];
  if (Array.isArray(value)) return value[0] || "";
  return typeof value === "string" ? value : "";
}

function parseJsonBody(body: unknown): Record<string, unknown> {
  if (typeof body === "string") {
    try {
      const parsed = JSON.parse(body);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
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

async function loadFirebaseConfig(): Promise<{ projectId: string; databaseId: string }> {
  let fileProjectId = "";
  let fileDatabaseId = "";
  try {
    const [{ readFileSync }, pathMod] = await Promise.all([
      import("node:fs"),
      import("node:path"),
    ]);
    const raw = readFileSync(pathMod.default.join(process.cwd(), "firebase-applet-config.json"), "utf8");
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    fileProjectId = String(parsed.projectId || "").trim();
    fileDatabaseId = String(parsed.firestoreDatabaseId || "").trim();
  } catch {
    // Fallback to environment variables or project defaults
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    fileProjectId ||
    DEFAULT_PROJECT_ID;
  const databaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    fileDatabaseId ||
    DEFAULT_DATABASE_ID;

  return { projectId, databaseId };
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return sendJson(res, 405, {
        ok: false,
        code: "METHOD_NOT_ALLOWED",
        error: "الطريقة غير مدعومة.",
      });
    }

    const authHeader = getHeader(req, "authorization");
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
    if (!token) {
      return sendJson(res, 401, {
        ok: false,
        code: "MISSING_AUTH_TOKEN",
        requireLogin: true,
        error: "يجب تسجيل الدخول عبر جوجل أولاً لفتح تذكرة دعم فني.",
      });
    }

    let adminAuth: Awaited<ReturnType<typeof import("firebase-admin/auth").getAuth>>;
    let adminDb: Awaited<ReturnType<typeof import("firebase-admin/firestore").getFirestore>>;
    let FieldValue: typeof import("firebase-admin/firestore").FieldValue;

    try {
      const [{ cert, getApp, getApps, initializeApp }, { getAuth }, firestoreMod, config] =
        await Promise.all([
          import("firebase-admin/app"),
          import("firebase-admin/auth"),
          import("firebase-admin/firestore"),
          loadFirebaseConfig(),
        ]);

      FieldValue = firestoreMod.FieldValue;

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
              projectId: config.projectId,
            });
          })();

      adminAuth = getAuth(app);
      adminDb = firestoreMod.getFirestore(app, config.databaseId);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      const safeCode =
        rawMessage === "MISSING_FIREBASE_SERVICE_ACCOUNT_JSON"
          ? rawMessage
          : "FIREBASE_ADMIN_INIT_FAILED";
      console.error("Failed initializing Firebase Admin in /api/tickets:", safeCode, rawMessage.slice(0, 120));
      return sendJson(res, 503, {
        ok: false,
        code: safeCode,
        error: "خدمة التذاكر غير مهيأة على الخادم حالياً.",
        debug: rawMessage.slice(0, 160),
      });
    }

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
      return sendJson(res, 401, {
        ok: false,
        code: errCode,
        requireLogin: true,
        error: "جلسة تسجيل الدخول غير صالحة، يرجى تسجيل الدخول عبر جوجل.",
      });
    }

    if (!emailLower) {
      return sendJson(res, 400, {
        ok: false,
        code: "MISSING_VERIFIED_EMAIL",
        error: "لا يوجد بريد إلكتروني موثّق مرتبط بالحساب.",
      });
    }

    const body = parseJsonBody(req.body);
    const issue = typeof body.issue === "string" ? body.issue.trim().slice(0, 2000) : "";
    const customerNameInput = typeof body.customerName === "string" ? body.customerName.trim().slice(0, 120) : "";
    if (!issue) {
      return sendJson(res, 400, {
        ok: false,
        code: "INVALID_TICKET_BODY",
        error: "يرجى كتابة وصف المشكلة بشكل صحيح.",
      });
    }

    const customerName = (customerNameInput || tokenName).trim().slice(0, 120);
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

      return sendJson(res, 201, {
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
        return sendJson(res, 403, {
          ok: false,
          code: "USER_BANNED",
          error: "هذا الحساب موقوف عن استخدام خدمات المتجر.",
        });
      }
      if (code === "DAILY_LIMIT_REACHED") {
        return sendJson(res, 429, {
          ok: false,
          code: "DAILY_LIMIT_REACHED",
          error: TICKET_DAILY_LIMIT_MESSAGE_AR,
        });
      }
      const firestoreCode = String((error as { code?: unknown })?.code || "TICKET_CREATE_FAILED");
      console.error("Failed creating ticket transaction in /api/tickets:", firestoreCode);
      return sendJson(res, 503, {
        ok: false,
        code: firestoreCode,
        error: "تعذر حفظ التذكرة حالياً. يرجى المحاولة لاحقاً.",
        ...(emailLower === FOUNDER_EMAIL
          ? { debug: (error instanceof Error ? error.message : String(error)).slice(0, 180) }
          : {}),
      });
    }
  } catch (outerErr) {
    const rawMsg = outerErr instanceof Error ? outerErr.message : String(outerErr);
    console.error("Unhandled exception in /api/tickets:", rawMsg.slice(0, 180));
    return sendJson(res, 500, {
      ok: false,
      code: "UNHANDLED_SERVER_ERROR",
      error: "تعذر حفظ التذكرة حالياً. يرجى المحاولة لاحقاً.",
      debug: rawMsg.slice(0, 160),
    });
  }
}
