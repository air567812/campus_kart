import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  signInWithGoogle,
  signInWithEmail,
  signUpWithEmail,
  resetPasswordEmail,
  signOutUser,
  isEmbeddedIframe,
  getNormalizedStandaloneUrl,
} from './firebase';
import { apiRequest } from './api';
import type {
  AppNotification,
  CampusLocation,
  CartItem,
  College,
  Coupon,
  DeliveryAddress,
  OtpStatus,
  Product,
  ProductAddOn,
  ProductVariant,
  RiderProfile,
  UserProfile,
  UserRole,
  Vendor,
} from './types';

interface Toast {
  id: string;
  title: string;
  desc?: string;
  tone: 'success' | 'error' | 'info';
}

interface CampusKartContextValue {
  // Navigation
  route: string;
  navigate: (path: string) => void;
  // Theme
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  // Auth & Profile
  authUser: User | null;
  authLoading: boolean;
  profile: UserProfile | null;
  otpStatus: OtpStatus | null;
  setOtpStatus: (status: OtpStatus | null) => void;
  rider: RiderProfile | null;
  myVendors: Vendor[];
  refreshMe: () => Promise<void>;
  handleGoogleSignIn: () => Promise<User | null>;
  handleEmailSignIn: (email: string, password: string) => Promise<User | null>;
  handleEmailSignUp: (email: string, password: string, displayName?: string) => Promise<User | null>;
  handlePasswordReset: (email: string) => Promise<boolean>;
  handleSignOut: () => Promise<void>;
  authModalOpen: boolean;
  authModalRole: UserRole;
  openAuthModal: (preferredRole?: UserRole) => void;
  closeAuthModal: () => void;
  authFallbackLink: boolean;
  // Colleges & active tenant
  colleges: College[];
  activeCollege: College | null;
  locations: CampusLocation[];
  vendors: Vendor[];
  products: Product[];
  coupons: Coupon[];
  catalogLoading: boolean;
  selectCollege: (collegeId: string) => Promise<void>;
  refreshCatalog: (collegeId?: string) => Promise<void>;
  // Delivery address
  selectedAddress: DeliveryAddress | null;
  setSelectedAddress: (addr: DeliveryAddress | null) => void;
  // Cart
  cart: CartItem[];
  cartVendorId: string | null;
  addToCart: (product: Product, variant?: ProductVariant, addOns?: ProductAddOn[], instructions?: string) => void;
  updateCartQty: (key: string, delta: number) => void;
  clearCart: () => void;
  cartCount: number;
  cartSubtotal: number;
  // Notifications & Toasts
  notifications: AppNotification[];
  unreadCount: number;
  markAllRead: () => Promise<void>;
  toast: (title: string, tone?: 'success' | 'error' | 'info', desc?: string) => void;
}

const CampusKartContext = createContext<CampusKartContextValue | null>(null);

const COLLEGE_KEY = 'ck_selected_college_v1';
const THEME_KEY = 'ck_theme_v1';

export function CampusKartProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState(() => window.location.pathname || '/');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [otpStatus, setOtpStatus] = useState<OtpStatus | null>(null);
  const [rider, setRider] = useState<RiderProfile | null>(null);
  const [myVendors, setMyVendors] = useState<Vendor[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalRole, setAuthModalRole] = useState<UserRole>('student');
  const [authFallbackLink, setAuthFallbackLink] = useState(false);

  const [colleges, setColleges] = useState<College[]>([]);
  const [activeCollege, setActiveCollege] = useState<College | null>(null);
  const [locations, setLocations] = useState<CampusLocation[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [selectedAddress, setSelectedAddress] = useState<DeliveryAddress | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const notifUnsubRef = useRef<(() => void) | null>(null);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  // Sync browser history + dynamic PWA manifest
  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const manifestEl = document.getElementById('pwa-manifest') as HTMLLinkElement | null;
    if (!manifestEl) return;
    if (route.startsWith('/rider')) manifestEl.href = '/manifest-rider.json';
    else if (route.startsWith('/vendor')) manifestEl.href = '/manifest-vendor.json';
    else if (route.startsWith('/admin')) manifestEl.href = '/manifest-admin.json';
    else manifestEl.href = '/manifest-customer.json';
  }, [route]);

  // Apply dynamic college brand color accent
  useEffect(() => {
    if (activeCollege?.brandPrimary) {
      document.documentElement.style.setProperty('--ck-college-primary', activeCollege.brandPrimary);
    }
  }, [activeCollege]);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const toast = useCallback((title: string, tone: 'success' | 'error' | 'info' = 'info', desc?: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, desc, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const loadCollegeBootstrap = useCallback(async (collegeId: string) => {
    setCatalogLoading(true);
    try {
      const data = await apiRequest<{
        college: College;
        locations: CampusLocation[];
        vendors: Vendor[];
        products: Product[];
        coupons: Coupon[];
      }>(`/api/colleges/${encodeURIComponent(collegeId)}/bootstrap`, {}, false);
      setActiveCollege(data.college);
      setLocations(data.locations || []);
      setVendors(data.vendors || []);
      setProducts(data.products || []);
      setCoupons(data.coupons || []);
      localStorage.setItem(COLLEGE_KEY, collegeId);
      // Set default campus delivery point (excluding gates, messes M1/M2, and food courts F1-F8)
      setSelectedAddress((prev) => {
        if (prev && data.locations.some((l) => l.name === prev.buildingName)) return prev;
        const first =
          data.locations.find((l) => l.type === 'hostel' || l.type === 'academic_building' || l.type === 'admission_cell') ||
          data.locations.find((l) => !l.isGate && !l.isMess && !l.isFoodCourt);
        if (!first) return null;
        const locationType: DeliveryAddress['locationType'] =
          first.type === 'hostel'
            ? 'hostel'
            : first.type === 'admission_cell'
            ? 'admission_cell'
            : first.type === 'pickup_point'
            ? 'pickup_point'
            : 'academic_building';
        return {
          id: first.id,
          label: first.type === 'hostel' ? 'Hostel' : first.type === 'admission_cell' ? 'Admission Cell' : 'Campus',
          locationType,
          buildingName: first.name,
          block: first.blocks?.[0] || '',
          floor: first.floors?.[0] || '',
          roomOrDept: first.type === 'hostel' ? 'Room 204' : 'Main Reception',
          zone: first.zone,
        };
      });
    } catch (err: any) {
      toast('Could not load campus catalog', 'error', err?.message);
    } finally {
      setCatalogLoading(false);
    }
  }, [toast]);

  // Initial colleges fetch
  useEffect(() => {
    (async () => {
      try {
        const res = await apiRequest<{ colleges: College[] }>('/api/colleges', {}, false);
        const list = res.colleges || [];
        setColleges(list);
        const saved = localStorage.getItem(COLLEGE_KEY);
        const initial =
          list.find((c) => c.id === saved) ||
          list.find((c) => c.id === 'parul-university') ||
          list[0];
        if (initial) {
          await loadCollegeBootstrap(initial.id);
        } else {
          setCatalogLoading(false);
        }
      } catch {
        setCatalogLoading(false);
      }
    })();
  }, [loadCollegeBootstrap]);

  const refreshMe = useCallback(async () => {
    if (!auth.currentUser) {
      setProfile(null);
      setOtpStatus(null);
      setRider(null);
      setMyVendors([]);
      return;
    }
    try {
      const data = await apiRequest<{
        profile: UserProfile | null;
        otpStatus: OtpStatus | null;
        rider: RiderProfile | null;
        vendors: Vendor[];
      }>('/api/me');
      setProfile(data.profile);
      setOtpStatus(data.otpStatus || null);
      setRider(data.rider);
      setMyVendors(data.vendors || []);
      if (data.profile?.savedAddresses?.length && !selectedAddress) {
        setSelectedAddress(data.profile.savedAddresses[0]);
      }
    } catch (err) {
      console.error('refreshMe failed:', err);
    }
  }, [selectedAddress]);

  // Auth listener + gated Firestore realtime notification listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setAuthLoading(false);
      notifUnsubRef.current?.();
      notifUnsubRef.current = null;

      if (!user) {
        setProfile(null);
        setOtpStatus(null);
        setRider(null);
        setMyVendors([]);
        setNotifications([]);
        return;
      }

      await refreshMe();

      // Realtime in-app notifications gated inside authenticated session
      const q = query(collection(db, 'notifications'), where('recipientId', '==', user.uid), limit(50));
      notifUnsubRef.current = onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((d) => d.data() as AppNotification)
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            .slice(0, 30);
          setNotifications(items);
        },
        (err) => {
          console.warn('Notifications listener note:', err.message);
        }
      );
    });
    return () => {
      unsub();
      notifUnsubRef.current?.();
    };
  }, [refreshMe]);

  const handleGoogleSignIn = useCallback(async (): Promise<User | null> => {
    const isAndroidWv = /; wv\)|\bWebView\b/i.test(navigator.userAgent);
    if (isEmbeddedIframe() || isAndroidWv) {
      setAuthFallbackLink(true);
    }
    if (isAndroidWv) {
      toast('Sign in via Chrome browser', 'info', 'Google blocks sign-in inside Android WebViews. Tap "Open in Browser to Sign In" below.');
      return null;
    }
    try {
      const cred = await signInWithGoogle();
      setAuthFallbackLink(false);
      toast(`Signed in as ${cred.user.displayName || cred.user.email}`, 'success');
      return cred.user;
    } catch (err: any) {
      const code = err?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setAuthFallbackLink(true);
        toast(`Sign-in interrupted (${code.replace('auth/', '')})`, 'info', 'Use the "Open in Browser to Sign In" link below or allow popups.');
      } else {
        toast('Sign-in failed', 'error', `${code ? code + ': ' : ''}${err?.message || 'Please try again.'}`);
      }
      return null;
    }
  }, [toast]);

  const friendlyAuthError = (err: any): string => {
    const code = err?.code || '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Incorrect email or password. Use "Create Account" if you are new.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'This email is already registered. Switch to Sign In or use Google.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    return err?.message || 'Authentication failed. Please try again.';
  };

  const handleEmailSignIn = useCallback(
    async (email: string, password: string): Promise<User | null> => {
      try {
        const cred = await signInWithEmail(email, password);
        setAuthFallbackLink(false);
        toast(`Signed in as ${cred.user.displayName || cred.user.email}`, 'success');
        return cred.user;
      } catch (err: any) {
        toast('Sign-in failed', 'error', friendlyAuthError(err));
        return null;
      }
    },
    [toast]
  );

  const handleEmailSignUp = useCallback(
    async (email: string, password: string, displayName?: string): Promise<User | null> => {
      try {
        const cred = await signUpWithEmail(email, password, displayName);
        setAuthFallbackLink(false);
        toast('Account created & signed in!', 'success', 'Verification email sent to your inbox.');
        return cred.user;
      } catch (err: any) {
        toast('Could not create account', 'error', friendlyAuthError(err));
        return null;
      }
    },
    [toast]
  );

  const handlePasswordReset = useCallback(
    async (email: string): Promise<boolean> => {
      if (!email.trim()) {
        toast('Enter your email first', 'info');
        return false;
      }
      try {
        await resetPasswordEmail(email);
        toast('Password reset link sent', 'success', `Check ${email.trim()} inbox/spam.`);
        return true;
      } catch (err: any) {
        toast('Could not send reset email', 'error', friendlyAuthError(err));
        return false;
      }
    },
    [toast]
  );

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setCart([]);
    toast('Signed out safely', 'info');
  }, [toast]);

  const selectCollege = useCallback(
    async (collegeId: string) => {
      if (activeCollege?.id === collegeId) return;
      if (auth.currentUser) {
        try {
          await apiRequest('/api/me/college', {
            method: 'PUT',
            body: JSON.stringify({ collegeId }),
          });
        } catch (err: any) {
          toast('Cannot switch university', 'error', err?.message || 'Your email domain is not allowed for this university.');
          return;
        }
      }
      setCart([]);
      await loadCollegeBootstrap(collegeId);
      if (auth.currentUser) {
        refreshMe().catch(() => {});
      }
      const found = colleges.find((c) => c.id === collegeId);
      if (found) toast(`Switched to ${found.name}`, 'info', 'Catalog & pricing updated for your campus.');
    },
    [activeCollege?.id, colleges, loadCollegeBootstrap, refreshMe, toast]
  );

  const refreshCatalog = useCallback(
    async (collegeId?: string) => {
      const cid = collegeId || activeCollege?.id;
      const tasks: Promise<any>[] = [];
      if (cid) tasks.push(loadCollegeBootstrap(cid));
      tasks.push(
        apiRequest<{ colleges: College[] }>('/api/colleges', {}, false)
          .then((res) => setColleges(res.colleges || []))
          .catch(() => {})
      );
      await Promise.all(tasks);
    },
    [activeCollege?.id, loadCollegeBootstrap]
  );

  // Cart actions (single vendor per order for crisp dispatch)
  const cartVendorId = cart[0]?.product.vendorId ?? null;

  const addToCart = useCallback(
    (product: Product, variant?: ProductVariant, addOns: ProductAddOn[] = [], instructions = '') => {
      setCart((prev) => {
        if (prev.length > 0 && prev[0].product.vendorId !== product.vendorId) {
          toast('Cart replaced with new vendor', 'info', `CampusKart orders dispatch from one vendor at a time.`);
          return [
            {
              key: `${product.id}|${variant?.label || ''}|${addOns.map((a) => a.label).sort().join(',')}`,
              product,
              qty: 1,
              selectedVariant: variant,
              selectedAddOns: addOns,
              instructions,
            },
          ];
        }
        const key = `${product.id}|${variant?.label || ''}|${addOns.map((a) => a.label).sort().join(',')}`;
        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) => (i.key === key ? { ...i, qty: Math.min(25, i.qty + 1) } : i));
        }
        return [...prev, { key, product, qty: 1, selectedVariant: variant, selectedAddOns: addOns, instructions }];
      });
      toast(`Added ${product.name}`, 'success');
    },
    [toast]
  );

  const updateCartQty = useCallback((key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => (item.key === key ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const effectiveRole = profile?.role === 'faculty' ? 'faculty' : 'student';
  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.qty, 0), [cart]);
  const cartSubtotal = useMemo(() => {
    return cart.reduce((sum, i) => {
      const base =
        effectiveRole === 'faculty' && i.product.facultyPrice && i.product.facultyPrice > 0
          ? i.product.facultyPrice
          : i.product.price;
      const discounted = Math.round(base * (1 - (i.product.discountPct || 0) / 100));
      const vDelta = i.selectedVariant?.priceDelta || 0;
      const aSum = i.selectedAddOns.reduce((s, a) => s + a.price, 0);
      return sum + Math.max(1, discounted + vDelta + aSum) * i.qty;
    }, 0);
  }, [cart, effectiveRole]);

  const markAllRead = useCallback(async () => {
    if (!authUser) return;
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, [authUser]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);

  const value: CampusKartContextValue = {
    route,
    navigate,
    theme,
    toggleTheme: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
    authUser,
    authLoading,
    profile,
    otpStatus,
    setOtpStatus,
    rider,
    myVendors,
    refreshMe,
    handleGoogleSignIn,
    handleEmailSignIn,
    handleEmailSignUp,
    handlePasswordReset,
    handleSignOut,
    authModalOpen,
    authModalRole,
    openAuthModal: (preferredRole = 'student') => {
      setAuthModalRole(preferredRole);
      setAuthModalOpen(true);
    },
    closeAuthModal: () => setAuthModalOpen(false),
    authFallbackLink,
    colleges,
    activeCollege,
    locations,
    vendors,
    products,
    coupons,
    catalogLoading,
    selectCollege,
    refreshCatalog,
    selectedAddress,
    setSelectedAddress,
    cart,
    cartVendorId,
    addToCart,
    updateCartQty,
    clearCart,
    cartCount,
    cartSubtotal,
    notifications,
    unreadCount,
    markAllRead,
    toast,
  };

  return (
    <CampusKartContext.Provider value={value}>
      {children}
      {/* Global toast stack (below sticky header) */}
      <div className="fixed top-20 right-3 sm:right-4 z-[90] flex flex-col gap-2 max-w-xs sm:max-w-sm w-[calc(100vw-1.5rem)] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto animate-fade-up rounded-2xl border px-4 py-3 shadow-xl backdrop-blur-md text-sm ${
              t.tone === 'success'
                ? 'bg-emerald-950/92 text-emerald-50 border-emerald-500/30'
                : t.tone === 'error'
                ? 'bg-rose-950/92 text-rose-50 border-rose-500/30'
                : 'bg-slate-900/92 text-white border-white/15'
            }`}
          >
            <div className="font-semibold">{t.title}</div>
            {t.desc && <div className="text-xs opacity-80 mt-0.5">{t.desc}</div>}
          </div>
        ))}
      </div>
      {/* Popup blocked browser link helper */}
      {authFallbackLink && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:max-w-sm z-[85] rounded-2xl border border-amber-400/40 bg-amber-50 dark:bg-amber-950/90 p-3.5 shadow-xl text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-3">
          <span>Sign-in popup blocked in embedded preview?</span>
          <a
            href={getNormalizedStandaloneUrl().toString()}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 rounded-xl bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700"
          >
            Open in Browser to Sign In
          </a>
        </div>
      )}
    </CampusKartContext.Provider>
  );
}

export function useCampusKart() {
  const ctx = useContext(CampusKartContext);
  if (!ctx) throw new Error('useCampusKart must be used inside CampusKartProvider');
  return ctx;
}
