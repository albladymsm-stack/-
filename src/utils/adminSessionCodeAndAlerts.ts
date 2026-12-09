export const FOUNDER_EMAIL = "albladymsm@gmail.com";
export const MANAGER_EMAIL = "bjh788822@gmail.com";
export const ADMIN_SECRET_CODE = "ADMIN2026";

export const SESSION_PROMOTED_KEY = "session_promoted_admin";
export const PROMOTED_ADMINS_LIST_KEY = "promoted_admins_list";
export const ADMIN_ALERTS_KEY = "admin_promotion_alerts";
export const CUSTOM_CODE_SNIPPETS_KEY = "custom_site_code_snippets";

export interface PromotedAdminEntry {
  id: string;
  email: string;
  name: string;
  promotedAt: string;
  isSessionOnly: boolean;
  isPermanent: boolean;
}

export interface AdminPromotionAlert {
  id: string;
  targetEmails: string[];
  promotedEmail?: string;
  message: string;
  createdAt: string;
  readBy: string[];
}

export interface CodeValidationResult {
  valid: boolean;
  error: string | null;
  message?: string;
}

export interface CodeSnippetRecord {
  id: string;
  title: string;
  filePath?: string;
  description?: string;
  isBuiltIn?: boolean;
  manuallyEdited?: boolean;
  code: string;
  updatedAt: string;
  validation: CodeValidationResult;
}

function normEmail(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

export function isFounder(email?: string | null): boolean {
  return normEmail(email) === normEmail(FOUNDER_EMAIL);
}

export function isManager(email?: string | null): boolean {
  return normEmail(email) === normEmail(MANAGER_EMAIL);
}

export function isPermanentAdmin(email?: string | null): boolean {
  return isFounder(email) || isManager(email);
}

export function getSessionPromotedAdmin(): PromotedAdminEntry | null {
  try {
    const raw = sessionStorage.getItem(SESSION_PROMOTED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as PromotedAdminEntry) : null;
  } catch {
    return null;
  }
}

/**
 * تفعيل الأدمن عبر الرمز:
 * - يسجله في قائمة الأدمن المؤقتين ليظهر للمؤسس/المدير في تبويب "الأدمن" ويمكن حذفه
 * - يرسل تنبيهاً للمؤسس والمدير بأن شخصاً أصبح أدمن
 * - يبقى للجلسة الحالية فقط وينتهي عند تسجيل الخروج (إلا للمؤسس والمدير)
 */
export function promoteUserBySecretCode({
  code,
  currentUser,
  onNotifyAdmins,
  extraValidCode,
}: {
  code: string;
  currentUser?: { id?: string; uid?: string; email?: string | null; name?: string | null } | null;
  onNotifyAdmins?: (alertRecord: AdminPromotionAlert) => void;
  extraValidCode?: string;
}): {
  ok: boolean;
  entry?: PromotedAdminEntry;
  alert?: AdminPromotionAlert;
  message: string;
} {
  const trimmedCode = String(code || "").trim();
  const isValidCode =
    trimmedCode === ADMIN_SECRET_CODE ||
    (Boolean(extraValidCode) && trimmedCode === String(extraValidCode).trim());

  if (!isValidCode) {
    return { ok: false, message: "رمز الأدمن غير صحيح." };
  }

  const email = normEmail(currentUser?.email);
  const permanent = isPermanentAdmin(email);

  const promotedEntry: PromotedAdminEntry = {
    id: currentUser?.id || currentUser?.uid || `ADM-${Date.now()}`,
    email: currentUser?.email || "مستخدم بالرمز",
    name: currentUser?.name || currentUser?.email || "مستخدم بالرمز",
    promotedAt: new Date().toISOString(),
    isSessionOnly: !permanent,
    isPermanent: permanent,
  };

  if (!permanent) {
    try {
      sessionStorage.setItem(SESSION_PROMOTED_KEY, JSON.stringify(promotedEntry));

      const rawList = localStorage.getItem(PROMOTED_ADMINS_LIST_KEY);
      const list: PromotedAdminEntry[] = rawList ? JSON.parse(rawList) : [];
      const filtered = (Array.isArray(list) ? list : []).filter(
        (item) => normEmail(item.email) !== email || (!email && item.id !== promotedEntry.id)
      );
      filtered.unshift(promotedEntry);
      localStorage.setItem(PROMOTED_ADMINS_LIST_KEY, JSON.stringify(filtered));
    } catch (err) {
      console.error("تعذر حفظ صلاحية الأدمن المؤقتة:", err);
    }
  }

  const alertRecord: AdminPromotionAlert = {
    id: `ALT-${Date.now()}`,
    targetEmails: [FOUNDER_EMAIL, MANAGER_EMAIL],
    promotedEmail: promotedEntry.email,
    message: `تنبيه: أصبح (${promotedEntry.email}) أدمن ودخل لوحة التحكم باستخدام رمز الأدمن.`,
    createdAt: new Date().toISOString(),
    readBy: [],
  };

  try {
    const rawAlerts = localStorage.getItem(ADMIN_ALERTS_KEY);
    const alerts: AdminPromotionAlert[] = rawAlerts ? JSON.parse(rawAlerts) : [];
    const safeAlerts = Array.isArray(alerts) ? alerts : [];
    safeAlerts.unshift(alertRecord);
    localStorage.setItem(ADMIN_ALERTS_KEY, JSON.stringify(safeAlerts.slice(0, 50)));
  } catch (err) {
    console.error("تعذر حفظ التنبيه:", err);
  }

  if (typeof onNotifyAdmins === "function") {
    onNotifyAdmins(alertRecord);
  }

  return {
    ok: true,
    entry: promotedEntry,
    alert: alertRecord,
    message: "تم تفعيل صلاحية الأدمن وظهور لوحة التحكم.",
  };
}

/**
 * عند تسجيل الخروج:
 * - إزالة صلاحية الأدمن المؤقتة لأي شخص عادي وإخفاء لوحة التحكم
 * - الإبقاء الدائم على المؤسس والمدير فقط عند دخولهم بحساباتهم
 */
export function handleLogoutCleanup<T extends { email?: string | null; isAdmin?: boolean; role?: string }>(
  setCurrentUser?: ((updater: (prev: T) => T) => void) | null,
  setShowAdminPanel?: ((show: boolean) => void) | null
): void {
  try {
    sessionStorage.removeItem(SESSION_PROMOTED_KEY);
    sessionStorage.removeItem("admin_authorized");
    localStorage.removeItem("admin_persistent");
  } catch {
    // ignore storage errors
  }

  if (typeof setShowAdminPanel === "function") {
    setShowAdminPanel(false);
  }

  if (typeof setCurrentUser === "function") {
    setCurrentUser((prev) => {
      if (!prev) return prev;
      const keepAdmin = isPermanentAdmin(prev.email);
      return {
        ...prev,
        isAdmin: keepAdmin,
        role: isFounder(prev.email)
          ? "founder"
          : isManager(prev.email)
          ? "manager"
          : "user",
      };
    });
  }
}

/**
 * قراءة قائمة الأدمن المؤقتين لإظهارهم في لوحة التحكم -> الأدمن
 */
export function getPromotedAdminsList(): PromotedAdminEntry[] {
  try {
    const raw = localStorage.getItem(PROMOTED_ADMINS_LIST_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * حذف أدمن مترقٍّ بالرمز (مسموح للمؤسس، ولا يمكن حذف المؤسس أو المدير)
 */
export function removePromotedAdmin({
  actorEmail,
  targetEmail,
  targetId,
}: {
  actorEmail?: string | null;
  targetEmail?: string | null;
  targetId?: string | null;
}): { ok: boolean; list?: PromotedAdminEntry[]; message: string } {
  if (!isFounder(actorEmail)) {
    return { ok: false, message: "المؤسس فقط يمتلك صلاحية حذف الأدمن." };
  }

  if (isPermanentAdmin(targetEmail)) {
    return {
      ok: false,
      message: "لا يمكن حذف صلاحية الأدمن الدائمة للمؤسس أو المدير.",
    };
  }

  const target = normEmail(targetEmail);
  const currentList = getPromotedAdminsList();
  const updated = currentList.filter((item) => {
    if (targetId && item.id === targetId) return false;
    if (target && normEmail(item.email) === target) return false;
    return true;
  });

  try {
    localStorage.setItem(PROMOTED_ADMINS_LIST_KEY, JSON.stringify(updated));
    const sessionItem = sessionStorage.getItem(SESSION_PROMOTED_KEY);
    if (sessionItem) {
      const parsedSession = JSON.parse(sessionItem);
      if (
        (target && normEmail(parsedSession.email) === target) ||
        (targetId && parsedSession.id === targetId)
      ) {
        sessionStorage.removeItem(SESSION_PROMOTED_KEY);
        sessionStorage.removeItem("admin_authorized");
      }
    }
  } catch (err) {
    console.error("تعذر حذف الأدمن:", err);
  }

  return { ok: true, list: updated, message: "تمت إزالة صلاحية الأدمن بنجاح." };
}

export function getAdminPromotionAlerts(): AdminPromotionAlert[] {
  try {
    const raw = localStorage.getItem(ADMIN_ALERTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markAdminAlertRead(alertId: string, readerEmail?: string | null): AdminPromotionAlert[] {
  const reader = normEmail(readerEmail);
  const alerts = getAdminPromotionAlerts();
  const next = alerts.map((a) =>
    a.id === alertId && reader && !(a.readBy || []).includes(reader)
      ? { ...a, readBy: [...(a.readBy || []), reader] }
      : a
  );
  try {
    localStorage.setItem(ADMIN_ALERTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function markAllAdminAlertsRead(readerEmail?: string | null): AdminPromotionAlert[] {
  const reader = normEmail(readerEmail);
  const alerts = getAdminPromotionAlerts();
  const next = alerts.map((a) =>
    reader && !(a.readBy || []).includes(reader)
      ? { ...a, readBy: [...(a.readBy || []), reader] }
      : a
  );
  try {
    localStorage.setItem(ADMIN_ALERTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

const VALID_CODE_SUCCESS_MESSAGE = "الكود سليم ولا توجد أخطاء برمجية";

/**
 * إزالة أسطر import وكلمات export لتهيئة الكود للفحص البرمجي الدقيق
 */
function stripImportsAndExports(source: string): string {
  return source
    .replace(/^\s*import\s+(?:type\s+)?[\s\S]*?\s+from\s+['"][^'"]+['"];?\s*$/gm, "")
    .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, "")
    .replace(/^\s*export\s+default\s+/gm, "")
    .replace(
      /^\s*export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b|interface\b|type\b|enum\b|abstract\b)/gm,
      ""
    )
    .replace(/^\s*export\s*\{[^}]*\}(?:\s*from\s+['"][^'"]+['"])?;?\s*$/gm, "")
    .replace(/^\s*export\s+\*(?:\s+as\s+\w+)?\s+from\s+['"][^'"]+['"];?\s*$/gm, "");
}

/**
 * فحص الأخطاء في كود JavaScript/JSX/TS/ESM يدوياً:
 * - يزيل أسطر import وكلمات export
 * - يتحقق من توازن الأقواس {} و () و [] وعلامات التنصيص والتعابير النمطية بدقة
 */
export function validateCodeSnippet(codeString = ""): CodeValidationResult {
  const source = String(codeString ?? "");
  if (!source.trim()) {
    return { valid: false, error: "الكود فارغ — يرجى كتابة كود برمجي صالح." };
  }

  const sanitized = stripImportsAndExports(source);

  // 1) التحقق الدقيق من توازن الأقواس وعلامات التنصيص والتعليقات
  const balanceError = checkBalancedSyntax(sanitized);
  if (balanceError) {
    return { valid: false, error: balanceError };
  }

  // 2) إذا كان الكود JavaScript خالصاً (بدون TypeScript أو JSX) نتحقق أيضاً عبر new Function
  const looksLikeTsOrJsx =
    /:\s*[A-Za-z_][A-Za-z0-9_<>\[\]|\s&]*(?=[=,;)\n{])|\binterface\s+\w+|\btype\s+\w+\s*=|\bas\s+[A-Z]\w*|<[A-Za-z][A-Za-z0-9.]*(\s|>|\/)/.test(
      sanitized
    );

  if (!looksLikeTsOrJsx) {
    try {
      new Function(sanitized);
    } catch (jsErr: any) {
      return {
        valid: false,
        error: jsErr?.message || "خطأ في صياغة كود JavaScript.",
      };
    }
  }

  return {
    valid: true,
    error: null,
    message: VALID_CODE_SUCCESS_MESSAGE,
  };
}

function isRegexStart(code: string, slashIndex: number): boolean {
  // JSX closing tag </Tag>
  if (slashIndex > 0 && code[slashIndex - 1] === "<") return false;

  let j = slashIndex - 1;
  while (j >= 0 && /\s/.test(code[j])) j--;
  if (j < 0) return true;
  const prev = code[j];
  if (prev === ">" && (j === 0 || code[j - 1] !== "=")) return false;
  if ("([{:;,=!?&|^~+-*%<>".includes(prev)) return true;

  // Keywords that can precede a regex literal
  const before = code.slice(Math.max(0, j - 12), j + 1);
  return /\b(return|throw|case|typeof|void|delete|in|instanceof|new|else|do|await|yield)$/.test(before);
}

function checkBalancedSyntax(code: string): string | null {
  const pairs: Record<string, string> = { "(": ")", "{": "}", "[": "]" };
  const closers: Record<string, string> = { ")": "(", "}": "{", "]": "[" };
  const stack: string[] = [];
  // Track template-literal ${...} nesting depths in `stack`
  const templateBraceDepths: number[] = [];

  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let inRegex = false;
  let inRegexCharClass = false;

  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inRegex) {
      if (ch === "\\") {
        i++; // skip escaped character
        continue;
      }
      if (ch === "[" && !inRegexCharClass) {
        inRegexCharClass = true;
        continue;
      }
      if (ch === "]" && inRegexCharClass) {
        inRegexCharClass = false;
        continue;
      }
      if (ch === "/" && !inRegexCharClass) {
        inRegex = false;
        continue;
      }
      if (ch === "\n") {
        // Unterminated regex on single line
        inRegex = false;
      }
      continue;
    }
    if (inSingle) {
      if (ch === "\\") {
        i++; // skip escaped char including \' and \\
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === "$" && next === "{") {
        templateBraceDepths.push(stack.length);
        stack.push("{");
        inTemplate = false;
        i++;
        continue;
      }
      if (ch === "`") {
        inTemplate = false;
      }
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "/" && isRegexStart(code, i)) {
      inRegex = true;
      inRegexCharClass = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "`") {
      inTemplate = true;
      continue;
    }

    if (pairs[ch]) {
      stack.push(ch);
    } else if (closers[ch]) {
      const top = stack.pop();
      if (top !== closers[ch]) {
        return `قوس إغلاق غير متطابق '${ch}' عند الموضع ${i + 1}`;
      }
      if (
        ch === "}" &&
        templateBraceDepths.length > 0 &&
        stack.length === templateBraceDepths[templateBraceDepths.length - 1]
      ) {
        templateBraceDepths.pop();
        inTemplate = true;
      }
    }
  }

  if (inSingle || inDouble || inTemplate) {
    return "نص برمجي غير مغلق (علامة تنصيص ناقصة).";
  }
  if (inBlockComment) {
    return "تعليق برمجي غير مغلق (*/ ناقصة).";
  }
  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    return `قوس مفتوح '${unclosed}' بدون إغلاق '${pairs[unclosed]}'.`;
  }
  return null;
}

export function getSavedCodeSnippets(): CodeSnippetRecord[] {
  try {
    const raw = localStorage.getItem(CUSTOM_CODE_SNIPPETS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function ensureDefaultCodeSnippets(
  defaults: Array<{
    id: string;
    title: string;
    filePath?: string;
    description?: string;
    code: string;
  }>
): CodeSnippetRecord[] {
  const existing = getSavedCodeSnippets();
  const byId = new Map(existing.map((s) => [s.id, s]));
  let changed = false;

  for (const def of defaults) {
    const current = byId.get(def.id);
    if (!current) {
      byId.set(def.id, {
        id: def.id,
        title: def.title,
        filePath: def.filePath,
        description: def.description,
        isBuiltIn: true,
        manuallyEdited: false,
        code: def.code,
        updatedAt: new Date().toISOString(),
        validation: validateCodeSnippet(def.code),
      });
      changed = true;
    } else {
      const shouldSyncLatest = !current.manuallyEdited;
      const nextCode = shouldSyncLatest ? def.code : current.code;
      const nextValidation = validateCodeSnippet(nextCode);

      if (
        nextCode !== current.code ||
        current.title !== def.title ||
        current.filePath !== def.filePath ||
        current.description !== def.description ||
        !current.isBuiltIn ||
        current.validation?.valid !== nextValidation.valid ||
        current.validation?.error !== nextValidation.error
      ) {
        byId.set(def.id, {
          ...current,
          title: def.title,
          filePath: def.filePath,
          description: def.description,
          isBuiltIn: true,
          manuallyEdited: Boolean(current.manuallyEdited),
          code: nextCode,
          updatedAt: nextCode !== current.code ? new Date().toISOString() : current.updatedAt,
          validation: nextValidation,
        });
        changed = true;
      }
    }
  }

  const result = Array.from(byId.values());
  if (changed) {
    try {
      localStorage.setItem(CUSTOM_CODE_SNIPPETS_KEY, JSON.stringify(result));
    } catch (err) {
      console.error("تعذر تهيئة الأكواد البرمجية:", err);
    }
  }
  return result;
}

export function reloadLatestBuiltInSnippets(
  defaults: Array<{
    id: string;
    title: string;
    filePath?: string;
    description?: string;
    code: string;
  }>,
  targetId?: string
): CodeSnippetRecord[] {
  const existing = getSavedCodeSnippets();
  const byId = new Map(existing.map((s) => [s.id, s]));

  for (const def of defaults) {
    if (targetId && def.id !== targetId) continue;
    byId.set(def.id, {
      id: def.id,
      title: def.title,
      filePath: def.filePath,
      description: def.description,
      isBuiltIn: true,
      manuallyEdited: false,
      code: def.code,
      updatedAt: new Date().toISOString(),
      validation: validateCodeSnippet(def.code),
    });
  }

  const result = Array.from(byId.values());
  try {
    localStorage.setItem(CUSTOM_CODE_SNIPPETS_KEY, JSON.stringify(result));
  } catch (err) {
    console.error("تعذر إعادة تحميل الأكواد البرمجية:", err);
  }
  return result;
}

export function saveCodeSnippet(snippet: {
  id?: string;
  title?: string;
  filePath?: string;
  description?: string;
  isBuiltIn?: boolean;
  manuallyEdited?: boolean;
  code?: string;
}): { record: CodeSnippetRecord; list: CodeSnippetRecord[] } {
  const check = validateCodeSnippet(snippet.code || "");
  const list = getSavedCodeSnippets();
  const existingRecord = list.find((i) => i.id === snippet.id);
  const isBuiltIn = snippet.isBuiltIn ?? existingRecord?.isBuiltIn ?? false;

  const record: CodeSnippetRecord = {
    id: snippet.id || `CODE-${Date.now()}`,
    title: snippet.title || existingRecord?.title || "كود مخصص",
    filePath: snippet.filePath ?? existingRecord?.filePath,
    description: snippet.description ?? existingRecord?.description,
    isBuiltIn,
    manuallyEdited:
      snippet.manuallyEdited !== undefined
        ? snippet.manuallyEdited
        : isBuiltIn
          ? existingRecord
            ? (snippet.code ?? "") !== existingRecord.code || Boolean(existingRecord.manuallyEdited)
            : false
          : true,
    code: snippet.code || "",
    updatedAt: new Date().toISOString(),
    validation: check,
  };

  const exists = Boolean(existingRecord);
  const nextList = exists
    ? list.map((i) => (i.id === record.id ? record : i))
    : [record, ...list];

  try {
    localStorage.setItem(CUSTOM_CODE_SNIPPETS_KEY, JSON.stringify(nextList));
  } catch (err) {
    console.error("تعذر حفظ الكود:", err);
  }

  return { record, list: nextList };
}

export function deleteCodeSnippet(id: string): CodeSnippetRecord[] {
  const list = getSavedCodeSnippets().filter((i) => i.id !== id);
  try {
    localStorage.setItem(CUSTOM_CODE_SNIPPETS_KEY, JSON.stringify(list));
  } catch (err) {
    console.error("تعذر حذف الكود:", err);
  }
  return list;
}
