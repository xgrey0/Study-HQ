import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  classifyFirebaseError,
  logFirebaseDiagnostic,
  validateFirebaseConfig,
  type FirebaseDiagnostic,
} from '../lib/firebaseDiagnostics';

export const firebaseConfigValidation = validateFirebaseConfig(firebaseConfig);
if (!firebaseConfigValidation.valid && firebaseConfigValidation.diagnostic) {
  logFirebaseDiagnostic('Firebase Init', firebaseConfigValidation.diagnostic);
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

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
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface ConnectionCheckResult {
  reachable: boolean;
  diagnostic: FirebaseDiagnostic | null;
}

export async function checkFirestoreConnection(): Promise<ConnectionCheckResult> {
  if (!firebaseConfigValidation.valid) {
    return {
      reachable: false,
      diagnostic: firebaseConfigValidation.diagnostic,
    };
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { reachable: true, diagnostic: null };
  } catch (error) {
    const diagnostic = classifyFirebaseError(error, {
      hostname: typeof window !== 'undefined' ? window.location.hostname : '',
    });

    // Permission denied / unauthenticated on the /test/connection probe confirms
    // the Firestore backend for this project & database ID was reached over the network.
    if (diagnostic.category === 'permission' || diagnostic.code === 'unauthenticated') {
      return { reachable: true, diagnostic: null };
    }

    logFirebaseDiagnostic('Firestore Connection Check', diagnostic);
    return { reachable: false, diagnostic };
  }
}

export async function testConnection(): Promise<boolean> {
  const res = await checkFirestoreConnection();
  return res.reachable;
}

void checkFirestoreConnection();
