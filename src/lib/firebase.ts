import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import { initializeFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
  ignoreUndefinedProperties: true,
}, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export interface GoogleSignInResult {
  user: FirebaseUser | null;
  error: string | null;
  code?: string;
}

/**
 * تسجيل الدخول عبر Google مع حفظ الجلسة محلياً لتفادي فقدانها في Chrome
 */
export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  try {
    await setPersistence(auth, browserLocalPersistence);
    const result = await signInWithPopup(auth, googleProvider);
    return { user: result.user, error: null };
  } catch (error: unknown) {
    const errObj = error as { code?: string; message?: string };
    const code = errObj?.code || '';
    let message = 'تعذر إتمام تسجيل الدخول عبر Google.';
    if (code === 'auth/popup-blocked') {
      message = 'المتصفح منع النافذة المنبثقة. اسمح بالنوافذ المنبثقة ثم أعد المحاولة.';
    } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      message = 'تم إغلاق نافذة تسجيل الدخول قبل إكمال العملية.';
    } else if (code === 'auth/network-request-failed') {
      message = 'تحقق من اتصال الإنترنت ثم أعد المحاولة.';
    } else if (code === 'auth/unauthorized-domain') {
      const domain = typeof window !== 'undefined' ? window.location.hostname : '';
      message = `النطاق ${domain} غير مصرح به في Firebase Console. يرجى إضافته إلى Authorized Domains.`;
    } else if (errObj?.message) {
      message = errObj.message;
    }
    return { user: null, error: message, code };
  }
}

/**
 * تسجيل الخروج من الحساب
 */
export async function logoutUser(): Promise<{ error: string | null }> {
  try {
    await signOut(auth);
    return { error: null };
  } catch {
    return { error: 'تعذر تسجيل الخروج حالياً.' };
  }
}

/**
 * مراقبة حالة المستخدم وتحديث واجهة الموقع تلقائياً
 */
export function watchAuthState(onUserChange: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    onUserChange(user || null);
  });
}

export function isOfflineFirestoreError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  if (code === 'unavailable' || code === 'failed-precondition') return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('the client is offline') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach') ||
    msg.includes('network error') ||
    msg.includes('unavailable')
  );
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    console.log("Firestore connected successfully.");
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      console.warn("Firestore connection is currently offline or initializing; using local cache until reconnected.");
    } else {
      console.error("Firestore Connection Test Error:", error);
    }
  }
}
testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
