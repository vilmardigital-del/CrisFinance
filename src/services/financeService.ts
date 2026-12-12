import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  getLocalDateKey,
  MAX_AMOUNT_VALUE,
  MAX_DESCRIPTION_LENGTH,
  PaymentMethod,
  SavedDescriptionRecord,
  TransactionRecord,
  TransactionType,
} from '../types';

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

function timestampToIso(value: unknown): string | null {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

function buildDescriptionDocId(text: string): string {
  const normalized = text.trim().toLowerCase();
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 = Math.imul(h2, 33) ^ code;
  }
  return `desc_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}`;
}

export async function syncUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = (user.email || `${user.uid}@google.user`).slice(0, 254);
  const displayName = (user.displayName || '').slice(0, 120);

  let exists = false;
  try {
    const snap = await getDoc(userRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  try {
    if (!exists) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function subscribeToTransactions(
  userId: string,
  onData: (items: TransactionRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${userId}/transactions`;
  const q = query(
    collection(db, 'users', userId, 'transactions'),
    where('userId', '==', userId),
    limit(1000)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TransactionRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          id: docSnap.id,
          userId: String(data.userId ?? userId),
          description: String(data.description ?? ''),
          amount: Number(data.amount ?? 0),
          paymentMethod: data.paymentMethod as PaymentMethod,
          type: data.type as TransactionType,
          dateKey: String(data.dateKey ?? ''),
          createdAt: timestampToIso(data.createdAt),
        };
      });

      items.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (formatted) {
        onError(
          formatted instanceof Error ? formatted : new Error(String(formatted))
        );
      }
    }
  );
}

export function subscribeToSavedDescriptions(
  userId: string,
  onData: (items: SavedDescriptionRecord[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const path = `users/${userId}/descriptions`;
  const q = query(
    collection(db, 'users', userId, 'descriptions'),
    where('userId', '==', userId),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedDescriptionRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data({ serverTimestamps: 'estimate' });
        return {
          id: docSnap.id,
          userId: String(data.userId ?? userId),
          text: String(data.text ?? ''),
          lastUsedAt: timestampToIso(data.lastUsedAt),
          usageCount: Number(data.usageCount ?? 1),
        };
      });

      items.sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? ''));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (formatted) {
        onError(
          formatted instanceof Error ? formatted : new Error(String(formatted))
        );
      }
    }
  );
}

export async function createTransactionApi(
  userId: string,
  payload: {
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    type: TransactionType;
  }
): Promise<void> {
  const cleanDescription = payload.description.trim().slice(0, MAX_DESCRIPTION_LENGTH);
  const roundedAmount = Math.round(payload.amount * 100) / 100;

  if (!cleanDescription) {
    throw new Error('Informe a descrição do serviço.');
  }
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > MAX_AMOUNT_VALUE) {
    throw new Error('Informe um valor válido maior que zero.');
  }

  const txCollectionRef = collection(db, 'users', userId, 'transactions');
  const txRef = doc(txCollectionRef);
  const txPath = `users/${userId}/transactions/${txRef.id}`;

  try {
    await setDoc(txRef, {
      userId,
      description: cleanDescription,
      amount: roundedAmount,
      paymentMethod: payload.paymentMethod,
      type: payload.type,
      dateKey: getLocalDateKey(new Date()),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, txPath);
  }

  const descId = buildDescriptionDocId(cleanDescription);
  const descRef = doc(db, 'users', userId, 'descriptions', descId);
  const descPath = `users/${userId}/descriptions/${descId}`;

  let existingSnap;
  try {
    existingSnap = await getDoc(descRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, descPath);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(descRef, {
        userId,
        text: cleanDescription,
        lastUsedAt: serverTimestamp(),
        usageCount: 1,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, descPath);
    }
  } else {
    const existingData = existingSnap.data();
    const currentCount =
      typeof existingData?.usageCount === 'number' && Number.isInteger(existingData.usageCount)
        ? existingData.usageCount
        : 1;
    if (currentCount < 1000000) {
      try {
        await updateDoc(descRef, {
          lastUsedAt: serverTimestamp(),
          usageCount: currentCount + 1,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, descPath);
      }
    }
  }
}

export async function deleteTransactionApi(userId: string, id: string): Promise<void> {
  const path = `users/${userId}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'transactions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteSavedDescriptionApi(userId: string, id: string): Promise<void> {
  const path = `users/${userId}/descriptions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'descriptions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
