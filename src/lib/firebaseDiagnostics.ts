export type FirebaseErrorCategory =
  | 'network'
  | 'auth'
  | 'permission'
  | 'config'
  | 'quota'
  | 'unknown';

export interface FirebaseConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export interface FirebaseDiagnostic {
  category: FirebaseErrorCategory;
  code: string;
  userMessage: string;
  technicalMessage: string;
  actionHint?: string;
}

export interface FirebaseConfigValidationResult {
  valid: boolean;
  missingFields: string[];
  diagnostic: FirebaseDiagnostic | null;
}

const REQUIRED_CONFIG_FIELDS: Array<keyof FirebaseConfigShape> = [
  'apiKey',
  'authDomain',
  'projectId',
  'appId',
  'firestoreDatabaseId',
];

function isPlaceholderValue(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  return /^(MY_|YOUR_|REPLACE_|TODO|<|\[)/i.test(trimmed);
}

export function validateFirebaseConfig(
  config: FirebaseConfigShape | null | undefined
): FirebaseConfigValidationResult {
  if (!config || typeof config !== 'object') {
    return {
      valid: false,
      missingFields: [...REQUIRED_CONFIG_FIELDS],
      diagnostic: {
        category: 'config',
        code: 'config/missing-object',
        userMessage:
          'Firebase configuration is missing. Study HQ cannot connect to authentication or Cloud Firestore.',
        technicalMessage: 'firebase-applet-config.json did not load a valid configuration object.',
        actionHint: 'Verify firebase-applet-config.json contains valid Firebase project credentials.',
      },
    };
  }

  const missingFields = REQUIRED_CONFIG_FIELDS.filter((field) => {
    const val = config[field];
    return typeof val !== 'string' || isPlaceholderValue(val);
  });

  if (missingFields.length > 0) {
    return {
      valid: false,
      missingFields,
      diagnostic: {
        category: 'config',
        code: 'config/incomplete',
        userMessage: `Firebase configuration is incomplete (missing: ${missingFields.join(', ')}).`,
        technicalMessage: `Missing or placeholder Firebase config fields: ${missingFields.join(', ')}`,
        actionHint: 'Populate all required Firebase fields in firebase-applet-config.json.',
      },
    };
  }

  return {
    valid: true,
    missingFields: [],
    diagnostic: null,
  };
}

interface ParsedWrappedFirestoreError {
  error?: string;
  operationType?: string;
  path?: string | null;
}

function extractErrorDetails(error: unknown): {
  code: string;
  message: string;
  operationType?: string;
  path?: string | null;
} {
  if (!error) {
    return { code: 'unknown', message: 'Unknown error' };
  }

  let code = '';
  let message = '';
  let operationType: string | undefined;
  let path: string | null | undefined;

  if (typeof error === 'object') {
    const record = error as { code?: unknown; message?: unknown };
    if (typeof record.code === 'string') code = record.code;
    if (typeof record.message === 'string') message = record.message;
  }
  if (!message && error instanceof Error) {
    message = error.message;
  }
  if (!message && typeof error === 'string') {
    message = error;
  }
  if (!message) {
    message = String(error);
  }

  // Unwrap JSON produced by handleFirestoreError()
  if (message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as ParsedWrappedFirestoreError;
      if (typeof parsed.error === 'string' && parsed.error.length > 0) {
        message = parsed.error;
        operationType = parsed.operationType;
        path = parsed.path;
      }
    } catch {
      // Keep original message if not valid JSON
    }
  }

  // Extract Firebase error code embedded in standard Firebase message: e.g. "(auth/unauthorized-domain)"
  if (!code) {
    const parenMatch = message.match(/\((auth\/[a-z0-9-]+|firestore\/[a-z0-9-]+)\)/i);
    if (parenMatch) {
      code = parenMatch[1].toLowerCase();
    } else if (/permission[-_ ]denied|missing or insufficient permissions/i.test(message)) {
      code = 'permission-denied';
    } else if (/unauthenticated/i.test(message)) {
      code = 'unauthenticated';
    } else if (/the client is offline|could not reach cloud firestore/i.test(message)) {
      code = 'unavailable';
    }
  }

  return {
    code: code || 'unknown',
    message,
    operationType,
    path,
  };
}

export function classifyFirebaseError(
  error: unknown,
  options?: { hostname?: string; actionName?: string }
): FirebaseDiagnostic {
  const { code, message, operationType, path } = extractErrorDetails(error);
  const normalizedCode = code.toLowerCase();
  const normalizedMsg = message.toLowerCase();
  const hostname = options?.hostname || '';
  const pathContext = path ? ` (${operationType || 'operation'} on ${path})` : '';

  // 1. Firebase Configuration / Project Setup errors
  if (
    normalizedCode === 'auth/unauthorized-domain' ||
    normalizedMsg.includes('unauthorized-domain')
  ) {
    const domainNote = hostname
      ? `Add "${hostname}" to Firebase Console > Authentication > Settings > Authorized domains.`
      : 'Add your deployed website domain to Firebase Console > Authentication > Settings > Authorized domains.';
    return {
      category: 'config',
      code: 'auth/unauthorized-domain',
      userMessage: `This domain is not authorized for Google Sign-In. ${domainNote}`,
      technicalMessage: message,
      actionHint: domainNote,
    };
  }

  if (
    normalizedCode === 'auth/operation-not-allowed' ||
    normalizedMsg.includes('operation-not-allowed')
  ) {
    return {
      category: 'config',
      code: 'auth/operation-not-allowed',
      userMessage:
        'This sign-in provider is disabled in Firebase Authentication. Enable it in Firebase Console > Authentication > Sign-in method.',
      technicalMessage: message,
      actionHint: 'Enable Google or Email/Password sign-in in Firebase Console.',
    };
  }

  if (
    normalizedCode === 'auth/invalid-api-key' ||
    normalizedCode === 'auth/configuration-not-found' ||
    normalizedCode === 'auth/app-not-authorized' ||
    normalizedCode === 'auth/project-not-found' ||
    normalizedCode.startsWith('config/') ||
    normalizedCode === 'not-found' ||
    normalizedCode === 'firestore/not-found' ||
    normalizedCode === 'invalid-argument' ||
    normalizedMsg.includes('api-key-not-valid') ||
    normalizedMsg.includes('database') && normalizedMsg.includes('not found') ||
    normalizedMsg.includes('project') && normalizedMsg.includes('not found')
  ) {
    return {
      category: 'config',
      code: normalizedCode || 'config/invalid',
      userMessage:
        'Firebase project or database configuration error. Verify your Firebase API key, project ID, and Firestore database ID.',
      technicalMessage: `${message}${pathContext}`,
      actionHint: 'Check firebase-applet-config.json and Firebase Console project settings.',
    };
  }

  // 2. Network / Reachability errors
  if (
    normalizedCode === 'auth/network-request-failed' ||
    normalizedCode === 'unavailable' ||
    normalizedCode === 'firestore/unavailable' ||
    normalizedCode === 'deadline-exceeded' ||
    normalizedCode === 'firestore/deadline-exceeded' ||
    normalizedMsg.includes('the client is offline') ||
    normalizedMsg.includes('could not reach cloud firestore') ||
    normalizedMsg.includes('network-request-failed') ||
    normalizedMsg.includes('failed to fetch') ||
    normalizedMsg.includes('networkerror') ||
    normalizedMsg.includes('err_internet_disconnected')
  ) {
    return {
      category: 'network',
      code: normalizedCode || 'network/unavailable',
      userMessage:
        'Unable to reach Firebase servers. Check your internet connection or firewall/VPN and try again.',
      technicalMessage: `${message}${pathContext}`,
      actionHint: 'Check network connectivity and retry.',
    };
  }

  // 3. Firestore Permission / Security Rule errors
  if (
    normalizedCode === 'permission-denied' ||
    normalizedCode === 'firestore/permission-denied' ||
    normalizedMsg.includes('missing or insufficient permissions') ||
    normalizedMsg.includes('permission-denied')
  ) {
    return {
      category: 'permission',
      code: 'permission-denied',
      userMessage:
        'Cloud Firestore denied access. Verify your account email is verified and security rules are deployed for this database.',
      technicalMessage: `${message}${pathContext}`,
      actionHint: 'Ensure email verification is complete and Firestore rules are deployed.',
    };
  }

  // 4. Authentication / Session errors
  if (
    normalizedCode === 'unauthenticated' ||
    normalizedCode === 'firestore/unauthenticated'
  ) {
    return {
      category: 'auth',
      code: 'unauthenticated',
      userMessage: 'Your sign-in session is missing or expired. Please sign in again.',
      technicalMessage: `${message}${pathContext}`,
      actionHint: 'Sign out and sign back in.',
    };
  }

  if (normalizedCode === 'auth/popup-blocked') {
    return {
      category: 'auth',
      code: 'auth/popup-blocked',
      userMessage:
        'Sign-in popup was blocked by your browser. Allow popups for this site or use Email/Password sign-in.',
      technicalMessage: message,
    };
  }

  if (
    normalizedCode === 'auth/popup-closed-by-user' ||
    normalizedCode === 'auth/cancelled-popup-request'
  ) {
    return {
      category: 'auth',
      code: normalizedCode,
      userMessage: 'Google sign-in window was closed before completing sign-in.',
      technicalMessage: message,
    };
  }

  if (
    normalizedCode === 'auth/invalid-credential' ||
    normalizedCode === 'auth/wrong-password' ||
    normalizedCode === 'auth/user-not-found'
  ) {
    return {
      category: 'auth',
      code: normalizedCode,
      userMessage: 'Invalid email address or password. Please double-check and try again.',
      technicalMessage: message,
    };
  }

  if (normalizedCode === 'auth/email-already-in-use') {
    return {
      category: 'auth',
      code: normalizedCode,
      userMessage: 'An account with this email already exists. Try signing in instead.',
      technicalMessage: message,
    };
  }

  if (normalizedCode === 'auth/weak-password') {
    return {
      category: 'auth',
      code: normalizedCode,
      userMessage: 'Password is too weak. Use at least 6 characters.',
      technicalMessage: message,
    };
  }

  if (normalizedCode.startsWith('auth/')) {
    return {
      category: 'auth',
      code: normalizedCode,
      userMessage: message,
      technicalMessage: message,
    };
  }

  // 5. Quota / Rate Limit errors
  if (
    normalizedCode === 'resource-exhausted' ||
    normalizedCode === 'firestore/resource-exhausted' ||
    normalizedCode === 'auth/too-many-requests'
  ) {
    return {
      category: 'quota',
      code: normalizedCode,
      userMessage: 'Too many requests or Firebase quota exceeded. Wait a moment and try again.',
      technicalMessage: `${message}${pathContext}`,
    };
  }

  // 6. Unknown / Other
  const actionLabel = options?.actionName ? `Could not ${options.actionName}: ` : '';
  return {
    category: 'unknown',
    code: normalizedCode || 'unknown',
    userMessage: `${actionLabel}${message}`,
    technicalMessage: `${message}${pathContext}`,
  };
}

export function logFirebaseDiagnostic(scope: string, diagnostic: FirebaseDiagnostic): void {
  console.error(`[Study HQ · ${scope}]`, {
    category: diagnostic.category,
    code: diagnostic.code,
    userMessage: diagnostic.userMessage,
    technicalMessage: diagnostic.technicalMessage,
    ...(diagnostic.actionHint ? { actionHint: diagnostic.actionHint } : {}),
  });
}

export function shouldTreatConnectivityAsOffline(params: {
  browserOnline: boolean;
  probeSucceeded: boolean;
  probeCategory?: FirebaseErrorCategory | null;
}): boolean {
  // Configuration, permission, and auth errors mean Firebase/network is NOT the cause — never mask them as offline.
  if (
    params.probeCategory === 'config' ||
    params.probeCategory === 'permission' ||
    params.probeCategory === 'auth'
  ) {
    return false;
  }

  // If a real probe succeeded, the user is online regardless of a stale navigator.onLine flag.
  if (params.probeSucceeded) {
    return false;
  }

  // Only treat as offline when a probe failed with a network issue OR browser reports offline and probe could not reach network.
  return params.probeCategory === 'network' || !params.browserOnline;
}
