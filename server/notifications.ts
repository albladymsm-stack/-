import nodemailer, { type Transporter } from "nodemailer";

export const RECIPIENT_EMAILS = [
  "albladymsm@gmail.com",
  "bjh788822@gmail.com",
];

export interface ApprovedOrderNotificationInput {
  id: string;
  customerName?: string;
  email?: string;
  bookTitle?: string;
  amount?: number | string;
  notificationSent?: boolean;
}

export interface NotificationDispatchResult {
  skipped?: boolean;
  reason?: string;
  sent: boolean;
  channel?: "email";
  error?: string;
}

function stripWrappingQuotes(raw: string | undefined): string {
  if (!raw) return "";
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function normalizeMailUser(raw: string | undefined): string {
  return stripWrappingQuotes(raw).replace(/^mailto:/i, "").trim();
}

function normalizeMailPassword(raw: string | undefined): string {
  return stripWrappingQuotes(raw).replace(/[\s\u200B-\u200D\uFEFF]+/g, "").trim();
}

function isPlaceholderCredential(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    !val ||
    lower.includes("your_") ||
    lower.includes("my_") ||
    lower.includes("example") ||
    lower.includes("ضع_") ||
    lower.includes("changeme") ||
    lower === "password" ||
    lower === "app_password"
  );
}

interface MailerCandidate {
  label: string;
  sender: string;
  pass: string;
  transporter: Transporter;
}

function getMailTransporters(): MailerCandidate[] {
  const candidates: MailerCandidate[] = [];

  const notifyUser = normalizeMailUser(process.env.NOTIFY_EMAIL_USER);
  const notifyPass = normalizeMailPassword(process.env.NOTIFY_EMAIL_PASS);
  if (
    notifyUser &&
    notifyPass &&
    !isPlaceholderCredential(notifyUser) &&
    !isPlaceholderCredential(notifyPass)
  ) {
    candidates.push({
      label: "NOTIFY_EMAIL",
      sender: notifyUser,
      pass: notifyPass,
      transporter: nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: notifyUser,
          pass: notifyPass,
        },
      }),
    });
  }

  const host = stripWrappingQuotes(process.env.SMTP_HOST);
  const user = normalizeMailUser(process.env.SMTP_USER);
  const pass = normalizeMailPassword(process.env.SMTP_PASS);
  const isDuplicatePrimary =
    candidates.length > 0 &&
    candidates[0].sender.toLowerCase() === user.toLowerCase() &&
    candidates[0].pass === pass &&
    !host;

  if (
    !isDuplicatePrimary &&
    user &&
    pass &&
    !isPlaceholderCredential(user) &&
    !isPlaceholderCredential(pass) &&
    (!host || !isPlaceholderCredential(host))
  ) {
    if (!host) {
      candidates.push({
        label: "SMTP_GMAIL",
        sender: user,
        pass,
        transporter: nodemailer.createTransport({
          service: "gmail",
          auth: { user, pass },
        }),
      });
    } else {
      const port = Number(stripWrappingQuotes(process.env.SMTP_PORT) || 465);
      const resolvedPort = Number.isFinite(port) && port > 0 ? port : 465;
      candidates.push({
        label: "SMTP_CUSTOM",
        sender: user,
        pass,
        transporter: nodemailer.createTransport({
          host,
          port: resolvedPort,
          secure: resolvedPort === 465,
          auth: { user, pass },
        }),
      });
    }
  }

  return candidates;
}

function isSmtpAuthError(err: unknown): boolean {
  const errObj = err as { code?: string; responseCode?: number; message?: string };
  const message = String(errObj?.message || "");
  return (
    errObj?.code === "EAUTH" ||
    errObj?.responseCode === 535 ||
    message.includes("535") ||
    message.toLowerCase().includes("invalid login")
  );
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export async function verifySmtpConnection(): Promise<{ ok: boolean; sender?: string; error?: string }> {
  const candidates = getMailTransporters();
  if (candidates.length === 0) {
    return {
      ok: false,
      error: "SMTP_USER/NOTIFY_EMAIL_USER أو SMTP_PASS/NOTIFY_EMAIL_PASS غير موجود في متغيرات البيئة.",
    };
  }

  let lastError = "SMTP verification failed";
  let lastSender = candidates[0].sender;

  for (const mailer of candidates) {
    lastSender = mailer.sender;
    try {
      await mailer.transporter.verify();
      return { ok: true, sender: mailer.sender };
    } catch (err: unknown) {
      const errObj = err as { message?: string };
      lastError = errObj?.message || "SMTP verification failed";
      if (!isSmtpAuthError(err)) {
        return { ok: false, sender: mailer.sender, error: lastError };
      }
    }
  }

  return {
    ok: false,
    sender: lastSender,
    error: `فشل تسجيل الدخول للبريد (${lastSender}): تأكد من تفعيل التحقق بخطوتين واستخدام كلمة مرور التطبيقات (16 حرفاً) من إعدادات أمان Google. (${lastError})`,
  };
}

export async function sendEmailOnlyAlert({
  subject,
  text,
  to = RECIPIENT_EMAILS,
  bcc,
}: {
  subject: string;
  text: string;
  to?: string | string[];
  bcc?: string | string[];
}): Promise<NotificationDispatchResult> {
  const candidates = getMailTransporters();
  if (candidates.length === 0) {
    return {
      sent: false,
      error: "SMTP_USER/NOTIFY_EMAIL_USER أو SMTP_PASS/NOTIFY_EMAIL_PASS غير موجود في متغيرات البيئة.",
    };
  }

  let lastErr: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const mailer = candidates[i];
    const resolvedTo = to === "SELF" ? mailer.sender : to;

    try {
      await mailer.transporter.sendMail({
        from: `"متجر كتب البرمجة" <${mailer.sender}>`,
        to: resolvedTo,
        ...(bcc ? { bcc } : {}),
        subject: sanitizeHeaderValue(subject).slice(0, 200),
        text,
      });

      return { sent: true, channel: "email" };
    } catch (err: unknown) {
      lastErr = err;
      const hasNextCandidate = i < candidates.length - 1;
      if (isSmtpAuthError(err) && hasNextCandidate) {
        continue;
      }
      break;
    }
  }

  const errObj = lastErr as { message?: string };
  const message = errObj?.message || "Failed to send email";

  if (isSmtpAuthError(lastErr)) {
    console.warn("Email auth rejected (535): check Gmail App Password configuration.");
    return {
      sent: false,
      error: "فشل تسجيل الدخول للبريد المرسل (535): تأكد من استخدام كلمة مرور التطبيقات (Gmail App Password المكونة من 16 حرفاً بعد تفعيل التحقق بخطوتين) في متغيرات البيئة NOTIFY_EMAIL_PASS أو SMTP_PASS وليس كلمة مرور الحساب العادية.",
    };
  }

  console.warn("Email delivery failed:", message);
  return { sent: false, error: message };
}

/**
 * Sends an order-approval email notification when an admin approves an order.
 * Skips safely if notificationSent is already true or if email env vars are not configured.
 */
export async function onOrderApproved(
  order: ApprovedOrderNotificationInput
): Promise<NotificationDispatchResult> {
  if (order.notificationSent) {
    return {
      skipped: true,
      reason: "تم إرسال الإشعار مسبقاً",
      sent: false,
    };
  }

  if (!order.email?.trim()) {
    return {
      sent: false,
      error: "لا يوجد بريد إلكتروني للعميل",
    };
  }

  const safeOrderId = sanitizeHeaderValue(order.id).slice(0, 64);
  const shortOrderId = safeOrderId.slice(-6).toUpperCase();
  const safeCustomerName = sanitizeHeaderValue(
    order.customerName || "عميلنا العزيز"
  ).slice(0, 80);
  const safeBookTitle = sanitizeHeaderValue(order.bookTitle || "").slice(0, 300);

  return sendEmailOnlyAlert({
    to: sanitizeHeaderValue(order.email),
    subject: `تمت الموافقة على طلب الكتاب (${safeOrderId}) - متجر كتب البرمجة`,
    text:
      `مرحباً ${safeCustomerName}،\n\n` +
      `تمت الموافقة على طلبك رقم #${shortOrderId} (${safeOrderId}) بنجاح.\n` +
      (safeBookTitle ? `الكتاب: ${safeBookTitle}\n` : "") +
      (order.amount !== undefined ? `المبلغ: ${order.amount} ر.س\n` : "") +
      `\nيمكنك الآن تحميل كتبك من قسم "طلباتي" في متجر كتب البرمجة.\n\nشكراً لتسوقك معنا.`,
  });
}

export interface SupportTicketNotificationInput {
  ticketId?: string;
  customerEmail?: string;
  issue: string;
  createdAt?: string;
}

export async function onSupportTicketCreated(
  ticket: SupportTicketNotificationInput
): Promise<NotificationDispatchResult> {
  const safeTicketId = sanitizeHeaderValue(ticket.ticketId || "جديدة").slice(0, 64);
  const safeCustomerEmail = sanitizeHeaderValue(ticket.customerEmail || "-").slice(0, 200);
  const safeIssue = ticket.issue.trim().slice(0, 2000);
  const dateDisplay = ticket.createdAt
    ? sanitizeHeaderValue(ticket.createdAt).slice(0, 64)
    : new Date().toISOString();

  return sendEmailOnlyAlert({
    to: RECIPIENT_EMAILS,
    subject: `تذكرة دعم فني جديدة (${safeTicketId}) - متجر كتب البرمجة`,
    text: `وصلت تذكرة دعم فني جديدة:\n\nرقم التذكرة: ${safeTicketId}\nبريد العميل: ${safeCustomerEmail}\nالتاريخ: ${dateDisplay}\nالمشكلة:\n${safeIssue}`,
  });
}

export interface PendingOrderEmailInput {
  id: string;
  customerName: string;
  customerEmail?: string;
  productName: string;
  amount: number | string;
  currency?: string;
}

export async function notifyPendingOrderByEmail(
  order: PendingOrderEmailInput
): Promise<NotificationDispatchResult> {
  const safeOrderId = sanitizeHeaderValue(order.id).slice(0, 64);
  const safeCustomerName = sanitizeHeaderValue(order.customerName || "عميل").slice(0, 100);
  const safeCustomerEmail = sanitizeHeaderValue(order.customerEmail || "-").slice(0, 200);
  const safeProductName = sanitizeHeaderValue(order.productName || "منتج رقمي").slice(0, 300);
  const safeCurrency = sanitizeHeaderValue(order.currency || "SAR").slice(0, 12);

  return sendEmailOnlyAlert({
    to: RECIPIENT_EMAILS,
    subject: `طلب جديد بانتظار الموافقة (${safeOrderId}) - متجر كتب البرمجة`,
    text: `يوجد طلب جديد بانتظار تأكيدك:\n\nرقم الطلب: ${safeOrderId}\nالعميل: ${safeCustomerName}\nالبريد: ${safeCustomerEmail}\nالمنتج: ${safeProductName}\nالمبلغ: ${order.amount} ${safeCurrency}`,
  });
}

export interface TicketReplyEmailInput {
  to: string;
  ticketId: string;
  issue?: string;
  reply: string;
  subject?: string;
}

export async function sendTicketReplyEmail(
  input: TicketReplyEmailInput
): Promise<NotificationDispatchResult> {
  const safeTo = sanitizeHeaderValue(input.to);
  if (!safeTo) {
    return { sent: false, skipped: true, reason: "لا يوجد بريد إلكتروني للعميل" };
  }

  const safeTicketId = sanitizeHeaderValue(input.ticketId).slice(0, 64);
  const safeSubject = sanitizeHeaderValue(
    input.subject || `تم الرد على رقم التذكرة ${safeTicketId} - متجر كتب البرمجة`
  ).slice(0, 200);
  const safeIssue = (input.issue || "").trim().slice(0, 1500);
  const safeReply = input.reply.trim().slice(0, 2000);

  return sendEmailOnlyAlert({
    to: safeTo,
    subject: safeSubject,
    text:
      `مرحباً،\n\n` +
      `تم الرد على رقم التذكرة ${safeTicketId} من قِبل صاحب متجر كتب البرمجة.\n\n` +
      `رقم التذكرة: ${safeTicketId}\n` +
      (safeIssue ? `مشكلتك:\n${safeIssue}\n\n` : "") +
      `رد صاحب المتجر:\n${safeReply}\n\n` +
      `يمكنك أيضاً متابعة التذكرة في صفحة "ردود التذاكر" داخل المتجر.`,
  });
}

export interface PromoOfferEmailInput {
  offerTitle: string;
  offerDetails: string;
  recipients: string[];
}

export async function sendPromoOfferEmails(
  input: PromoOfferEmailInput
): Promise<NotificationDispatchResult & { count?: number }> {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const cleanList = Array.from(
    new Set(
      (Array.isArray(input.recipients) ? input.recipients : [])
        .map((e) => sanitizeHeaderValue(String(e || "")).toLowerCase())
        .filter((e) => emailRegex.test(e))
    )
  );

  if (cleanList.length === 0) {
    return {
      sent: false,
      skipped: true,
      count: 0,
      reason: "لا توجد إيميلات زبائن محفوظة",
    };
  }

  const safeTitle = sanitizeHeaderValue(input.offerTitle || "عرض خاص").slice(0, 150);
  const safeDetails = String(input.offerDetails || "-").trim().slice(0, 2500);

  const result = await sendEmailOnlyAlert({
    to: "SELF",
    bcc: cleanList,
    subject: `عرض جديد في متجر كتب البرمجة: ${safeTitle}`,
    text: `يوجد عرض جديد الآن في متجر كتب البرمجة!\n\nالعنوان: ${safeTitle}\nالتفاصيل:\n${safeDetails}`,
  });

  return {
    ...result,
    count: cleanList.length,
  };
}
