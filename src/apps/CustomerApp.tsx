import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Search,
  ShoppingCart,
  Star,
  Clock,
  Heart,
  Plus,
  Minus,
  ChevronDown,
  Tag,
  Bell,
  Home,
  Receipt,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  Sparkles,
  LogOut,
  GraduationCap,
  Briefcase,
  Trash2,
  MessageSquareWarning,
  RefreshCw,
  User as UserIcon,
  Camera,
  RotateCcw,
  Save,
  ChevronRight,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiRequest } from '../lib/api';
import { formatINR, formatTimeAgo, ORDER_LIFECYCLE, safeUnitPrice } from '../lib/format';
import { useCampusKart } from '../lib/store';
import { BrandMark, Button, Card, EcosystemNavBar, EmptyState, Modal, StatusBadge, ThemeToggle } from '../components/ui';
import { CampusLocationPicker } from '../components/CampusLocationPicker';
import { ContactOtpGate } from '../components/ContactOtpGate';
import { ComplaintsPanel } from '../components/ComplaintsPanel';
import type { Order, Product, ProductAddOn, ProductVariant } from '../lib/types';

async function compressAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable.'));
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function DietBadge({ isVeg }: { isVeg: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide shrink-0 ${
        isVeg
          ? 'border-emerald-600/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'border-rose-600/40 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
      }`}
    >
      <span
        className={`h-2.5 w-2.5 rounded-[2px] border flex items-center justify-center ${
          isVeg ? 'border-emerald-600' : 'border-rose-600'
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${isVeg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
      </span>
      {isVeg ? 'Veg' : 'Non-Veg'}
    </span>
  );
}

const VISUAL_CATEGORIES = [
  { key: 'Meals & Biryani', label: 'Meals & Biryani', img: '/images/biryani.jpg', tone: 'from-amber-500/20 to-orange-500/10' },
  { key: 'Snacks', label: 'Snacks', img: '/images/snacks.jpg', tone: 'from-rose-500/20 to-amber-500/10' },
  { key: 'Beverages', label: 'Beverages', img: '/images/beverages.jpg', tone: 'from-sky-500/20 to-indigo-500/10' },
  { key: 'Grocery & Essentials', label: 'Grocery', img: '/images/grocery.jpg', tone: 'from-emerald-500/20 to-teal-500/10' },
  { key: 'Stationery', label: 'Stationery', img: '/images/stationery.jpg', tone: 'from-violet-500/20 to-indigo-500/10' },
];

export function CustomerApp() {
  const {
    colleges,
    activeCollege,
    selectCollege,
    refreshCatalog,
    vendors,
    products,
    coupons,
    catalogLoading,
    selectedAddress,
    cart,
    cartCount,
    cartSubtotal,
    addToCart,
    updateCartQty,
    clearCart,
    authUser,
    profile,
    openAuthModal,
    handleSignOut,
    notifications,
    unreadCount,
    markAllRead,
    refreshMe,
    toast,
  } = useCampusKart();

  const [tab, setTab] = useState<'explore' | 'profile'>('explore');
  const [profileSection, setProfileSection] = useState<'orders' | 'saved' | 'help'>('orders');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [pureVegOnly, setPureVegOnly] = useState(false);
  const [dietSwitch, setDietSwitch] = useState<'all' | 'veg' | 'non_veg'>('all');

  const [locPickerOpen, setLocPickerOpen] = useState(false);
  const [collegeMenuOpen, setCollegeMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  // Refresh state
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState('');

  // Profile editor state
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Customization modal state
  const [customProduct, setCustomProduct] = useState<Product | null>(null);
  const [selVariant, setSelVariant] = useState<ProductVariant | undefined>();
  const [selAddOns, setSelAddOns] = useState<ProductAddOn[]>([]);
  const [itemNote, setItemNote] = useState('');

  // Checkout state
  const [couponInput, setCouponInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'upi_sandbox' | 'gateway_sandbox' | 'cod'>('upi_sandbox');
  const [simulateFail, setSimulateFail] = useState(false);
  const [quote, setQuote] = useState<any>(null);
  const [quoteError, setQuoteError] = useState('');
  const [placing, setPlacing] = useState(false);

  // Orders (live Firestore onSnapshot gated by auth)
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  useEffect(() => {
    setNameDraft(profile?.displayName || authUser?.displayName || '');
  }, [profile?.displayName, authUser?.displayName]);

  const fetchOrdersFromApi = useCallback(async () => {
    if (!authUser) {
      setOrders([]);
      return;
    }
    const d = await apiRequest<{ orders: Order[] }>('/api/orders?scope=customer');
    setOrders(d.orders || []);
  }, [authUser]);

  useEffect(() => {
    if (!authUser) {
      setOrders([]);
      return;
    }
    setOrdersLoading(true);
    const q = query(collection(db, 'orders'), where('customerId', '==', authUser.uid), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Order)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setOrders(list);
        setOrdersLoading(false);
      },
      () => {
        fetchOrdersFromApi()
          .catch(() => {})
          .finally(() => setOrdersLoading(false));
      }
    );
    return () => unsub();
  }, [authUser, fetchOrdersFromApi]);

  // Unified Refresh action (works from Refresh button AND APK pull-to-refresh)
  const handleRefreshAll = useCallback(async () => {
    setRefreshing(true);
    setRefreshError('');
    try {
      await Promise.all([
        refreshCatalog(activeCollege?.id),
        authUser ? refreshMe() : Promise.resolve(),
        authUser ? fetchOrdersFromApi() : Promise.resolve(),
      ]);
      toast('Updated with latest data', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Could not refresh right now.';
      setRefreshError(msg);
      toast('Refresh failed', 'error', msg);
    } finally {
      setRefreshing(false);
    }
  }, [activeCollege?.id, authUser, fetchOrdersFromApi, refreshCatalog, refreshMe, toast]);

  useEffect(() => {
    const onPullRefresh = () => {
      handleRefreshAll();
    };
    window.addEventListener('ck:refresh', onPullRefresh);
    return () => window.removeEventListener('ck:refresh', onPullRefresh);
  }, [handleRefreshAll]);

  const effectiveRole = profile?.role === 'faculty' ? 'faculty' : 'student';

  // Pure veg vendor lookup (a shop is pure veg only if NONE of its products are non-veg)
  const pureVegVendorIds = useMemo(() => {
    const nonVegSet = new Set(products.filter((p) => p.isVeg === false).map((p) => p.vendorId));
    const ok = new Set<string>();
    for (const v of vendors) {
      const pure = typeof v.isPureVeg === 'boolean' ? v.isPureVeg && !nonVegSet.has(v.id) : !nonVegSet.has(v.id);
      if (pure) ok.add(v.id);
    }
    return ok;
  }, [vendors, products]);

  // Filtered vendors list (Pure Veg on shows ONLY pure veg shops!)
  const visibleVendors = useMemo(() => {
    if (!pureVegOnly) return vendors;
    return vendors.filter((v) => pureVegVendorIds.has(v.id));
  }, [vendors, pureVegOnly, pureVegVendorIds]);

  // Helper matching diet filters cleanly everywhere (home, search, categories, Order Again)
  const matchesDiet = useCallback(
    (p: Product) => {
      if (pureVegOnly) {
        if (!pureVegVendorIds.has(p.vendorId)) return false;
        if (p.isVeg === false) return false;
      }
      if (dietSwitch === 'veg' && p.isVeg === false) return false;
      if (dietSwitch === 'non_veg' && p.isVeg !== false) return false;
      return true;
    },
    [pureVegOnly, pureVegVendorIds, dietSwitch]
  );

  // Category pills (explicitly excludes any "Print" category!)
  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => {
      if (p.category && !/print/i.test(p.category) && matchesDiet(p)) set.add(p.category);
    });
    return [...set];
  }, [products, matchesDiet]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (/print/i.test(p.category || '')) return false;
      if (!matchesDiet(p)) return false;
      if (selectedVendorId && p.vendorId !== selectedVendorId) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (q) {
        const vName = vendors.find((v) => v.id === p.vendorId)?.name || '';
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          vName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, search, category, selectedVendorId, matchesDiet, vendors]);

  // Order Again items (derived from real past orders in the active university + diet filter!)
  const orderAgainProducts = useMemo(() => {
    if (!authUser || orders.length === 0) return [];
    const seen = new Set<string>();
    const list: Product[] = [];
    for (const ord of orders) {
      if (activeCollege && ord.collegeId !== activeCollege.id) continue;
      for (const item of ord.items || []) {
        if (seen.has(item.productId)) continue;
        const found = products.find((p) => p.id === item.productId);
        if (found && matchesDiet(found)) {
          seen.add(found.id);
          list.push(found);
        }
        if (list.length >= 10) return list;
      }
    }
    return list;
  }, [authUser, orders, activeCollege, products, matchesDiet]);

  // Categories visual tiles filtered cleanly (shows counts under active veg/non-veg filter)
  const categoryTiles = useMemo(() => {
    return VISUAL_CATEGORIES.map((c) => {
      const count = products.filter((p) => {
        if (!matchesDiet(p)) return false;
        return p.category.toLowerCase().includes(c.label.toLowerCase()) || p.category === c.key;
      }).length;
      return { ...c, count };
    });
  }, [products, matchesDiet]);

  // Active university orders for Profile Order History
  const universityOrders = useMemo(() => {
    if (!activeCollege) return orders;
    return orders.filter((o) => o.collegeId === activeCollege.id);
  }, [orders, activeCollege]);

  // Quote calculation whenever cart/coupon changes
  useEffect(() => {
    if (!cartOpen || cart.length === 0 || !activeCollege || !authUser) {
      setQuote(null);
      setQuoteError('');
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setQuoteError('');
        const res = await apiRequest('/api/orders/quote', {
          method: 'POST',
          body: JSON.stringify({
            collegeId: activeCollege.id,
            vendorId: cart[0].product.vendorId,
            couponCode: couponInput.trim(),
            deliveryAddress: selectedAddress,
            items: cart.map((i) => ({
              productId: i.product.id,
              qty: i.qty,
              variantLabel: i.selectedVariant?.label || '',
              addOnLabels: i.selectedAddOns.map((a) => a.label),
              instructions: i.instructions || '',
            })),
          }),
        });
        setQuote(res);
      } catch (err: any) {
        setQuote(null);
        setQuoteError(err?.message || 'Could not compute quote');
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [cartOpen, cart, couponInput, activeCollege, authUser, selectedAddress]);

  const handlePlaceOrder = async () => {
    if (!authUser || !profile) {
      openAuthModal(effectiveRole);
      return;
    }
    if (cart.length === 0 || !activeCollege) return;
    if (!selectedAddress) {
      setLocPickerOpen(true);
      return;
    }

    setPlacing(true);
    try {
      const idempotencyKey = `ck-${authUser.uid.slice(0, 6)}-${Date.now()}`;
      const res = await apiRequest<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          collegeId: activeCollege.id,
          vendorId: cart[0].product.vendorId,
          couponCode: couponInput.trim(),
          paymentMethod,
          simulatePaymentFail: simulateFail,
          idempotencyKey,
          deliveryAddress: selectedAddress,
          items: cart.map((i) => ({
            productId: i.product.id,
            qty: i.qty,
            variantLabel: i.selectedVariant?.label || '',
            addOnLabels: i.selectedAddOns.map((a) => a.label),
            instructions: i.instructions || '',
          })),
        }),
      });
      clearCart();
      setCouponInput('');
      setCartOpen(false);
      setTab('profile');
      setProfileSection('orders');
      toast(`Order ${res.order.orderNumber} placed!`, 'success', 'Track live status & your 4-digit delivery OTP.');
    } catch (err: any) {
      if (err?.code === 'OTP_VERIFICATION_REQUIRED' || /otp/i.test(err?.message || '')) {
        setCartOpen(false);
        window.dispatchEvent(new Event('ck:open-otp'));
        toast('Verify Email & Phone OTP', 'info', 'Complete the 2 quick steps to confirm your order.');
      } else {
        toast('Order could not be placed', 'error', err?.message);
      }
    } finally {
      setPlacing(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await apiRequest(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer from app' }),
      });
      toast('Order cancelled', 'info', 'Refund recorded if sandbox payment was authorized.');
    } catch (err: any) {
      toast('Cancel failed', 'error', err?.message);
    }
  };

  const toggleWishlist = async (productId?: string, vendorId?: string) => {
    if (!authUser || !profile) {
      openAuthModal('student');
      return;
    }
    try {
      await apiRequest('/api/me/wishlist', {
        method: 'PUT',
        body: JSON.stringify({ productId, vendorId }),
      });
      await refreshMe();
    } catch (err: any) {
      toast('Could not update saved items', 'error', err?.message);
    }
  };

  const handleDeleteOrder = async (orderId: string, orderNumber: string) => {
    if (!window.confirm(`Delete order #${orderNumber} from your history?`)) return;
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      toast(`Deleted order #${orderNumber}`, 'info');
    } catch (err: any) {
      toast('Could not delete order', 'error', err?.message);
    }
  };

  const handleDeleteNotification = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast('Notification deleted', 'info');
    } catch (err: any) {
      toast('Could not delete notification', 'error', err?.message);
    }
  };

  const handleClearAllNotifications = async () => {
    if (!window.confirm('Clear all notifications?')) return;
    try {
      await apiRequest('/api/notifications', { method: 'DELETE' });
      toast('All notifications cleared', 'info');
    } catch (err: any) {
      toast('Could not clear notifications', 'error', err?.message);
    }
  };

  const handleAvatarUpload = async (file?: File) => {
    if (!file || !authUser) return;
    if (!file.type.startsWith('image/')) {
      toast('Select an image file', 'error', 'JPG, PNG, or WebP supported.');
      return;
    }
    setSavingProfile(true);
    try {
      const dataUrl = await compressAvatar(file);
      await apiRequest('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: nameDraft.trim() || profile?.displayName || authUser.displayName || 'Campus User',
          photoURL: dataUrl,
        }),
      });
      await refreshMe();
      toast('Profile picture updated!', 'success');
    } catch (err: any) {
      toast('Could not upload photo', 'error', err?.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || !nameDraft.trim()) return;
    setSavingProfile(true);
    try {
      await apiRequest('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({ displayName: nameDraft.trim() }),
      });
      await refreshMe();
      toast('Profile name saved', 'success');
    } catch (err: any) {
      toast('Could not save name', 'error', err?.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const openCustomize = (p: Product) => {
    setCustomProduct(p);
    setSelVariant(p.variants?.[0]);
    setSelAddOns([]);
    setItemNote('');
  };

  const wishlistProducts = products.filter((p) => profile?.wishlist?.includes(p.id) && matchesDiet(p));
  const favoriteVendorList = vendors.filter((v) => profile?.favoriteVendors?.includes(v.id));
  const avatarUrl = profile?.photoURL || authUser?.photoURL || '';
  const displayName = profile?.displayName || authUser?.displayName || authUser?.email?.split('@')[0] || 'Your Account';

  const openProfile = (section: 'orders' | 'saved' | 'help' = 'orders') => {
    setTab('profile');
    setProfileSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-24 lg:pb-10 overflow-x-hidden">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button onClick={() => setTab('explore')} className="cursor-pointer shrink-0">
              <BrandMark size="sm" subtitle={activeCollege?.shortName || 'Select Campus'} />
            </button>
            {/* University switcher */}
            <div className="relative">
              <button
                onClick={() => setCollegeMenuOpen((v) => !v)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-orange-400 cursor-pointer"
                aria-label="Select university"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeCollege?.brandPrimary || '#FF5B22' }} />
                {activeCollege?.shortName || 'University'}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {collegeMenuOpen && (
                <div className="absolute left-0 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 z-50">
                  {colleges.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setCollegeMenuOpen(false);
                        setSelectedVendorId(null);
                        selectCollege(c.id);
                      }}
                      className={`w-full text-left rounded-xl px-3 py-2 text-xs flex items-center justify-between cursor-pointer ${
                        activeCollege?.id === c.id ? 'bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300 font-bold' : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <div>{c.name}</div>
                        <div className="text-[10px] opacity-65">@{c.emailDomains?.[0] || 'college.ac.in'}</div>
                      </div>
                      <span className="text-[10px] opacity-70">{c.city}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Campus Drop Point */}
            <button
              onClick={() => setLocPickerOpen(true)}
              className="hidden 2xl:flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 max-w-[160px] cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 text-orange-500 shrink-0" />
              <span className="truncate font-medium">
                {selectedAddress ? `${selectedAddress.buildingName}${selectedAddress.roomOrDept ? ', ' + selectedAddress.roomOrDept : ''}` : 'Drop point'}
              </span>
            </button>
          </div>

          <EcosystemNavBar />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleRefreshAll}
              disabled={refreshing}
              aria-label="Refresh data"
              title="Refresh all data"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{refreshing ? 'Syncing' : 'Refresh'}</span>
            </Button>
            <ThemeToggle />
            {authUser && (
              <button
                onClick={() => setNotifOpen(true)}
                className="relative h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center px-1">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
            <Button size="sm" onClick={() => setCartOpen(true)} className="relative">
              <ShoppingCart className="h-4 w-4" />
              <span className="hidden sm:inline">{cartCount > 0 ? formatINR(cartSubtotal) : 'Cart'}</span>
              {cartCount > 0 && (
                <span className="ml-0.5 rounded-full bg-white text-orange-600 px-1.5 text-[10px] font-extrabold">{cartCount}</span>
              )}
            </Button>
            {!authUser && (
              <Button size="sm" variant="secondary" onClick={() => openAuthModal('student')}>
                Login
              </Button>
            )}
          </div>
        </div>
      </header>

      <ContactOtpGate
        appName="Customer App"
        role="student"
        allowBrowseUnauth
        subtitle={`Sign in with your verified @${activeCollege?.emailDomains?.[0] || 'paruluniversity.ac.in'} email and verify Email & Phone OTP to order from ${activeCollege?.name || 'your campus'}.`}
      >
        <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 space-y-5">
          {/* Refresh Retry Banner */}
          {refreshError && (
            <div className="rounded-2xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
              <span>{refreshError}</span>
              <Button size="sm" variant="danger" onClick={handleRefreshAll}>
                <RefreshCw className="h-3 w-3" /> Retry
              </Button>
            </div>
          )}

          {/* Blinkit-style Top "Your Account" Strip */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => openProfile('orders')}
              className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
            >
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 text-white flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
                ) : (
                  <UserIcon className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">
                  Your Account
                </div>
                <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate flex items-center gap-1">
                  {authUser ? displayName : 'Sign in for campus delivery'}
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:translate-x-0.5 transition" />
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {selectedAddress
                    ? `Deliver to ${selectedAddress.buildingName}${selectedAddress.roomOrDept ? ' · ' + selectedAddress.roomOrDept : ''}`
                    : 'Tap to choose hostel or academic block'}
                </div>
              </div>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setLocPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-orange-500" />
                {selectedAddress?.buildingName ? selectedAddress.buildingName.slice(0, 18) : 'Drop Point'}
              </button>
              <select
                aria-label="Select university"
                value={activeCollege?.id || ''}
                onChange={(e) => {
                  setSelectedVendorId(null);
                  selectCollege(e.target.value);
                }}
                className="sm:hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs font-bold max-w-[130px]"
              >
                {colleges.map((c) => <option key={c.id} value={c.id}>{c.shortName}</option>)}
              </select>
              {authUser && profile && (
                <span className="hidden md:inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  {profile.role === 'faculty' ? <Briefcase className="h-3.5 w-3.5" /> : <GraduationCap className="h-3.5 w-3.5" />}
                  {profile.role === 'faculty' ? 'Faculty' : 'Student'} · {profile.collegeIdNumber}
                </span>
              )}
            </div>
          </div>

          {/* Desktop Primary Tabs (Explore + Unified Profile Tab) */}
          <div className="hidden lg:flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setTab('explore')}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                  tab === 'explore'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Home className="h-4 w-4" /> Home
              </button>
              <button
                onClick={() => openProfile('orders')}
                className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                  tab === 'profile'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <UserIcon className="h-4 w-4" /> Profile ({universityOrders.length})
              </button>
            </div>
            {!authUser && (
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => openAuthModal('student')}>
                  <GraduationCap className="h-3.5 w-3.5 text-orange-500" /> Student Login
                </Button>
                <Button size="sm" variant="outline" onClick={() => openAuthModal('faculty')}>
                  <Briefcase className="h-3.5 w-3.5 text-sky-500" /> Faculty Login
                </Button>
              </div>
            )}
          </div>

          {/* Pending verification notice */}
          {authUser && profile?.verificationStatus === 'pending' && (
            <div className="rounded-2xl border border-amber-300/60 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>Your campus ID ({profile.collegeIdNumber}) is pending verification by <strong>{activeCollege?.shortName}</strong>.</span>
              </div>
              <StatusBadge status="pending" />
            </div>
          )}

          {/* ===================== HOME (BLINKIT-STYLE) ===================== */}
          {tab === 'explore' && (
            <div className="space-y-6 animate-fade-up">
              {/* Search Bar + Pure Veg + Veg/Non-Veg Switch */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="h-4 w-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={`Search biryani, momos, cold coffee, snacks, stationery at ${activeCollege?.shortName || 'campus'}...`}
                    className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-11 pr-4 py-3.5 text-sm outline-none focus:border-orange-500 shadow-sm"
                  />
                  {search && (
                    <button
                      onClick={() => setSearch('')}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Pure Veg + Veg / Non-Veg switch side by side */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !pureVegOnly;
                      setPureVegOnly(next);
                      if (next && dietSwitch === 'non_veg') setDietSwitch('all');
                    }}
                    className={`rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                      pureVegOnly
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                    }`}
                    aria-pressed={pureVegOnly}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${pureVegOnly ? 'bg-white' : 'bg-emerald-500'}`} />
                    Pure Veg
                  </button>

                  <div
                    className="inline-flex items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1"
                    role="group"
                    aria-label="Veg or Non-Veg filter"
                  >
                    {[
                      { id: 'all' as const, label: 'All' },
                      { id: 'veg' as const, label: 'Veg', dot: 'bg-emerald-500' },
                      { id: 'non_veg' as const, label: 'Non-Veg', dot: 'bg-rose-500' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDietSwitch(opt.id);
                          if (opt.id === 'non_veg') setPureVegOnly(false);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                          dietSwitch === opt.id
                            ? opt.id === 'veg'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : opt.id === 'non_veg'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-white'
                        }`}
                      >
                        {opt.dot && <span className={`h-2 w-2 rounded-full ${opt.dot}`} />}
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Category Pills (NO Print) */}
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => {
                      setCategory(cat);
                      setSelectedVendorId(null);
                    }}
                    className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                      category === cat
                        ? 'bg-orange-500 text-white shadow-sm shadow-orange-500/25'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-orange-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Promotional Banners Carousel */}
              <section className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x">
                <div className="snap-start shrink-0 w-[90%] sm:w-[420px] lg:w-[480px] relative rounded-3xl overflow-hidden shadow-md min-h-[168px] flex">
                  <img src={activeCollege?.bannerUrl || '/images/hero-cafe.jpg'} alt={activeCollege?.name || 'Campus'} className="absolute inset-0 w-full h-full object-cover" />
                  <div
                    className="absolute inset-0"
                    style={{ background: `linear-gradient(100deg, ${activeCollege?.brandSecondary || '#0F172A'}F0 20%, ${activeCollege?.brandPrimary || '#FF5B22'}AA 80%, transparent 100%)` }}
                  />
                  <div className="relative z-10 p-5 flex flex-col justify-between text-white">
                    <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/20 backdrop-blur px-2.5 py-0.5 text-[10px] font-bold">
                      <Sparkles className="h-3 w-3" /> {activeCollege?.name} CampusKart
                    </span>
                    <div>
                      <h1 className="text-xl sm:text-2xl font-extrabold leading-tight">
                        Fast campus delivery straight to your hostel or block
                      </h1>
                      <p className="text-[11px] text-white/85 mt-1">
                        Open {activeCollege?.operatingHours} · {activeCollege?.codEnabled ? 'UPI & Cash on Delivery' : 'UPI Sandbox'}
                      </p>
                    </div>
                  </div>
                </div>

                {coupons.map((cpn) => (
                  <button
                    key={cpn.id}
                    onClick={() => {
                      setCouponInput(cpn.code);
                      toast(`Coupon ${cpn.code} applied for checkout`, 'info', cpn.description);
                    }}
                    className="snap-start shrink-0 w-[260px] sm:w-[280px] rounded-3xl border border-orange-200 dark:border-orange-900/50 bg-gradient-to-br from-orange-500 to-rose-600 p-5 text-left text-white shadow-md flex flex-col justify-between cursor-pointer hover:opacity-95 transition"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase">
                        {cpn.audience === 'all' ? 'Campus Offer' : `${cpn.audience} Exclusive`}
                      </span>
                      <Tag className="h-4 w-4 opacity-90" />
                    </div>
                    <div>
                      <div className="font-mono text-lg font-extrabold tracking-wide">{cpn.code}</div>
                      <div className="text-xs font-bold mt-0.5">{cpn.title}</div>
                      <div className="text-[10px] opacity-85 mt-0.5 line-clamp-1">{cpn.description}</div>
                    </div>
                  </button>
                ))}
              </section>

              {/* ORDER AGAIN SECTION */}
              {orderAgainProducts.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <RotateCcw className="h-4 w-4 text-orange-500" /> Order Again
                    </h2>
                    <button onClick={() => openProfile('orders')} className="text-xs font-bold text-orange-600 dark:text-orange-400 cursor-pointer">
                      See all orders
                    </button>
                  </div>
                  <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                    {orderAgainProducts.map((p) => {
                      const price = safeUnitPrice(p, effectiveRole);
                      const v = vendors.find((x) => x.id === p.vendorId);
                      return (
                        <Card key={`oa-${p.id}`} className="shrink-0 w-44 overflow-hidden">
                          <div className="relative h-24">
                            <img src={p.imageUrl} alt={p.name} className="w-full h-full object-cover" />
                            <div className="absolute top-1.5 left-1.5">
                              <DietBadge isVeg={p.isVeg !== false} />
                            </div>
                          </div>
                          <div className="p-2.5 space-y-1.5">
                            <div className="text-xs font-bold truncate">{p.name}</div>
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold">{formatINR(price)}</span>
                              <Button size="sm" className="!px-2.5 !py-1 !text-[11px]" disabled={!p.inStock || !v?.isOpen} onClick={() => addToCart(p)}>
                                <Plus className="h-3 w-3" /> Add
                              </Button>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* CATEGORIES VISUAL GRID (NO Print) */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Categories</h2>
                  {category !== 'All' && (
                    <button onClick={() => setCategory('All')} className="text-xs font-bold text-orange-500 cursor-pointer">
                      Clear category
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {categoryTiles.map((c) => {
                    const active = category === c.key;
                    return (
                      <button
                        key={c.key}
                        onClick={() => {
                          setCategory(active ? 'All' : c.key);
                          setSelectedVendorId(null);
                        }}
                        className={`rounded-2xl border p-3 text-left transition cursor-pointer bg-gradient-to-br ${c.tone} ${
                          active
                            ? 'border-orange-500 ring-2 ring-orange-500/30'
                            : 'border-slate-200/80 dark:border-slate-800 hover:border-orange-300'
                        }`}
                      >
                        <div className="h-16 w-full rounded-xl overflow-hidden mb-2 bg-white dark:bg-slate-800">
                          <img src={c.img} alt={c.label} className="w-full h-full object-cover" />
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">{c.label}</div>
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">{c.count} items</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Featured Campus Restaurants & Shops */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {pureVegOnly ? 'Pure Veg Restaurants & Shops' : 'Campus Restaurants & Shops'}
                  </h2>
                  {selectedVendorId && (
                    <button onClick={() => setSelectedVendorId(null)} className="text-xs font-bold text-orange-500 cursor-pointer">
                      Show all shops
                    </button>
                  )}
                </div>
                {visibleVendors.length === 0 ? (
                  <EmptyState
                    icon={<Search className="h-6 w-6" />}
                    title={pureVegOnly ? 'No Pure Veg shops at this campus yet' : 'No shops open yet'}
                    desc={pureVegOnly ? 'Turn off Pure Veg or switch to Veg filter to browse veg dishes from multi-cuisine shops.' : 'Check back soon.'}
                    action={pureVegOnly ? <Button size="sm" variant="outline" onClick={() => setPureVegOnly(false)}>Turn Off Pure Veg</Button> : undefined}
                  />
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {visibleVendors.map((v) => {
                      const selected = selectedVendorId === v.id;
                      const fav = profile?.favoriteVendors?.includes(v.id);
                      const isPure = pureVegVendorIds.has(v.id);
                      return (
                        <Card
                          key={v.id}
                          className={`overflow-hidden cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md ${
                            selected ? 'ring-2 ring-orange-500' : ''
                          }`}
                        >
                          <div className="relative h-32" onClick={() => setSelectedVendorId(selected ? null : v.id)}>
                            <img src={v.imageUrl} alt={v.name} className="w-full h-full object-cover" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                            {isPure && (
                              <span className="absolute top-2.5 left-2.5 rounded-full bg-emerald-600 text-white px-2 py-0.5 text-[9px] font-extrabold uppercase">
                                Pure Veg
                              </span>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleWishlist(undefined, v.id);
                              }}
                              className="absolute top-2.5 right-2.5 h-8 w-8 rounded-full bg-white/90 dark:bg-slate-900/90 flex items-center justify-center cursor-pointer"
                              aria-label="Favorite vendor"
                            >
                              <Heart className={`h-4 w-4 ${fav ? 'fill-rose-500 text-rose-500' : 'text-slate-600'}`} />
                            </button>
                            <div className="absolute bottom-2 left-2.5 flex items-center gap-1.5 text-[10px] font-bold text-white">
                              <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 flex items-center gap-0.5">
                                <Star className="h-2.5 w-2.5 fill-white" /> {v.rating}
                              </span>
                              <span className="rounded-md bg-black/60 backdrop-blur px-1.5 py-0.5 flex items-center gap-0.5">
                                <Clock className="h-2.5 w-2.5" /> {v.avgPrepTimeMins}m
                              </span>
                            </div>
                          </div>
                          <div className="p-3.5" onClick={() => setSelectedVendorId(selected ? null : v.id)}>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate">{v.name}</h3>
                              {!v.isOpen && <StatusBadge status="suspended" className="!text-[9px]" />}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">{v.description}</p>
                            <div className="text-[10px] font-semibold text-slate-400 mt-2">{v.zone} · Min ₹{v.minOrderAmount}</div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Product Grid */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {selectedVendorId
                      ? vendors.find((v) => v.id === selectedVendorId)?.name
                      : category !== 'All'
                      ? category
                      : search.trim()
                      ? `Search results for "${search.trim()}"`
                      : 'Popular & Recommended'}
                  </h2>
                  <span className="text-xs text-slate-500 font-semibold">{filteredProducts.length} items</span>
                </div>
                {catalogLoading ? (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-44 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                    ))}
                  </div>
                ) : filteredProducts.length === 0 ? (
                  <EmptyState
                    icon={<Search className="h-6 w-6" />}
                    title="No items matched"
                    desc="Try clearing your search, category, Pure Veg, or Veg / Non-Veg filter."
                  />
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredProducts.map((p) => {
                      const vendor = vendors.find((v) => v.id === p.vendorId);
                      const price = safeUnitPrice(p, effectiveRole);
                      const liked = profile?.wishlist?.includes(p.id);
                      return (
                        <Card key={p.id} className="overflow-hidden flex flex-col justify-between group">
                          <div className="flex gap-3 p-3.5">
                            <div className="relative h-24 w-24 rounded-2xl overflow-hidden shrink-0">
                              <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover group-hover:scale-105 transition duration-300" />
                              {p.discountPct ? (
                                <span className="absolute top-1.5 left-1.5 rounded-lg bg-rose-600 text-white px-1.5 py-0.5 text-[9px] font-extrabold">
                                  {p.discountPct}% OFF
                                </span>
                              ) : null}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <DietBadge isVeg={p.isVeg !== false} />
                                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{p.name}</h3>
                                  <div className="text-[10px] font-semibold text-orange-600 dark:text-orange-400 truncate">{vendor?.name}</div>
                                </div>
                                <button onClick={() => toggleWishlist(p.id)} className="shrink-0 p-1 cursor-pointer" aria-label="Save item">
                                  <Heart className={`h-4 w-4 ${liked ? 'fill-rose-500 text-rose-500' : 'text-slate-300 hover:text-rose-400'}`} />
                                </button>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">{p.description}</p>
                              <div className="flex items-center justify-between mt-2.5">
                                <div>
                                  <span className="text-base font-extrabold text-slate-900 dark:text-white">{formatINR(price)}</span>
                                  {price < p.price && (
                                    <span className="text-[11px] text-slate-400 line-through ml-1.5">{formatINR(p.price)}</span>
                                  )}
                                </div>
                                <Button
                                  size="sm"
                                  disabled={!p.inStock || !vendor?.isOpen}
                                  onClick={() => {
                                    if ((p.variants && p.variants.length > 0) || (p.addOns && p.addOns.length > 0)) {
                                      openCustomize(p);
                                    } else {
                                      addToCart(p);
                                    }
                                  }}
                                >
                                  <Plus className="h-3.5 w-3.5" /> {p.inStock ? 'ADD' : 'Sold Out'}
                                </Button>
                              </div>
                            </div>
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ===================== UNIFIED PROFILE TAB ===================== */}
          {tab === 'profile' && (
            <div className="space-y-5 animate-fade-up">
              {!authUser ? (
                <EmptyState
                  icon={<UserIcon className="h-7 w-7 text-orange-500" />}
                  title="Sign in to view your Profile"
                  desc={`Use your verified @${activeCollege?.emailDomains?.[0] || 'paruluniversity.ac.in'} email to access your orders, saved favourites, help, and account picture.`}
                  action={<Button onClick={() => openAuthModal('student')}>Sign In</Button>}
                />
              ) : (
                <>
                  {/* Profile Card: Picture upload + editable Name + Logout */}
                  <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <div className="h-20 w-20 rounded-3xl bg-gradient-to-br from-orange-500 to-rose-600 text-white flex items-center justify-center overflow-hidden shadow-lg">
                          {avatarUrl ? (
                            <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
                          ) : (
                            <UserIcon className="h-8 w-8" />
                          )}
                        </div>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleAvatarUpload(e.target.files?.[0])}
                        />
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          disabled={savingProfile}
                          className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shadow-md cursor-pointer"
                          aria-label="Upload profile picture"
                          title="Change profile picture"
                        >
                          <Camera className="h-4 w-4" />
                        </button>
                      </div>

                      <form onSubmit={handleSaveName} className="flex-1 min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            value={nameDraft}
                            onChange={(e) => setNameDraft(e.target.value)}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-base font-extrabold text-slate-900 dark:text-white outline-none focus:border-orange-500 max-w-xs w-full"
                            aria-label="User name"
                          />
                          <Button type="submit" size="sm" variant="secondary" disabled={savingProfile}>
                            <Save className="h-3.5 w-3.5" /> Save
                          </Button>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {authUser.email} · {activeCollege?.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={profile?.verificationStatus || 'verified'} />
                          <button
                            type="button"
                            onClick={() => avatarInputRef.current?.click()}
                            className="text-xs font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                          >
                            {avatarUrl ? 'Change Profile Picture' : 'Upload Profile Picture'}
                          </button>
                        </div>
                      </form>
                    </div>

                    <Button variant="danger" size="sm" onClick={() => setLogoutConfirmOpen(true)}>
                      <LogOut className="h-4 w-4" /> Logout
                    </Button>
                  </Card>

                  {/* Sub-sections inside the single Profile tab */}
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {[
                      { id: 'orders' as const, label: `Order History (${universityOrders.length})`, icon: Receipt },
                      { id: 'saved' as const, label: `Saved Favourites (${wishlistProducts.length + favoriteVendorList.length})`, icon: Heart },
                      { id: 'help' as const, label: 'Help & Complaints', icon: MessageSquareWarning },
                    ].map((s) => {
                      const Icon = s.icon;
                      return (
                        <button
                          key={s.id}
                          onClick={() => setProfileSection(s.id)}
                          className={`shrink-0 inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer ${
                            profileSection === s.id
                              ? 'bg-orange-500 text-white shadow-sm'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Icon className="h-4 w-4" /> {s.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Order History */}
                  {profileSection === 'orders' && (
                    <div className="space-y-4">
                      {ordersLoading ? (
                        <div className="h-40 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                      ) : universityOrders.length === 0 ? (
                        <EmptyState
                          icon={<ShoppingCart className="h-6 w-6" />}
                          title="No orders at this campus yet"
                          desc="Add your favorite campus meal, snack, or stationery kit to place your first order."
                          action={<Button onClick={() => setTab('explore')}>Browse Home</Button>}
                        />
                      ) : (
                        <div className="grid gap-4">
                          {universityOrders.map((ord) => {
                            const activeIdx = ORDER_LIFECYCLE.findIndex((s) => s.status === ord.status);
                            const isTerminalFail = ord.status === 'cancelled' || ord.status === 'rejected';
                            const canCancel = ['placed', 'accepted', 'preparing', 'ready_for_pickup', 'rider_assigned'].includes(ord.status);
                            return (
                              <Card key={ord.id} className="p-5 space-y-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white">{ord.orderNumber}</span>
                                      <StatusBadge status={ord.status} />
                                      <StatusBadge status={ord.paymentStatus} />
                                    </div>
                                    <div className="text-sm font-bold mt-1 text-slate-700 dark:text-slate-200">{ord.vendorName}</div>
                                    <div className="text-xs text-slate-500 mt-0.5">
                                      {formatTimeAgo(ord.createdAt)} · To {ord.deliveryAddress?.buildingName} {ord.deliveryAddress?.roomOrDept}
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <div className="text-xl font-extrabold text-slate-900 dark:text-white">{formatINR(ord.totalAmount)}</div>
                                    {ord.deliveryOtpForCustomer && ord.status !== 'delivered' && !isTerminalFail && (
                                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-orange-500/12 border border-orange-500/30 px-3 py-1 text-xs font-extrabold text-orange-700 dark:text-orange-300">
                                        Delivery OTP: <span className="font-mono text-sm tracking-widest">{ord.deliveryOtpForCustomer}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {!isTerminalFail ? (
                                  <div className="overflow-x-auto no-scrollbar pb-1">
                                    <div className="flex items-center min-w-[600px] gap-1">
                                      {ORDER_LIFECYCLE.map((step, i) => {
                                        const done = i <= activeIdx;
                                        return (
                                          <div key={step.status} className="flex-1 flex flex-col items-center text-center relative">
                                            <div className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold border-2 z-10 ${
                                              done
                                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400'
                                            }`}>
                                              {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
                                            </div>
                                            <div className={`text-[10px] mt-1 font-semibold ${done ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>
                                              {step.label}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                                    <XCircle className="h-4 w-4 shrink-0" />
                                    <span>{ord.rejectReason || ord.cancelReason || 'Order was cancelled.'}</span>
                                  </div>
                                )}

                                <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                                  <div className="text-slate-600 dark:text-slate-300">
                                    {ord.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}
                                    {ord.riderName && (
                                      <span className="ml-2 text-sky-600 dark:text-sky-400 font-semibold">
                                        · Rider: {ord.riderName} ({ord.riderPhoneMasked})
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {canCancel && (
                                      <Button size="sm" variant="outline" onClick={() => handleCancelOrder(ord.id)}>
                                        Cancel Order
                                      </Button>
                                    )}
                                    {['delivered', 'cancelled', 'rejected'].includes(ord.status) && (
                                      <Button size="sm" variant="danger" onClick={() => handleDeleteOrder(ord.id, ord.orderNumber)}>
                                        <Trash2 className="h-3.5 w-3.5" /> Delete
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </Card>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Saved Favourites */}
                  {profileSection === 'saved' && (
                    <div className="space-y-5">
                      {wishlistProducts.length === 0 && favoriteVendorList.length === 0 ? (
                        <EmptyState
                          icon={<Heart className="h-6 w-6" />}
                          title="Nothing saved yet"
                          desc="Tap the heart icon on any dish or campus shop to bookmark it."
                          action={<Button onClick={() => setTab('explore')}>Explore Menu</Button>}
                        />
                      ) : (
                        <>
                          {wishlistProducts.length > 0 && (
                            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                              {wishlistProducts.map((p) => (
                                <Card key={p.id} className="p-3.5 flex items-center gap-3">
                                  <img src={p.imageUrl} alt={p.name} className="h-16 w-16 rounded-xl object-cover shrink-0" />
                                  <div className="flex-1 min-w-0 space-y-1">
                                    <DietBadge isVeg={p.isVeg !== false} />
                                    <div className="font-bold text-sm truncate">{p.name}</div>
                                    <div className="text-xs font-extrabold">{formatINR(safeUnitPrice(p, effectiveRole))}</div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <Button size="sm" onClick={() => addToCart(p)}>Add</Button>
                                    <button
                                      type="button"
                                      onClick={() => toggleWishlist(p.id, undefined)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                                      aria-label={`Remove ${p.name} from wishlist`}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </div>
                                </Card>
                              ))}
                            </div>
                          )}
                          {favoriteVendorList.length > 0 && (
                            <div className="space-y-2.5">
                              <h3 className="text-sm font-extrabold text-slate-700 dark:text-slate-200">Favorite Shops</h3>
                              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {favoriteVendorList.map((v) => (
                                  <Card key={v.id} className="p-3.5 flex items-center gap-3">
                                    <img src={v.imageUrl} alt={v.name} className="h-14 w-14 rounded-xl object-cover shrink-0" />
                                    <div className="flex-1 min-w-0">
                                      <div className="font-bold text-sm truncate">{v.name}</div>
                                      <div className="text-xs text-slate-500 truncate">{v.category} · {v.zone}</div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => toggleWishlist(undefined, v.id)}
                                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                                      aria-label={`Remove ${v.name} from favorites`}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </Card>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Help & Complaints */}
                  {profileSection === 'help' && (
                    <ComplaintsPanel roleLabel="customer" orders={universityOrders} />
                  )}
                </>
              )}
            </div>
          )}
        </main>
      </ContactOtpGate>

      {/* Floating Blinkit-style Sticky Cart Bar */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed bottom-20 lg:bottom-6 left-3 right-3 lg:left-auto lg:right-6 lg:w-96 z-40 animate-fade-up">
          <button
            onClick={() => setCartOpen(true)}
            className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-3.5 shadow-2xl shadow-emerald-900/30 flex items-center justify-between gap-3 cursor-pointer transition active:scale-[0.99]"
          >
            <div className="flex items-center gap-3 text-left">
              <div className="h-9 w-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <ShoppingCart className="h-4 w-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold opacity-90">{cartCount} {cartCount === 1 ? 'item' : 'items'}</div>
                <div className="text-sm font-extrabold">{formatINR(cartSubtotal)}</div>
              </div>
            </div>
            <div className="text-sm font-extrabold flex items-center gap-1">
              View Cart <ChevronRight className="h-4 w-4" />
            </div>
          </button>
        </div>
      )}

      {/* Mobile Bottom Nav (Home · Profile · Cart) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md grid grid-cols-3 h-16">
        <button onClick={() => setTab('explore')} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${tab === 'explore' ? 'text-orange-500' : 'text-slate-500'}`}>
          <Home className="h-5 w-5" /> Home
        </button>
        <button onClick={() => openProfile('orders')} className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${tab === 'profile' ? 'text-orange-500' : 'text-slate-500'}`}>
          <UserIcon className="h-5 w-5" /> Profile
        </button>
        <button onClick={() => setCartOpen(true)} className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer text-slate-500">
          <ShoppingCart className="h-5 w-5" /> Cart ({cartCount})
        </button>
      </nav>

      {/* Logout Confirmation Popup */}
      <Modal open={logoutConfirmOpen} onClose={() => setLogoutConfirmOpen(false)} title="Confirm Logout" subtitle="You will need to sign back in to place orders.">
        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={() => setLogoutConfirmOpen(false)}>Cancel</Button>
          <Button
            variant="danger"
            onClick={async () => {
              setLogoutConfirmOpen(false);
              await handleSignOut();
            }}
          >
            <LogOut className="h-4 w-4" /> Logout
          </Button>
        </div>
      </Modal>

      {/* Customization Modal */}
      <Modal
        open={Boolean(customProduct)}
        onClose={() => setCustomProduct(null)}
        title={customProduct?.name || ''}
        subtitle={customProduct?.description}
      >
        {customProduct && (
          <div className="space-y-4">
            <img src={customProduct.imageUrl} alt={customProduct.name} className="w-full h-44 object-cover rounded-2xl" />
            <DietBadge isVeg={customProduct.isVeg !== false} />
            {customProduct.variants?.length > 0 && (
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Choose Size / Variant</div>
                <div className="grid gap-2">
                  {customProduct.variants.map((v) => {
                    const active = selVariant?.label === v.label;
                    return (
                      <button
                        key={v.label}
                        onClick={() => setSelVariant(v)}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm cursor-pointer ${
                          active ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 font-bold' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <span>{v.label}</span>
                        <span className="text-xs font-bold">{v.priceDelta === 0 ? 'Included' : `${v.priceDelta > 0 ? '+' : ''}${formatINR(v.priceDelta)}`}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {customProduct.addOns?.length > 0 && (
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Add-Ons</div>
                <div className="grid gap-2">
                  {customProduct.addOns.map((ao) => {
                    const checked = selAddOns.some((x) => x.label === ao.label);
                    return (
                      <button
                        key={ao.label}
                        onClick={() =>
                          setSelAddOns((prev) =>
                            checked ? prev.filter((x) => x.label !== ao.label) : [...prev, ao]
                          )
                        }
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-sm cursor-pointer ${
                          checked ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10 font-semibold' : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <span>{ao.label}</span>
                        <span className="text-xs font-bold">+{formatINR(ao.price)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <input
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
              placeholder="Special kitchen instructions (e.g. Less spicy, extra napkins)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            />
            <Button
              size="lg"
              className="w-full"
              onClick={() => {
                addToCart(customProduct, selVariant, selAddOns, itemNote);
                setCustomProduct(null);
              }}
            >
              Add to Cart ·{' '}
              {formatINR(
                Math.max(
                  1,
                  safeUnitPrice(customProduct, effectiveRole) +
                    (selVariant?.priceDelta || 0) +
                    selAddOns.reduce((s, a) => s + a.price, 0)
                )
              )}
            </Button>
          </div>
        )}
      </Modal>

      {/* Cart & Checkout Modal */}
      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="Your CampusKart Bag" subtitle={selectedAddress ? `Delivering to ${selectedAddress.buildingName}, ${selectedAddress.roomOrDept || selectedAddress.block}` : 'Select a drop point'} maxWidth="max-w-xl">
        {cart.length === 0 ? (
          <EmptyState icon={<ShoppingCart className="h-6 w-6" />} title="Your bag is empty" desc="Browse campus food, beverages, groceries, and stationery to fill your bag." />
        ) : (
          <div className="space-y-4">
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {cart.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <DietBadge isVeg={item.product.isVeg !== false} />
                      <span className="text-sm font-bold truncate">{item.product.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {[item.selectedVariant?.label, ...item.selectedAddOns.map((a) => a.label)].filter(Boolean).join(' • ') || 'Standard'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button onClick={() => updateCartQty(item.key, -1)} className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer"><Minus className="h-3.5 w-3.5" /></button>
                    <span className="text-sm font-bold w-5 text-center">{item.qty}</span>
                    <button onClick={() => updateCartQty(item.key, 1)} className="h-7 w-7 rounded-lg bg-orange-500 text-white flex items-center justify-center cursor-pointer"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => setLocPickerOpen(true)}
              className="w-full flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-xs cursor-pointer"
            >
              <span className="flex items-center gap-2 font-semibold">
                <MapPin className="h-4 w-4 text-orange-500" />
                {selectedAddress ? `${selectedAddress.buildingName} · ${selectedAddress.block} · ${selectedAddress.roomOrDept}` : 'Choose Campus Drop Point'}
              </span>
              <span className="text-orange-600 font-bold">Change</span>
            </button>

            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Enter coupon code (e.g. FIRSTBITE)"
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-mono uppercase"
              />
              {couponInput && (
                <Button size="sm" variant="ghost" onClick={() => setCouponInput('')}>Clear</Button>
              )}
            </div>
            {quoteError && <div className="text-xs text-rose-600 font-semibold">{quoteError}</div>}

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Payment Method (Sandbox)</div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'upi_sandbox' as const, label: 'UPI Test' },
                  { id: 'gateway_sandbox' as const, label: 'Card / Online' },
                  { id: 'cod' as const, label: 'Cash (COD)', disabled: !activeCollege?.codEnabled },
                ].map((m) => (
                  <button
                    key={m.id}
                    disabled={m.disabled}
                    onClick={() => setPaymentMethod(m.id)}
                    className={`rounded-xl border py-2 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      paymentMethod === m.id ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {paymentMethod !== 'cod' && (
                <label className="flex items-center gap-2 text-[11px] text-slate-500 cursor-pointer">
                  <input type="checkbox" checked={simulateFail} onChange={(e) => setSimulateFail(e.target.checked)} />
                  Simulate payment decline (test failed-payment handling)
                </label>
              )}
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5 text-xs">
              <div className="flex justify-between"><span>Item Subtotal</span><span className="font-semibold">{formatINR(quote?.subtotal ?? cartSubtotal)}</span></div>
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400"><span>Discount {quote?.couponCode ? `(${quote.couponCode})` : ''}</span><span className="font-semibold">-{formatINR(quote?.discountAmount ?? 0)}</span></div>
              <div className="flex justify-between items-center gap-2">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span>Delivery Fee{quote?.distanceMeters ? ` (${quote.distanceMeters}m${quote.distanceEstimated ? ' est.' : ''})` : ''}</span>
                  {quote?.pickupFoodCourt && <span className="rounded bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold">{quote.pickupFoodCourt}</span>}
                  {quote?.crossesRoad && <span className="rounded bg-amber-200 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200 px-1.5 py-0.5 text-[10px] font-bold">Road Crossing</span>}
                </span>
                <span className="font-semibold shrink-0">{(quote?.deliveryFee ?? activeCollege?.deliveryFeeBase) === 0 ? 'FREE' : formatINR(quote?.deliveryFee ?? activeCollege?.deliveryFeeBase ?? 15)}</span>
              </div>
              {Number(quote?.serviceFee ?? activeCollege?.serviceFeeFlat ?? 0) > 0 && (
                <div className="flex justify-between"><span>Platform Service Fee</span><span className="font-semibold">{formatINR(quote?.serviceFee ?? activeCollege?.serviceFeeFlat ?? 0)}</span></div>
              )}
              <div className="flex justify-between text-base font-extrabold border-t border-slate-200 dark:border-slate-700 pt-2 mt-2">
                <span>To Pay</span>
                <span>{formatINR(quote?.totalAmount ?? (cartSubtotal + (activeCollege?.deliveryFeeBase ?? 15)))}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="ghost" onClick={clearCart} aria-label="Clear cart"><Trash2 className="h-4 w-4" /></Button>
              <Button size="lg" className="flex-1" disabled={placing} onClick={handlePlaceOrder}>
                {authUser ? (placing ? 'Placing Order...' : `Confirm Order · ${paymentMethod === 'cod' ? 'COD' : 'Sandbox'}`) : 'Sign In to Place Order'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Notifications Drawer Modal */}
      <Modal open={notifOpen} onClose={() => setNotifOpen(false)} title="In-App Notifications" subtitle="Real-time updates for your orders & verification status">
        <div className="space-y-2.5">
          {notifications.length > 0 && (
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={markAllRead}>Mark all read</Button>
              <Button size="sm" variant="danger" onClick={handleClearAllNotifications}>
                <Trash2 className="h-3.5 w-3.5" /> Clear all
              </Button>
            </div>
          )}
          {notifications.length === 0 ? (
            <EmptyState icon={<Bell className="h-6 w-6" />} title="All caught up" desc="Order confirmations, rider assignments, and status updates appear here live." />
          ) : (
            notifications.map((n) => (
              <div key={n.id} className={`rounded-2xl border p-3 text-xs ${n.isRead ? 'border-slate-200/70 dark:border-slate-800 opacity-75' : 'border-orange-300 bg-orange-50/70 dark:bg-orange-500/10'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{n.title}</span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] text-slate-400">{formatTimeAgo(n.createdAt)}</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteNotification(n.id)}
                      className="p-0.5 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                      aria-label="Delete notification"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
              </div>
            ))
          )}
        </div>
      </Modal>

      <CampusLocationPicker open={locPickerOpen} onClose={() => setLocPickerOpen(false)} />
    </div>
  );
}
