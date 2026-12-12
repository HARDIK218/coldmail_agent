import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  inMemoryPersistence,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { fetchConnectedGmailEmail } from './gmail';

export const COMPANY_GMAIL = 'orvixflo@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

// Secondary in-memory Firebase Auth instance used ONLY to connect a separate
// sending Gmail account (e.g. orvixflo@gmail.com) without replacing the user's
// primary Firestore workspace session.
const GMAIL_SENDER_APP_NAME = 'gmail-sender-auth';
function getGmailSenderApp(): FirebaseApp {
  const existing = getApps().find((a) => a.name === GMAIL_SENDER_APP_NAME);
  return existing ?? initializeApp(firebaseConfig, GMAIL_SENDER_APP_NAME);
}
const gmailSenderAuth = getAuth(getGmailSenderApp());
setPersistence(gmailSenderAuth, inMemoryPersistence).catch(() => {
  // Non-fatal if persistence is already configured
});

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
];

function createWorkspaceProvider(loginHint?: string): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    p.addScope(scope);
  }
  const customParams: Record<string, string> = {
    prompt: 'select_account',
  };
  if (loginHint?.trim()) {
    customParams.login_hint = loginHint.trim();
  }
  p.setCustomParameters(customParams);
  return p;
}

// In-memory access token caches (never stored in localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedGmailToken: string | null = null;
let cachedGmailEmail: string | null = null;
let isSigningIn = false;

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
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function initAuth(
  onAuthChange: (
    user: User | null,
    accessToken: string | null,
    gmailToken: string | null,
    gmailEmail: string | null
  ) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (!isSigningIn) {
        onAuthChange(
          user,
          cachedAccessToken,
          cachedGmailToken ?? cachedAccessToken,
          cachedGmailEmail ?? (cachedAccessToken ? (user.email ?? null) : null)
        );
      }
    } else {
      cachedAccessToken = null;
      cachedGmailToken = null;
      cachedGmailEmail = null;
      onAuthChange(null, null, null, null);
    }
  });
}

export async function googleSignIn(
  loginHint?: string
): Promise<{ user: User; accessToken: string; gmailEmail: string | null }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, createWorkspaceProvider(loginHint));
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google access token from sign-in.');
    }
    cachedAccessToken = credential.accessToken;

    let verifiedEmail = result.user.email ?? null;
    try {
      verifiedEmail = await fetchConnectedGmailEmail(credential.accessToken);
    } catch {
      // Keep Firebase user email if Gmail profile lookup is unavailable
    }

    // If no separate company Gmail was connected yet, default sending Gmail to this signed-in account
    if (!cachedGmailToken) {
      cachedGmailToken = credential.accessToken;
      cachedGmailEmail = verifiedEmail;
    }

    return {
      user: result.user,
      accessToken: cachedAccessToken,
      gmailEmail: cachedGmailEmail,
    };
  } finally {
    isSigningIn = false;
  }
}

/**
 * Connects a dedicated Gmail sending account (defaulting to orvixflo@gmail.com)
 * in-memory without changing the logged-in Firestore workspace user.
 */
export async function connectGmailSenderAccount(
  loginHint: string = COMPANY_GMAIL
): Promise<{ accessToken: string; email: string }> {
  const senderProvider = createWorkspaceProvider(loginHint);
  const result = await signInWithPopup(gmailSenderAuth, senderProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Gmail access token for the selected account.');
  }

  let verifiedEmail = result.user.email ?? loginHint;
  try {
    verifiedEmail = await fetchConnectedGmailEmail(credential.accessToken);
  } catch {
    // Fallback to Firebase Auth email if profile lookup fails
  }

  cachedGmailToken = credential.accessToken;
  cachedGmailEmail = verifiedEmail;

  // Keep the secondary Firebase Auth handle signed out so only the in-memory OAuth token remains
  await gmailSenderAuth.signOut().catch(() => {});

  return {
    accessToken: cachedGmailToken,
    email: verifiedEmail,
  };
}

/** Token for Google Sheets (prefers primary workspace token, falls back to connected Gmail token). */
export function getAccessToken(): string | null {
  return cachedAccessToken ?? cachedGmailToken;
}

/** Token for sending/drafting/reading Gmail (prefers dedicated company Gmail token). */
export function getGmailAccessToken(): string | null {
  return cachedGmailToken ?? cachedAccessToken;
}

export function getConnectedGmailEmail(): string | null {
  return cachedGmailEmail ?? (cachedAccessToken ? (auth.currentUser?.email ?? null) : null);
}

export function clearAccessToken(): void {
  cachedAccessToken = null;
  cachedGmailToken = null;
  cachedGmailEmail = null;
}

export function clearGmailAccessToken(): void {
  if (cachedGmailToken === cachedAccessToken) {
    cachedAccessToken = null;
  }
  cachedGmailToken = null;
  cachedGmailEmail = null;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  cachedGmailToken = null;
  cachedGmailEmail = null;
  await gmailSenderAuth.signOut().catch(() => {});
  await auth.signOut();
}
