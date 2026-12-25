import React, { useCallback, useEffect, useState } from 'react';
import {
  Store,
  Plus,
  RefreshCw,
  Power,
  IndianRupee,
  Clock,
  CheckCircle2,
  Package,
  BarChart3,
  Trash2,
  Send,
  XCircle,
  Mail,
  LogOut,
  Building2,
  Camera,
  ShieldAlert,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { apiRequest } from '../lib/api';
import { formatINR, formatTimeAgo } from '../lib/format';
import { useCampusKart } from '../lib/store';
import { BrandMark, Button, Card, EmptyState, Modal, StatTile, StatusBadge, ThemeToggle } from '../components/ui';
import { MenuImageScanner } from '../components/MenuImageScanner';
import { ContactOtpGate } from '../components/ContactOtpGate';
import type { Order, PayoutRecord, Product, Vendor } from '../lib/types';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
const FSSAI_REGEX = /^\d{14}$/;

export function VendorApp() {
  const { authUser, colleges, activeCollege, selectCollege, openAuthModal, handleSignOut, toast, refreshCatalog } = useCampusKart();
  const [tab, setTab] = useState<'orders' | 'menu' | 'analytics'>('orders');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Logout confirmation modal
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  // Compliance modal for existing shops missing UPI or 14-digit FSSAI
  const [complianceModalOpen, setComplianceModalOpen] = useState(false);
  const [complianceForm, setComplianceForm] = useState({ upiHandle: '', fssaiOrLicenseRef: '' });
  const [complianceError, setComplianceError] = useState('');
  const [savingCompliance, setSavingCompliance] = useState(false);

  // Add Shop modal & registration form
  const [addShopOpen, setAddShopOpen] = useState(false);
  const [regError, setRegError] = useState('');
  const [regForm, setRegForm] = useState({
    collegeId: activeCollege?.id || 'parul-university',
    name: '',
    ownerName: '',
    email: '',
    category: 'restaurant',
    phone: '',
    shopAddress: '',
    zone: '',
    operatingHours: '9:00 AM – 10:30 PM',
    description: '',
    upiHandle: '',
    fssaiOrLicenseRef: '',
  });
  const [registering, setRegistering] = useState(false);

  // Pre-fill owner name, email & selected campus
  useEffect(() => {
    if (authUser) {
      setRegForm((prev) => ({
        ...prev,
        ownerName: prev.ownerName || authUser.displayName || '',
        email: prev.email || authUser.email || '',
        collegeId: activeCollege?.id || prev.collegeId || colleges[0]?.id || 'parul-university',
      }));
    }
  }, [authUser, activeCollege?.id, colleges]);

  // Add Product & Scan Menu modals
  const [prodModal, setProdModal] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [prodForm, setProdForm] = useState({
    name: '',
    category: 'Meals & Biryani',
    description: '',
    price: '129',
    facultyPrice: '115',
    discountPct: '0',
    stockQty: '40',
    prepTimeMins: '12',
    isVeg: true,
    imageUrl: '/images/biryani.jpg',
  });

  // Reject order modal
  const [rejectOrder, setRejectOrder] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('Temporarily out of stock');

  const selectedVendorIdRef = React.useRef(selectedVendorId);
  selectedVendorIdRef.current = selectedVendorId;
  const activeCollegeIdRef = React.useRef(activeCollege?.id || '');
  activeCollegeIdRef.current = activeCollege?.id || '';
  const inFlightRef = React.useRef(false);

  const loadDashboard = useCallback(
    async (vendorIdOverride?: string, silent = false) => {
      if (!authUser || (inFlightRef.current && !vendorIdOverride)) return;
      inFlightRef.current = true;
      if (!silent) {
        setLoading(true);
        setLoadError('');
      }
      try {
        const targetId = vendorIdOverride ?? selectedVendorIdRef.current;
        const params = new URLSearchParams();
        if (targetId) params.set('vendorId', targetId);
        if (activeCollegeIdRef.current) params.set('collegeId', activeCollegeIdRef.current);
        const qs = params.toString() ? `?${params.toString()}` : '';
        const data = await apiRequest<{
          vendor: Vendor | null;
          vendors: Vendor[];
          products: Product[];
          orders: Order[];
          payouts: PayoutRecord[];
          analytics: any;
        }>(`/api/vendor/dashboard${qs}`);
        setVendors(data.vendors || []);
        setVendor(data.vendor);
        if (data.vendor?.id && data.vendor.id !== selectedVendorIdRef.current) {
          selectedVendorIdRef.current = data.vendor.id;
          setSelectedVendorId(data.vendor.id);
        } else if (!data.vendor) {
          selectedVendorIdRef.current = '';
          setSelectedVendorId('');
        }
        setProducts(data.products || []);
        setOrders(data.orders || []);
        setPayouts(data.payouts || []);
        setAnalytics(data.analytics);
      } catch (err: any) {
        if (!silent) {
          const msg = err?.message || 'Could not load vendor dashboard.';
          setLoadError(msg);
          toast('Could not load vendor dashboard', 'error', msg);
        }
      } finally {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [authUser, toast]
  );

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([loadDashboard(), refreshCatalog(activeCollegeIdRef.current || undefined)]);
  }, [loadDashboard, refreshCatalog]);

  useEffect(() => {
    loadDashboard();
    if (!authUser) return;
    const tick = () => {
      if (!document.hidden) loadDashboard(undefined, true);
    };
    const t = setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('ck:refresh', handleRefreshAll);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('ck:refresh', handleRefreshAll);
    };
  }, [authUser, loadDashboard, handleRefreshAll]);

  const handleCollegeChange = async (collegeId: string) => {
    setSelectedVendorId('');
    selectedVendorIdRef.current = '';
    activeCollegeIdRef.current = collegeId;
    await selectCollege(collegeId);
    await loadDashboard();
  };

  const handleRegisterVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError('');
    const upi = regForm.upiHandle.trim();
    const fssai = regForm.fssaiOrLicenseRef.replace(/\s+/g, '');
    if (!UPI_REGEX.test(upi)) {
      setRegError('Enter a valid UPI handle for payouts (example: yourshop@upi or name@okaxis).');
      return;
    }
    if (!FSSAI_REGEX.test(fssai)) {
      setRegError('Enter a valid 14-digit FSSAI licence number (digits only).');
      return;
    }
    setRegistering(true);
    try {
      const selectedCollege = colleges.find((c) => c.id === regForm.collegeId);
      const res = await apiRequest<{ vendor: Vendor; message: string }>('/api/vendor/register', {
        method: 'POST',
        body: JSON.stringify({
          ...regForm,
          upiHandle: upi,
          fssaiOrLicenseRef: fssai,
          email: regForm.email.trim() || authUser?.email || '',
          zone: regForm.zone.trim() || selectedCollege?.deliveryZones?.[0] || 'Central Campus',
        }),
      });
      toast('New shop added!', 'success', res.message || 'Submitted for college admin approval.');
      setAddShopOpen(false);
      setRegForm((prev) => ({
        ...prev,
        name: '',
        phone: '',
        shopAddress: '',
        description: '',
        upiHandle: '',
        fssaiOrLicenseRef: '',
      }));
      await selectCollege(res.vendor.collegeId);
      setSelectedVendorId(res.vendor.id);
      await loadDashboard(res.vendor.id);
      await refreshCatalog(res.vendor.collegeId);
    } catch (err: any) {
      setRegError(err?.message || 'Could not add shop.');
      toast('Could not add shop', 'error', err?.message);
    } finally {
      setRegistering(false);
    }
  };

  const handleSaveCompliance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor) return;
    setComplianceError('');
    const upi = complianceForm.upiHandle.trim();
    const fssai = complianceForm.fssaiOrLicenseRef.replace(/\s+/g, '');
    if (!UPI_REGEX.test(upi)) {
      setComplianceError('Enter a valid UPI handle (example: yourshop@upi).');
      return;
    }
    if (!FSSAI_REGEX.test(fssai)) {
      setComplianceError('Enter an exact 14-digit FSSAI licence number.');
      return;
    }
    setSavingCompliance(true);
    try {
      await apiRequest('/api/vendor/compliance', {
        method: 'PUT',
        body: JSON.stringify({ vendorId: vendor.id, upiHandle: upi, fssaiOrLicenseRef: fssai }),
      });
      toast('UPI & FSSAI saved!', 'success', 'Your shop can now accept new orders.');
      setComplianceModalOpen(false);
      setComplianceForm({ upiHandle: '', fssaiOrLicenseRef: '' });
      await loadDashboard(vendor.id);
    } catch (err: any) {
      setComplianceError(err?.message || 'Could not save compliance details.');
    } finally {
      setSavingCompliance(false);
    }
  };

  const handleOrderAction = async (orderId: string, action: string, reason?: string) => {
    if (action === 'accept' && vendor?.compliance && !vendor.compliance.ready) {
      setComplianceModalOpen(true);
      toast('Complete UPI & FSSAI first', 'error', 'Fill in your payout UPI handle and 14-digit FSSAI licence before accepting orders.');
      return;
    }
    try {
      const res = await apiRequest<any>(`/api/vendor/orders/${orderId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      });
      if (action === 'accept' && res.dispatch) {
        toast(`Order accepted! Notified ${res.dispatch.notifiedCount} online rider(s).`, 'success');
      } else {
        toast(`Order updated: ${action.replace(/_/g, ' ')}`, 'success');
      }
      setRejectOrder(null);
      await loadDashboard();
    } catch (err: any) {
      if (err?.code === 'COMPLIANCE_REQUIRED') {
        setComplianceModalOpen(true);
      }
      toast('Action failed', 'error', err?.message);
    }
  };

  const handleToggleOpen = async () => {
    if (!vendor) return;
    try {
      const res = await apiRequest<{ vendor: Vendor }>('/api/vendor/store', {
        method: 'PUT',
        body: JSON.stringify({ vendorId: vendor.id, isOpen: !vendor.isOpen }),
      });
      setVendor(res.vendor);
      toast(res.vendor.isOpen ? 'Store is now OPEN' : 'Store paused (Closed)', 'info');
      await refreshCatalog(vendor.collegeId);
    } catch (err: any) {
      toast('Could not toggle store', 'error', err?.message);
    }
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor) return;
    try {
      await apiRequest('/api/vendor/products', {
        method: 'POST',
        body: JSON.stringify({
          vendorId: vendor.id,
          ...prodForm,
          price: Number(prodForm.price),
          facultyPrice: Number(prodForm.facultyPrice),
          discountPct: Number(prodForm.discountPct),
          stockQty: Number(prodForm.stockQty),
          prepTimeMins: Number(prodForm.prepTimeMins),
        }),
      });
      setProdModal(false);
      setProdForm({ ...prodForm, name: '', description: '' });
      toast('Product published to catalog!', 'success');
      await loadDashboard();
      await refreshCatalog(vendor.collegeId);
    } catch (err: any) {
      toast('Could not save product', 'error', err?.message);
    }
  };

  const toggleProductStock = async (p: Product) => {
    try {
      await apiRequest(`/api/vendor/products/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({ inStock: !p.inStock }),
      });
      await loadDashboard();
      await refreshCatalog(p.collegeId);
    } catch (err: any) {
      toast('Update failed', 'error', err?.message);
    }
  };

  const deleteProduct = async (p: Product) => {
    if (!window.confirm(`Delete "${p.name}" from menu?`)) return;
    try {
      await apiRequest(`/api/vendor/products/${p.id}`, { method: 'DELETE' });
      toast('Product deleted', 'info');
      await loadDashboard();
      await refreshCatalog(p.collegeId);
    } catch (err: any) {
      toast('Delete failed', 'error', err?.message);
    }
  };

  const handleDeleteShop = async (shop: Vendor) => {
    if (!window.confirm(`Permanently delete shop "${shop.name}" and ALL its menu items?`)) return;
    try {
      await apiRequest(`/api/vendors/${encodeURIComponent(shop.id)}`, { method: 'DELETE' });
      toast(`Deleted shop "${shop.name}"`, 'info');
      const remaining = vendors.filter((v) => v.id !== shop.id);
      setVendors(remaining);
      const nextId = remaining[0]?.id || '';
      setSelectedVendorId(nextId);
      await loadDashboard(nextId || undefined);
      await refreshCatalog(shop.collegeId);
    } catch (err: any) {
      toast('Could not delete shop', 'error', err?.message);
    }
  };

  const renderShopFormFields = () => {
    const selectedCollege = colleges.find((c) => c.id === regForm.collegeId) || activeCollege;
    return (
      <form onSubmit={handleRegisterVendor} className="space-y-3.5">
        <div className="rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/30 p-3 text-[11px] text-indigo-900 dark:text-indigo-200 flex items-center gap-2">
          <Mail className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
          <span>Using your own email ID — <strong>no College ID or .ac.in email required</strong> for shops &amp; restaurants.</span>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Campus to Deliver To *</label>
            <select
              value={regForm.collegeId}
              onChange={(e) => {
                const col = colleges.find((c) => c.id === e.target.value);
                setRegForm({ ...regForm, collegeId: e.target.value, zone: col?.deliveryZones?.[0] || '' });
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            >
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.city})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Shop Category *</label>
            <select
              value={regForm.category}
              onChange={(e) => setRegForm({ ...regForm, category: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            >
              <option value="restaurant">Restaurant / Kitchen</option>
              <option value="food_stall">Food Stall / Fast Food</option>
              <option value="bakery_cafe">Bakery &amp; Cafe</option>
              <option value="grocery">Grocery &amp; Essentials</option>
              <option value="stationery">Stationery &amp; Supplies</option>
              <option value="beverages">Beverages &amp; Juice</option>
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <input required placeholder="Shop / Restaurant Name *" value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
          <input required placeholder="Owner Full Name *" value={regForm.ownerName} onChange={(e) => setRegForm({ ...regForm, ownerName: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
          <input required type="email" placeholder="Your Business / Personal Email *" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
          <input required placeholder="Mobile Number *" value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
          <input required placeholder="Shop Address / Stall # *" value={regForm.shopAddress} onChange={(e) => setRegForm({ ...regForm, shopAddress: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
          <select value={regForm.zone || selectedCollege?.deliveryZones?.[0] || ''} onChange={(e) => setRegForm({ ...regForm, zone: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm">
            {(selectedCollege?.deliveryZones || ['Main Gate', 'Central Campus']).map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </select>
          <input placeholder="Operating Hours (e.g. 9 AM – 10 PM)" value={regForm.operatingHours} onChange={(e) => setRegForm({ ...regForm, operatingHours: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
          <div>
            <input
              required
              placeholder="UPI Handle for Payouts * (e.g. shop@upi)"
              value={regForm.upiHandle}
              onChange={(e) => { setRegForm({ ...regForm, upiHandle: e.target.value }); setRegError(''); }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        <div>
          <input
            required
            inputMode="numeric"
            maxLength={14}
            pattern="\d{14}"
            placeholder="14-digit FSSAI Licence Number * (digits only)"
            value={regForm.fssaiOrLicenseRef}
            onChange={(e) => {
              setRegForm({ ...regForm, fssaiOrLicenseRef: e.target.value.replace(/\D/g, '').slice(0, 14) });
              setRegError('');
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono"
          />
          <div className="text-[10px] text-slate-500 mt-1">Mandatory: valid UPI ID for payouts &amp; 14-digit FSSAI licence number.</div>
        </div>
        <textarea placeholder="Short description of your dishes, groceries or supplies..." value={regForm.description} onChange={(e) => setRegForm({ ...regForm, description: e.target.value })} rows={2} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />

        {regError && (
          <div role="alert" className="rounded-xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
            {regError}
          </div>
        )}

        <Button type="submit" variant="indigo" size="lg" className="w-full" disabled={registering}>
          <Plus className="h-4 w-4" /> {registering ? 'Adding Shop...' : 'Add Shop & Submit for Approval'}
        </Button>
      </form>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16 overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-indigo-200/60 dark:border-indigo-900/50 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" subtitle="Vendor Studio" />
            {colleges.length > 0 && (
              <select
                aria-label="Select university"
                value={activeCollege?.id || ''}
                onChange={(e) => handleCollegeChange(e.target.value)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold max-w-[140px] sm:max-w-[200px]"
              >
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>{c.shortName}</option>
                ))}
              </select>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            {authUser && (
              <>
                <Button size="sm" variant="indigo" onClick={() => setAddShopOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Add Shop</span>
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleRefreshAll}
                  disabled={loading}
                  aria-label="Refresh"
                  title="Refresh vendor data"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{loading ? 'Syncing' : 'Refresh'}</span>
                </Button>
                <button
                  onClick={() => setLogoutConfirmOpen(true)}
                  className="h-9 px-2.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 text-xs font-bold cursor-pointer"
                  title="Logout"
                  aria-label="Logout"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden md:inline">Logout</span>
                </button>
              </>
            )}
            {!authUser && (
              <Button size="sm" variant="indigo" onClick={() => openAuthModal('vendor')}>
                <Mail className="h-3.5 w-3.5" /> Email Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      <ContactOtpGate
        appName="Vendor Studio"
        role="vendor"
        subtitle="Sign in with your own email ID and verify both Email & Phone OTP to manage your shops, scan menus, and process orders."
        signedOutFallback={
          <main className="max-w-7xl mx-auto px-3 sm:px-6 py-8 sm:py-12">
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 relative rounded-3xl overflow-hidden shadow-2xl min-h-[380px] flex flex-col justify-between p-6 sm:p-10 text-white">
                <img src="/images/hero-cafe.jpg" alt="CampusKart Restaurant Partner" className="absolute inset-0 w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-indigo-950/85 to-indigo-950/45" />
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur px-3.5 py-1.5 text-xs font-bold">
                    <Store className="h-3.5 w-3.5 text-indigo-300" /> Partner Portal · {activeCollege?.name || 'Parul University'}
                  </span>
                </div>
                <div className="relative z-10 space-y-4 max-w-xl">
                  <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]">
                    Grow your restaurant or shop on campus.
                  </h1>
                  <p className="text-sm sm:text-base text-indigo-100/90 leading-relaxed">
                    Receive live student &amp; faculty orders, scan printed menu photos into orderable items in seconds, and get fast payouts straight to your UPI handle.
                  </p>
                  <div className="grid sm:grid-cols-3 gap-3 pt-2">
                    <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
                      <Camera className="h-5 w-5 text-amber-300 mb-1.5" />
                      <div className="text-xs font-extrabold">Menu by Image</div>
                      <div className="text-[11px] text-indigo-100/80 mt-0.5">Snap menu photo, auto-extract prices &amp; Veg labels</div>
                    </div>
                    <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
                      <IndianRupee className="h-5 w-5 text-emerald-300 mb-1.5" />
                      <div className="text-xs font-extrabold">₹20 Daily Bonus</div>
                      <div className="text-[11px] text-indigo-100/80 mt-0.5">Extra reward every 10th delivered order per day</div>
                    </div>
                    <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5">
                      <Clock className="h-5 w-5 text-sky-300 mb-1.5" />
                      <div className="text-xs font-extrabold">Smart Dispatch</div>
                      <div className="text-[11px] text-indigo-100/80 mt-0.5">Nearest zone rider alerted automatically</div>
                    </div>
                  </div>
                </div>
              </div>

              <Card className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between shadow-xl border-slate-200 dark:border-slate-800">
                <div className="space-y-5">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      Shop &amp; Restaurant Owners
                    </div>
                    <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                      Sign in to Vendor Studio
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                      Use <strong>any personal or business email</strong> (Gmail, Outlook, etc.) — no College ID required.
                    </p>
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-4 text-xs text-slate-700 dark:text-slate-200">
                    <div className="font-bold text-slate-900 dark:text-white">What you need to list your shop:</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> Own Email ID &amp; +91 Mobile OTP</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> Valid UPI Handle for payouts (e.g. shop@upi)</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> 14-digit FSSAI Licence Number</div>
                  </div>

                  <div className="space-y-2.5">
                    <Button size="lg" variant="indigo" className="w-full" onClick={() => openAuthModal('vendor')}>
                      <Mail className="h-4 w-4" /> Sign In / Create Account
                    </Button>
                    <p className="text-[11px] text-center text-slate-400">
                      Supports Restaurant, Kitchen, Food Stall, Bakery &amp; Cafe, Grocery, Stationery &amp; Beverages.
                    </p>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <div className="text-lg font-extrabold text-slate-900 dark:text-white">{colleges.length}</div>
                    <div className="text-[10px] font-semibold text-slate-500">Campuses</div>
                  </div>
                  <div>
                    <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">5–10%</div>
                    <div className="text-[10px] font-semibold text-slate-500">Platform Fee</div>
                  </div>
                  <div>
                    <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">₹5</div>
                    <div className="text-[10px] font-semibold text-slate-500">College Cut</div>
                  </div>
                </div>
              </Card>
            </div>
          </main>
        }
      >
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {loadError && (
          <div className="rounded-2xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
            <span>{loadError}</span>
            <Button size="sm" variant="danger" onClick={handleRefreshAll}>
              <RefreshCw className="h-3 w-3" /> Retry
            </Button>
          </div>
        )}
        {!authUser ? (
          <Card className="p-6 sm:p-10 bg-gradient-to-br from-indigo-900 to-violet-950 text-white border-0">
            <div className="max-w-xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                <Store className="h-4 w-4" /> Independent Restaurant &amp; Shop Owners
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold leading-tight">
                Add your shop and start selling across campuses.
              </h1>
              <p className="text-xs sm:text-sm text-indigo-100/90 leading-relaxed">
                Not a college student or faculty member? Sign in using <strong>any email ID &amp; password</strong> or Google—no College ID or <span className="font-mono">.ac.in</span> email required. Register one or multiple shops, scan menu photos, and accept live campus orders.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <Button size="lg" variant="secondary" onClick={() => openAuthModal('vendor')}>
                  <Mail className="h-4 w-4" /> Sign In / Create Account with Email
                </Button>
              </div>
            </div>
          </Card>
        ) : !vendor ? (
          <Card className="p-5 sm:p-6 max-w-2xl mx-auto space-y-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Store className="h-5 w-5 text-indigo-600" /> Add Your First Shop or Restaurant
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Signed in as <strong>{authUser.email}</strong>. Register your shop below—once the college admin approves it, students &amp; faculty can order from you immediately.
              </p>
            </div>
            {renderShopFormFields()}
          </Card>
        ) : (
          <>
            {/* Multi-Shop Switcher Bar */}
            {vendors.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" /> My Shops ({vendors.length}):
                </span>
                {vendors.map((v) => {
                  const active = vendor.id === v.id;
                  return (
                    <button
                      key={v.id}
                      onClick={() => {
                        setSelectedVendorId(v.id);
                        loadDashboard(v.id);
                      }}
                      className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {v.name}
                    </button>
                  );
                })}
                <button
                  onClick={() => setAddShopOpen(true)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-xl border border-dashed border-indigo-400 px-3 py-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add New Shop
                </button>
              </div>
            )}

            {/* Compliance Banner for existing shops missing UPI or 14-digit FSSAI */}
            {vendor.compliance && !vendor.compliance.ready && (
              <div className="rounded-2xl border border-amber-300 dark:border-amber-600/50 bg-amber-50 dark:bg-amber-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-extrabold">Action Required Before Accepting New Orders</div>
                    <div className="mt-0.5">
                      Missing: {!vendor.compliance.hasUpi ? 'Valid UPI Handle' : ''}{!vendor.compliance.hasUpi && !vendor.compliance.hasFssai ? ' & ' : ''}{!vendor.compliance.hasFssai ? '14-digit FSSAI Licence Number' : ''}.
                    </div>
                  </div>
                </div>
                <Button size="sm" variant="primary" onClick={() => setComplianceModalOpen(true)}>
                  Complete UPI &amp; FSSAI
                </Button>
              </div>
            )}

            {/* Store Header Banner */}
            <Card className="p-4 sm:p-6 bg-gradient-to-r from-indigo-700 to-violet-800 text-white border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={vendor.verificationStatus} className="!bg-white/20 !text-white !border-white/30" />
                  <span className="text-xs opacity-85">{vendor.category} · {vendor.zone}</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold mt-1 truncate">{vendor.name}</h1>
                <div className="text-[11px] sm:text-xs opacity-85 mt-0.5">{vendor.shopAddress} · {vendor.operatingHours} · Commission {vendor.commissionRatePct}%</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={vendor.isOpen ? 'secondary' : 'danger'} onClick={handleToggleOpen}>
                  <Power className="h-4 w-4" /> {vendor.isOpen ? 'Store Open' : 'Store Closed'}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setProdModal(true)}>
                  <Plus className="h-4 w-4" /> Add Product
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setScannerOpen(true)}>
                  <Camera className="h-4 w-4" /> Add Menu by Image
                </Button>
                <Button size="sm" variant="outline" className="!bg-white/10 !border-white/30 !text-white hover:!bg-white/20" onClick={() => setAddShopOpen(true)}>
                  <Store className="h-4 w-4" /> Add Shop
                </Button>
                <Button size="sm" variant="danger" onClick={() => handleDeleteShop(vendor)}>
                  <Trash2 className="h-4 w-4" /> Delete Shop
                </Button>
              </div>
            </Card>

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatTile label="New Incoming" value={analytics?.incomingCount ?? 0} sub={`${analytics?.activeCount ?? 0} active`} icon={<Clock className="h-5 w-5" />} tone="amber" />
              <StatTile label="Today's Sales" value={formatINR(analytics?.todaySales)} sub={`${analytics?.todayOrders ?? 0} orders`} icon={<IndianRupee className="h-5 w-5" />} tone="indigo" />
              <StatTile label="Net Revenue" value={formatINR(analytics?.netRevenue)} sub={`Commission ${formatINR(analytics?.totalCommission)}`} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
              <StatTile label="Menu Items" value={products.length} sub={`${products.filter((p) => p.inStock).length} in stock`} icon={<Package className="h-5 w-5" />} tone="sky" />
            </div>

            {/* Tabs */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {[
                { id: 'orders' as const, label: `Orders (${orders.length})` },
                { id: 'menu' as const, label: `Menu (${products.length})` },
                { id: 'analytics' as const, label: 'Analytics' },
              ].map((t) => (
                <button key={t.id} onClick={() => setTab(t.id)} className={`shrink-0 rounded-2xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer ${tab === t.id ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}`}>
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'orders' && (
              <div className="space-y-3">
                {orders.length === 0 ? (
                  <EmptyState icon={<Store className="h-6 w-6" />} title="Waiting for incoming orders" desc="When students or faculty place an order at this shop, it appears here live." />
                ) : (
                  orders.map((ord) => (
                    <Card key={ord.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-extrabold">{ord.orderNumber}</span>
                          <StatusBadge status={ord.status} />
                          <span className="text-xs text-slate-400">{formatTimeAgo(ord.createdAt)}</span>
                        </div>
                        <div className="text-sm font-semibold">{ord.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</div>
                        <div className="text-xs text-slate-500">
                          {ord.customerName} ({ord.customerRole}) · Net {formatINR(ord.vendorNetAmount)}
                          {ord.pickupOtpForVendor && !['delivered', 'cancelled', 'rejected'].includes(ord.status) && (
                            <span className="ml-2 rounded-lg bg-indigo-500/12 px-2 py-0.5 font-mono font-extrabold text-indigo-700 dark:text-indigo-300">
                              Pickup OTP: {ord.pickupOtpForVendor}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {ord.status === 'placed' && (
                          <>
                            <Button size="sm" variant="danger" onClick={() => setRejectOrder(ord)}><XCircle className="h-3.5 w-3.5" /> Reject</Button>
                            <Button size="sm" variant="indigo" onClick={() => handleOrderAction(ord.id, 'accept')}>Accept &amp; Dispatch</Button>
                          </>
                        )}
                        {ord.status === 'accepted' && (
                          <Button size="sm" variant="indigo" onClick={() => handleOrderAction(ord.id, 'preparing')}>Start Preparing</Button>
                        )}
                        {['accepted', 'preparing'].includes(ord.status) && (
                          <Button size="sm" variant="emerald" onClick={() => handleOrderAction(ord.id, 'ready_for_pickup')}>Mark Ready</Button>
                        )}
                        {['accepted', 'preparing', 'ready_for_pickup'].includes(ord.status) && !ord.riderId && (
                          <Button size="sm" variant="outline" onClick={() => handleOrderAction(ord.id, 'request_rider')}><Send className="h-3.5 w-3.5" /> Request Rider</Button>
                        )}
                      </div>
                    </Card>
                  ))
                )}
              </div>
            )}

            {tab === 'menu' && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {products.length === 0 ? (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <EmptyState
                      icon={<Package className="h-6 w-6" />}
                      title="No menu items yet"
                      desc="Upload a photo of your menu to auto-build orderable items, or add products manually."
                      action={
                        <div className="flex flex-wrap gap-2 justify-center">
                          <Button variant="indigo" onClick={() => setScannerOpen(true)}><Camera className="h-4 w-4" /> Add Menu by Image</Button>
                          <Button variant="outline" onClick={() => setProdModal(true)}><Plus className="h-4 w-4" /> Add Manually</Button>
                        </div>
                      }
                    />
                  </div>
                ) : (
                  products.map((p) => (
                    <Card key={p.id} className="overflow-hidden">
                      <img src={p.imageUrl} alt={p.name} className="w-full h-32 object-cover" />
                      <div className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-sm">{p.name}</div>
                            <div className="text-[11px] text-slate-500">{p.category} · {p.prepTimeMins}m prep</div>
                          </div>
                          <span className="font-extrabold text-sm">{formatINR(p.price)}</span>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                          <button
                            onClick={() => toggleProductStock(p)}
                            className={`rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer ${p.inStock ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/12 text-rose-700'}`}
                          >
                            {p.inStock ? 'In Stock' : 'Out of Stock'}
                          </button>
                          <button onClick={() => deleteProduct(p)} className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer" aria-label="Delete product">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            )}

            {tab === 'analytics' && (
              <div className="grid lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-7 p-5">
                  <div className="flex items-center gap-2 font-extrabold mb-4"><BarChart3 className="h-4 w-4 text-indigo-500" /> Peak Ordering Hours</div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics?.peakHours || []}>
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="orders" fill="#4f46e5" radius={[8, 8, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Card>
                <Card className="lg:col-span-5 p-5 space-y-3">
                  <h3 className="font-extrabold">Best-Selling Products</h3>
                  {(analytics?.bestSellers || []).length === 0 ? (
                    <p className="text-xs text-slate-500">Order data will populate best-sellers automatically.</p>
                  ) : (
                    analytics.bestSellers.map((b: any) => (
                      <div key={b.name} className="flex items-center justify-between text-xs border-b border-slate-100 dark:border-slate-800 pb-2">
                        <span className="font-semibold">{b.name}</span>
                        <span className="font-bold">{b.qty} sold · {formatINR(b.revenue)}</span>
                      </div>
                    ))
                  )}
                  <div className="pt-2 text-xs text-slate-500">
                    Gross: <strong>{formatINR(analytics?.grossSales)}</strong> · Commission: <strong>{formatINR(analytics?.totalCommission)}</strong> · Net: <strong className="text-emerald-600">{formatINR(analytics?.netRevenue)}</strong>
                  </div>
                </Card>
              </div>
            )}
          </>
        )}
      </main>
      </ContactOtpGate>

      {/* Add New Shop Modal */}
      <Modal
        open={addShopOpen}
        onClose={() => setAddShopOpen(false)}
        title="Add New Shop / Restaurant"
        subtitle="Register another shop under your own email account — pending college admin approval"
        maxWidth="max-w-xl"
      >
        {renderShopFormFields()}
      </Modal>

      {/* Add Product Modal */}
      <Modal open={prodModal} onClose={() => setProdModal(false)} title="Publish New Menu Item / Product">
        <form onSubmit={handleAddProduct} className="space-y-3">
          <input required placeholder="Item Name *" value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <textarea placeholder="Description" value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} rows={2} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Category" value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <select value={prodForm.imageUrl} onChange={(e) => setProdForm({ ...prodForm, imageUrl: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
              <option value="/images/biryani.jpg">Biryani / Meal Photo</option>
              <option value="/images/snacks.jpg">Snacks &amp; Momos Photo</option>
              <option value="/images/beverages.jpg">Beverages Photo</option>
              <option value="/images/grocery.jpg">Grocery Essentials Photo</option>
              <option value="/images/stationery.jpg">Stationery Kit Photo</option>
            </select>
            <input required type="number" placeholder="Price (₹)" value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <input type="number" placeholder="Faculty Price (₹)" value={prodForm.facultyPrice} onChange={(e) => setProdForm({ ...prodForm, facultyPrice: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <input type="number" placeholder="Discount %" value={prodForm.discountPct} onChange={(e) => setProdForm({ ...prodForm, discountPct: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <input type="number" placeholder="Prep mins" value={prodForm.prepTimeMins} onChange={(e) => setProdForm({ ...prodForm, prepTimeMins: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={prodForm.isVeg} onChange={(e) => setProdForm({ ...prodForm, isVeg: e.target.checked })} /> Pure Vegetarian Item
          </label>
          <Button type="submit" variant="indigo" className="w-full">Publish Item</Button>
        </form>
      </Modal>

      {/* Reject Order Modal */}
      <Modal open={Boolean(rejectOrder)} onClose={() => setRejectOrder(null)} title={`Reject ${rejectOrder?.orderNumber}`}>
        <div className="space-y-3">
          <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason for rejecting order" className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <Button variant="danger" className="w-full" onClick={() => rejectOrder && handleOrderAction(rejectOrder.id, 'reject', rejectReason)}>
            Confirm Reject &amp; Trigger Refund
          </Button>
        </div>
      </Modal>

      {/* Add Menu by Image Modal */}
      {vendor && (
        <MenuImageScanner
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          vendor={vendor}
          onPublished={async () => {
            await loadDashboard(vendor.id);
            await refreshCatalog(vendor.collegeId);
            setTab('menu');
          }}
        />
      )}

      {/* Compliance Update Modal (Existing Shops) */}
      <Modal
        open={complianceModalOpen}
        onClose={() => setComplianceModalOpen(false)}
        title="Complete Payout & FSSAI Details"
        subtitle={vendor ? `Required before ${vendor.name} can accept new orders.` : ''}
      >
        <form onSubmit={handleSaveCompliance} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">UPI Handle for Payouts *</label>
            <input
              required
              placeholder="e.g. yourshop@upi or name@okaxis"
              value={complianceForm.upiHandle}
              onChange={(e) => { setComplianceForm({ ...complianceForm, upiHandle: e.target.value }); setComplianceError(''); }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">14-digit FSSAI Licence Number *</label>
            <input
              required
              inputMode="numeric"
              maxLength={14}
              pattern="\d{14}"
              placeholder="Enter 14 digits"
              value={complianceForm.fssaiOrLicenseRef}
              onChange={(e) => {
                setComplianceForm({ ...complianceForm, fssaiOrLicenseRef: e.target.value.replace(/\D/g, '').slice(0, 14) });
                setComplianceError('');
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono"
            />
          </div>
          {complianceError && (
            <div role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">{complianceError}</div>
          )}
          <div className="flex gap-2 justify-end pt-1">
            <Button type="button" variant="outline" onClick={() => setComplianceModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="indigo" disabled={savingCompliance}>
              {savingCompliance ? 'Saving...' : 'Save & Unlock Orders'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Logout Confirmation Popup */}
      <Modal
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        title="Logout of Vendor Studio?"
        subtitle="Are you sure you want to sign out? You can sign back in anytime with your email."
      >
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
    </div>
  );
}
