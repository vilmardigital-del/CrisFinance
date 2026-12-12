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
  PaymentMethod,
  SavedDescriptionRecord,
  TransactionRecord,
  TransactionType,
} from '../types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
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

function handleFirestoreError(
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
  if (typeof value === 'string') {
    return value;
  }
  return null;
}

function makeDescriptionId(text: string): string {
  const normalized = text.trim().toLowerCase();
  let h1 = 2166136261;
  let h2 = 3735928559;
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619);
    h2 ^= code + i;
    h2 = Math.imul(h2, 2246822519);
  }
  return `desc_${(h1 >>> 0).toString(16)}_${(h2 >>> 0).toString(16)}`;
}

export async function syncUserProfile(user: User): Promise<void> {
  const profilePath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = (user.email ?? '').slice(0, 254);
  const displayName = (user.displayName ?? '').slice(0, 120);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  try {
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      if (data.email !== email || data.displayName !== displayName) {
        await updateDoc(userRef, {
          email,
          displayName,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export function subscribeToTransactions(
  uid: string,
  onData: (items: TransactionRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const txPath = `users/${uid}/transactions`;
  const q = query(
    collection(db, 'users', uid, 'transactions'),
    where('userId', '==', uid),
    limit(1000)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: TransactionRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(data.userId ?? uid),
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
        handleFirestoreError(error, OperationType.LIST, txPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Erro ao sincronizar lançamentos.'));
      }
    }
  );
}

export function subscribeToSavedDescriptions(
  uid: string,
  onData: (items: SavedDescriptionRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const descPath = `users/${uid}/descriptions`;
  const q = query(
    collection(db, 'users', uid, 'descriptions'),
    where('userId', '==', uid),
    limit(500)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: SavedDescriptionRecord[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(data.userId ?? uid),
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
        handleFirestoreError(error, OperationType.LIST, descPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error('Erro ao sincronizar descrições.'));
      }
    }
  );
}

export async function createTransactionApi(
  uid: string,
  payload: {
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    type: TransactionType;
  }
): Promise<void> {
  const cleanDescription = payload.description.trim().slice(0, 120);
  const roundedAmount = Math.round(payload.amount * 100) / 100;
  const dateKey = getLocalDateKey(new Date());

  if (!cleanDescription) {
    throw new Error('Descrição inválida.');
  }
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > 999999999) {
    throw new Error('Valor inválido.');
  }

  const txId = crypto.randomUUID();
  const txPath = `users/${uid}/transactions/${txId}`;

  try {
    await setDoc(doc(db, 'users', uid, 'transactions', txId), {
      userId: uid,
      description: cleanDescription,
      amount: roundedAmount,
      paymentMethod: payload.paymentMethod,
      type: payload.type,
      dateKey,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, txPath);
  }

  const descId = makeDescriptionId(cleanDescription);
  const descPath = `users/${uid}/descriptions/${descId}`;
  const descRef = doc(db, 'users', uid, 'descriptions', descId);

  let existingSnap;
  try {
    existingSnap = await getDoc(descRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, descPath);
  }

  try {
    if (!existingSnap.exists()) {
      await setDoc(descRef, {
        userId: uid,
        text: cleanDescription,
        lastUsedAt: serverTimestamp(),
        usageCount: 1,
      });
    } else {
      const currentCount = Math.trunc(Number(existingSnap.data().usageCount ?? 1));
      await updateDoc(descRef, {
        lastUsedAt: serverTimestamp(),
        usageCount: currentCount + 1,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, descPath);
  }
}

export async function deleteTransactionApi(uid: string, id: string): Promise<void> {
  const txPath = `users/${uid}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, txPath);
  }
}

export async function deleteSavedDescriptionApi(uid: string, id: string): Promise<void> {
  const descPath = `users/${uid}/descriptions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'descriptions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, descPath);
  }
}
