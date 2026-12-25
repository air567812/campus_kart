import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Users,
  Store,
  Bike,
  Receipt,
  Tag,
  MapPin,
  AlertTriangle,
  Plus,
  RefreshCw,
  Check,
  X,
  FileText,
  IndianRupee,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { signOutUser } from '../lib/firebase';
import { formatINR, formatTimeAgo } from '../lib/format';
import { useCampusKart } from '../lib/store';
import { BrandMark, Button, Card, EmptyState, Modal, StatTile, StatusBadge, ThemeToggle } from '../components/ui';
import { ContactOtpGate } from '../components/ContactOtpGate';
import { CampusGpsPinManager, MoneySplitConfigEditor } from '../components/CampusGpsAndSplitTools';
import type { AuditLog, CampusLocation, College, Coupon, MoneySplitConfig, Order, PayoutRecord, RiderProfile, SupportTicket, UserProfile, Vendor } from '../lib/types';

export function AdminPortal() {
  const { authUser, profile, openAuthModal, toast, refreshCatalog } = useCampusKart();
  const [tab, setTab] = useState<'overview' | 'colleges' | 'verifications' | 'campus' | 'finance' | 'audit'>('overview');
  const [filterCollegeId, setFilterCollegeId] = useState('');
  const [ticketRoleFilter, setTicketRoleFilter] = useState<'all' | 'customer' | 'delivery_partner' | 'vendor'>('all');
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});
  const [data, setData] = useState<{
    scope: 'super_admin' | 'college_admin';
    istDay?: string;
    moneySplitConfig?: MoneySplitConfig;
    metrics: any;
    colleges: College[];
    users: UserProfile[];
    vendors: Vendor[];
    riders: RiderProfile[];
    orders: Order[];
    payouts: PayoutRecord[];
    tickets: SupportTicket[];
    locations: CampusLocation[];
    coupons: Coupon[];
    auditLogs: AuditLog[];
  } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Modals
  const [newCollegeModal, setNewCollegeModal] = useState(false);
  const [colForm, setColForm] = useState({
    name: '',
    shortName: '',
    city: '',
    state: 'Gujarat',
    brandPrimary: '#0EA5E9',
    idExample: 'STU26CSE001',
    facultyIdExample: 'FAC1001',
    emailDomains: 'university.ac.in',
    commissionRatePct: '12',
    deliveryFeeBase: '20',
    subscriptionPlan: 'growth',
    codEnabled: true,
    facultyFreeDelivery: true,
  });

  const [newLocModal, setNewLocModal] = useState(false);
  const [locForm, setLocForm] = useState({ type: 'hostel', name: '', blocks: 'Block A, Block B', floors: 'Ground, 1st, 2nd', zone: 'Hostel Zone A' });
  const [newCpnModal, setNewCpnModal] = useState(false);
  const [cpnForm, setCpnForm] = useState({ code: '', title: '', discountType: 'flat', discountValue: '40', minOrder: '150', audience: 'all' });
  const [payModal, setPayModal] = useState<PayoutRecord | null>(null);
  const [payRef, setPayRef] = useState('');
  const [adminEmailDraft, setAdminEmailDraft] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    if (!authUser) return;
    setLoading(true);
    setError('');
    try {
      const qs = filterCollegeId ? `?collegeId=${encodeURIComponent(filterCollegeId)}` : '';
      const res = await apiRequest(`/api/admin/overview${qs}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Admin access required.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [authUser, filterCollegeId]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleCreateCollege = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/colleges', {
        method: 'POST',
        body: JSON.stringify({
          ...colForm,
          commissionRatePct: Number(colForm.commissionRatePct),
          deliveryFeeBase: Number(colForm.deliveryFeeBase),
        }),
      });
      setNewCollegeModal(false);
      setColForm({ ...colForm, name: '', shortName: '', city: '' });
      toast('New college tenant provisioned!', 'success');
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      toast('Could not create college', 'error', err?.message);
    }
  };

  const handleToggleCollegeStatus = async (c: College) => {
    try {
      await apiRequest(`/api/admin/colleges/${c.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: c.status === 'active' ? 'suspended' : 'active' }),
      });
      toast(`${c.shortName} status updated`, 'info');
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      toast('Update failed', 'error', err?.message);
    }
  };

  const verifyUser = async (uid: string, status: 'verified' | 'rejected' | 'suspended') => {
    try {
      await apiRequest(`/api/admin/users/${uid}/verify`, { method: 'POST', body: JSON.stringify({ status }) });
      toast(`User marked ${status}`, 'success');
      await loadOverview();
    } catch (err: any) {
      toast('Action failed', 'error', err?.message);
    }
  };

  const verifyVendor = async (id: string, status: 'approved' | 'rejected' | 'suspended') => {
    try {
      await apiRequest(`/api/admin/vendors/${id}/verify`, { method: 'POST', body: JSON.stringify({ status }) });
      toast(`Vendor marked ${status}`, 'success');
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      toast('Action failed', 'error', err?.message);
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/locations', {
        method: 'POST',
        body: JSON.stringify({ ...locForm, collegeId: filterCollegeId || data?.colleges[0]?.id }),
      });
      setNewLocModal(false);
      toast('Campus location added', 'success');
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      toast('Error adding location', 'error', err?.message);
    }
  };

  const handleAddCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          ...cpnForm,
          collegeId: filterCollegeId || data?.colleges[0]?.id,
          discountValue: Number(cpnForm.discountValue),
          minOrder: Number(cpnForm.minOrder),
        }),
      });
      setNewCpnModal(false);
      toast('Coupon created', 'success');
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      toast('Error creating coupon', 'error', err?.message);
    }
  };

  const handleProcessPayout = async (status: 'processing' | 'completed' | 'failed') => {
    if (!payModal) return;
    try {
      await apiRequest(`/api/admin/payouts/${payModal.id}/process`, {
        method: 'POST',
        body: JSON.stringify({ status, referenceId: payRef.trim() }),
      });
      toast(`Payout marked ${status}`, 'success');
      setPayModal(null);
      setPayRef('');
      await loadOverview();
    } catch (err: any) {
      toast('Could not update payout', 'error', err?.message);
    }
  };

  const resolveTicket = async (id: string, status: 'in_progress' | 'resolved' = 'resolved', note?: string) => {
    try {
      await apiRequest(`/api/admin/tickets/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status,
          resolution: note !== undefined && note.trim() ? note.trim() : status === 'resolved' ? 'Resolved by administrator' : 'Reviewing your complaint',
        }),
      });
      toast(`Complaint marked ${status.replace('_', ' ')}`, 'success', 'User notified in-app.');
      setTicketReplies((prev) => ({ ...prev, [id]: '' }));
      await loadOverview();
    } catch (err: any) {
      toast('Failed', 'error', err?.message);
    }
  };

  const handleAssignAdminEmail = async (collegeId: string, email: string, action: 'add' | 'remove' = 'add') => {
    const clean = email.trim().toLowerCase();
    if (!clean) return;
    try {
      await apiRequest(`/api/admin/colleges/${collegeId}/admins`, {
        method: 'POST',
        body: JSON.stringify({ email: clean, action }),
      });
      toast(action === 'add' ? `Added ${clean} as College Admin` : `Removed ${clean}`, 'success');
      await loadOverview();
    } catch (err: any) {
      toast('Could not update College Admin', 'error', err?.message);
    }
  };

  const handleAdminDelete = async (endpoint: string, label: string) => {
    if (!window.confirm(`Permanently delete ${label}? This cannot be undone.`)) return;
    try {
      await apiRequest(endpoint, { method: 'DELETE' });
      toast(`Deleted ${label}`, 'info');
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      toast(`Could not delete ${label}`, 'error', err?.message);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16 overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <BrandMark size="sm" subtitle={data?.scope === 'super_admin' ? (filterCollegeId ? 'College Admin View' : 'Super & College Admin') : 'College Admin'} />
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggle />
            {authUser && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await Promise.all([loadOverview(), refreshCatalog(filterCollegeId || undefined)]);
                }}
                disabled={loading}
                aria-label="Refresh"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{loading ? 'Syncing' : 'Refresh'}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <ContactOtpGate
        appName="Admin Console"
        role="student"
        subtitle="Sign in and verify both your Email ID and Phone Number via OTP to access the CampusKart Admin Console."
        signedOutFallback={
          <main className="max-w-6xl mx-auto px-3 sm:px-6 py-8 sm:py-14">
            <div className="grid lg:grid-cols-12 rounded-3xl overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="lg:col-span-7 bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-7 sm:p-10 text-white flex flex-col justify-between gap-8">
                <div className="space-y-4">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-bold text-slate-200">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Enterprise Operations Console
                  </span>
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
                    Manage campuses, vendors, riders &amp; payouts in one console.
                  </h1>
                  <p className="text-sm text-slate-300 leading-relaxed max-w-lg">
                    Strict multi-tenant isolation keeps every university&apos;s students, shops, orders, locations, and revenue splits completely separated.
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-white/10 border border-white/10 p-3.5">
                    <Building2 className="h-4 w-4 text-sky-400 mb-1.5" />
                    <div className="text-xs font-extrabold">Multi-Campus</div>
                    <div className="text-[11px] text-slate-300 mt-0.5">Add universities &amp; email domains anytime</div>
                  </div>
                  <div className="rounded-2xl bg-white/10 border border-white/10 p-3.5">
                    <IndianRupee className="h-4 w-4 text-emerald-400 mb-1.5" />
                    <div className="text-xs font-extrabold">Live Split Rules</div>
                    <div className="text-[11px] text-slate-300 mt-0.5">₹5 college cut · 5/8/10% slabs · +₹20 reward</div>
                  </div>
                  <div className="rounded-2xl bg-white/10 border border-white/10 p-3.5">
                    <FileText className="h-4 w-4 text-amber-400 mb-1.5" />
                    <div className="text-xs font-extrabold">Full Audit Logs</div>
                    <div className="text-[11px] text-slate-300 mt-0.5">Approvals, refunds &amp; payout tracking</div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 p-7 sm:p-10 flex flex-col justify-center space-y-5">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Authorized Staff Only</div>
                  <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">Admin Sign In</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                    Sign in with your authorized Super Admin or College Admin account to continue.
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" /> Approve vendors, students, faculty &amp; riders</div>
                  <div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-orange-500 shrink-0" /> Manage campus GPS pins &amp; distance slabs</div>
                  <div className="flex items-center gap-2"><IndianRupee className="h-4 w-4 text-indigo-500 shrink-0" /> Reconcile payouts &amp; handle complaints</div>
                </div>

                <Button size="lg" variant="secondary" className="w-full" onClick={() => openAuthModal('student')}>
                  <ShieldCheck className="h-4 w-4" /> Sign In to Admin Console
                </Button>
              </div>
            </div>
          </main>
        }
      >
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        {!authUser ? (
          <EmptyState
            icon={<ShieldCheck className="h-7 w-7 text-slate-700 dark:text-slate-200" />}
            title="Administrator Sign-In Required"
            desc="Sign in with your authorized Super Admin or College Admin Google account (arykothari@gmail.com is pre-authorized across all campuses) to manage verifications, vendors, coupons, orders & payouts."
            action={<Button variant="secondary" onClick={() => openAuthModal('student')}>Sign in with Google</Button>}
          />
        ) : error ? (
          <EmptyState
            icon={<AlertTriangle className="h-7 w-7 text-amber-500" />}
            title="Administrator Access Restricted"
            desc={`${error} Signed in as ${authUser.email || 'unknown'} (role: ${profile?.role || 'not onboarded'}). Admin access requires arykothari@gmail.com or an assigned College Admin email.`}
            action={
              <div className="flex flex-wrap gap-2 justify-center">
                <Button variant="secondary" onClick={loadOverview}><RefreshCw className="h-3.5 w-3.5" /> Retry</Button>
                <Button variant="outline" onClick={() => openAuthModal('student')}>Switch Account</Button>
                <Button variant="outline" onClick={async () => { await signOutUser(); loadOverview(); }}>Sign Out</Button>
              </div>
            }
          />
        ) : !data ? (
          <div className="h-52 rounded-3xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        ) : (
          <>
            {data.scope === 'super_admin' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Signed in as <strong>{authUser.email}</strong> — <span className="text-emerald-600 dark:text-emerald-400 font-bold">Super Admin &amp; College Admin</span>
                </div>
                <select
                  value={filterCollegeId}
                  onChange={(e) => setFilterCollegeId(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-bold"
                >
                  <option value="">All Colleges (HQ View)</option>
                  {data.colleges.map((c) => <option key={c.id} value={c.id}>College Admin: {c.name}</option>)}
                </select>
              </div>
            )}
            {/* Navigation Tabs */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {[
                { id: 'overview' as const, label: 'Overview', icon: ShieldCheck },
                { id: 'colleges' as const, label: `Colleges (${data.colleges.length})`, icon: Building2 },
                { id: 'verifications' as const, label: `Approvals (${(data.metrics.pendingUsers || 0) + (data.metrics.pendingVendors || 0)})`, icon: Users },
                { id: 'campus' as const, label: 'Locations & Coupons', icon: MapPin },
                { id: 'finance' as const, label: `Orders & Payouts (${data.metrics.pendingPayouts || 0})`, icon: IndianRupee },
                { id: 'audit' as const, label: 'Support & Audit', icon: FileText },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer ${
                      tab === t.id ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>

            {tab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <StatTile label="Colleges Active" value={data.metrics.collegesCount} sub={data.scope === 'super_admin' ? 'Ecosystem wide' : 'Isolated tenant'} icon={<Building2 className="h-5 w-5" />} tone="sky" />
                  <StatTile label="Platform GMV" value={formatINR(data.metrics.gmv)} sub={`Platform Net ${formatINR(data.metrics.platformRevenue)}`} icon={<IndianRupee className="h-5 w-5" />} tone="emerald" />
                  <StatTile label="Total Orders" value={data.metrics.ordersCount} sub={`${data.metrics.activeOrders} active · ${data.metrics.deliveredCount ?? 0} delivered`} icon={<Receipt className="h-5 w-5" />} tone="orange" />
                  <StatTile label="Pending Approvals" value={(data.metrics.pendingUsers || 0) + (data.metrics.pendingVendors || 0)} sub={`${data.metrics.onlineRiders} riders online`} icon={<Users className="h-5 w-5" />} tone="amber" />
                </div>

                {/* Earnings Split Summary (College, Platform, Vendor, Rider) */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <StatTile label="College Cut" value={formatINR(data.metrics.collegeCutTotal ?? 0)} sub={`Fixed ₹${data.moneySplitConfig?.collegeFixedCutINR ?? 5}/order`} icon={<Building2 className="h-5 w-5" />} tone="indigo" />
                  <StatTile label="Vendor Payouts" value={formatINR(data.metrics.vendorPayoutsTotal ?? 0)} sub={`Rewards paid ${formatINR(data.metrics.vendorRewardsTotal ?? 0)}`} icon={<Store className="h-5 w-5" />} tone="emerald" />
                  <StatTile label="Rider Payouts" value={formatINR(data.metrics.riderPayoutsTotal ?? 0)} sub="100% of distance fee" icon={<Bike className="h-5 w-5" />} tone="sky" />
                  <StatTile label="IST Day Reset" value={data.istDay || 'IST'} sub={`+₹${data.moneySplitConfig?.vendorRewardAmountINR ?? 20} every ${data.moneySplitConfig?.vendorRewardEveryN ?? 10}th order`} icon={<Tag className="h-5 w-5" />} tone="orange" />
                </div>

                <Card className="p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-extrabold">Recent Transactions &amp; Live Orders</h3>
                    <span className="text-xs text-slate-500">Strict college-level isolation active</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="text-slate-400 border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="py-2 pr-4">Order</th>
                          <th className="py-2 pr-4">College</th>
                          <th className="py-2 pr-4">Vendor</th>
                          <th className="py-2 pr-4">Customer</th>
                          <th className="py-2 pr-4">Total</th>
                          <th className="py-2 pr-2">Status</th>
                          <th className="py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {data.orders.length === 0 ? (
                          <tr><td colSpan={7} className="py-6 text-center text-slate-400">No orders placed in this scope yet.</td></tr>
                        ) : (
                          data.orders.slice(0, 15).map((o) => (
                            <tr key={o.id}>
                              <td className="py-2.5 pr-4 font-mono font-bold">{o.orderNumber}</td>
                              <td className="py-2.5 pr-4">{o.collegeId}</td>
                              <td className="py-2.5 pr-4">{o.vendorName}</td>
                              <td className="py-2.5 pr-4">{o.customerName}</td>
                              <td className="py-2.5 pr-4 font-bold">{formatINR(o.totalAmount)}</td>
                              <td className="py-2.5 pr-2"><StatusBadge status={o.status} /></td>
                              <td className="py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleAdminDelete(`/api/orders/${encodeURIComponent(o.id)}`, `order #${o.orderNumber}`)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                  aria-label={`Delete order ${o.orderNumber}`}
                                  title="Delete order"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {tab === 'colleges' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">Registered Universities &amp; Branding</h2>
                  {data.scope === 'super_admin' && (
                    <Button size="sm" onClick={() => setNewCollegeModal(true)}>
                      <Plus className="h-4 w-4" /> Register College
                    </Button>
                  )}
                </div>
                <div className="grid md:grid-cols-3 gap-4">
                  {data.colleges.map((c) => (
                    <Card key={c.id} className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-base">{c.name}</div>
                          <div className="text-xs text-slate-500">{c.city}, {c.state} · {c.subscriptionPlan.toUpperCase()}</div>
                        </div>
                        <StatusBadge status={c.status} />
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                        <div>ID Example: <span className="font-mono font-bold">{c.idExample}</span> · Faculty: <span className="font-mono font-bold">{c.facultyIdExample}</span></div>
                        <div>Commission: <strong>{c.commissionRatePct}%</strong> · Base Fee: <strong>{formatINR(c.deliveryFeeBase)}</strong> · COD: <strong>{c.codEnabled ? 'On' : 'Off'}</strong></div>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">College Admin Emails</div>
                        <div className="flex flex-wrap gap-1">
                          {(c.adminEmails && c.adminEmails.length ? c.adminEmails : ['arykothari@gmail.com']).map((em) => (
                            <span key={em} className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-semibold">
                              {em}
                              {data.scope === 'super_admin' && em !== 'arykothari@gmail.com' && (
                                <button
                                  type="button"
                                  onClick={() => handleAssignAdminEmail(c.id, em, 'remove')}
                                  className="hover:text-rose-500 cursor-pointer"
                                  aria-label={`Remove ${em}`}
                                >
                                  ×
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                        {data.scope === 'super_admin' && (
                          <div className="flex gap-1.5">
                            <input
                              value={adminEmailDraft[c.id] || ''}
                              onChange={(e) => setAdminEmailDraft((prev) => ({ ...prev, [c.id]: e.target.value }))}
                              placeholder="Add admin email..."
                              className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                            />
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                handleAssignAdminEmail(c.id, adminEmailDraft[c.id] || '', 'add');
                                setAdminEmailDraft((prev) => ({ ...prev, [c.id]: '' }));
                              }}
                            >
                              Add
                            </Button>
                          </div>
                        )}
                      </div>
                      {data.scope === 'super_admin' && (
                        <div className="grid grid-cols-3 gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => { setFilterCollegeId(c.id); setTab('verifications'); }}>
                            Open
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => handleToggleCollegeStatus(c)}>
                            {c.status === 'active' ? 'Suspend' : 'Activate'}
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => handleAdminDelete(`/api/admin/colleges/${encodeURIComponent(c.id)}`, `college "${c.name}" and its catalog`)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {tab === 'verifications' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <Card className="p-5 space-y-3">
                  <div className="flex items-center gap-2 font-extrabold"><Users className="h-4 w-4 text-orange-500" /> Students, Faculty &amp; Riders</div>
                  {data.users.length === 0 ? (
                    <p className="text-xs text-slate-500">No user profiles registered yet.</p>
                  ) : (
                    data.users.map((u) => (
                      <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                        <div>
                          <div className="font-bold">{u.displayName} <span className="font-mono text-[10px] text-slate-400">({u.collegeIdNumber})</span></div>
                          <div className="text-slate-500">{u.role} · {u.collegeId} · {u.email}</div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={u.verificationStatus} />
                          {u.verificationStatus !== 'verified' && (
                            <Button size="sm" variant="emerald" onClick={() => verifyUser(u.uid, 'verified')}><Check className="h-3.5 w-3.5" /></Button>
                          )}
                          {u.verificationStatus !== 'suspended' && u.role !== 'super_admin' && (
                            <Button size="sm" variant="danger" onClick={() => verifyUser(u.uid, 'suspended')}><X className="h-3.5 w-3.5" /></Button>
                          )}
                          {u.uid !== authUser?.uid && u.role !== 'super_admin' && (
                            <button
                              type="button"
                              onClick={() => handleAdminDelete(`/api/admin/users/${encodeURIComponent(u.uid)}`, `user "${u.email}"`)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                              aria-label={`Delete user ${u.email}`}
                              title="Delete user"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </Card>

                <Card className="p-5 space-y-3">
                  <div className="flex items-center gap-2 font-extrabold"><Store className="h-4 w-4 text-indigo-500" /> Vendors &amp; Shops</div>
                  {data.vendors.map((v) => (
                    <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                      <div>
                        <div className="font-bold">{v.name}</div>
                        <div className="text-slate-500">{v.category} · {v.collegeId} · {v.ownerName}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={v.verificationStatus} />
                        {v.verificationStatus !== 'approved' && (
                          <Button size="sm" variant="emerald" onClick={() => verifyVendor(v.id, 'approved')}><Check className="h-3.5 w-3.5" /></Button>
                        )}
                        {v.verificationStatus !== 'suspended' && (
                          <Button size="sm" variant="danger" onClick={() => verifyVendor(v.id, 'suspended')}><X className="h-3.5 w-3.5" /></Button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAdminDelete(`/api/vendors/${encodeURIComponent(v.id)}`, `vendor "${v.name}" and its products`)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          aria-label={`Delete vendor ${v.name}`}
                          title="Delete vendor"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {data.riders.length > 0 && (
                    <>
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 font-extrabold">
                        <Bike className="h-4 w-4 text-emerald-500" /> Delivery Partners
                      </div>
                      {data.riders.map((r) => (
                        <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                          <div>
                            <div className="font-bold">{r.fullName}</div>
                            <div className="text-slate-500">{r.collegeIdNumber} · {r.deliveryMode} · {r.collegeId}</div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <StatusBadge status={r.verificationStatus} />
                            <button
                              type="button"
                              onClick={() => handleAdminDelete(`/api/admin/riders/${encodeURIComponent(r.id)}`, `rider "${r.fullName}"`)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                              aria-label={`Delete rider ${r.fullName}`}
                              title="Delete rider"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </Card>
              </div>
            )}

            {tab === 'campus' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-500">
                    Parul University pin: <strong className="font-mono">22.2876424, 73.3646937</strong> · Limda, Waghodia, Vadodara 391760
                  </div>
                  <Button size="sm" onClick={() => setNewLocModal(true)}><Plus className="h-3.5 w-3.5" /> Add Custom Location</Button>
                </div>
                <CampusGpsPinManager
                  collegeId={filterCollegeId || data.colleges[0]?.id || 'parul-university'}
                  locations={data.locations}
                  onChanged={async () => {
                    await loadOverview();
                    await refreshCatalog();
                  }}
                  onDelete={handleAdminDelete}
                />

                <Card className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-extrabold"><Tag className="h-4 w-4 text-emerald-500" /> Coupons &amp; Offers</div>
                    <Button size="sm" variant="emerald" onClick={() => setNewCpnModal(true)}><Plus className="h-3.5 w-3.5" /> Create</Button>
                  </div>
                  {data.coupons.map((c) => (
                    <div key={c.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 text-xs flex justify-between items-center gap-2">
                      <div>
                        <div className="font-mono font-extrabold text-orange-600">{c.code} <span className="text-slate-500 font-sans font-normal">({c.audience})</span></div>
                        <div className="text-slate-500">{c.title} · Min {formatINR(c.minOrder)}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-bold">{c.discountType === 'percent' ? `${c.discountValue}%` : formatINR(c.discountValue)}</span>
                        <button
                          type="button"
                          onClick={() => handleAdminDelete(`/api/admin/coupons/${encodeURIComponent(c.id)}`, `coupon "${c.code}"`)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                          aria-label={`Delete coupon ${c.code}`}
                          title="Delete coupon"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </Card>
              </div>
            )}

            {tab === 'finance' && (
              <div className="space-y-6">
                {data.moneySplitConfig && (
                  <MoneySplitConfigEditor
                    config={data.moneySplitConfig}
                    collegeId={filterCollegeId || data.colleges[0]?.id || 'parul-university'}
                    isSuperAdmin={data.scope === 'super_admin'}
                    onSaved={loadOverview}
                  />
                )}
                <Card className="p-5 space-y-3">
                  <h3 className="font-extrabold">Admin-Controlled Payout Queue</h3>
                  {data.payouts.length === 0 ? (
                    <p className="text-xs text-slate-500">No payout requests submitted yet.</p>
                  ) : (
                    data.payouts.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                        <div>
                          <div className="font-bold">{p.partyName} ({p.partyType}) · {formatINR(p.amount)}</div>
                          <div className="text-slate-500">{p.method} · {formatTimeAgo(p.requestedAt)} {p.referenceId ? `· Ref: ${p.referenceId}` : ''}</div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={p.status} />
                          {p.status !== 'completed' && (
                            <>
                              <Button size="sm" variant="emerald" onClick={() => setPayModal(p)}>Process</Button>
                              <button
                                type="button"
                                onClick={() => handleAdminDelete(`/api/payouts/${encodeURIComponent(p.id)}`, `payout of ${formatINR(p.amount)}`)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                                aria-label="Delete payout"
                                title="Delete payout"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </Card>
              </div>
            )}

            {tab === 'audit' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <Card className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-500" /> Complaints &amp; SOS Tickets
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {[
                        { id: 'all' as const, label: 'All' },
                        { id: 'customer' as const, label: 'Customers' },
                        { id: 'delivery_partner' as const, label: 'Riders' },
                        { id: 'vendor' as const, label: 'Vendors' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setTicketRoleFilter(f.id)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                            ticketRoleFilter === f.id
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(() => {
                    const filteredTickets = data.tickets.filter((t) => {
                      if (ticketRoleFilter === 'all') return true;
                      if (ticketRoleFilter === 'customer') return ['student', 'faculty', 'user'].includes(t.ownerRole);
                      return t.ownerRole === ticketRoleFilter;
                    });
                    if (filteredTickets.length === 0) {
                      return <p className="text-xs text-slate-500">No complaints matching this filter.</p>;
                    }
                    return filteredTickets.map((t) => (
                      <div key={t.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold">{t.subject}</span>
                          <div className="flex flex-wrap items-center gap-1">
                            <StatusBadge status={t.priority} />
                            <StatusBadge status={t.status} />
                            <button
                              type="button"
                              onClick={() => handleAdminDelete(`/api/tickets/${encodeURIComponent(t.id)}`, `complaint "${t.subject}"`)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                              aria-label="Delete complaint"
                              title="Delete complaint"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">{t.ownerName}</span>
                          <span>· {t.ownerRole.replace(/_/g, ' ')}</span>
                          <span>· {t.category.replace(/_/g, ' ')}</span>
                          {t.orderNumber && <span className="font-mono font-bold text-orange-600">#{t.orderNumber}</span>}
                          <span>· {formatTimeAgo(t.createdAt)}</span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 whitespace-pre-wrap">{t.description}</p>
                        {t.resolution && (
                          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-200">
                            <strong>Admin reply:</strong> {t.resolution}
                          </div>
                        )}
                        {t.status !== 'resolved' && (
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              placeholder="Write resolution note or reply to notify user..."
                              value={ticketReplies[t.id] || ''}
                              onChange={(e) => setTicketReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                            />
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => resolveTicket(t.id, 'in_progress', ticketReplies[t.id])}
                              >
                                Mark In Progress
                              </Button>
                              <Button
                                size="sm"
                                variant="emerald"
                                onClick={() => resolveTicket(t.id, 'resolved', ticketReplies[t.id])}
                              >
                                Resolve &amp; Notify
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    ));
                  })()}
                </Card>

                <Card className="p-5 space-y-2.5 max-h-[540px] overflow-y-auto">
                  <div className="font-extrabold flex items-center gap-2"><FileText className="h-4 w-4 text-slate-500" /> Security &amp; Audit Trail</div>
                  {data.auditLogs.length === 0 ? (
                    <p className="text-xs text-slate-500">Audit events will stream here.</p>
                  ) : (
                    data.auditLogs.map((a) => (
                      <div key={a.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5 text-[11px]">
                        <div className="flex justify-between items-center font-bold gap-2">
                          <span className="font-mono truncate">{a.action}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-slate-400">{formatTimeAgo(a.createdAt)}</span>
                            {data.scope === 'super_admin' && (
                              <button
                                type="button"
                                onClick={() => handleAdminDelete(`/api/admin/audit-logs/${encodeURIComponent(a.id)}`, `audit log ${a.action}`)}
                                className="p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                                aria-label="Delete audit log"
                                title="Delete audit log"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="text-slate-500">{a.actorEmail} ({a.collegeId}) · {a.details}</div>
                      </div>
                    ))
                  )}
                </Card>
              </div>
            )}
          </>
        )}
      </main>
      </ContactOtpGate>

      {/* Register College Modal */}
      <Modal open={newCollegeModal} onClose={() => setNewCollegeModal(false)} title="Register New College Tenant">
        <form onSubmit={handleCreateCollege} className="space-y-3">
          <input required placeholder="Full University / College Name *" value={colForm.name} onChange={(e) => setColForm({ ...colForm, name: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Short Name" value={colForm.shortName} onChange={(e) => setColForm({ ...colForm, shortName: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <input required placeholder="City *" value={colForm.city} onChange={(e) => setColForm({ ...colForm, city: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <input placeholder="Email Domain (e.g. nit.ac.in)" value={colForm.emailDomains} onChange={(e) => setColForm({ ...colForm, emailDomains: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
            <select value={colForm.subscriptionPlan} onChange={(e) => setColForm({ ...colForm, subscriptionPlan: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
              <option value="starter">Starter Plan</option>
              <option value="growth">Growth Plan</option>
              <option value="enterprise">Enterprise Plan</option>
            </select>
            <input placeholder="Student ID Example" value={colForm.idExample} onChange={(e) => setColForm({ ...colForm, idExample: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono" />
            <input placeholder="Commission %" type="number" value={colForm.commissionRatePct} onChange={(e) => setColForm({ ...colForm, commissionRatePct: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          </div>
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={colForm.codEnabled} onChange={(e) => setColForm({ ...colForm, codEnabled: e.target.checked })} /> Enable COD</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={colForm.facultyFreeDelivery} onChange={(e) => setColForm({ ...colForm, facultyFreeDelivery: e.target.checked })} /> Faculty Free Delivery</label>
          </div>
          <Button type="submit" className="w-full">Provision Branded Campus</Button>
        </form>
      </Modal>

      {/* Add Location Modal */}
      <Modal open={newLocModal} onClose={() => setNewLocModal(false)} title="Add Campus Location">
        <form onSubmit={handleAddLocation} className="space-y-3">
          <select value={locForm.type} onChange={(e) => setLocForm({ ...locForm, type: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm">
            <option value="hostel">Hostel</option>
            <option value="academic_building">Academic Building</option>
            <option value="pickup_point">Pickup / Drop Point</option>
          </select>
          <input required placeholder="Building / Hostel Name" value={locForm.name} onChange={(e) => setLocForm({ ...locForm, name: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <input placeholder="Blocks (comma separated)" value={locForm.blocks} onChange={(e) => setLocForm({ ...locForm, blocks: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <input placeholder="Zone" value={locForm.zone} onChange={(e) => setLocForm({ ...locForm, zone: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <Button type="submit" className="w-full">Save Location</Button>
        </form>
      </Modal>

      {/* Create Coupon Modal */}
      <Modal open={newCpnModal} onClose={() => setNewCpnModal(false)} title="Create College Coupon">
        <form onSubmit={handleAddCoupon} className="space-y-3">
          <input required placeholder="CODE (e.g. EXAMNIGHT)" value={cpnForm.code} onChange={(e) => setCpnForm({ ...cpnForm, code: e.target.value.toUpperCase() })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono uppercase" />
          <input required placeholder="Offer Title" value={cpnForm.title} onChange={(e) => setCpnForm({ ...cpnForm, title: e.target.value })} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm" />
          <div className="grid grid-cols-3 gap-2">
            <select value={cpnForm.discountType} onChange={(e) => setCpnForm({ ...cpnForm, discountType: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-xs">
              <option value="flat">Flat ₹</option>
              <option value="percent">Percent %</option>
            </select>
            <input type="number" placeholder="Value" value={cpnForm.discountValue} onChange={(e) => setCpnForm({ ...cpnForm, discountValue: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-xs" />
            <select value={cpnForm.audience} onChange={(e) => setCpnForm({ ...cpnForm, audience: e.target.value })} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-2 text-xs">
              <option value="all">All</option>
              <option value="student">Students</option>
              <option value="faculty">Faculty</option>
            </select>
          </div>
          <Button type="submit" variant="emerald" className="w-full">Publish Coupon</Button>
        </form>
      </Modal>

      {/* Process Payout Modal */}
      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title={`Reconcile Payout · ${formatINR(payModal?.amount)}`}>
        <div className="space-y-3">
          <div className="text-xs text-slate-500">To: <strong>{payModal?.partyName}</strong> ({payModal?.partyType}) via {payModal?.method}</div>
          <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="Confirmed Bank / UPI Reference ID (required to complete)" className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-mono" />
          <div className="grid grid-cols-3 gap-2">
            <Button size="sm" variant="outline" onClick={() => handleProcessPayout('processing')}>Processing</Button>
            <Button size="sm" variant="danger" onClick={() => handleProcessPayout('failed')}>Failed</Button>
            <Button size="sm" variant="emerald" onClick={() => handleProcessPayout('completed')}>Completed</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
