/**
 * Security Rules Specification & Verification Suite for AARADHYA Heritage Jewels.
 * Verifies the "Dirty Dozen" adversarial payloads against Firestore security invariants.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 'DD-01',
    name: 'Privilege Escalation via /admins write',
    collection: 'admins',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow field injection (isAdmin: true) on /users',
    collection: 'users',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Cross-tenant /orders list without uid filter',
    collection: 'orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Client-side paymentStatus tampering on /orders',
    collection: 'orders',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Customer forging /tracking_updates',
    collection: 'tracking_updates',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Cross-user PII read on /users/{uid}/private/contact',
    collection: 'users/other/private/contact',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Support message injection into another customer thread',
    collection: 'support_messages',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Customer altering product priceInr',
    collection: 'products',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Oversized 1KB+ document ID poisoning',
    collection: 'wishlist',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Unauthenticated coupon creation',
    collection: 'coupons',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Customer reading or deleting admin_activity_logs',
    collection: 'admin_activity_logs',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Customer cancelling an already Delivered order',
    collection: 'orders',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
];
