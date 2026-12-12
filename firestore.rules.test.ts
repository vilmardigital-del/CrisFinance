import { readFileSync } from 'node:fs';

export interface AdversarialTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified?: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    name: '1. Unauthenticated transaction create',
    operation: 'create',
    path: '/users/userA/transactions/tx_1',
    authUid: null,
    payload: { userId: 'userA', description: 'Venda', amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Cross-user transaction list',
    operation: 'list',
    path: '/users/userA/transactions',
    authUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Unverified email create',
    operation: 'create',
    path: '/users/userA/transactions/tx_2',
    authUid: 'userA',
    emailVerified: false,
    payload: { userId: 'userA', description: 'Venda', amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Spoofed userId field in payload',
    operation: 'create',
    path: '/users/userA/transactions/tx_3',
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userB', description: 'Venda', amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Shadow field injection',
    operation: 'create',
    path: '/users/userA/transactions/tx_4',
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userA', description: 'Venda', amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Invalid oversized document ID',
    operation: 'create',
    path: `/users/userA/transactions/${'a'.repeat(150)}`,
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userA', description: 'Venda', amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Oversized description (> 120 chars)',
    operation: 'create',
    path: '/users/userA/transactions/tx_5',
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userA', description: 'x'.repeat(121), amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Negative amount',
    operation: 'create',
    path: '/users/userA/transactions/tx_6',
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userA', description: 'Venda', amount: -50, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Invalid paymentMethod enum',
    operation: 'create',
    path: '/users/userA/transactions/tx_7',
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userA', description: 'Venda', amount: 10, paymentMethod: 'cheque', type: 'entrada', dateKey: '2026-12-12' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Client-forged timestamp',
    operation: 'create',
    path: '/users/userA/transactions/tx_8',
    authUid: 'userA',
    emailVerified: true,
    payload: { userId: 'userA', description: 'Venda', amount: 10, paymentMethod: 'pix', type: 'entrada', dateKey: '2026-12-12', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Forbidden transaction update',
    operation: 'update',
    path: '/users/userA/transactions/tx_1',
    authUid: 'userA',
    emailVerified: true,
    payload: { amount: 9999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Immutable text modification on description update',
    operation: 'update',
    path: '/users/userA/descriptions/desc_1',
    authUid: 'userA',
    emailVerified: true,
    payload: { text: 'Alterado', usageCount: 2 },
    expected: 'PERMISSION_DENIED',
  },
];

export function verifyRulesContainHardenedGates(rulesPath = 'firestore.rules'): boolean {
  const content = readFileSync(rulesPath, 'utf8');
  return (
    content.includes("rules_version = '2';") &&
    content.includes('allow read, write: if false;') &&
    content.includes('request.auth.token.email_verified == true') &&
    content.includes('isValidTransaction(') &&
    content.includes('isValidDescription(') &&
    content.includes('isValidUserProfile(')
  );
}
