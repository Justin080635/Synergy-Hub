import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

export const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface ForegroundFcmPayload {
  title: string;
  body: string;
  url?: string;
  category?: string;
}

/**
 * Obtains a Firebase Cloud Messaging Web Push token for the current device using
 * the unified Synergy Hub Service Worker. Returns null gracefully when FCM or
 * VAPID configuration is unavailable (e.g., unsupported browser or local preview).
 */
export async function requestFcmDeviceToken(
  serviceWorkerRegistration?: ServiceWorkerRegistration | null,
): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  try {
    const messagingMod = await import('firebase/messaging');
    const supported = await messagingMod.isSupported();
    if (!supported) return null;

    const vapidKey =
      typeof import.meta !== 'undefined' && import.meta.env
        ? String(import.meta.env.VITE_FIREBASE_VAPID_KEY ?? '').trim()
        : '';
    if (!vapidKey) return null;

    const messaging = messagingMod.getMessaging(app);
    const token = await messagingMod.getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: serviceWorkerRegistration ?? undefined,
    });
    return token && token.trim().length >= 10 ? token.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Subscribes to foreground Firebase Cloud Messaging messages so active tabs
 * receive warm notifications immediately.
 */
export async function subscribeForegroundFcm(
  handler: (payload: ForegroundFcmPayload) => void,
): Promise<() => void> {
  if (typeof window === 'undefined') return () => {};
  try {
    const messagingMod = await import('firebase/messaging');
    const supported = await messagingMod.isSupported();
    if (!supported) return () => {};

    const messaging = messagingMod.getMessaging(app);
    return messagingMod.onMessage(messaging, (message) => {
      const title =
        message.notification?.title ||
        message.data?.title ||
        'Synergy Hub';
      const body =
        message.notification?.body ||
        message.data?.body ||
        'You have a new update from the Technical Team.';
      handler({
        title,
        body,
        url: message.data?.url || '/dashboard',
        category: message.data?.category,
      });
    });
  } catch {
    return () => {};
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
  path: string | null,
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
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
