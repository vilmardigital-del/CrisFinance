import {
  getLocalDateKey,
  PaymentMethod,
  SavedDescriptionRecord,
  TransactionRecord,
  TransactionType,
} from '../types';

const DRIVE_DATA_FILENAME = 'crisfinance_data.json';

export class DriveAuthError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

interface DriveFinanceFile {
  version: 1;
  updatedAt: string;
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 401) {
    throw new DriveAuthError('Sua conexão com o Google Drive expirou. Entre novamente.', 401);
  }
  if (response.status === 403) {
    throw new DriveAuthError(
      'Permissão insuficiente no Google Drive. Entre novamente e autorize o acesso.',
      403
    );
  }
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(errText || `Erro ao acessar o Google Drive (HTTP ${response.status}).`);
  }

  return response;
}

async function findDriveDataFileId(accessToken: string): Promise<string | null> {
  const query = encodeURIComponent(`name='${DRIVE_DATA_FILENAME}' and trashed=false`);
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=1`;
  const res = await driveFetch(url, accessToken);
  const payload = (await res.json()) as { files?: Array<{ id?: string }> };
  return payload.files?.[0]?.id ?? null;
}

async function readDriveDataFile(
  accessToken: string
): Promise<{ fileId: string | null; data: DriveFinanceFile }> {
  const fileId = await findDriveDataFileId(accessToken);
  if (!fileId) {
    return {
      fileId: null,
      data: {
        version: 1,
        updatedAt: new Date().toISOString(),
        transactions: [],
        savedDescriptions: [],
      },
    };
  }

  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    accessToken
  );

  const rawText = await res.text();
  if (!rawText.trim()) {
    return {
      fileId,
      data: {
        version: 1,
        updatedAt: new Date().toISOString(),
        transactions: [],
        savedDescriptions: [],
      },
    };
  }

  try {
    const parsed = JSON.parse(rawText) as Partial<DriveFinanceFile>;
    const transactions = Array.isArray(parsed.transactions) ? parsed.transactions : [];
    const savedDescriptions = Array.isArray(parsed.savedDescriptions)
      ? parsed.savedDescriptions
      : [];
    return {
      fileId,
      data: {
        version: 1,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        transactions,
        savedDescriptions,
      },
    };
  } catch {
    throw new Error('O arquivo de dados no Google Drive está corrompido.');
  }
}

async function writeDriveDataFile(
  accessToken: string,
  fileId: string | null,
  data: DriveFinanceFile
): Promise<void> {
  const jsonContent = JSON.stringify(data);

  if (!fileId) {
    const boundary = `crisfinance_${generateId().replace(/-/g, '')}`;
    const metadata = JSON.stringify({
      name: DRIVE_DATA_FILENAME,
      parents: ['appDataFolder'],
      mimeType: 'application/json',
    });

    const multipartBody =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${metadata}\r\n` +
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${jsonContent}\r\n` +
      `--${boundary}--`;

    await driveFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      accessToken,
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    return;
  }

  await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id`,
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: jsonContent,
    }
  );
}

function sortRecords(data: DriveFinanceFile): {
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
} {
  return {
    transactions: [...data.transactions].sort((a, b) =>
      (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    ),
    savedDescriptions: [...data.savedDescriptions].sort((a, b) =>
      (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '')
    ),
  };
}

export async function loadCloudFinanceData(accessToken: string): Promise<{
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
}> {
  const { data } = await readDriveDataFile(accessToken);
  return sortRecords(data);
}

export async function createCloudTransaction(
  accessToken: string,
  uid: string,
  payload: {
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    type: TransactionType;
  }
): Promise<{
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
}> {
  const cleanDescription = payload.description.trim().slice(0, 120);
  const roundedAmount = Math.round(payload.amount * 100) / 100;
  const createdAt = new Date().toISOString();
  const dateKey = getLocalDateKey(new Date());

  if (!cleanDescription) {
    throw new Error('Descrição inválida.');
  }
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > 999999999) {
    throw new Error('Valor inválido.');
  }

  const { fileId, data } = await readDriveDataFile(accessToken);

  const newTx: TransactionRecord = {
    id: generateId(),
    userId: uid,
    description: cleanDescription,
    amount: roundedAmount,
    paymentMethod: payload.paymentMethod,
    type: payload.type,
    dateKey,
    createdAt,
  };

  const nextTransactions = [newTx, ...data.transactions];
  const nextDescriptions = [...data.savedDescriptions];
  const existingIdx = nextDescriptions.findIndex(
    (item) => item.text.trim().toLowerCase() === cleanDescription.toLowerCase()
  );

  if (existingIdx >= 0) {
    nextDescriptions[existingIdx] = {
      ...nextDescriptions[existingIdx],
      text: cleanDescription,
      lastUsedAt: createdAt,
      usageCount: nextDescriptions[existingIdx].usageCount + 1,
    };
  } else {
    nextDescriptions.unshift({
      id: generateId(),
      userId: uid,
      text: cleanDescription,
      lastUsedAt: createdAt,
      usageCount: 1,
    });
  }

  const nextFile: DriveFinanceFile = {
    version: 1,
    updatedAt: createdAt,
    transactions: nextTransactions,
    savedDescriptions: nextDescriptions,
  };

  await writeDriveDataFile(accessToken, fileId, nextFile);
  return sortRecords(nextFile);
}

export async function deleteCloudTransaction(
  accessToken: string,
  id: string
): Promise<{
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
}> {
  const { fileId, data } = await readDriveDataFile(accessToken);
  const nextFile: DriveFinanceFile = {
    version: 1,
    updatedAt: new Date().toISOString(),
    transactions: data.transactions.filter((tx) => tx.id !== id),
    savedDescriptions: data.savedDescriptions,
  };
  await writeDriveDataFile(accessToken, fileId, nextFile);
  return sortRecords(nextFile);
}

export async function deleteCloudSavedDescription(
  accessToken: string,
  id: string
): Promise<{
  transactions: TransactionRecord[];
  savedDescriptions: SavedDescriptionRecord[];
}> {
  const { fileId, data } = await readDriveDataFile(accessToken);
  const nextFile: DriveFinanceFile = {
    version: 1,
    updatedAt: new Date().toISOString(),
    transactions: data.transactions,
    savedDescriptions: data.savedDescriptions.filter((desc) => desc.id !== id),
  };
  await writeDriveDataFile(accessToken, fileId, nextFile);
  return sortRecords(nextFile);
}
