import React, { useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  Bike,
  Store,
  ShieldCheck,
  ArrowRight,
  MapPin,
  Download,
  Building2,
  CheckCircle2,
} from 'lucide-react';
import { BrandMark, Button, Card, ThemeToggle } from '../components/ui';
import { useCampusKart } from '../lib/store';

export function LandingHub() {
  const { colleges, activeCollege, selectCollege, navigate, authUser, profile, handleSignOut } = useCampusKart();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return colleges;
    return colleges.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q) ||
        (c.emailDomains || []).some((d) => d.toLowerCase().includes(q))
    );
  }, [colleges, search]);

  const role = profile?.role;
  const isSuper = role === 'super_admin';
  const isCollegeAdmin = role === 'college_admin';

  // Authorized apps only when signed in; independent app entry links when signed out
  const allApps = [
    {
      id: 'customer',
      path: '/app',
      title: 'CampusKart Customer',
      desc: 'Order food, snacks & daily essentials inside your university campus.',
      color: 'bg-orange-500 text-white',
      icon: ShoppingBag,
      allowed: !authUser || !profile || isSuper || role === 'student' || role === 'faculty',
    },
    {
      id: 'rider',
      path: '/rider',
      title: 'CampusKart Rider',
      desc: 'Dedicated delivery partner workspace with GPS & order navigation.',
      color: 'bg-emerald-600 text-white',
      icon: Bike,
      allowed: !authUser || !profile || isSuper || role === 'delivery_partner',
    },
    {
      id: 'vendor',
      path: '/vendor',
      title: 'Vendor Studio',
      desc: 'Manage restaurant orders, menu items, image OCR, UPI & FSSAI profile.',
      color: 'bg-indigo-600 text-white',
      icon: Store,
      allowed: !authUser || !profile || isSuper || role === 'vendor',
    },
    {
      id: 'college_admin',
      path: '/admin',
      title: 'College Admin',
      desc: 'Verify campus buildings, zones, shops, riders & university orders.',
      color: 'bg-slate-800 text-white',
      icon: ShieldCheck,
      allowed: isSuper || isCollegeAdmin,
    },
    {
      id: 'super_admin',
      path: '/super-admin',
      title: 'Super Admin',
      desc: 'Global multi-university control, domain rules, maps & analytics.',
      color: 'bg-slate-950 text-white',
      icon: ShieldCheck,
      allowed: isSuper,
    },
  ];

  const visibleApps = allApps.filter((a) => a.allowed);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandMark size="sm" subtitle="CampusKart Hub" />
          <div className="flex items-center gap-2 shrink-0">
            <Button size="sm" variant="outline" onClick={() => navigate('/downloads')}>
              <Download className="h-3.5 w-3.5" /> APKs
            </Button>
            <ThemeToggle />
            {authUser && (
              <Button size="sm" variant="ghost" onClick={handleSignOut}>
                Sign Out
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
        {/* Clean Hero */}
        <section className="space-y-4 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
            {authUser && profile
              ? `Welcome back, ${profile.displayName?.split(' ')[0] || 'User'}`
              : 'Multi-University Campus Delivery'}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {authUser && profile
              ? `Select an authorized workspace for ${activeCollege?.name || 'your campus'}. Clicking the CampusKart logo from any app brings you back here.`
              : 'Each CampusKart application runs independently with its own dedicated sign-in. Choose your app or select your university below.'}
          </p>
        </section>

        {/* Authorized Applications Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {authUser && profile ? 'Your Authorized Applications' : 'CampusKart Applications'}
            </h2>
            {authUser && profile && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> {profile.role.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleApps.map((app) => {
              const Icon = app.icon;
              return (
                <Card
                  key={app.id}
                  className="p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition cursor-pointer"
                >
                  <button
                    type="button"
                    onClick={() => navigate(app.path)}
                    className="text-left space-y-3 cursor-pointer"
                  >
                    <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${app.color}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-base text-slate-900 dark:text-white">{app.title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{app.desc}</p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
                      Open App <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                  </button>
                </Card>
              );
            })}
          </div>
        </section>

        {/* University Selection */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Select University</h2>
              <p className="text-xs text-slate-500">All shops, buildings, and orders are isolated per university.</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search university..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm outline-none focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((c) => {
              const selected = activeCollege?.id === c.id;
              return (
                <Card
                  key={c.id}
                  className={`p-4 flex flex-col justify-between gap-3 ${selected ? 'ring-2 ring-orange-500' : ''}`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-bold text-sm text-slate-900 dark:text-white">{c.name}</div>
                      {selected && (
                        <span className="text-[10px] font-bold text-orange-600 bg-orange-50 dark:bg-orange-500/10 px-2 py-0.5 rounded-full shrink-0">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {c.city}, {c.state}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {(c.emailDomains || []).map((d) => `@${d}`).join(', ')}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={selected ? 'primary' : 'outline'}
                    className="w-full"
                    onClick={async () => {
                      await selectCollege(c.id);
                      navigate(role === 'delivery_partner' ? '/rider' : role === 'vendor' ? '/vendor' : '/app');
                    }}
                  >
                    <Building2 className="h-3.5 w-3.5" /> Enter {c.shortName}
                  </Button>
                </Card>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
