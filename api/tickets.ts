import { createSign, createVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const FOUNDER_EMAIL = "albladymsm@gmail.com";
const DEFAULT_PROJECT_ID = "gen-lang-client-0925689310";
const DEFAULT_DATABASE_ID = "ai-studio-33e0a5c3-d98f-4bb6-a0b3-1e06569f2763";
const TICKET_DAILY_TIMEZONE = "Asia/Riyadh";
const TICKET_DAILY_LIMIT_MESSAGE_AR =
  "عذراً، مسموح بفتح تذكرة دعم فني واحدة فقط يومياً لكل بريد إلكتروني (بتوقيت الرياض). يمكنك المحاولة غداً.";

const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const DEFAULT_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATASTORE_SCOPE = "https://www.googleapis.com/auth/datastore";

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

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
  project_id?: string;
}

interface VerifiedTokenClaims {
  uid: string;
  email: string;
  name: string;
}

let cachedCerts: { map: Record<string, string>; expiresAt: number } | null = null;
let cachedAccessToken: { token: string; expiresAt: number; clientEmail: string } | null = null;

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

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  let fileProjectId = "";
  let fileDatabaseId = "";
  try {
    const raw = readFileSync(path.join(process.cwd(), "firebase-applet-config.json"), "utf8");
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

function parseServiceAccount(): ServiceAccount {
  const rawValue = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawValue || !rawValue.trim()) {
    throw new Error("MISSING_FIREBASE_SERVICE_ACCOUNT_JSON");
  }

  const trimmed = rawValue.trim();
  const unwrapped =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1)
      : trimmed;

  const parsed = JSON.parse(unwrapped) as Partial<ServiceAccount>;
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("INVALID_FIREBASE_SERVICE_ACCOUNT_JSON");
  }

  return {
    client_email: String(parsed.client_email).trim(),
    private_key: String(parsed.private_key).replace(/\\n/g, "\n"),
    token_uri: parsed.token_uri ? String(parsed.token_uri).trim() : DEFAULT_OAUTH_TOKEN_URL,
    project_id: parsed.project_id ? String(parsed.project_id).trim() : undefined,
  };
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.map;
  }

  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`CERTS_FETCH_FAILED_${resp.status}`);
  }
  const map = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedCerts = { map, expiresAt: now + ttlMs };
  return map;
}

async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId: string
): Promise<VerifiedTokenClaims> {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("auth/invalid-id-token-format");
  }
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlDecode(headerB64).toString("utf8")) as { alg?: string; kid?: string };
    payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new Error("auth/invalid-id-token-json");
  }

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("auth/invalid-id-token-header");
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error("auth/invalid-id-token-kid");
  }

  const verifier = createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(certPem, base64UrlDecode(sigB64));
  if (!signatureOk) {
    throw new Error("auth/invalid-id-token-signature");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = Number(payload.exp);
  const iat = Number(payload.iat);
  const aud = String(payload.aud || "");
  const iss = String(payload.iss || "");
  const sub = String(payload.sub || "");
  const email = normalizeTicketEmail(typeof payload.email === "string" ? payload.email : "");

  if (aud !== expectedProjectId) {
    throw new Error("auth/invalid-id-token-aud");
  }
  if (iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error("auth/invalid-id-token-iss");
  }
  if (!Number.isFinite(exp) || exp <= nowSec) {
    throw new Error("auth/id-token-expired");
  }
  if (!Number.isFinite(iat) || iat > nowSec + 300) {
    throw new Error("auth/invalid-id-token-iat");
  }
  if (!sub) {
    throw new Error("auth/invalid-id-token-sub");
  }

  return {
    uid: sub,
    email,
    name: String(payload.name || email || "عميل"),
  };
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string> {
  const now = Date.now();
  if (
    cachedAccessToken &&
    cachedAccessToken.clientEmail === sa.client_email &&
    cachedAccessToken.expiresAt > now + 60_000
  ) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(now / 1000);
  const tokenUrl = sa.token_uri || DEFAULT_OAUTH_TOKEN_URL;
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: DATASTORE_SCOPE,
      aud: tokenUrl,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const signingInput = `${header}.${claims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(sa.private_key));
  const assertion = `${signingInput}.${signature}`;

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const resp = await fetch(tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!resp.ok || !data.access_token) {
    throw new Error(`OAUTH_TOKEN_FAILED_${data.error || resp.status}`);
  }

  const expiresInMs = Math.max(60, Number(data.expires_in || 3600)) * 1000;
  cachedAccessToken = {
    token: data.access_token,
    expiresAt: now + expiresInMs,
    clientEmail: sa.client_email,
  };
  return data.access_token;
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

    const { projectId, databaseId } = loadFirebaseConfig();

    let verified: VerifiedTokenClaims;
    try {
      verified = await verifyFirebaseIdToken(token, projectId);
    } catch (err) {
      const errCode = err instanceof Error ? err.message : "auth/invalid-id-token";
      console.error("ID token verification failed in /api/tickets:", errCode);
      return sendJson(res, 401, {
        ok: false,
        code: errCode,
        requireLogin: true,
        error: "جلسة تسجيل الدخول غير صالحة، يرجى تسجيل الدخول عبر جوجل.",
      });
    }

    const emailLower = verified.email;
    if (!emailLower) {
      return sendJson(res, 400, {
        ok: false,
        code: "MISSING_VERIFIED_EMAIL",
        error: "لا يوجد بريد إلكتروني موثّق مرتبط بالحساب.",
      });
    }

    const body = parseJsonBody(req.body);
    const issue = typeof body.issue === "string" ? body.issue.trim().slice(0, 2000) : "";
    const customerNameInput =
      typeof body.customerName === "string" ? body.customerName.trim().slice(0, 120) : "";
    if (!issue) {
      return sendJson(res, 400, {
        ok: false,
        code: "INVALID_TICKET_BODY",
        error: "يرجى كتابة وصف المشكلة بشكل صحيح.",
      });
    }

    let accessToken: string;
    try {
      const sa = parseServiceAccount();
      accessToken = await getGoogleAccessToken(sa);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const safeCode =
        rawMsg === "MISSING_FIREBASE_SERVICE_ACCOUNT_JSON" ||
        rawMsg === "INVALID_FIREBASE_SERVICE_ACCOUNT_JSON" ||
        rawMsg.startsWith("OAUTH_TOKEN_FAILED_")
          ? rawMsg
          : "SERVICE_ACCOUNT_INIT_FAILED";
      console.error("Service account auth failed in /api/tickets:", safeCode);
      return sendJson(res, 503, {
        ok: false,
        code: safeCode,
        error: "خدمة التذاكر غير مهيأة على الخادم حالياً.",
        ...(emailLower === FOUNDER_EMAIL ? { debug: rawMsg.slice(0, 160) } : {}),
      });
    }

    const baseDocsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(databaseId)}/documents`;

    // Check ban status for non-founder users
    if (emailLower !== FOUNDER_EMAIL) {
      try {
        const userResp = await fetch(`${baseDocsUrl}/users/${encodeURIComponent(verified.uid)}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (userResp.status !== 404 && !userResp.ok) {
          return sendJson(res, 503, {
            ok: false,
            code: `USER_CHECK_FAILED_${userResp.status}`,
            error: "تعذر التحقق من حالة الحساب حالياً.",
          });
        }
        if (userResp.ok) {
          const userDoc = (await userResp.json()) as {
            fields?: Record<string, { booleanValue?: boolean }>;
          };
          const f = userDoc.fields || {};
          if (
            f.isBanned?.booleanValue === true ||
            f.emailBanned?.booleanValue === true ||
            f.deviceBanned?.booleanValue === true
          ) {
            return sendJson(res, 403, {
              ok: false,
              code: "USER_BANNED",
              error: "هذا الحساب موقوف عن استخدام خدمات المتجر.",
            });
          }
        }
      } catch (err) {
        console.error("Ban check failed in /api/tickets:", err instanceof Error ? err.message : err);
        return sendJson(res, 503, {
          ok: false,
          code: "USER_CHECK_ERROR",
          error: "تعذر التحقق من حالة الحساب حالياً.",
        });
      }
    }

    const customerName = (customerNameInput || verified.name).trim().slice(0, 120);
    const now = new Date();
    const nowIso = now.toISOString();
    const dateKey = getRiyadhDateKey(now);
    const lockId = buildDailyTicketLockId(emailLower, now);
    const bypassDailyLock = isFounderTicketBypassEnabled(emailLower);
    const ticketId = `TKT-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

    const docPrefix = `projects/${projectId}/databases/${databaseId}/documents`;
    const writes: Array<Record<string, unknown>> = [
      {
        update: {
          name: `${docPrefix}/tickets/${ticketId}`,
          fields: {
            id: { stringValue: ticketId },
            userId: { stringValue: verified.uid },
            customerEmail: { stringValue: emailLower },
            customerName: { stringValue: customerName },
            issue: { stringValue: issue },
            status: { stringValue: "مفتوحة" },
            adminReply: { stringValue: "" },
            createdAt: { timestampValue: nowIso },
          },
        },
        currentDocument: { exists: false },
      },
    ];

    if (!bypassDailyLock) {
      writes.push({
        update: {
          name: `${docPrefix}/ticket_daily_locks/${lockId}`,
          fields: {
            email: { stringValue: emailLower },
            userId: { stringValue: verified.uid },
            dateKey: { stringValue: dateKey },
            ticketId: { stringValue: ticketId },
            createdAt: { timestampValue: nowIso },
          },
        },
        currentDocument: { exists: false },
      });
    }

    const commitResp = await fetch(`${baseDocsUrl}:commit`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ writes }),
    });

    if (!commitResp.ok) {
      const errJson = (await commitResp.json().catch(() => ({}))) as {
        error?: { code?: number; status?: string; message?: string };
      };
      const statusText = String(errJson.error?.status || "");
      const messageText = String(errJson.error?.message || "");
      if (
        commitResp.status === 409 ||
        statusText === "ALREADY_EXISTS" ||
        statusText === "FAILED_PRECONDITION" ||
        messageText.includes("ALREADY_EXISTS")
      ) {
        return sendJson(res, 429, {
          ok: false,
          code: "DAILY_LIMIT_REACHED",
          error: TICKET_DAILY_LIMIT_MESSAGE_AR,
        });
      }
      console.error("Firestore REST commit failed in /api/tickets:", commitResp.status, statusText);
      return sendJson(res, 503, {
        ok: false,
        code: statusText || `FIRESTORE_HTTP_${commitResp.status}`,
        error: "تعذر حفظ التذكرة حالياً. يرجى المحاولة لاحقاً.",
        ...(emailLower === FOUNDER_EMAIL ? { debug: messageText.slice(0, 160) } : {}),
      });
    }

    return sendJson(res, 201, {
      ok: true,
      ticket: {
        id: ticketId,
        userId: verified.uid,
        customerEmail: emailLower,
        customerName,
        issue,
        status: "مفتوحة",
        adminReply: "",
        repliedAt: "",
        createdAt: nowIso,
      },
      bypassedDailyLock: bypassDailyLock,
    });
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
