import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { Heart, LogOut, Menu, Search, ShieldAlert, ShoppingBag, User, X } from 'lucide-react';
import { auth, AUTHORIZED_ADMIN_EMAIL, db, testConnection } from './firebase';
import {
  CartItem,
  Category,
  Coupon,
  Order,
  Product,
  QuizAttempt,
  QuizQuestion,
  QuizRewardTier,
  StoreSetting,
  UserPrivateContact,
  UserProfile,
  WebsiteContent,
  WishlistItem,
} from './types';
import {
  DEFAULT_STORE_SETTINGS,
  DEFAULT_WEBSITE_CONTENT,
  SAMPLE_CATEGORIES,
  SAMPLE_COUPONS,
  SAMPLE_PRODUCTS,
  SAMPLE_QUIZ_QUESTIONS,
  SAMPLE_QUIZ_REWARDS,
} from './data/seedCatalog';
import {
  checkIsFirebaseAdmin,
  ensureAdminRoleDocument,
  fetchAvailableCoupons,
  fetchCategories,
  fetchCustomerOrders,
  fetchProducts,
  fetchQuizQuestions,
  fetchQuizRewards,
  fetchStoreSettings,
  fetchUserCart,
  fetchUserQuizAttempts,
  fetchUserWishlist,
  fetchWebsiteContent,
  getUserPrivateContact,
  saveUserCart,
  toggleWishlistItem,
  upsertUserProfile,
} from './services/firestoreService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CustomerStorefront } from './components/CustomerStorefront';
import { HeritageQuiz } from './components/HeritageQuiz';
import { WishlistCartCheckout } from './components/WishlistCartCheckout';
import { DualAuthPortal } from './components/DualAuthPortal';
import { CustomerAccountPortal } from './components/CustomerAccountPortal';
import { AdminDashboard } from './components/AdminDashboard';

export type AppRoute =
  | 'home'
  | 'shop'
  | 'collections'
  | 'bridal'
  | 'quiz'
  | 'wishlist'
  | 'cart'
  | 'checkout'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'dashboard'
  | 'admin-login'
  | 'admin';

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  home: '/',
  shop: '/shop',
  collections: '/collections',
  bridal: '/bridal',
  quiz: '/quiz',
  wishlist: '/wishlist',
  cart: '/cart',
  checkout: '/checkout',
  login: '/login',
  register: '/register',
  'forgot-password': '/forgot-password',
  dashboard: '/dashboard',
  'admin-login': '/admin/login',
  admin: '/admin',
};

const STORAGE_WISHLIST_KEY = 'aaradhya_wishlist_v1';
const STORAGE_CART_KEY = 'aaradhya_cart_v1';
const STORAGE_QUIZ_KEY = 'aaradhya_quiz_v1';
const STORAGE_ORDERS_KEY = 'aaradhya_orders_v1';

interface LocalQuizState {
  points: number;
  attempts: QuizAttempt[];
  rewardCoupons: Coupon[];
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function resolveRouteFromLocation(): AppRoute {
  if (window.location.hash === '#admin') {
    return 'admin';
  }
  const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
  switch (normalized) {
    case '/':
      return 'home';
    case '/shop':
      return 'shop';
    case '/collections':
      return 'collections';
    case '/bridal':
      return 'bridal';
    case '/quiz':
      return 'quiz';
    case '/wishlist':
      return 'wishlist';
    case '/cart':
      return 'cart';
    case '/checkout':
      return 'checkout';
    case '/login':
      return 'login';
    case '/register':
      return 'register';
    case '/forgot-password':
      return 'forgot-password';
    case '/dashboard':
    case '/account':
      return 'dashboard';
    case '/admin/login':
      return 'admin-login';
    case '/admin':
      return 'admin';
    default:
      return 'home';
  }
}

function AppInner() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRouteFromLocation());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('All');

  // Auth & Role Verification State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [adminRoleChecked, setAdminRoleChecked] = useState(false);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);
  const [adminSession, setAdminSession] = useState<{
    bearerToken: string;
    email: string;
    uid: string;
  } | null>(null);

  // Public Catalog & Dynamic Content State
  const [categories, setCategories] = useState<Category[]>(SAMPLE_CATEGORIES);
  const [products, setProducts] = useState<Product[]>(SAMPLE_PRODUCTS);
  const [serverCoupons, setServerCoupons] = useState<Coupon[]>(SAMPLE_COUPONS);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>(SAMPLE_QUIZ_QUESTIONS);
  const [quizRewards, setQuizRewards] = useState<QuizRewardTier[]>(SAMPLE_QUIZ_REWARDS);
  const [storeSettings, setStoreSettings] = useState<StoreSetting>(DEFAULT_STORE_SETTINGS);
  const [websiteContent, setWebsiteContent] = useState<WebsiteContent>(DEFAULT_WEBSITE_CONTENT);

  // Customer Authenticated Data
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [privateContact, setPrivateContact] = useState<UserPrivateContact | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customerQuizAttempts, setCustomerQuizAttempts] = useState<QuizAttempt[]>([]);

  // Visitor Storefront State (localStorage persisted when signed out)
  const [wishlist, setWishlist] = useState<WishlistItem[]>(() =>
    readLocalJson<WishlistItem[]>(STORAGE_WISHLIST_KEY, [])
  );
  const initialCart = useMemo(
    () =>
      readLocalJson<{ items: CartItem[]; appliedCouponCode: string }>(STORAGE_CART_KEY, {
        items: [],
        appliedCouponCode: '',
      }),
    []
  );
  const [cartItems, setCartItems] = useState<CartItem[]>(initialCart.items);
  const [appliedCouponCode, setAppliedCouponCode] = useState(initialCart.appliedCouponCode);
  const [quizState, setQuizState] = useState<LocalQuizState>(() =>
    readLocalJson<LocalQuizState>(STORAGE_QUIZ_KEY, { points: 0, attempts: [], rewardCoupons: [] })
  );
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const navigateTo = useCallback((nextRoute: AppRoute, replace = false) => {
    const targetPath = ROUTE_TO_PATH[nextRoute] || '/';
    if (window.location.pathname !== targetPath || window.location.hash) {
      if (replace) {
        window.history.replaceState({}, '', targetPath);
      } else {
        window.history.pushState({}, '', targetPath);
      }
    }
    setRoute(nextRoute);
    setMobileMenuOpen(false);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (window.location.hash === '#admin') {
      window.history.replaceState({}, '', '/admin');
    }
    const handleLocationChange = () => {
      setRoute(resolveRouteFromLocation());
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const loadPublicCatalog = useCallback(async () => {
    const [cats, prods, qns, rwds, settings, content, cpns] = await Promise.all([
      fetchCategories(),
      fetchProducts(),
      fetchQuizQuestions(),
      fetchQuizRewards(),
      fetchStoreSettings(),
      fetchWebsiteContent(),
      fetchAvailableCoupons(auth.currentUser?.uid),
    ]);
    setCategories(cats);
    setProducts(prods);
    setQuizQuestions(qns);
    setQuizRewards(rwds);
    setStoreSettings(settings);
    setWebsiteContent(content);
    setServerCoupons(cpns);
  }, []);

  const loadCustomerData = useCallback(async (fbUser: FirebaseUser) => {
    try {
      const userSnap = await getDoc(doc(db, 'users', fbUser.uid));
      let profile: UserProfile;
      if (userSnap.exists()) {
        profile = userSnap.data() as UserProfile;
      } else {
        profile = await upsertUserProfile(fbUser.uid, {
          fullName: fbUser.displayName || 'Valued Patron',
          email: fbUser.email || '',
          role: 'customer',
          emailVerified: fbUser.emailVerified,
        });
      }
      setUserProfile(profile);

      const [priv, wish, cart, ords, qAtts, cpns] = await Promise.all([
        getUserPrivateContact(fbUser.uid),
        fetchUserWishlist(fbUser.uid),
        fetchUserCart(fbUser.uid),
        fetchCustomerOrders(fbUser.uid),
        fetchUserQuizAttempts(fbUser.uid),
        fetchAvailableCoupons(fbUser.uid),
      ]);

      setPrivateContact(priv);
      setWishlist(wish);
      setCartItems((prev) => {
        if (cart.items.length > 0) return cart.items;
        return prev;
      });
      if (cart.appliedCouponCode) setAppliedCouponCode(cart.appliedCouponCode);
      setOrders(ords);
      setCustomerQuizAttempts(qAtts);
      setServerCoupons(cpns);
    } catch (err) {
      console.error('Error hydrating customer data:', err);
    }
  }, []);

  useEffect(() => {
    testConnection();
    loadPublicCatalog();
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setAdminRoleChecked(false);
        const isAdm = await checkIsFirebaseAdmin(user.uid, user.email, user.emailVerified);
        setIsAuthorizedAdmin(isAdm);
        if (!isAdm) {
          setAdminSession(null);
          await loadCustomerData(user);
        } else {
          setUserProfile(null);
          setPrivateContact(null);
          setOrders([]);
          setCustomerQuizAttempts([]);
        }
        setAdminRoleChecked(true);
      } else {
        setUserProfile(null);
        setPrivateContact(null);
        setOrders([]);
        setCustomerQuizAttempts([]);
        setAdminSession(null);
        setIsAuthorizedAdmin(false);
        setWishlist(readLocalJson<WishlistItem[]>(STORAGE_WISHLIST_KEY, []));
        setAdminRoleChecked(true);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [loadPublicCatalog, loadCustomerData]);

  // Automatic server-side ID token exchange when authorized admin visits /admin or /admin/login
  useEffect(() => {
    const isAdminRoute = route === 'admin' || route === 'admin-login';
    if (!isAdminRoute || !authReady || !adminRoleChecked) return;

    if (firebaseUser && isAuthorizedAdmin && !adminSession) {
      (async () => {
        try {
          const idToken = await firebaseUser.getIdToken();
          const resp = await fetch('/api/admin/auth/firebase-exchange', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              idToken,
              uid: firebaseUser.uid,
            }),
          });
          const d = await resp.json();
          if (resp.ok && d.token) {
            await ensureAdminRoleDocument(
              firebaseUser.uid,
              d.email || firebaseUser.email || AUTHORIZED_ADMIN_EMAIL,
              firebaseUser.displayName
            );
            setAdminSession({
              bearerToken: d.token,
              email: d.email || firebaseUser.email || '',
              uid: firebaseUser.uid,
            });
            if (route === 'admin-login') {
              navigateTo('admin', true);
            }
          }
        } catch {
          // Require interactive admin login if verification fails
        }
      })();
    }
  }, [route, authReady, adminRoleChecked, firebaseUser, isAuthorizedAdmin, adminSession, navigateTo]);

  // Protected route redirects
  useEffect(() => {
    if (!authReady || !adminRoleChecked) return;

    if (route === 'dashboard' && (!firebaseUser || isAuthorizedAdmin)) {
      navigateTo(isAuthorizedAdmin ? 'admin' : 'login', true);
      return;
    }

    if (
      (route === 'login' || route === 'register' || route === 'forgot-password') &&
      firebaseUser &&
      !isAuthorizedAdmin
    ) {
      navigateTo('home', true);
      return;
    }

    if (route === 'admin' && !firebaseUser && !adminSession) {
      navigateTo('admin-login', true);
      return;
    }

    if (route === 'admin-login' && adminSession) {
      navigateTo('admin', true);
    }
  }, [route, authReady, adminRoleChecked, firebaseUser, isAuthorizedAdmin, adminSession, navigateTo]);

  // Merged coupons
  const allCoupons = useMemo(() => {
    const seen = new Set<string>();
    const combined: Coupon[] = [];
    for (const c of [...serverCoupons, ...quizState.rewardCoupons]) {
      const codeKey = c.code.toUpperCase();
      if (!seen.has(codeKey)) {
        seen.add(codeKey);
        combined.push(c);
      }
    }
    return combined;
  }, [serverCoupons, quizState.rewardCoupons]);

  const persistCart = async (nextItems: CartItem[], nextCoupon: string) => {
    writeLocalJson(STORAGE_CART_KEY, { items: nextItems, appliedCouponCode: nextCoupon });
    if (firebaseUser && !isAuthorizedAdmin) {
      await saveUserCart({
        userId: firebaseUser.uid,
        items: nextItems,
        appliedCouponCode: nextCoupon,
        updatedAt: new Date().toISOString(),
      }).catch(() => {});
    }
  };

  const handleToggleWishlist = async (product: Product) => {
    const existing = wishlist.find((w) => w.productId === product.id);
    if (firebaseUser && !isAuthorizedAdmin) {
      await toggleWishlistItem(firebaseUser.uid, product.id, existing);
      const updated = await fetchUserWishlist(firebaseUser.uid);
      setWishlist(updated);
      showToast(existing ? 'Removed from wishlist' : 'Saved to wishlist');
      return;
    }
    const next = existing
      ? wishlist.filter((w) => w.productId !== product.id)
      : [
          ...wishlist,
          {
            id: `wish_${product.id}`,
            userId: 'guest',
            productId: product.id,
            createdAt: new Date().toISOString(),
          },
        ];
    setWishlist(next);
    writeLocalJson(STORAGE_WISHLIST_KEY, next);
    showToast(existing ? 'Removed from wishlist' : 'Saved to wishlist');
  };

  const handleAddToCart = async (product: Product, qty: number, size: string) => {
    const unitPrice =
      product.discountPrice && product.discountPrice < product.priceInr
        ? product.discountPrice
        : product.priceInr;
    const selectedSize = size || product.availableSizes[0] || 'Standard';

    const next = [...cartItems];
    const idx = next.findIndex(
      (i) => i.productId === product.id && i.selectedSize === selectedSize
    );
    if (idx >= 0) {
      next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
    } else {
      next.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        categoryName: product.categoryName,
        imageUrl: product.imageUrl,
        unitPrice,
        quantity: qty,
        selectedSize,
      });
    }
    setCartItems(next);
    await persistCart(next, appliedCouponCode);
    showToast(`Added ${product.name} to bag`);
  };

  const handleBuyNow = async (product: Product, qty: number, size: string) => {
    await handleAddToCart(product, qty, size);
    navigateTo('checkout');
  };

  const handleUpdateCartQty = async (productId: string, selectedSize: string, delta: number) => {
    const next = cartItems
      .map((i) =>
        i.productId === productId && i.selectedSize === selectedSize
          ? { ...i, quantity: i.quantity + delta }
          : i
      )
      .filter((i) => i.quantity > 0);
    setCartItems(next);
    await persistCart(next, appliedCouponCode);
  };

  const handleRemoveFromCart = async (productId: string, selectedSize: string) => {
    const next = cartItems.filter(
      (i) => !(i.productId === productId && i.selectedSize === selectedSize)
    );
    setCartItems(next);
    await persistCart(next, appliedCouponCode);
  };

  const handleApplyCouponCode = async (code: string) => {
    setAppliedCouponCode(code);
    await persistCart(cartItems, code);
  };

  const handleOrderPlaced = async (savedOrder: Order) => {
    const prevOrders = readLocalJson<Order[]>(STORAGE_ORDERS_KEY, []);
    writeLocalJson(STORAGE_ORDERS_KEY, [savedOrder, ...prevOrders].slice(0, 20));
    setCartItems([]);
    setAppliedCouponCode('');
    await persistCart([], '');
    if (firebaseUser && !isAuthorizedAdmin) {
      await loadCustomerData(firebaseUser);
    }
  };

  const handleQuizCompleted = async (
    attempt: QuizAttempt,
    newTotalPoints: number,
    newCoupon?: Coupon
  ) => {
    if (firebaseUser && !isAuthorizedAdmin) {
      await loadCustomerData(firebaseUser);
      if (newCoupon) showToast(`Unlocked coupon ${newCoupon.code}`);
      return;
    }
    setQuizState((prev) => {
      const next: LocalQuizState = {
        points: newTotalPoints,
        attempts: [attempt, ...prev.attempts].slice(0, 20),
        rewardCoupons: newCoupon ? [newCoupon, ...prev.rewardCoupons] : prev.rewardCoupons,
      };
      writeLocalJson(STORAGE_QUIZ_KEY, next);
      return next;
    });
    if (newCoupon) {
      showToast(`Unlocked coupon ${newCoupon.code}`);
    }
  };

  const handleCustomerLogout = async () => {
    await signOut(auth);
    setUserProfile(null);
    setPrivateContact(null);
    setOrders([]);
    setAdminSession(null);
    showToast('Signed out securely');
    navigateTo('login', true);
  };

  const handleAdminLogout = async () => {
    await signOut(auth);
    setAdminSession(null);
    setIsAuthorizedAdmin(false);
    showToast('Administrator signed out');
    navigateTo('login', true);
  };

  // --- ADMIN DASHBOARD (/admin) & ADMIN ACCESS GUARD ---
  if (route === 'admin') {
    if (!authReady || !adminRoleChecked) {
      return (
        <div className="min-h-screen bg-[#0B0908] text-[#FAF5EA] flex items-center justify-center p-6">
          <div className="border border-[#C99E46]/40 bg-[#14100E] px-8 py-6 text-center">
            <p className="text-xs uppercase tracking-[0.22em] text-[#E6C27A] mb-1">
              AARADHYA Admin Security
            </p>
            <p className="text-sm text-[#C8B9A6]">Verifying administrator authorization...</p>
          </div>
        </div>
      );
    }

    // Strictly block logged-in customers from accessing Admin Dashboard
    if (firebaseUser && !isAuthorizedAdmin && !adminSession) {
      return (
        <div className="min-h-screen bg-[#0B0908] text-[#FAF5EA] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-[#14100E] border border-[#9E4747] p-8 space-y-5 text-center">
            <ShieldAlert className="w-10 h-10 text-[#E6C27A] mx-auto" />
            <h1 className="font-display text-2xl font-semibold text-[#FAF5EA]">
              Administrator Access Denied
            </h1>
            <p className="text-xs text-[#C8B9A6] leading-relaxed">
              The signed-in account (<strong>{firebaseUser.email}</strong>) holds a{' '}
              <strong>Customer</strong> role and cannot access the AARADHYA Admin Dashboard.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigateTo('dashboard')}
                className="flex-1 py-2.5 px-4 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] transition-colors"
              >
                My Customer Account
              </button>
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className="flex-1 py-2.5 px-4 border border-[#3E3127] text-[#FAF5EA] text-xs hover:border-[#C99E46] transition-colors"
              >
                Return to Storefront
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (adminSession) {
      return (
        <AdminDashboard
          adminEmail={adminSession.email}
          adminId={adminSession.uid}
          bearerToken={adminSession.bearerToken}
          onExitToStorefront={() => navigateTo('home')}
          onAdminLogout={handleAdminLogout}
          onCatalogUpdated={loadPublicCatalog}
        />
      );
    }
  }

  // --- STOREFRONT WEBSITE & AUTHENTICATION PORTAL ---
  const cartCount = cartItems.reduce((s, i) => s + i.quantity, 0);
  const isCustomerSignedIn = Boolean(firebaseUser && !isAuthorizedAdmin);

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0908] text-[#FAF5EA]">
      {/* Clean 3-Zone Header */}
      <header className="sticky top-0 z-40 bg-[#0B0908]/95 backdrop-blur border-b border-[#2B221B]">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              navigateTo('home');
              setSelectedCategoryId('All');
              setSearchQuery('');
            }}
            className="font-display text-2xl font-semibold tracking-[0.14em] text-[#E6C27A] whitespace-nowrap shrink-0 hover:text-[#FAF5EA] transition-colors"
          >
            AARADHYA
          </button>

          {/* Zone 2: Primary Navigation */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#C8B9A6]">
            {(
              [
                ['home', 'Home'],
                ['shop', 'Shop'],
                ['collections', 'Collections'],
                ['bridal', 'Bridal Jewellery'],
                ['quiz', 'Quiz'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  navigateTo(key);
                  if (key !== 'shop') setSelectedCategoryId('All');
                }}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors ${
                  route === key
                    ? 'text-[#E6C27A] border-b border-[#C99E46]'
                    : 'hover:text-[#FAF5EA]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Search, Wishlist, Cart & Account / Sign In */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((s) => !s);
                if (route === 'home') navigateTo('shop');
              }}
              aria-label="Search jewellery"
              className="p-2 text-[#C8B9A6] hover:text-[#E6C27A] transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => navigateTo('wishlist')}
              aria-label="Wishlist"
              className="p-2 text-[#C8B9A6] hover:text-[#E6C27A] flex items-center gap-1 text-xs font-mono transition-colors"
            >
              <Heart className="w-4 h-4" />
              {wishlist.length > 0 && <span className="text-[#E6C27A]">{wishlist.length}</span>}
            </button>

            <button
              type="button"
              onClick={() => navigateTo('cart')}
              aria-label="Shopping Bag"
              className="p-2 text-[#C8B9A6] hover:text-[#E6C27A] flex items-center gap-1 text-xs font-mono transition-colors"
            >
              <ShoppingBag className="w-4 h-4" />
              {cartCount > 0 && <span className="text-[#E6C27A]">{cartCount}</span>}
            </button>

            {adminSession ? (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className="px-3.5 py-2 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] transition-colors whitespace-nowrap shrink-0"
                >
                  Admin Dashboard
                </button>
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  aria-label="Admin Logout"
                  className="p-2 border border-[#3E3127] text-[#C8B9A6] hover:text-[#FFD9D9] hover:border-[#8E3C42]"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : isCustomerSignedIn ? (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('dashboard')}
                  className="px-3.5 py-2 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5" />
                  My Account
                </button>
                <button
                  type="button"
                  onClick={handleCustomerLogout}
                  aria-label="Logout"
                  className="p-2 border border-[#3E3127] text-[#C8B9A6] hover:text-[#FFD9D9] hover:border-[#8E3C42]"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigateTo('login')}
                className="hidden sm:inline-flex px-4 py-2 bg-[#C99E46] text-[#0B0908] text-xs font-semibold hover:bg-[#E6C27A] transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="lg:hidden p-2 text-[#C8B9A6] hover:text-[#E6C27A]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Inline Search Strip */}
        {searchOpen && (
          <div className="border-t border-[#2B221B] bg-[#14100E] px-4 md:px-8 py-3">
            <div className="max-w-[1320px] mx-auto flex items-center gap-3">
              <Search className="w-4 h-4 text-[#C99E46]" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (route !== 'shop' && route !== 'bridal') navigateTo('shop');
                }}
                placeholder="Search Temple Haram, Jhumkas, Vaddanam, Chains, SKU..."
                className="flex-1 text-sm bg-transparent text-[#FAF5EA] placeholder:text-[#8A7B6A] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-xs text-[#E6C27A] underline"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#2B221B] bg-[#14100E] px-4 py-4 space-y-2 text-sm">
            {(
              [
                ['home', 'Home'],
                ['shop', 'Shop'],
                ['collections', 'Collections'],
                ['bridal', 'Bridal Jewellery'],
                ['quiz', 'Quiz'],
                ['wishlist', 'Wishlist'],
                ['cart', 'Cart'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => navigateTo(key)}
                className="block w-full text-left py-2 px-2 text-[#FAF5EA] hover:bg-[#1E1814]"
              >
                {label}
              </button>
            ))}

            {adminSession ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className="block w-full text-left py-2 px-2 text-[#E6C27A] hover:bg-[#1E1814]"
                >
                  Admin Dashboard
                </button>
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  className="block w-full text-left py-2 px-2 text-[#FFD9D9] hover:bg-[#1E1814]"
                >
                  Admin Logout
                </button>
              </>
            ) : isCustomerSignedIn ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo('dashboard')}
                  className="block w-full text-left py-2 px-2 text-[#E6C27A] hover:bg-[#1E1814]"
                >
                  My Account
                </button>
                <button
                  type="button"
                  onClick={handleCustomerLogout}
                  className="block w-full text-left py-2 px-2 text-[#FFD9D9] hover:bg-[#1E1814]"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo('login')}
                  className="block w-full text-left py-2 px-2 text-[#E6C27A] hover:bg-[#1E1814]"
                >
                  Sign In (Customer & Admin)
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('register')}
                  className="block w-full text-left py-2 px-2 text-[#C8B9A6] hover:bg-[#1E1814]"
                >
                  Create Customer Account
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {/* Blocked Customer Account Banner */}
      {userProfile?.accountStatus === 'blocked' && (
        <div className="bg-[#4E1618] text-[#FFD9D9] border-b border-[#9E4247] text-xs text-center py-2.5 px-4">
          Your customer account is currently restricted by administration. Please contact our concierge.
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#14100E] text-[#FAF5EA] px-5 py-3 text-xs border border-[#C99E46] shadow-xl">
          {toast}
        </div>
      )}

      {/* Main Views */}
      <main className="flex-1">
        {(route === 'home' || route === 'shop' || route === 'collections' || route === 'bridal') && (
          <CustomerStorefront
            section={route}
            categories={categories}
            products={products}
            coupons={allCoupons}
            storeSettings={storeSettings}
            websiteContent={websiteContent}
            wishlist={wishlist}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            selectedCategoryId={selectedCategoryId}
            onSelectCategory={setSelectedCategoryId}
            onNavigateSection={(sec) => navigateTo(sec)}
            onToggleWishlist={handleToggleWishlist}
            onAddToCart={handleAddToCart}
            onBuyNow={handleBuyNow}
          />
        )}

        {route === 'quiz' && (
          <HeritageQuiz
            userProfile={userProfile}
            questions={quizQuestions}
            rewardTiers={quizRewards}
            quizPoints={userProfile ? userProfile.quizPoints : quizState.points}
            pastAttempts={userProfile ? customerQuizAttempts : quizState.attempts}
            unlockedCoupons={
              userProfile
                ? allCoupons.filter((c) => c.source === 'quiz_reward' && c.ownerUserId === userProfile.uid)
                : quizState.rewardCoupons
            }
            onQuizCompleted={handleQuizCompleted}
          />
        )}

        {(route === 'wishlist' || route === 'cart' || route === 'checkout') && (
          <WishlistCartCheckout
            mode={route}
            userProfile={userProfile}
            privateContact={privateContact}
            products={products}
            wishlist={wishlist}
            cartItems={cartItems}
            appliedCouponCode={appliedCouponCode}
            availableCoupons={allCoupons}
            storeSettings={storeSettings}
            onRemoveWishlist={async (item) => {
              if (firebaseUser && !isAuthorizedAdmin) {
                await toggleWishlistItem(firebaseUser.uid, item.productId, item);
                setWishlist(await fetchUserWishlist(firebaseUser.uid));
                return;
              }
              const next = wishlist.filter((w) => w.productId !== item.productId);
              setWishlist(next);
              writeLocalJson(STORAGE_WISHLIST_KEY, next);
            }}
            onMoveWishlistToCart={async (prod, item) => {
              await handleAddToCart(prod, 1, prod.availableSizes[0] || 'Standard');
              if (firebaseUser && !isAuthorizedAdmin) {
                await toggleWishlistItem(firebaseUser.uid, item.productId, item);
                setWishlist(await fetchUserWishlist(firebaseUser.uid));
                return;
              }
              const next = wishlist.filter((w) => w.productId !== item.productId);
              setWishlist(next);
              writeLocalJson(STORAGE_WISHLIST_KEY, next);
            }}
            onUpdateCartQty={handleUpdateCartQty}
            onRemoveFromCart={handleRemoveFromCart}
            onApplyCouponCode={handleApplyCouponCode}
            onOrderPlaced={handleOrderPlaced}
            onNavigateMode={(m) => navigateTo(m)}
            onGoToShop={() => navigateTo('shop')}
            onGoToOrders={isCustomerSignedIn ? () => navigateTo('dashboard') : undefined}
          />
        )}

        {(route === 'login' ||
          route === 'register' ||
          route === 'forgot-password' ||
          route === 'admin-login') && (
          <DualAuthPortal
            initialCustomerMode={route === 'register' ? 'register' : 'login'}
            focusPanel={route === 'admin-login' ? 'admin' : 'customer'}
            onCustomerAuthenticated={async () => {
              if (auth.currentUser) {
                await loadCustomerData(auth.currentUser);
              }
              showToast('Welcome to AARADHYA Heritage Jewels');
              navigateTo('home', true);
            }}
            onAdminAuthenticated={(sess) => {
              setAdminSession(sess);
              setIsAuthorizedAdmin(true);
              showToast('Administrator verified');
              navigateTo('admin', true);
            }}
            onBackToStorefront={() => navigateTo('home')}
          />
        )}

        {route === 'dashboard' &&
          (userProfile ? (
            <CustomerAccountPortal
              userProfile={userProfile}
              privateContact={privateContact}
              products={products}
              wishlist={wishlist}
              orders={orders}
              coupons={allCoupons}
              onToggleWishlist={handleToggleWishlist}
              onAddToCart={(prod) => handleAddToCart(prod, 1, prod.availableSizes[0] || 'Standard')}
              onNavigateToShop={() => navigateTo('shop')}
              onLoggedOut={handleCustomerLogout}
              onRefreshAll={async () => {
                if (firebaseUser) await loadCustomerData(firebaseUser);
              }}
            />
          ) : (
            <div className="max-w-[960px] mx-auto px-4 md:px-8 py-16 text-center text-sm text-[#A89680]">
              Loading your AARADHYA Customer Account...
            </div>
          ))}
      </main>

      {/* Footer */}
      <footer className="bg-[#080605] text-[#C8B9A6] border-t border-[#2B221B] mt-auto">
        <div className="max-w-[1320px] mx-auto px-4 md:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs">
          <div>
            <p className="font-display text-xl text-[#E6C27A] font-semibold">
              AARADHYA – South Indian Heritage Jewels
            </p>
            <p className="text-[#8A7B6A] mt-1">
              © {new Date().getFullYear()} AARADHYA Heritage Jewels. 916 BIS Hallmarked Temple &
              Bridal Jewellery.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => navigateTo('shop')} className="hover:text-[#E6C27A] transition-colors">
              Catalogue
            </button>
            <button type="button" onClick={() => navigateTo('collections')} className="hover:text-[#E6C27A] transition-colors">
              Collections
            </button>
            <button type="button" onClick={() => navigateTo('bridal')} className="hover:text-[#E6C27A] transition-colors">
              Bridal Suites
            </button>
            <button type="button" onClick={() => navigateTo('quiz')} className="hover:text-[#E6C27A] transition-colors">
              Heritage Quiz
            </button>
            <button
              type="button"
              onClick={() => navigateTo(isCustomerSignedIn ? 'dashboard' : 'login')}
              className="hover:text-[#E6C27A] transition-colors"
            >
              {isCustomerSignedIn ? 'My Account' : 'Customer Sign In'}
            </button>
            <button
              type="button"
              onClick={() => navigateTo(adminSession ? 'admin' : 'admin-login')}
              className="text-[#E6C27A] underline underline-offset-4 hover:text-white transition-colors"
            >
              {adminSession ? 'Admin Dashboard' : 'Admin Login'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
