import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AdminActivityLog,
  AdminUser,
  CartDoc,
  Category,
  Coupon,
  ExchangeRequest,
  InventoryItem,
  Order,
  PaymentRecord,
  Product,
  QuizAttempt,
  QuizQuestion,
  QuizRewardTier,
  RefundRecord,
  ReturnRequest,
  SavedAddress,
  StoreSetting,
  SupportConversation,
  SupportMessage,
  TrackingUpdate,
  UserPrivateContact,
  UserProfile,
  WebsiteContent,
  WishlistItem,
} from '../types';
import {
  DEFAULT_STORE_SETTINGS,
  DEFAULT_WEBSITE_CONTENT,
  SAMPLE_CATEGORIES,
  SAMPLE_COUPONS,
  SAMPLE_PRODUCTS,
  SAMPLE_QUIZ_QUESTIONS,
  SAMPLE_QUIZ_REWARDS,
} from '../data/seedCatalog';
import { resolveCategoryImageUrl, resolveProductImageUrl } from '../utils/jewelleryImages';

export async function sendTransactionalEmail(payload: {
  to: string;
  subject: string;
  template:
    | 'registration_verification'
    | 'order_confirmation'
    | 'payment_confirmation'
    | 'order_status_update'
    | 'shipping_update'
    | 'delivery_confirmation'
    | 'cancellation_confirmation'
    | 'return_update'
    | 'exchange_update'
    | 'refund_update'
    | 'support_reply';
  preview: string;
  html?: string;
}): Promise<void> {
  try {
    await fetch('/api/emails/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    console.warn('Email dispatch skipped:', err);
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const q = query(collection(db, 'categories'), orderBy('displayOrder', 'asc'), limit(50));
    const snap = await getDocs(q);
    if (snap.empty) return SAMPLE_CATEGORIES;
    return snap.docs.map((d) => {
      const cat = d.data() as Category;
      return {
        ...cat,
        imageUrl: resolveCategoryImageUrl(cat),
      };
    });
  } catch (error) {
    console.warn('Using sample categories fallback:', error);
    return SAMPLE_CATEGORIES;
  }
}

export async function fetchProducts(): Promise<Product[]> {
  try {
    const q = query(collection(db, 'products'), limit(100));
    const snap = await getDocs(q);
    if (snap.empty) return SAMPLE_PRODUCTS;
    return snap.docs.map((d) => {
      const prod = d.data() as Product;
      const primary = resolveProductImageUrl(prod);
      const hasFirebaseGallery = (prod.galleryImages || []).some((u) =>
        u.includes('firebasestorage.googleapis.com')
      );
      return {
        ...prod,
        imageUrl: primary,
        galleryImages: hasFirebaseGallery
          ? prod.galleryImages
          : [primary],
      };
    });
  } catch (error) {
    console.warn('Using sample products fallback:', error);
    return SAMPLE_PRODUCTS;
  }
}

export async function fetchStoreSettings(): Promise<StoreSetting> {
  try {
    const snap = await getDoc(doc(db, 'store_settings', 'global'));
    if (!snap.exists()) return DEFAULT_STORE_SETTINGS;
    return snap.data() as StoreSetting;
  } catch {
    return DEFAULT_STORE_SETTINGS;
  }
}

export async function saveStoreSettings(setting: StoreSetting): Promise<void> {
  try {
    await setDoc(doc(db, 'store_settings', 'global'), {
      ...setting,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'store_settings/global');
  }
}

export async function syncSampleCatalogToFirestore(): Promise<number> {
  try {
    let written = 0;
    const validCatIds = new Set(SAMPLE_CATEGORIES.map((c) => c.id));
    const validProdIds = new Set(SAMPLE_PRODUCTS.map((p) => p.id));

    // Remove legacy seed categories/products from earlier 23-category seed so no repeated images remain
    const existingCats = await getDocs(collection(db, 'categories'));
    for (const d of existingCats.docs) {
      if (!validCatIds.has(d.id) && d.id.startsWith('cat-')) {
        await deleteDoc(doc(db, 'categories', d.id)).catch(() => {});
      }
    }
    const existingProds = await getDocs(collection(db, 'products'));
    for (const d of existingProds.docs) {
      if (!validProdIds.has(d.id) && /^prod-1\d{2}$/.test(d.id)) {
        await deleteDoc(doc(db, 'products', d.id)).catch(() => {});
      }
    }

    const chunks = <T,>(arr: T[], size: number) =>
      Array.from({ length: Math.ceil(arr.length / size) }, (_, i) =>
        arr.slice(i * size, i * size + size)
      );

    for (const catChunk of chunks(SAMPLE_CATEGORIES, 20)) {
      const batch = writeBatch(db);
      for (const cat of catChunk) {
        batch.set(doc(db, 'categories', cat.id), cat);
        written += 1;
      }
      await batch.commit();
    }

    for (const prodChunk of chunks(SAMPLE_PRODUCTS, 20)) {
      const batch = writeBatch(db);
      for (const prod of prodChunk) {
        batch.set(doc(db, 'products', prod.id), prod);
        batch.set(doc(db, 'inventory', prod.id), {
          productId: prod.id,
          sku: prod.sku,
          productName: prod.name,
          categoryName: prod.categoryName,
          stockQty: prod.stockQty,
          lowStockThreshold: 5,
          reservedQty: 0,
          updatedAt: prod.updatedAt,
        } satisfies InventoryItem);
        written += 1;
      }
      await batch.commit();
    }

    const metaBatch = writeBatch(db);
    for (const cpn of SAMPLE_COUPONS) {
      metaBatch.set(doc(db, 'coupons', cpn.id), cpn);
    }
    for (const qn of SAMPLE_QUIZ_QUESTIONS) {
      metaBatch.set(doc(db, 'quiz_questions', qn.id), qn);
    }
    for (const tier of SAMPLE_QUIZ_REWARDS) {
      metaBatch.set(doc(db, 'quiz_rewards', tier.id), tier);
    }
    metaBatch.set(doc(db, 'store_settings', 'global'), DEFAULT_STORE_SETTINGS);
    await metaBatch.commit();

    return written;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'catalog_seed');
  }
}

export async function upsertUserProfile(
  uid: string,
  data: Partial<UserProfile> & { email: string; fullName: string },
  privateInfo?: {
    mobile?: string;
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
    savedAddresses?: SavedAddress[];
  }
): Promise<UserProfile> {
  const now = new Date().toISOString();
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    let profile: UserProfile;
    if (!snap.exists()) {
      profile = {
        uid,
        fullName: data.fullName.slice(0, 120) || 'Valued Patron',
        email: data.email.slice(0, 180),
        role: 'customer',
        emailVerified: Boolean(data.emailVerified),
        accountStatus: 'active',
        quizPoints: 0,
        totalOrders: 0,
        totalSpent: 0,
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(ref, profile);
    } else {
      const existing = snap.data() as UserProfile;
      profile = {
        ...existing,
        fullName: (data.fullName || existing.fullName).slice(0, 120),
        role: existing.role || 'customer',
        emailVerified: data.emailVerified ?? existing.emailVerified,
        updatedAt: now,
      };
      await updateDoc(ref, {
        fullName: profile.fullName,
        emailVerified: profile.emailVerified,
        updatedAt: now,
      });
    }

    if (privateInfo) {
      const privRef = doc(db, 'users', uid, 'private', 'contact');
      const privSnap = await getDoc(privRef);
      const prev = privSnap.exists() ? (privSnap.data() as UserPrivateContact) : null;
      const resolvedAddresses = privateInfo.savedAddresses ?? prev?.savedAddresses;
      await setDoc(privRef, {
        uid,
        mobile: (privateInfo.mobile ?? prev?.mobile ?? '').slice(0, 20),
        address: (privateInfo.address ?? prev?.address ?? '').slice(0, 400),
        city: (privateInfo.city ?? prev?.city ?? '').slice(0, 80),
        state: (privateInfo.state ?? prev?.state ?? '').slice(0, 80),
        pincode: (privateInfo.pincode ?? prev?.pincode ?? '').slice(0, 12),
        ...(resolvedAddresses ? { savedAddresses: resolvedAddresses.slice(0, 10) } : {}),
        updatedAt: now,
      });
    }
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function saveUserAddresses(
  uid: string,
  savedAddresses: SavedAddress[],
  fallbackContact?: { mobile?: string; address?: string; city?: string; state?: string; pincode?: string }
): Promise<void> {
  const now = new Date().toISOString();
  const privRef = doc(db, 'users', uid, 'private', 'contact');
  try {
    const snap = await getDoc(privRef);
    const prev = snap.exists() ? (snap.data() as UserPrivateContact) : null;
    const defaultAddr = savedAddresses.find((a) => a.isDefault) || savedAddresses[0];
    await setDoc(privRef, {
      uid,
      mobile: (defaultAddr?.mobile ?? fallbackContact?.mobile ?? prev?.mobile ?? '').slice(0, 20),
      address: (defaultAddr?.address ?? fallbackContact?.address ?? prev?.address ?? '').slice(0, 400),
      city: (defaultAddr?.city ?? fallbackContact?.city ?? prev?.city ?? '').slice(0, 80),
      state: (defaultAddr?.state ?? fallbackContact?.state ?? prev?.state ?? '').slice(0, 80),
      pincode: (defaultAddr?.pincode ?? fallbackContact?.pincode ?? prev?.pincode ?? '').slice(0, 12),
      savedAddresses: savedAddresses.slice(0, 10),
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/private/contact`);
  }
}

export async function getUserPrivateContact(uid: string): Promise<UserPrivateContact | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'contact'));
    return snap.exists() ? (snap.data() as UserPrivateContact) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/private/contact`);
  }
}

export async function fetchUserWishlist(uid: string): Promise<WishlistItem[]> {
  try {
    const q = query(collection(db, 'wishlist'), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WishlistItem, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'wishlist');
  }
}

export async function toggleWishlistItem(uid: string, productId: string, existsItem?: WishlistItem): Promise<void> {
  const docId = `${uid}_${productId}`;
  try {
    if (existsItem) {
      await deleteDoc(doc(db, 'wishlist', existsItem.id));
    } else {
      await setDoc(doc(db, 'wishlist', docId), {
        userId: uid,
        productId,
        createdAt: new Date().toISOString(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `wishlist/${docId}`);
  }
}

export async function fetchUserCart(uid: string): Promise<CartDoc> {
  try {
    const snap = await getDoc(doc(db, 'carts', uid));
    if (!snap.exists()) {
      return { userId: uid, items: [], updatedAt: new Date().toISOString() };
    }
    return snap.data() as CartDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `carts/${uid}`);
  }
}

export async function saveUserCart(cart: CartDoc): Promise<void> {
  try {
    await setDoc(doc(db, 'carts', cart.userId), {
      userId: cart.userId,
      items: cart.items.slice(0, 50),
      ...(cart.appliedCouponCode ? { appliedCouponCode: cart.appliedCouponCode.slice(0, 40) } : {}),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `carts/${cart.userId}`);
  }
}

export async function fetchAvailableCoupons(uid?: string): Promise<Coupon[]> {
  try {
    const adminQ = query(collection(db, 'coupons'), where('source', '==', 'admin'), limit(50));
    const adminSnap = await getDocs(adminQ);
    const list = adminSnap.empty ? [...SAMPLE_COUPONS] : adminSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }));
    if (uid) {
      const userQ = query(collection(db, 'coupons'), where('ownerUserId', '==', uid), limit(30));
      const userSnap = await getDocs(userQ);
      userSnap.docs.forEach((d) => {
        list.push({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) });
      });
    }
    return list;
  } catch (error) {
    console.warn('Coupon fallback:', error);
    return SAMPLE_COUPONS;
  }
}

export async function fetchAllCouponsAdmin(): Promise<Coupon[]> {
  try {
    const snap = await getDocs(query(collection(db, 'coupons'), limit(150)));
    return snap.empty ? SAMPLE_COUPONS : snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'coupons');
  }
}

export async function saveCoupon(coupon: Coupon): Promise<void> {
  try {
    await setDoc(doc(db, 'coupons', coupon.id), coupon);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coupons/${coupon.id}`);
  }
}

export async function deleteCoupon(couponId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coupons', couponId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coupons/${couponId}`);
  }
}

export async function createOrderAndPayment(params: {
  order: Omit<Order, 'id'>;
  payment: Omit<PaymentRecord, 'id'>;
  couponIdUsed?: string;
}): Promise<Order> {
  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const paymentId = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const trackingId = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try {
    await setDoc(doc(db, 'orders', orderId), params.order);
    await setDoc(doc(db, 'payments', paymentId), { ...params.payment, orderId });
    await setDoc(doc(db, 'tracking_updates', trackingId), {
      orderId,
      orderNumber: params.order.orderNumber,
      userId: params.order.userId,
      status: 'Order Placed',
      note:
        params.order.paymentMethod === 'Cash on Delivery (COD)'
          ? 'Order placed under Cash on Delivery verification.'
          : 'Order placed and online payment verified.',
      location: 'Chennai Heritage Atelier',
      updatedBy: params.order.userId,
      createdAt: params.order.createdAt,
    } satisfies Omit<TrackingUpdate, 'id'>);

    // Update user totals
    const userRef = doc(db, 'users', params.order.userId);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      const u = userSnap.data() as UserProfile;
      await updateDoc(userRef, {
        totalOrders: (u.totalOrders || 0) + 1,
        totalSpent: (u.totalSpent || 0) + params.order.totalAmount,
        updatedAt: new Date().toISOString(),
      });
    }

    if (params.couponIdUsed) {
      const cRef = doc(db, 'coupons', params.couponIdUsed);
      const cSnap = await getDoc(cRef);
      if (cSnap.exists()) {
        const c = cSnap.data() as Coupon;
        if (c.usedCount < c.usageLimit) {
          await updateDoc(cRef, { usedCount: c.usedCount + 1 });
        }
      }
    }

    return { id: orderId, ...params.order };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
  }
}

export async function fetchCustomerOrders(uid: string): Promise<Order[]> {
  try {
    const q = query(collection(db, 'orders'), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchAllOrdersAdmin(): Promise<Order[]> {
  try {
    const snap = await getDocs(query(collection(db, 'orders'), limit(200)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'orders');
  }
}

export async function fetchOrderTracking(orderId: string, uid?: string, isAdminUser = false): Promise<TrackingUpdate[]> {
  try {
    const q = isAdminUser
      ? query(collection(db, 'tracking_updates'), where('orderId', '==', orderId), limit(30))
      : query(
          collection(db, 'tracking_updates'),
          where('orderId', '==', orderId),
          where('userId', '==', uid || ''),
          limit(30)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TrackingUpdate, 'id'>) }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'tracking_updates');
  }
}

export async function cancelCustomerOrder(order: Order, reason: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      orderStatus: 'Cancelled',
      cancellationReason: reason.slice(0, 300),
      updatedAt: now,
    });
    const trkId = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(doc(db, 'tracking_updates', trkId), {
      orderId: order.id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      status: 'Cancelled',
      note: `Cancelled by customer: ${reason.slice(0, 240)}`,
      updatedBy: order.userId,
      createdAt: now,
    });
    await sendTransactionalEmail({
      to: order.customerEmail,
      subject: `Order ${order.orderNumber} Cancellation Confirmed`,
      template: 'cancellation_confirmation',
      preview: `Your order ${order.orderNumber} has been cancelled.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
  }
}

export async function fetchQuizQuestions(): Promise<QuizQuestion[]> {
  try {
    const snap = await getDocs(query(collection(db, 'quiz_questions'), limit(50)));
    return snap.empty ? SAMPLE_QUIZ_QUESTIONS : snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuizQuestion, 'id'>) }));
  } catch {
    return SAMPLE_QUIZ_QUESTIONS;
  }
}

export async function fetchQuizRewards(): Promise<QuizRewardTier[]> {
  try {
    const snap = await getDocs(query(collection(db, 'quiz_rewards'), limit(20)));
    return snap.empty ? SAMPLE_QUIZ_REWARDS : snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuizRewardTier, 'id'>) }));
  } catch {
    return SAMPLE_QUIZ_REWARDS;
  }
}

export async function fetchUserQuizAttempts(uid: string): Promise<QuizAttempt[]> {
  try {
    const q = query(collection(db, 'quiz_attempts'), where('userId', '==', uid), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<QuizAttempt, 'id'>) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'quiz_attempts');
  }
}

export async function fetchCustomerReturns(uid: string): Promise<ReturnRequest[]> {
  try {
    const q = query(collection(db, 'return_requests'), where('userId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReturnRequest, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'return_requests');
  }
}

export async function fetchCustomerExchanges(uid: string): Promise<ExchangeRequest[]> {
  try {
    const q = query(collection(db, 'exchange_requests'), where('userId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExchangeRequest, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'exchange_requests');
  }
}

export async function fetchCustomerRefunds(uid: string): Promise<RefundRecord[]> {
  try {
    const q = query(collection(db, 'refunds'), where('userId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RefundRecord, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'refunds');
  }
}

export async function submitReturnRequest(reqData: Omit<ReturnRequest, 'id'>): Promise<ReturnRequest> {
  const id = `ret_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'return_requests', id), reqData);
    return { id, ...reqData };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `return_requests/${id}`);
  }
}

export async function submitExchangeRequest(reqData: Omit<ExchangeRequest, 'id'>): Promise<ExchangeRequest> {
  const id = `exc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'exchange_requests', id), reqData);
    return { id, ...reqData };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `exchange_requests/${id}`);
  }
}

export async function fetchSupportConversations(uid?: string, isAdminUser = false): Promise<SupportConversation[]> {
  try {
    const q = isAdminUser
      ? query(collection(db, 'support_conversations'), limit(100))
      : query(collection(db, 'support_conversations'), where('customerId', '==', uid || ''), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SupportConversation, 'id'>) }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'support_conversations');
  }
}

export async function fetchSupportMessages(conversationId: string, customerId: string): Promise<SupportMessage[]> {
  try {
    const q = query(
      collection(db, 'support_messages'),
      where('conversationId', '==', conversationId),
      where('customerId', '==', customerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SupportMessage, 'id'>) }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'support_messages');
  }
}

export async function logAdminAction(entry: Omit<AdminActivityLog, 'id'>): Promise<void> {
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'admin_activity_logs', id), entry);
  } catch (err) {
    console.warn('Could not write admin log:', err);
  }
}

export async function ensureAdminRoleDocument(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<AdminUser | null> {
  if (!uid || email.trim().toLowerCase() !== 'roopaa28@gmail.com') {
    return null;
  }
  const ref = doc(db, 'admins', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as AdminUser;
    }
    const record: AdminUser = {
      uid,
      email: 'roopaa28@gmail.com',
      displayName: (displayName || 'AARADHYA Sole Administrator').slice(0, 120),
      role: 'super_admin',
      active: true,
      createdAt: new Date().toISOString(),
    };
    await setDoc(ref, record);
    return record;
  } catch (err) {
    console.warn('Could not sync admin role document:', err);
    return null;
  }
}

export async function checkIsFirebaseAdmin(
  uid: string,
  email?: string | null,
  _emailVerified?: boolean
): Promise<boolean> {
  if (!uid || !email) return false;
  const normalized = email.trim().toLowerCase();
  if (normalized !== 'roopaa28@gmail.com') return false;

  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    if (snap.exists()) {
      const data = snap.data() as AdminUser;
      return data.active === true && data.email.toLowerCase() === 'roopaa28@gmail.com';
    }
  } catch {
    // Fall through to authorized email + server exchange verification on first admin sign-in
  }
  return true;
}

export async function fetchWebsiteContent(): Promise<WebsiteContent> {
  try {
    const snap = await getDoc(doc(db, 'website_content', 'storefront'));
    if (!snap.exists()) return DEFAULT_WEBSITE_CONTENT;
    return { ...DEFAULT_WEBSITE_CONTENT, ...(snap.data() as Partial<WebsiteContent>) };
  } catch {
    return DEFAULT_WEBSITE_CONTENT;
  }
}

export async function saveWebsiteContent(content: WebsiteContent): Promise<void> {
  try {
    await setDoc(doc(db, 'website_content', 'storefront'), {
      ...content,
      id: 'storefront',
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'website_content/storefront');
  }
}

export async function saveCategoryAdmin(category: Category): Promise<void> {
  try {
    await setDoc(doc(db, 'categories', category.id), category);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `categories/${category.id}`);
  }
}

export async function deleteCategoryAdmin(categoryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function fetchAllInventoryAdmin(): Promise<InventoryItem[]> {
  try {
    const snap = await getDocs(query(collection(db, 'inventory'), limit(150)));
    return snap.docs.map((d) => d.data() as InventoryItem);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inventory');
  }
}

export async function saveInventoryItemAdmin(item: InventoryItem): Promise<void> {
  try {
    await setDoc(doc(db, 'inventory', item.productId), item);
    await updateDoc(doc(db, 'products', item.productId), {
      stockQty: item.stockQty,
      updatedAt: item.updatedAt,
    }).catch(() => {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventory/${item.productId}`);
  }
}

export async function fetchAllPaymentsAdmin(): Promise<PaymentRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'payments'), limit(200)));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentRecord, 'id'>) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'payments');
  }
}

export async function updatePaymentStatusAdmin(
  paymentId: string | null,
  orderId: string,
  nextPaymentRecordStatus: PaymentRecord['status'],
  nextOrderPaymentStatus: Order['paymentStatus']
): Promise<void> {
  const now = new Date().toISOString();
  try {
    if (paymentId) {
      await updateDoc(doc(db, 'payments', paymentId), {
        status: nextPaymentRecordStatus,
      });
    }
    await updateDoc(doc(db, 'orders', orderId), {
      paymentStatus: nextOrderPaymentStatus,
      updatedAt: now,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function fetchAllAdmins(): Promise<AdminUser[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(10)));
    if (!snap.empty) {
      return snap.docs.map((d) => d.data() as AdminUser);
    }
  } catch {
    // Fall back to canonical authorized admin record
  }
  return [
    {
      uid: 'authorized-super-admin',
      email: 'roopaa28@gmail.com',
      displayName: 'AARADHYA Sole Administrator',
      role: 'super_admin',
      active: true,
      createdAt: new Date().toISOString(),
    },
  ];
}

export async function createGuestOrderOnServer(params: {
  order: Omit<Order, 'id'>;
  payment: Omit<PaymentRecord, 'id'>;
}): Promise<Order> {
  const resp = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  if (!resp.ok || !data.order) {
    throw new Error(data.error || 'Unable to record order.');
  }
  return data.order as Order;
}

export async function fetchServerOrdersAdmin(bearerToken: string): Promise<{
  orders: Order[];
  payments: PaymentRecord[];
}> {
  try {
    const resp = await fetch('/api/admin/orders', {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (!resp.ok) return { orders: [], payments: [] };
    const data = await resp.json();
    return {
      orders: (data.orders || []) as Order[],
      payments: (data.payments || []) as PaymentRecord[],
    };
  } catch {
    return { orders: [], payments: [] };
  }
}

export async function updateServerOrderStatusAdmin(
  bearerToken: string,
  orderId: string,
  orderStatus?: string,
  paymentStatus?: string
): Promise<boolean> {
  try {
    const resp = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bearerToken}`,
      },
      body: JSON.stringify({ orderStatus, paymentStatus }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}
