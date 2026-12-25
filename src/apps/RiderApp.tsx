import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bike,
  Power,
  PauseCircle,
  PlayCircle,
  Wallet,
  CheckCircle2,
  ShieldAlert,
  Navigation,
  MapPin,
  Clock,
  RefreshCw,
  AlertTriangle,
  KeyRound,
  PhoneCall,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatINR, formatTimeAgo } from '../lib/format';
import { useCampusKart } from '../lib/store';
import { BrandMark, Button, Card, EmptyState, Modal, StatTile, StatusBadge, ThemeToggle } from '../components/ui';
import { ContactOtpGate } from '../components/ContactOtpGate';
import { ComplaintsPanel } from '../components/ComplaintsPanel';
import type { DispatchRequest, Order, PayoutRecord, RiderProfile } from '../lib/types';

export function RiderApp() {
  const { authUser, colleges, activeCollege, selectCollege, refreshCatalog, openAuthModal, toast, refreshMe } = useCampusKart();
  const [tab, setTab] = useState<'jobs' | 'wallet' | 'safety'>('jobs');
  const [rider, setRider] = useState<RiderProfile | null>(null);
  const [requests, setRequests] = useState<DispatchRequest[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [completedOrders, setCompletedOrders] = useState<Order[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutModal, setPayoutModal] = useState(false);
  const [sosNote, setSosNote] = useState('');
  const [sosSending, setSosSending] = useState(false);
  const inFlightRef = useRef(false);
  const activeCollegeIdRef = useRef(activeCollege?.id || '');
  activeCollegeIdRef.current = activeCollege?.id || '';

  const loadDashboard = useCallback(async (opts?: { silent?: boolean }) => {
    if (!authUser || inFlightRef.current) return;
    inFlightRef.current = true;
    if (!opts?.silent) {
      setLoading(true);
      setLoadError('');
    }
    try {
      const qs = activeCollegeIdRef.current ? `?collegeId=${encodeURIComponent(activeCollegeIdRef.current)}` : '';
      const data = await apiRequest<{
        rider: RiderProfile | null;
        requests: DispatchRequest[];
        activeOrders: Order[];
        completedOrders: Order[];
        payouts: PayoutRecord[];
      }>(`/api/rider/dashboard${qs}`);
      setRider(data.rider);
      setRequests(data.requests || []);
      setActiveOrders(data.activeOrders || []);
      setCompletedOrders(data.completedOrders || []);
      setPayouts(data.payouts || []);
    } catch (err: any) {
      if (!opts?.silent) {
        const msg = err?.message || 'Could not refresh rider feed.';
        setLoadError(msg);
        toast('Could not refresh rider feed', 'error', msg);
      }
    } finally {
      inFlightRef.current = false;
      if (!opts?.silent) setLoading(false);
    }
  }, [authUser, toast]);

  const handleRefreshAll = useCallback(async () => {
    await Promise.all([loadDashboard(), refreshCatalog(activeCollegeIdRef.current || undefined)]);
  }, [loadDashboard, refreshCatalog]);

  const handleCollegeChange = async (collegeId: string) => {
    activeCollegeIdRef.current = collegeId;
    await selectCollege(collegeId);
    await loadDashboard();
  };

  useEffect(() => {
    loadDashboard();
    if (!authUser) return;
    const tick = () => {
      if (!document.hidden) loadDashboard({ silent: true });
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

  const toggleAvailability = async (patch: Partial<RiderProfile>) => {
    try {
      const res = await apiRequest<{ rider: RiderProfile }>('/api/rider/availability', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setRider(res.rider);
      toast(
        res.rider.isOnline
          ? res.rider.isPaused
            ? 'Duty paused — no new offers'
            : 'You are ONLINE for campus deliveries!'
          : 'You are now Offline',
        res.rider.isOnline && !res.rider.isPaused ? 'success' : 'info'
      );
    } catch (err: any) {
      toast('Duty toggle blocked', 'error', err?.message);
    }
  };

  const handleDispatch = async (reqId: string, action: 'accept' | 'reject') => {
    try {
      await apiRequest(`/api/dispatch/${reqId}/${action}`, { method: 'POST' });
      toast(action === 'accept' ? 'Delivery accepted! Head to vendor.' : 'Offer declined', action === 'accept' ? 'success' : 'info');
      await loadDashboard();
    } catch (err: any) {
      toast(`Could not ${action} offer`, 'error', err?.message);
    }
  };

  const handleOrderStep = async (orderId: string, step: 'pickup' | 'out-for-delivery' | 'deliver') => {
    try {
      const otp = (otpInputs[orderId] || '').trim();
      await apiRequest(`/api/rider/orders/${orderId}/${step}`, {
        method: 'POST',
        body: JSON.stringify({ otp }),
      });
      setOtpInputs((prev) => ({ ...prev, [orderId]: '' }));
      toast(
        step === 'pickup' ? 'Pickup OTP verified!' : step === 'out-for-delivery' ? 'Marked out for delivery' : 'Delivery completed & earnings credited!',
        'success'
      );
      await loadDashboard();
    } catch (err: any) {
      toast('Verification failed', 'error', err?.message);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/payouts/request', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(payoutAmount), partyType: 'rider', method: 'UPI Transfer' }),
      });
      toast('Payout request submitted', 'success', 'Admin must verify bank/UPI transfer to mark completed.');
      setPayoutAmount('');
      setPayoutModal(false);
      await loadDashboard();
    } catch (err: any) {
      toast('Payout request failed', 'error', err?.message);
    }
  };

  const handleDeletePayout = async (p: PayoutRecord) => {
    if (!window.confirm(`Delete payout request of ${formatINR(p.amount)}?`)) return;
    try {
      await apiRequest(`/api/payouts/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
      toast('Payout request deleted', 'info');
      await loadDashboard();
    } catch (err: any) {
      toast('Could not delete payout request', 'error', err?.message);
    }
  };

  const handleSos = async () => {
    setSosSending(true);
    try {
      await apiRequest('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          category: 'safety_sos',
          subject: 'Rider Emergency SOS Alert',
          description: sosNote.trim() || `Emergency assistance requested by ${rider?.fullName || authUser?.email} at zone ${rider?.currentZone || 'campus'}.`,
        }),
      });
      setSosNote('');
      toast('SOS Alert sent to Campus Admin & HQ', 'error', 'Priority critical ticket created.');
    } catch (err: any) {
      toast('Could not send SOS', 'error', err?.message);
    } finally {
      setSosSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-20">
      <header className="sticky top-0 z-40 border-b border-emerald-200/60 dark:border-emerald-900/50 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size="sm" subtitle="Delivery Partner" />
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
              <Button size="sm" variant="outline" onClick={handleRefreshAll} disabled={loading} aria-label="Refresh">
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{loading ? 'Syncing' : 'Refresh'}</span>
              </Button>
            )}
            {!authUser && (
              <Button size="sm" variant="emerald" onClick={() => openAuthModal('delivery_partner')}>
                Rider Login
              </Button>
            )}
          </div>
        </div>
      </header>

      <ContactOtpGate
        appName="Delivery Partner App"
        role="delivery_partner"
        subtitle="Sign in and verify both your Email ID and Phone Number via OTP to accept deliveries, track earnings, and raise complaints."
        signedOutFallback={
          <main className="max-w-7xl mx-auto px-3 sm:px-6 py-8 sm:py-12">
            <div className="grid lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 rounded-3xl bg-gradient-to-br from-emerald-800 via-teal-900 to-slate-950 p-6 sm:p-10 text-white shadow-2xl flex flex-col justify-between gap-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold">
                    <Bike className="h-3.5 w-3.5 text-emerald-300" /> Rider Portal · {activeCollege?.name || 'Parul University'}
                  </span>
                  <span className="rounded-full bg-emerald-500/30 border border-emerald-300/30 px-3 py-1 text-[11px] font-bold">
                    100% Delivery Fee Goes to You
                  </span>
                </div>
                <div className="space-y-3 max-w-xl">
                  <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]">
                    Deliver between lectures. Keep every rupee of the delivery fee.
                  </h1>
                  <p className="text-sm sm:text-base text-emerald-100/90 leading-relaxed">
                    Go online only when you are free, get zone-matched orders near your hostel or block, verify handovers with 4-digit OTPs, and withdraw verified earnings to UPI.
                  </p>
                </div>

                {/* Real distance slab earnings table */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { range: '≤ 150 m', fee: '₹10' },
                    { range: '151 – 300 m', fee: '₹15' },
                    { range: '301 – 500 m', fee: '₹20' },
                    { range: '> 500 m', fee: '₹30' },
                  ].map((s) => (
                    <div key={s.range} className="rounded-2xl bg-white/10 border border-white/15 p-3 text-center">
                      <div className="text-[11px] text-emerald-100/80 font-semibold">{s.range}</div>
                      <div className="text-xl font-extrabold text-white mt-0.5">{s.fee}</div>
                      <div className="text-[10px] text-emerald-300 font-semibold">per drop</div>
                    </div>
                  ))}
                </div>
              </div>

              <Card className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between shadow-xl border-slate-200 dark:border-slate-800">
                <div className="space-y-5">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Student Delivery Partners
                    </div>
                    <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                      Sign in as Rider
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                      Pick your campus above, sign in, and go online whenever you have free hours.
                    </p>
                  </div>

                  <div className="space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-4 text-xs text-slate-700 dark:text-slate-200">
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> Flexible Start / Pause / Stop duty anytime</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> Zone-first smart dispatch (walk, bicycle, EV, bike)</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> Safe Pickup &amp; Delivery OTP + masked phone numbers</div>
                    <div className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> Built-in SOS Alert &amp; Complaints help desk</div>
                  </div>

                  <Button size="lg" variant="emerald" className="w-full" onClick={() => openAuthModal('delivery_partner')}>
                    <Bike className="h-4 w-4" /> Sign In / Register as Rider
                  </Button>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-center text-slate-500">
                  Admin-verified accounts only · Payouts reconciled securely via UPI
                </div>
              </Card>
            </div>
          </main>
        }
      >
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {loadError && (
          <div className="rounded-2xl border border-rose-300 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-rose-800 dark:text-rose-200">
            <span>{loadError}</span>
            <Button size="sm" variant="danger" onClick={handleRefreshAll}>
              <RefreshCw className="h-3 w-3" /> Retry
            </Button>
          </div>
        )}
        {!authUser ? (
          <Card className="p-8 sm:p-10 bg-gradient-to-br from-emerald-900 to-teal-950 text-white border-0 overflow-hidden relative">
            <div className="max-w-xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                <Bike className="h-4 w-4" /> Earn Between Lectures
              </div>
              <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">Deliver inside your campus on your own schedule.</h1>
              <p className="text-sm text-emerald-100/85">
                Go online during free hours, receive smart zone-matched orders, confirm pickups &amp; handovers via OTP, and track verified payouts directly in your wallet.
              </p>
              <Button size="lg" variant="secondary" onClick={() => openAuthModal('delivery_partner')}>
                Register / Sign In as Delivery Partner
              </Button>
            </div>
          </Card>
        ) : !rider ? (
          <EmptyState
            icon={<Bike className="h-7 w-7 text-emerald-500" />}
            title="Complete Rider Onboarding"
            desc="Submit your College ID, delivery mode (bicycle/EV/walk), and emergency contact for college admin approval."
            action={
              <Button
                variant="emerald"
                onClick={async () => {
                  openAuthModal('delivery_partner');
                  await refreshMe();
                }}
              >
                Open Rider Registration
              </Button>
            }
          />
        ) : (
          <>
            {/* Duty Hero Banner */}
            <Card className={`p-5 sm:p-6 border-0 text-white shadow-xl ${rider.isOnline && !rider.isPaused ? 'bg-gradient-to-r from-emerald-600 to-teal-700' : 'bg-gradient-to-r from-slate-800 to-slate-900'}`}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className={`h-3 w-3 rounded-full ${rider.isOnline && !rider.isPaused ? 'bg-white pulse-online' : 'bg-slate-400'}`} />
                    <span className="text-xs font-bold uppercase tracking-wider opacity-90">
                      {rider.isOnline ? (rider.isPaused ? 'Duty Paused' : 'Online · Accepting Jobs') : 'Offline'}
                    </span>
                    <StatusBadge status={rider.verificationStatus} className="!bg-white/20 !text-white !border-white/30" />
                  </div>
                  <h1 className="text-2xl font-extrabold">{rider.fullName}</h1>
                  <div className="text-xs opacity-85">
                    {rider.collegeIdNumber} · {rider.deliveryMode.toUpperCase()} · Zone: {rider.currentZone}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Rider Home Zone"
                    value={rider.homeZone || rider.currentZone}
                    onChange={async (e) => {
                      const z = e.target.value;
                      try {
                        await apiRequest('/api/rider/home-zone', { method: 'PUT', body: JSON.stringify({ homeZone: z }) });
                        toast(`Home zone set to ${z}`, 'success', 'Orders in this zone will be offered to you first.');
                        await loadDashboard();
                      } catch (err: any) {
                        toast('Could not update home zone', 'error', err?.message);
                      }
                    }}
                    className="rounded-xl bg-white/15 border border-white/25 px-3 py-2 text-xs font-bold text-white outline-none"
                  >
                    {(activeCollege?.deliveryZones || ['Zone 1: Central', 'Zone 2: Across the Road', 'Zone 3: Middle', 'Zone 4: South-East End', 'Zone 5: North Side']).map((z) => (
                      <option key={z} value={z} className="text-slate-900">Home: {z}</option>
                    ))}
                  </select>
                  {rider.isOnline && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => toggleAvailability({ isPaused: !rider.isPaused })}
                    >
                      {rider.isPaused ? <PlayCircle className="h-4 w-4" /> : <PauseCircle className="h-4 w-4" />}
                      {rider.isPaused ? 'Resume' : 'Pause'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={rider.isOnline ? 'danger' : 'secondary'}
                    onClick={() => toggleAvailability({ isOnline: !rider.isOnline, isPaused: false })}
                  >
                    <Power className="h-4 w-4" /> {rider.isOnline ? 'Go Offline' : 'Go Online'}
                  </Button>
                </div>
              </div>
              {rider.verificationStatus !== 'verified' && (
                <div className="mt-4 rounded-xl bg-amber-400/20 border border-amber-300/40 px-3.5 py-2 text-xs flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Awaiting college admin verification before you can go online and accept deliveries.
                </div>
              )}
            </Card>

            {/* KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <StatTile label="Today's Earnings" value={formatINR(rider.todayEarnings)} sub="Per-order + bonuses" icon={<Wallet className="h-5 w-5" />} tone="emerald" />
              <StatTile label="Weekly Earnings" value={formatINR(rider.weeklyEarnings)} sub={`Total ${formatINR(rider.totalEarnings)}`} icon={<CheckCircle2 className="h-5 w-5" />} tone="sky" />
              <StatTile label="Active Jobs" value={`${rider.activeOrderCount} / ${rider.maxCapacity}`} sub={`${requests.length} incoming`} icon={<Navigation className="h-5 w-5" />} tone="amber" />
              <StatTile label="Completed" value={rider.completedDeliveries} sub={`Pending payout ${formatINR(rider.pendingPayout)}`} icon={<Bike className="h-5 w-5" />} tone="indigo" />
            </div>

            {/* Tabs */}
            <div className="flex gap-2">
              {[
                { id: 'jobs' as const, label: `Dispatch & Active (${requests.length + activeOrders.length})` },
                { id: 'wallet' as const, label: 'Earnings & Wallet' },
                { id: 'safety' as const, label: 'Complaints & SOS' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`rounded-2xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer transition ${
                    tab === t.id ? 'bg-emerald-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'jobs' && (
              <div className="grid lg:grid-cols-2 gap-6">
                {/* Pending Dispatch Offers */}
                <div className="space-y-3">
                  <h2 className="text-base font-extrabold">Incoming Delivery Requests</h2>
                  {requests.length === 0 ? (
                    <EmptyState icon={<Clock className="h-6 w-6" />} title="No pending requests" desc={rider.isOnline ? 'Nearby orders accepted by vendors appear here automatically.' : 'Go online to start receiving smart-dispatched campus orders.'} />
                  ) : (
                    requests.map((req) => (
                      <Card key={req.id} className="p-4 border-l-4 border-l-emerald-500 space-y-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="font-mono text-xs font-bold text-slate-500">{req.orderNumber}</div>
                            <div className="text-base font-extrabold text-slate-900 dark:text-white">{req.vendorName}</div>
                            <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                              <MapPin className="h-3.5 w-3.5 text-emerald-500" /> {req.vendorZone} → {req.dropSummary}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xl font-extrabold text-emerald-600">{formatINR(req.payoutAmount)}</div>
                            <div className="text-[10px] font-semibold text-slate-400">{req.estimatedDistanceKm} km · Score {req.score}</div>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Button size="sm" variant="outline" onClick={() => handleDispatch(req.id, 'reject')}>Decline</Button>
                          <Button size="sm" variant="emerald" onClick={() => handleDispatch(req.id, 'accept')}>Accept Delivery</Button>
                        </div>
                      </Card>
                    ))
                  )}
                </div>

                {/* Active Delivery Execution */}
                <div className="space-y-3">
                  <h2 className="text-base font-extrabold">Active Deliveries</h2>
                  {activeOrders.length === 0 ? (
                    <EmptyState icon={<Bike className="h-6 w-6" />} title="No active deliveries" desc="Accept a request to view pickup instructions and OTP verification." />
                  ) : (
                    activeOrders.map((ord) => {
                      const needsPickup = ['rider_assigned', 'accepted', 'preparing', 'ready_for_pickup'].includes(ord.status);
                      const needsHandover = ['picked_up', 'out_for_delivery'].includes(ord.status);
                      return (
                        <Card key={ord.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-extrabold">{ord.orderNumber}</span>
                                <StatusBadge status={ord.status} />
                              </div>
                              <div className="text-sm font-bold mt-1">{ord.vendorName} → {ord.deliveryAddress?.buildingName}</div>
                              <div className="text-xs text-slate-500">
                                {ord.deliveryAddress?.block} · {ord.deliveryAddress?.roomOrDept} · Customer: {ord.customerName} ({ord.customerPhoneMasked})
                              </div>
                            </div>
                            <div className="text-sm font-extrabold text-emerald-600">{formatINR(ord.riderFeeAmount)}</div>
                          </div>

                          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 space-y-2">
                            <div className="text-[11px] font-bold flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                              <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                              {needsPickup ? 'Step 1: Enter 4-digit Pickup OTP from Vendor Staff' : 'Step 2: Enter 4-digit Delivery OTP from Customer'}
                            </div>
                            <div className="flex gap-2">
                              <input
                                value={otpInputs[ord.id] || ''}
                                onChange={(e) => setOtpInputs((p) => ({ ...p, [ord.id]: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                                placeholder="4-digit OTP"
                                maxLength={4}
                                className="w-32 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-center font-mono text-sm font-extrabold tracking-widest"
                              />
                              {needsPickup ? (
                                <Button size="sm" variant="emerald" className="flex-1" onClick={() => handleOrderStep(ord.id, 'pickup')}>
                                  Confirm Pickup
                                </Button>
                              ) : (
                                <>
                                  {ord.status === 'picked_up' && (
                                    <Button size="sm" variant="outline" onClick={() => handleOrderStep(ord.id, 'out-for-delivery')}>
                                      Start Route
                                    </Button>
                                  )}
                                  {needsHandover && (
                                    <Button size="sm" variant="emerald" className="flex-1" onClick={() => handleOrderStep(ord.id, 'deliver')}>
                                      Complete Delivery
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </Card>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'wallet' && (
              <div className="grid lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-5 p-5 space-y-4">
                  <h3 className="font-extrabold text-base">Payout Wallet Summary</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between"><span>Today</span><span className="font-bold">{formatINR(rider.todayEarnings)}</span></div>
                    <div className="flex justify-between"><span>Weekly</span><span className="font-bold">{formatINR(rider.weeklyEarnings)}</span></div>
                    <div className="flex justify-between"><span>Monthly</span><span className="font-bold">{formatINR(rider.monthlyEarnings)}</span></div>
                    <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2 text-emerald-600 font-extrabold">
                      <span>Pending Payout</span>
                      <span>{formatINR(rider.pendingPayout)}</span>
                    </div>
                  </div>
                  <Button variant="emerald" className="w-full" onClick={() => setPayoutModal(true)} disabled={rider.pendingPayout < 10}>
                    Request Admin Payout
                  </Button>
                  <p className="text-[11px] text-slate-500">Payouts remain in "Requested" status until your administrator confirms transfer with a bank/UPI reference.</p>
                </Card>

                <Card className="lg:col-span-7 p-5 space-y-3">
                  <h3 className="font-extrabold text-base">Payout &amp; Delivery History</h3>
                  {payouts.length === 0 && completedOrders.length === 0 ? (
                    <p className="text-xs text-slate-500">Completed deliveries and payout transactions appear here.</p>
                  ) : (
                    <div className="space-y-2">
                      {payouts.map((p) => (
                        <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs">
                          <div>
                            <div className="font-bold">Payout · {p.method}</div>
                            <div className="text-slate-500">{formatTimeAgo(p.requestedAt)} {p.referenceId ? `· Ref: ${p.referenceId}` : ''}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold">{formatINR(p.amount)}</span>
                            <StatusBadge status={p.status} />
                            {p.status === 'requested' && (
                              <button
                                type="button"
                                onClick={() => handleDeletePayout(p)}
                                className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                                aria-label="Delete payout request"
                                title="Delete payout request"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                      {completedOrders.map((o) => (
                        <div key={o.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 text-xs">
                          <div>
                            <div className="font-bold font-mono">{o.orderNumber} · {o.vendorName}</div>
                            <div className="text-slate-500">{formatTimeAgo(o.createdAt)}</div>
                          </div>
                          <span className="font-extrabold text-emerald-600">+{formatINR(o.riderFeeAmount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            )}

            {tab === 'safety' && (
              <div className="grid md:grid-cols-2 gap-6">
                <Card className="p-5 space-y-3 border-rose-200 dark:border-rose-900/50">
                  <div className="flex items-center gap-2 text-rose-600 font-extrabold">
                    <ShieldAlert className="h-5 w-5" /> Emergency SOS Alert
                  </div>
                  <p className="text-xs text-slate-500">Immediately flags a critical alert to your college administrator and CampusKart operations desk.</p>
                  <textarea
                    value={sosNote}
                    onChange={(e) => setSosNote(e.target.value)}
                    placeholder="Optional details about location or incident..."
                    rows={3}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs"
                  />
                  <Button variant="danger" className="w-full" onClick={handleSos} disabled={sosSending}>
                    {sosSending ? 'Alerting...' : 'Trigger Critical SOS Ticket'}
                  </Button>
                </Card>
                <Card className="p-5 space-y-3">
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                    <PhoneCall className="h-5 w-5 text-emerald-600" /> Safety Profile &amp; Contact Privacy
                  </div>
                  <div className="text-xs space-y-2 text-slate-600 dark:text-slate-300">
                    <div><strong>Registered Emergency Contact:</strong> {rider.emergencyContact || 'Not set'}</div>
                    <div><strong>Delivery Mode:</strong> {rider.deliveryMode}</div>
                    <div><strong>Privacy Protection:</strong> Customer phone numbers are masked in-app. Both pickup and delivery require independent 4-digit OTP confirmation.</div>
                  </div>
                </Card>
                <div className="md:col-span-2">
                  <ComplaintsPanel roleLabel="delivery_partner" orders={[...activeOrders, ...completedOrders]} />
                </div>
              </div>
            )}
          </>
        )}
      </main>
      </ContactOtpGate>

      <Modal open={payoutModal} onClose={() => setPayoutModal(false)} title="Request Partner Payout">
        <form onSubmit={handleRequestPayout} className="space-y-4">
          <div className="text-xs text-slate-500">Available pending payout: <strong>{formatINR(rider?.pendingPayout)}</strong></div>
          <input
            type="number"
            min={10}
            max={rider?.pendingPayout || 5000}
            value={payoutAmount}
            onChange={(e) => setPayoutAmount(e.target.value)}
            placeholder="Amount in INR"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            required
          />
          <Button type="submit" variant="emerald" className="w-full">Submit Payout Request</Button>
        </form>
      </Modal>
    </div>
  );
}
