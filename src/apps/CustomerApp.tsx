import React, { useEffect, useMemo, useState } from 'react';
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
  Map as MapIcon,
} from 'lucide-react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiRequest } from '../lib/api';
import { formatINR, formatTimeAgo, ORDER_LIFECYCLE, safeUnitPrice } from '../lib/format';
import { useCampusKart } from '../lib/store';
import { BrandMark, Button, Card, EmptyState, Modal, StatusBadge, ThemeToggle } from '../components/ui';
import { CampusLocationPicker } from '../components/CampusLocationPicker';
import { ContactOtpGate } from '../components/ContactOtpGate';
import { ComplaintsPanel } from '../components/ComplaintsPanel';
import { PullToRefresh } from '../components/PullToRefresh';
import { CampusMap } from '../components/CampusMap';
import type { Order, Product, ProductAddOn, ProductVariant } from '../lib/types';

export function CustomerApp() {
  const {
    colleges,
    activeCollege,
    selectCollege,
    locations,
    vendors,
    products,
    coupons,
    catalogLoading,
    refreshCatalog,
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

  const [tab, setTab] = useState<'explore' | 'orders' | 'saved' | 'complaints' | 'profile'>('explore');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [vegOnly, setVegOnly] = useState(false);
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'nonveg'>('all');
  const [showMap, setShowMap] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [locPickerOpen, setLocPickerOpen] = useState(false);
  const [collegeMenuOpen, setCollegeMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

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
        // Fallback via API if needed
        apiRequest<{ orders: Order[] }>('/api/orders?scope=customer')
          .then((d) => setOrders(d.orders || []))
          .finally(() => setOrdersLoading(false));
      }
    );
    return () => unsub();
  }, [authUser]);

  const effectiveRole = profile?.role === 'faculty' ? 'faculty' : 'student';

  useEffect(() => {
    if (profile?.displayName && !profileNameDraft) setProfileNameDraft(profile.displayName);
  }, [profile?.displayName]);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await Promise.all([
        refreshCatalog(activeCollege?.id),
        authUser ? refreshMe() : Promise.resolve(),
        authUser
          ? apiRequest<{ orders: Order[] }>('/api/orders?scope=customer').then((d) => setOrders(d.orders || []))
          : Promise.resolve(),
      ]);
    } catch (err: any) {
      toast('Refresh failed', 'error', err?.message || 'Check connection and retry.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleProfilePhotoPick = async (file?: File) => {
    if (!file || !authUser) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      toast('Use JPG, PNG, or WebP photo', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - minSide) / 2, (img.height - minSide) / 2, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setSavingProfile(true);
        try {
          await apiRequest('/api/me/profile', {
            method: 'PUT',
            body: JSON.stringify({ photoURL: dataUrl }),
          });
          await refreshMe();
          toast('Profile photo updated!', 'success');
        } catch (err: any) {
          toast('Could not update photo', 'error', err?.message);
        } finally {
          setSavingProfile(false);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfileName = async () => {
    const clean = profileNameDraft.trim();
    if (clean.length < 2) {
      toast('Enter a valid name (min 2 chars)', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await apiRequest('/api/me/profile', { method: 'PUT', body: JSON.stringify({ displayName: clean }) });
      await refreshMe();
      toast('Profile name updated', 'success');
    } catch (err: any) {
      toast('Could not save name', 'error', err?.message);
    } finally {
      setSavingProfile(false);
    }
  };

  // Pure Veg shows ONLY pure-veg shops where every item is veg
  const filteredVendors = useMemo(() => {
    return vendors.filter((v) => {
      if (vegOnly && !v.isPureVeg) return false;
      if (dietFilter === 'veg' && products.some((p) => p.vendorId === v.id) && !products.some((p) => p.vendorId === v.id && p.isVeg)) return false;
      if (dietFilter === 'nonveg' && !products.some((p) => p.vendorId === v.id && !p.isVeg)) return false;
      return true;
    });
  }, [vendors, products, vegOnly, dietFilter]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => {
      if (!/print/i.test(p.category || '')) set.add(p.category);
    });
    return [...set];
  }, [products]);

  const matchesDiet = (p: Product) => {
    if (vegOnly) {
      const v = vendors.find((x) => x.id === p.vendorId);
      if (!p.isVeg || (v && v.isPureVeg === false)) return false;
    }
    if (dietFilter === 'veg' && !p.isVeg) return false;
    if (dietFilter === 'nonveg' && p.isVeg) return false;
    return true;
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (/print/i.test(p.category || '')) return false;
      if (selectedVendorId && p.vendorId !== selectedVendorId) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (!matchesDiet(p)) return false;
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
  }, [products, search, category, selectedVendorId, vegOnly, dietFilter, vendors]);

  const orderAgainProducts = useMemo(() => {
    const seen = new Set<string>();
    const out: Product[] = [];
    for (const o of orders) {
      for (const item of o.items || []) {
        if (seen.has(item.productId)) continue;
        const found = products.find((p) => p.id === item.productId);
        if (found && matchesDiet(found)) {
          seen.add(found.id);
          out.push(found);
        }
        if (out.length >= 6) return out;
      }
    }
    return out;
  }, [orders, products, vegOnly, dietFilter, vendors]);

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
    if (!authUser) {
      openAuthModal(effectiveRole);
      return;
    }
    if (!profile) {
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
      setTab('orders');
      toast(`Order ${res.order.orderNumber} placed!`, 'success', 'Track live status & your 4-digit delivery OTP.');
    } catch (err: any) {
      toast('Order could not be placed', 'error', err?.message);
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

  const openCustomize = (p: Product) => {
    setCustomProduct(p);
    setSelVariant(p.variants?.[0]);
    setSelAddOns([]);
    setItemNote('');
  };

  const wishlistProducts = products.filter((p) => profile?.wishlist?.includes(p.id));
  const favoriteVendorList = vendors.filter((v) => profile?.favoriteVendors?.includes(v.id));

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-24 lg:pb-10">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark subtitle={activeCollege?.name || 'Select Campus'} />
            {/* College switcher */}
            <div className="relative">
              <button
                onClick={() => setCollegeMenuOpen((v) => !v)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-orange-400 cursor-pointer"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeCollege?.brandPrimary || '#FF5B22' }} />
                {activeCollege?.shortName || 'College'}
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {collegeMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-1.5 z-50">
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
                      <span>{c.name}</span>
                      <span className="text-[10px] opacity-70">{c.city}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Campus Drop Point */}
            <button
              onClick={() => setLocPickerOpen(true)}
              className="hidden md:flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 max-w-[220px] cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 text-orange-500 shrink-0" />
              <span className="truncate font-medium">
                {selectedAddress ? `${selectedAddress.buildingName}${selectedAddress.roomOrDept ? ', ' + selectedAddress.roomOrDept : ''}` : 'Select drop point'}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="outline" onClick={handleRefresh} disabled={refreshing} aria-label="Refresh">
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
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
            {authUser ? (
              <button
                onClick={() => setTab('profile')}
                className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 overflow-hidden bg-orange-50 dark:bg-slate-800 text-orange-600 cursor-pointer"
                title="Profile"
                aria-label="Profile"
              >
                {profile?.photoURL ? (
                  <img src={profile.photoURL} alt={profile.displayName} className="h-full w-full object-cover" />
                ) : (
                  <UserIcon className="h-4 w-4" />
                )}
              </button>
            ) : (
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
        subtitle="Sign in with your verified university email and verify OTP to browse campus menus, place orders, and track deliveries."
      >
      <PullToRefresh onRefresh={handleRefresh} refreshing={refreshing}>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Verification Status Banner */}
        {authUser && profile?.verificationStatus === 'pending' && (
          <div className="rounded-2xl border border-amber-300/60 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                Your <strong>{profile.role === 'faculty' ? 'Faculty ID' : 'Student ID'}</strong> ({profile.collegeIdNumber}) is pending verification by <strong>{activeCollege?.shortName}</strong> admin.
              </span>
            </div>
            <StatusBadge status="pending" />
          </div>
        )}

        {/* Mobile Location + College Bar */}
        <div className="flex md:hidden items-center justify-between gap-2">
          <button
            onClick={() => setLocPickerOpen(true)}
            className="flex-1 flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-left truncate cursor-pointer"
          >
            <MapPin className="h-4 w-4 text-orange-500 shrink-0" />
            <span className="truncate font-semibold">{selectedAddress ? `${selectedAddress.buildingName} · ${selectedAddress.roomOrDept || selectedAddress.block}` : 'Pick hostel/building'}</span>
          </button>
          <select
            value={activeCollege?.id || ''}
            onChange={(e) => selectCollege(e.target.value)}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs font-bold max-w-[130px]"
          >
            {colleges.map((c) => <option key={c.id} value={c.id}>{c.shortName}</option>)}
          </select>
        </div>

        {/* Desktop Sub-Nav Tabs */}
        <div className="hidden lg:flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            {[
              { id: 'explore' as const, label: 'Home', icon: Home },
              { id: 'orders' as const, label: `Orders (${orders.length})`, icon: Receipt },
              { id: 'saved' as const, label: 'Favorites', icon: Heart },
              { id: 'complaints' as const, label: 'Help', icon: MessageSquareWarning },
              { id: 'profile' as const, label: 'Profile', icon: UserIcon },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-semibold transition cursor-pointer ${
                    tab === t.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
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
          {authUser && profile && (
            <div className="flex items-center gap-2 text-xs">
              <StatusBadge status={profile.verificationStatus} />
              <span className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2.5 py-1 font-semibold">
                {profile.role === 'faculty' ? 'Faculty' : 'Student'} · {profile.collegeIdNumber}
              </span>
            </div>
          )}
        </div>

        {/* EXPLORE TAB */}
        {tab === 'explore' && (
          <div className="space-y-6 animate-fade-up">
            {/* College-Branded Hero Banner */}
            <div className="relative rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-lg min-h-[210px] sm:min-h-[235px] flex">
              <img
                src={activeCollege?.bannerUrl || '/images/hero-cafe.jpg'}
                alt={activeCollege?.name || 'Campus'}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(95deg, ${activeCollege?.brandSecondary || '#0F172A'}EE 15%, ${activeCollege?.brandPrimary || '#FF5B22'}99 75%, transparent 100%)`,
                }}
              />
              <div className="relative z-10 w-full p-5 sm:p-8 flex flex-col justify-between gap-4 text-white">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 backdrop-blur-md px-3 py-1 text-[11px] font-bold">
                    <Sparkles className="h-3 w-3" /> {activeCollege?.name} CampusKart
                  </span>
                  <span className="rounded-full bg-emerald-500/90 px-2.5 py-1 text-[11px] font-bold">
                    {effectiveRole === 'faculty'
                      ? `Faculty Privilege · ${activeCollege?.facultyDiscountPct || 0}% Off${activeCollege?.facultyFreeDelivery ? ' + Free Delivery' : ''}`
                      : `Student Offer · ${activeCollege?.studentDiscountPct || 0}% Off`}
                  </span>
                </div>
                <div className="max-w-lg">
                  <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
                    Fresh food, snacks &amp; essentials delivered inside {activeCollege?.shortName || 'campus'}.
                  </h1>
                  <p className="text-xs sm:text-sm text-white/85 mt-1">
                    Open {activeCollege?.operatingHours} · {activeCollege?.codEnabled ? 'UPI & Cash on Delivery' : 'Digital UPI / Card Sandbox'}
                  </p>
                </div>
              </div>
            </div>

            {/* Active Coupons Strip */}
            {coupons.length > 0 && (
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                {coupons.map((cpn) => (
                  <button
                    key={cpn.id}
                    onClick={() => {
                      setCouponInput(cpn.code);
                      toast(`Coupon ${cpn.code} ready for checkout`, 'info', cpn.description);
                    }}
                    className="shrink-0 flex items-center gap-3 rounded-2xl border border-dashed border-orange-400/60 bg-orange-50/70 dark:bg-orange-500/10 px-4 py-2.5 text-left hover:bg-orange-100/70 transition cursor-pointer"
                  >
                    <div className="h-9 w-9 rounded-xl bg-orange-500 text-white flex items-center justify-center shrink-0">
                      <Tag className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-extrabold text-orange-700 dark:text-orange-300">{cpn.code}</span>
                        {cpn.audience !== 'all' && (
                          <span className="rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                            {cpn.audience}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">{cpn.title}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {/* Search & Smart Dietary Filters */}
            <div className="flex flex-col md:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Search dishes, snacks, groceries at ${activeCollege?.shortName || 'campus'}...`}
                  className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-orange-500 shadow-sm"
                />
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const next = !vegOnly;
                    setVegOnly(next);
                    if (next && dietFilter === 'nonveg') setDietFilter('all');
                  }}
                  className={`rounded-2xl border px-3.5 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer transition ${
                    vegOnly
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                  title="Show only Pure Veg shops"
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Pure Veg
                </button>
                <div className="inline-flex items-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5 text-[11px] font-bold">
                  {([
                    { id: 'all', label: 'All' },
                    { id: 'veg', label: 'Veg' },
                    { id: 'nonveg', label: 'Non-Veg' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setDietFilter(opt.id);
                        if (opt.id === 'nonveg' && vegOnly) setVegOnly(false);
                      }}
                      className={`rounded-xl px-2.5 py-1.5 cursor-pointer transition ${
                        dietFilter === opt.id
                          ? opt.id === 'veg'
                            ? 'bg-emerald-600 text-white'
                            : opt.id === 'nonveg'
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowMap((v) => !v)}
                  className={`rounded-2xl border px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    showMap
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 text-orange-600'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5" /> Map
                </button>
              </div>
            </div>

            {showMap && (
              <CampusMap
                locations={locations}
                vendors={filteredVendors}
                mode="customer"
                height={320}
              />
            )}

            {/* Category Pills */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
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

            {/* Order Again Section */}
            {orderAgainProducts.length > 0 && !search.trim() && !selectedVendorId && (
              <section>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mb-3">Order Again</h2>
                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  {orderAgainProducts.map((p) => (
                    <Card key={`oa-${p.id}`} className="w-48 shrink-0 overflow-hidden">
                      <img src={p.imageUrl} alt={p.name} className="w-full h-24 object-cover" />
                      <div className="p-2.5 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`h-2.5 w-2.5 rounded-[2px] border flex items-center justify-center shrink-0 ${p.isVeg ? 'border-emerald-600' : 'border-rose-600'}`}>
                            <span className={`h-1 w-1 rounded-full ${p.isVeg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                          </span>
                          <span className="text-xs font-bold truncate">{p.name}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold">{formatINR(safeUnitPrice(p, effectiveRole))}</span>
                          <Button size="sm" onClick={() => addToCart(p)}>
                            <Plus className="h-3 w-3" /> Add
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            {/* Featured Vendors */}
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {vegOnly ? 'Pure Veg Shops' : 'Featured Shops'}
                </h2>
                {selectedVendorId && (
                  <button onClick={() => setSelectedVendorId(null)} className="text-xs font-bold text-orange-500 cursor-pointer">
                    Show all shops
                  </button>
                )}
              </div>
              {filteredVendors.length === 0 ? (
                <EmptyState icon={<Search className="h-6 w-6" />} title="No shops match this filter" desc="Toggle Pure Veg or Veg/Non-Veg filter to see more campus shops." />
              ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredVendors.map((v) => {
                  const selected = selectedVendorId === v.id;
                  const fav = profile?.favoriteVendors?.includes(v.id);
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
            <section>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {selectedVendorId ? vendors.find((v) => v.id === selectedVendorId)?.name : 'Popular & Recommended'}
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
                <EmptyState icon={<Search className="h-6 w-6" />} title="No items matched" desc="Try clearing your search or category filter." />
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
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className={`h-3 w-3 rounded-[3px] border flex items-center justify-center shrink-0 ${p.isVeg ? 'border-emerald-600' : 'border-rose-600'}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${p.isVeg ? 'bg-emerald-600' : 'bg-rose-600'}`} />
                                  </span>
                                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">{p.name}</h3>
                                </div>
                                <div className="text-[10px] font-semibold text-orange-600 dark:text-orange-400 truncate mt-0.5">{vendor?.name}</div>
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
                                {effectiveRole === 'faculty' && p.facultyPrice && p.facultyPrice < p.price ? (
                                  <span className="block text-[9px] font-bold text-sky-600 dark:text-sky-400">Faculty Price</span>
                                ) : null}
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

        {/* LIVE ORDERS TAB */}
        {tab === 'orders' && (
          <div className="space-y-4 animate-fade-up">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Live Order Tracking &amp; History</h2>
            {!authUser ? (
              <EmptyState
                icon={<Receipt className="h-6 w-6" />}
                title="Sign in to track your orders"
                desc="View real-time order milestones, delivery OTP codes, and order receipts."
                action={<Button onClick={() => openAuthModal('student')}>Sign in with Google</Button>}
              />
            ) : ordersLoading ? (
              <div className="h-40 rounded-2xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
            ) : orders.length === 0 ? (
              <EmptyState
                icon={<ShoppingCart className="h-6 w-6" />}
                title="No orders placed yet"
                desc="Add your favorite campus meal, snack, or daily essential to place your first order."
                action={<Button onClick={() => setTab('explore')}>Browse Campus</Button>}
              />
            ) : (
              <div className="grid gap-4">
                {orders.map((ord) => {
                  const activeIdx = ORDER_LIFECYCLE.findIndex((s) => s.status === ord.status);
                  const isTerminalFail = ord.status === 'cancelled' || ord.status === 'rejected';
                  const canCancel = ['placed', 'accepted', 'preparing', 'ready_for_pickup', 'rider_assigned'].includes(ord.status);
                  return (
                    <Card key={ord.id} className="p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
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

                      {/* 8-Step Lifecycle Stepper */}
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

                      {!isTerminalFail && ord.status !== 'delivered' && ((ord as any).riderLocation?.lat != null || (ord as any).shopLocation?.lat != null) && (
                        <CampusMap
                          center={
                            (ord as any).riderLocation?.lat != null
                              ? { lat: Number((ord as any).riderLocation.lat), lng: Number((ord as any).riderLocation.lng) }
                              : (ord as any).shopLocation?.lat != null
                              ? { lat: Number((ord as any).shopLocation.lat), lng: Number((ord as any).shopLocation.lng) }
                              : undefined
                          }
                          locations={locations}
                          riderPin={
                            (ord as any).riderLocation?.lat != null
                              ? { lat: Number((ord as any).riderLocation.lat), lng: Number((ord as any).riderLocation.lng), label: ord.riderName || 'Rider Live' }
                              : null
                          }
                          routeCoords={Array.isArray((ord as any).pathCoords) ? (ord as any).pathCoords : []}
                          distanceLabel={(ord as any).distanceMeters ? `${(ord as any).distanceMeters} m` : undefined}
                          routeSource={(ord as any).routeSource}
                          mode="customer"
                          height={220}
                        />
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

        {/* WISHLIST / SAVED TAB */}
        {tab === 'saved' && (
          <div className="space-y-6 animate-fade-up">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">Saved Favorites &amp; Wishlist</h2>
            {!authUser ? (
              <EmptyState icon={<Heart className="h-6 w-6" />} title="Sign in to view saved items" desc="Keep your favorite campus meals and stores one tap away." action={<Button onClick={() => openAuthModal('student')}>Sign In</Button>} />
            ) : wishlistProducts.length === 0 && favoriteVendorList.length === 0 ? (
              <EmptyState icon={<Heart className="h-6 w-6" />} title="Nothing saved yet" desc="Tap the heart icon on any dish or campus shop to bookmark it." action={<Button onClick={() => setTab('explore')}>Explore Menu</Button>} />
            ) : (
              <div className="space-y-5">
                {wishlistProducts.length > 0 && (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {wishlistProducts.map((p) => (
                      <Card key={p.id} className="p-3.5 flex items-center gap-3">
                        <img src={p.imageUrl} alt={p.name} className="h-16 w-16 rounded-xl object-cover shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="font-bold text-sm truncate">{p.name}</div>
                          <div className="text-xs font-extrabold mt-0.5">{formatINR(safeUnitPrice(p, effectiveRole))}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Button size="sm" onClick={() => addToCart(p)}>Add</Button>
                          <button
                            type="button"
                            onClick={() => toggleWishlist(p.id, undefined)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                            aria-label={`Remove ${p.name} from wishlist`}
                            title="Remove from wishlist"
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
                            title="Remove favorite shop"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {/* COMPLAINTS TAB */}
        {tab === 'complaints' && (
          <div className="animate-fade-up">
            <ComplaintsPanel roleLabel="customer" orders={orders} />
          </div>
        )}

        {/* DEDICATED PROFILE TAB */}
        {tab === 'profile' && (
          <div className="max-w-xl mx-auto space-y-4 animate-fade-up">
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">My Profile</h2>
            {!authUser ? (
              <EmptyState
                icon={<UserIcon className="h-6 w-6" />}
                title="Sign in to view your profile"
                desc="Manage your photo, university details, order history, saved favorites, and support."
                action={<Button onClick={() => openAuthModal('student')}>Customer Login</Button>}
              />
            ) : (
              <Card className="p-5 space-y-5">
                <div className="flex items-center gap-4">
                  <label className="relative h-16 w-16 rounded-full overflow-hidden bg-orange-100 dark:bg-slate-800 border-2 border-orange-500/30 flex items-center justify-center shrink-0 cursor-pointer group">
                    {profile?.photoURL ? (
                      <img src={profile.photoURL} alt={profile.displayName} className="h-full w-full object-cover" />
                    ) : (
                      <UserIcon className="h-7 w-7 text-orange-500" />
                    )}
                    <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      <Camera className="h-4 w-4 text-white" />
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        handleProfilePhotoPick(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <div className="flex-1 min-w-0">
                    <div className="text-base font-extrabold text-slate-900 dark:text-white truncate">{profile?.displayName || authUser.email}</div>
                    <div className="text-xs text-slate-500 truncate">{authUser.email}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold capitalize">
                        {profile?.role || 'student'}
                      </span>
                      <span className="rounded-full bg-orange-50 dark:bg-orange-500/10 text-orange-600 px-2 py-0.5 font-semibold">
                        {activeCollege?.shortName}
                      </span>
                      <span className="font-mono text-slate-500">{profile?.collegeIdNumber}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Display Name</label>
                  <div className="flex gap-2">
                    <input
                      value={profileNameDraft}
                      onChange={(e) => setProfileNameDraft(e.target.value)}
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
                    />
                    <Button size="sm" onClick={handleSaveProfileName} disabled={savingProfile}>
                      {savingProfile ? 'Saving...' : 'Save'}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden text-sm">
                  <button type="button" onClick={() => setTab('orders')} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <span className="flex items-center gap-2.5 font-semibold"><Receipt className="h-4 w-4 text-orange-500" /> Order History</span>
                    <span className="text-xs text-slate-400">{orders.length}</span>
                  </button>
                  <button type="button" onClick={() => setTab('saved')} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <span className="flex items-center gap-2.5 font-semibold"><Heart className="h-4 w-4 text-rose-500" /> Saved Favorites</span>
                    <span className="text-xs text-slate-400">{wishlistProducts.length + favoriteVendorList.length}</span>
                  </button>
                  <button type="button" onClick={() => setTab('complaints')} className="px-4 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer">
                    <span className="flex items-center gap-2.5 font-semibold"><MessageSquareWarning className="h-4 w-4 text-sky-500" /> Help &amp; Support</span>
                    <span className="text-xs text-slate-400">Complaints</span>
                  </button>
                </div>

                <Button variant="danger" className="w-full" onClick={handleSignOut}>
                  <LogOut className="h-4 w-4" /> Logout
                </Button>
              </Card>
            )}
          </div>
        )}
      </main>
      </PullToRefresh>
      </ContactOtpGate>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md grid grid-cols-5 h-16">
        {[
          { id: 'explore', label: 'Home', icon: Home, onClick: () => setTab('explore') },
          { id: 'orders', label: 'Orders', icon: Receipt, onClick: () => setTab('orders') },
          { id: 'saved', label: 'Saved', icon: Heart, onClick: () => setTab('saved') },
          { id: 'cart', label: `Cart (${cartCount})`, icon: ShoppingCart, onClick: () => setCartOpen(true) },
          { id: 'profile', label: 'Profile', icon: UserIcon, onClick: () => setTab('profile') },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button key={item.id} onClick={item.onClick} className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold cursor-pointer ${active ? 'text-orange-500' : 'text-slate-500'}`}>
              <Icon className="h-5 w-5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Customization Modal (Variants & Add-Ons) */}
      <Modal
        open={Boolean(customProduct)}
        onClose={() => setCustomProduct(null)}
        title={customProduct?.name || ''}
        subtitle={customProduct?.description}
      >
        {customProduct && (
          <div className="space-y-4">
            <img src={customProduct.imageUrl} alt={customProduct.name} className="w-full h-44 object-cover rounded-2xl" />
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
                    <div className="text-sm font-bold truncate">{item.product.name}</div>
                    <div className="text-[11px] text-slate-500">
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
              <span className="flex items-center gap-2 font-semibold min-w-0">
                <MapPin className={`h-4 w-4 shrink-0 ${selectedAddress?.isLiveGps ? 'text-emerald-600' : 'text-orange-500'}`} />
                <span className="truncate">
                  {selectedAddress
                    ? `${selectedAddress.isLiveGps ? 'Live GPS · ' : ''}${selectedAddress.buildingName}${selectedAddress.roomOrDept ? ' · ' + selectedAddress.roomOrDept : ''}`
                    : 'Use My Live GPS or Pick Drop Point'}
                </span>
              </span>
              <span className="text-orange-600 font-bold shrink-0 ml-2">{selectedAddress?.isLiveGps ? 'Update GPS' : 'Use GPS'}</span>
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

            {/* Payment selector */}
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

            {/* Bill Breakdown */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5 text-xs">
              <div className="flex justify-between"><span>Item Subtotal</span><span className="font-semibold">{formatINR(quote?.subtotal ?? cartSubtotal)}</span></div>
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400"><span>Discount {quote?.couponCode ? `(${quote.couponCode})` : ''}</span><span className="font-semibold">-{formatINR(quote?.discountAmount ?? 0)}</span></div>
              <div className="flex justify-between items-center gap-2">
                <span className="flex flex-wrap items-center gap-1.5">
                  <span>
                    Delivery Fee{quote?.distanceMeters ? ` (${quote.distanceMeters}m${quote.distanceEstimated ? ' est.' : ''})` : ''}
                    {quote?.riderFeeAmount != null && ` · Rider cut ${formatINR(quote.riderFeeAmount)}`}
                  </span>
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
                      title="Delete notification"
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
