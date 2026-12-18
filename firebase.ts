import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

export const AUTHORIZED_ADMIN_EMAIL = 'roopaa28@gmail.com';
export const ACTIVE_FIREBASE_PROJECT_ID = firebaseConfig.projectId;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const storage = getStorage(app);

function createResilientAuth(): Auth {
  try {
    const instance = initializeAuth(app, {
      persistence: [
        browserLocalPersistence,
        indexedDBLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
    });
    instance.useDeviceLanguage();
    return instance;
  } catch {
    const fallback = getAuth(app);
    fallback.useDeviceLanguage();
    return fallback;
  }
}

export const auth = createResilientAuth();

export async function ensureAuthPersistence(): Promise<void> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    try {
      await setPersistence(auth, browserSessionPersistence);
    } catch {
      // Fall back to in-memory persistence if browser storage is restricted
    }
  }
}

export function mapFirebaseAuthError(err: unknown): { code: string; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const codeMatch = raw.match(/\((auth\/[^)]+)\)/);
  const firebaseCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : codeMatch?.[1] || '';

  if (
    firebaseCode === 'auth/operation-not-allowed' ||
    raw.includes('PASSWORD_LOGIN_DISABLED') ||
    raw.includes('OPERATION_NOT_ALLOWED')
  ) {
    return {
      code: 'auth/operation-not-allowed',
      message:
        `Email/Password authentication is disabled in Firebase project "${firebaseConfig.projectId}". Please enable Email/Password on "${firebaseConfig.projectId}" or connect your target Firebase project ID.`,
    };
  }

  switch (firebaseCode) {
    case 'auth/network-request-failed':
      return {
        code: firebaseCode,
        message:
          'Network connection to Firebase Authentication was interrupted. Please verify your internet connection and retry.',
      };
    case 'auth/email-already-in-use':
      return {
        code: firebaseCode,
        message: 'An account with this email already exists. Please sign in instead.',
      };
    case 'auth/weak-password':
      return {
        code: firebaseCode,
        message: 'Password must be at least 6 characters long.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return {
        code: firebaseCode,
        message:
          'Invalid email or password. If you have not created this user in Firebase Authentication yet, please register or create the user in Firebase Console.',
      };
    case 'auth/user-not-found':
      return {
        code: firebaseCode,
        message: 'No Firebase Authentication account was found for this email address.',
      };
    case 'auth/invalid-email':
      return {
        code: firebaseCode,
        message: 'Please enter a valid email address.',
      };
    case 'auth/too-many-requests':
      return {
        code: firebaseCode,
        message: 'Too many authentication attempts. Please wait a few minutes before trying again.',
      };
    default:
      return {
        code: firebaseCode || 'auth/unknown',
        message: raw || 'Authentication failed. Please try again.',
      };
  }
}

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
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}
