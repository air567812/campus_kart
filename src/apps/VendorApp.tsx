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
  AlertTriangle,
  MapPin,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { apiRequest } from '../lib/api';
import { formatINR, formatTimeAgo } from '../lib/format';
import { useCampusKart } from '../lib/store';
import { BrandMark, Button, Card, ConfirmDialog, EmptyState, Modal, StatTile, StatusBadge, ThemeToggle } from '../components/ui';
import { MenuImageScanner } from '../components/MenuImageScanner';
import { ContactOtpGate } from '../components/ContactOtpGate';
import { PullToRefresh } from '../components/PullToRefresh';
import type { Order, PayoutRecord, Product, Vendor } from '../lib/types';

export function VendorApp() {
  const { authUser, profile, colleges, activeCollege, openAuthModal, handleSignOut, toast, refreshCatalog } = useCampusKart();
  const [tab, setTab] = useState<'orders' | 'menu' | 'analytics'>('orders');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  // Logout confirmation & legacy shop compliance completion modal
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [completeProfileOpen, setCompleteProfileOpen] = useState(false);
  const [complianceDraft, setComplianceDraft] = useState({ upiHandle: '', fssaiOrLicenseRef: '' });
  const [savingCompliance, setSavingCompliance] = useState(false);
  const [togglingOpen, setTogglingOpen] = useState(false);

  // Add Shop modal & registration form
  const [addShopOpen, setAddShopOpen] = useState(false);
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

  // Pre-fill owner name & own email ID once signed in
  useEffect(() => {
    if (authUser) {
      setRegForm((prev) => ({
        ...prev,
        ownerName: prev.ownerName || authUser.displayName || '',
        email: prev.email || authUser.email || '',
        collegeId: prev.collegeId || activeCollege?.id || colleges[0]?.id || 'parul-university',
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
  const inFlightRef = React.useRef(false);

  const loadDashboard = useCallback(
    async (vendorIdOverride?: string, silent = false) => {
      if (!authUser || (inFlightRef.current && !vendorIdOverride)) return;
      inFlightRef.current = true;
      if (!silent) setLoading(true);
      try {
        const targetId = vendorIdOverride ?? selectedVendorIdRef.current;
        const qs = targetId ? `?vendorId=${encodeURIComponent(targetId)}` : '';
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
        }
        setProducts(data.products || []);
        setOrders(data.orders || []);
        setPayouts(data.payouts || []);
        setAnalytics(data.analytics);
      } catch (err: any) {
        if (!silent) toast('Could not load vendor dashboard', 'error', err?.message);
      } finally {
        inFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [authUser, toast]
  );

  useEffect(() => {
    loadDashboard();
    if (!authUser) return;
    const tick = () => {
      if (!document.hidden) loadDashboard(undefined, true);
    };
    const t = setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [authUser, loadDashboard]);

  const handleRegisterVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    const upiClean = regForm.upiHandle.trim();
    if (!/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upiClean)) {
      toast('Valid UPI Payout Handle required', 'error', 'Example: yourshop@upi or name@okaxis');
      return;
    }
    const fssaiClean = regForm.fssaiOrLicenseRef.replace(/\s+/g, '');
    if (!/^\d{14}$/.test(fssaiClean)) {
      toast('14-digit FSSAI Licence required', 'error', 'Enter exactly 14 numeric digits.');
      return;
    }
    setRegistering(true);
    try {
      const selectedCollege = colleges.find((c) => c.id === regForm.collegeId);
      const res = await apiRequest<{ vendor: Vendor; message: string }>('/api/vendor/register', {
        method: 'POST',
        body: JSON.stringify({
          ...regForm,
          upiHandle: upiClean,
          fssaiOrLicenseRef: fssaiClean,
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
      setSelectedVendorId(res.vendor.id);
      await loadDashboard(res.vendor.id);
      await refreshCatalog(res.vendor.collegeId);
    } catch (err: any) {
      toast('Could not add shop', 'error', err?.message);
    } finally {
      setRegistering(false);
    }
  };

  const saveComplianceProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendor) return;
    const upiClean = complianceDraft.upiHandle.trim();
    const fssaiClean = complianceDraft.fssaiOrLicenseRef.replace(/\s+/g, '');
    if (!/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upiClean)) {
      toast('Enter a valid UPI Payout Handle', 'error', 'Example: yourshop@upi');
      return;
    }
    if (!/^\d{14}$/.test(fssaiClean)) {
      toast('FSSAI must be exactly 14 digits', 'error');
      return;
    }
    setSavingCompliance(true);
    try {
      const res = await apiRequest<{ vendor: Vendor }>('/api/vendor/store', {
        method: 'PUT',
        body: JSON.stringify({
          vendorId: vendor.id,
          upiHandle: upiClean,
          fssaiOrLicenseRef: fssaiClean,
        }),
      });
      setVendor(res.vendor);
      setCompleteProfileOpen(false);
      toast('Shop compliance profile saved!', 'success', 'You can now accept incoming orders.');
      await loadDashboard(vendor.id);
    } catch (err: any) {
      toast('Could not save profile', 'error', err?.message);
    } finally {
      setSavingCompliance(false);
    }
  };

  const handleOrderAction = async (orderId: string, action: string, reason?: string) => {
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
      if (err?.code === 'COMPLETE_VENDOR_PROFILE') {
        setCompleteProfileOpen(true);
      }
      toast('Action failed', 'error', err?.message);
    }
  };

  const handleToggleOpen = async () => {
    if (!vendor || togglingOpen) return;
    setTogglingOpen(true);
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
    } finally {
      setTogglingOpen(false);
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
          <input required placeholder="UPI Payout Handle * (e.g. shop@upi)" value={regForm.upiHandle} onChange={(e) => setRegForm({ ...regForm, upiHandle: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />
        </div>

        <input
          required
          inputMode="numeric"
          maxLength={14}
          pattern="\d{14}"
          placeholder="14-Digit FSSAI Licence Number *"
          value={regForm.fssaiOrLicenseRef}
          onChange={(e) => setRegForm({ ...regForm, fssaiOrLicenseRef: e.target.value.replace(/\D/g, '').slice(0, 14) })}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono"
        />
        <div className="text-[11px] text-slate-500">
          Both a valid UPI Payout Handle and exactly 14-digit FSSAI Licence Number are mandatory to accept orders.
        </div>
        <textarea placeholder="Short description of your dishes, groceries or supplies..." value={regForm.description} onChange={(e) => setRegForm({ ...regForm, description: e.target.value })} rows={2} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm" />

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
          <BrandMark size="sm" subtitle="Vendor Studio" />
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            {authUser && (
              <>
                <Button size="sm" variant="indigo" onClick={() => setAddShopOpen(true)}>
                  <Plus className="h-3.5 w-3.5" /> <span>Add Shop</span>
                </Button>
                <Button size="sm" variant="outline" onClick={() => loadDashboard()} disabled={loading} aria-label="Refresh">
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </Button>
                <button
                  type="button"
                  onClick={() => setLogoutConfirmOpen(true)}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  title="Logout"
                  aria-label="Logout"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            )}
            {!authUser && (
              <Button size="sm" variant="indigo" onClick={() => openAuthModal('vendor')}>
                <Mail className="h-3.5 w-3.5" /> Vendor Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      <ContactOtpGate
        appName="Vendor Studio"
        role="vendor"
        subtitle="Sign in with your own email ID and verify both Email & Phone OTP to manage your shops, scan menus, and process orders."
      >
      <PullToRefresh onRefresh={() => loadDashboard()} refreshing={loading}>
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {vendor && vendor.profileComplete === false && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Shop profile incomplete — accepting orders is paused</div>
                <div>Add a valid <strong>UPI Payout Handle</strong> and <strong>14-digit FSSAI Licence Number</strong> to accept new orders.</div>
              </div>
            </div>
            <Button size="sm" variant="primary" onClick={() => setCompleteProfileOpen(true)}>
              Complete Profile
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
        ) : authUser && profile?.role && !['vendor', 'super_admin', 'college_admin'].includes(profile.role) ? (
          <EmptyState
            icon={<Store className="h-7 w-7 text-rose-500" />}
            title="Separate Vendor Email Required"
            desc={`This email (${authUser.email}) is already registered as a ${profile.role.replace('_', ' ')} account. Customer/Rider IDs cannot be used in Vendor Studio.`}
            action={<Button variant="danger" onClick={handleSignOut}>Sign Out &amp; Use Vendor Email</Button>}
          />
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

            {/* Store Header Banner */}
            <Card className="p-4 sm:p-6 bg-gradient-to-r from-indigo-700 to-violet-800 text-white border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={vendor.verificationStatus} className="!bg-white/20 !text-white !border-white/30" />
                  <span className="text-xs opacity-85">{vendor.category} · {vendor.zone}</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold mt-1 truncate">{vendor.name}</h1>
                <div className="text-[11px] sm:text-xs opacity-85 mt-0.5 flex flex-wrap items-center gap-2">
                  <span>{vendor.shopAddress} · {vendor.operatingHours} · Commission {vendor.commissionRatePct}%</span>
                  {vendor.lat != null && vendor.lng != null ? (
                    <span className="rounded-full bg-emerald-500/25 border border-emerald-300/40 px-2 py-0.5 text-[10px] font-bold">
                      GPS Set ✓
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-500/30 border border-amber-300/40 px-2 py-0.5 text-[10px] font-bold">
                      Set Shop GPS for Nearest Rider
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={vendor.lat != null ? 'outline' : 'emerald'}
                  className={vendor.lat != null ? '!bg-white/10 !border-white/30 !text-white hover:!bg-white/20' : ''}
                  onClick={() => {
                    if (!navigator.geolocation) {
                      toast('GPS unavailable on this device', 'error');
                      return;
                    }
                    navigator.geolocation.getCurrentPosition(
                      async (pos) => {
                        try {
                          const res = await apiRequest<{ vendor: Vendor }>('/api/vendor/location', {
                            method: 'PUT',
                            body: JSON.stringify({
                              vendorId: vendor.id,
                              lat: pos.coords.latitude,
                              lng: pos.coords.longitude,
                              accuracy: pos.coords.accuracy || 0,
                            }),
                          });
                          setVendor(res.vendor);
                          toast('Shop live GPS saved!', 'success', 'Nearest online riders will now be matched automatically.');
                          await refreshCatalog(vendor.collegeId);
                        } catch (err: any) {
                          toast('Could not save shop GPS', 'error', err?.message);
                        }
                      },
                      (err) => toast('Allow location permission to set shop GPS', 'error', err?.message),
                      { enableHighAccuracy: true, timeout: 12_000 }
                    );
                  }}
                >
                  <MapPin className="h-4 w-4" /> {vendor.lat != null ? 'Update Shop GPS' : 'Capture Shop GPS'}
                </Button>
                <Button size="sm" variant={vendor.isOpen ? 'secondary' : 'danger'} onClick={handleToggleOpen} disabled={togglingOpen}>
                  <Power className="h-4 w-4" /> {togglingOpen ? 'Updating...' : vendor.isOpen ? 'Store Open' : 'Store Closed'}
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
      </PullToRefresh>
      </ContactOtpGate>

      {/* Logout Confirmation Dialog */}
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Logout from Vendor Studio?"
        message="You will need to sign in again to manage orders and your shop menu."
        cancelLabel="Cancel"
        confirmLabel="Logout"
        variant="danger"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={async () => {
          setLogoutConfirmOpen(false);
          await handleSignOut();
        }}
      />

      {/* Complete Legacy Shop Compliance Modal */}
      <Modal
        open={completeProfileOpen}
        onClose={() => setCompleteProfileOpen(false)}
        title="Complete Shop Profile"
        subtitle={`Required before ${vendor?.name || 'your shop'} can accept new orders`}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveComplianceProfile} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">UPI Payout Handle *</label>
            <input
              required
              placeholder="e.g. yourshop@upi or name@okaxis"
              value={complianceDraft.upiHandle}
              onChange={(e) => setComplianceDraft((p) => ({ ...p, upiHandle: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">14-Digit FSSAI Licence Number *</label>
            <input
              required
              inputMode="numeric"
              maxLength={14}
              pattern="\d{14}"
              placeholder="12345678901234"
              value={complianceDraft.fssaiOrLicenseRef}
              onChange={(e) => setComplianceDraft((p) => ({ ...p, fssaiOrLicenseRef: e.target.value.replace(/\D/g, '').slice(0, 14) }))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono"
            />
          </div>
          <Button type="submit" variant="indigo" className="w-full" disabled={savingCompliance}>
            {savingCompliance ? 'Saving...' : 'Save & Enable Order Acceptance'}
          </Button>
        </form>
      </Modal>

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
    </div>
  );
}
