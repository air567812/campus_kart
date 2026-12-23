import React, { useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  Bike,
  Store,
  ShieldCheck,
  ArrowRight,
  MapPin,
  Clock,
  BadgeCheck,
  Sparkles,
  Building2,
  CheckCircle2,
  Layers,
  Lock,
  Download,
} from 'lucide-react';
import { BrandMark, Button, Card, EcosystemNavBar, ThemeToggle } from '../components/ui';
import { useCampusKart } from '../lib/store';

export function LandingHub() {
  const { colleges, activeCollege, selectCollege, navigate, openAuthModal, authUser, profile } = useCampusKart();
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

  const apps = [
    {
      path: '/app',
      title: 'Customer App',
      role: 'Students & Faculty',
      desc: 'Search campus cafes, order food, late-night snacks, groceries & stationery with hostel-room drop & live OTP tracking.',
      accent: 'from-orange-500 to-rose-500',
      icon: ShoppingBag,
      cta: 'Launch Customer App',
      bullets: ['Student & Faculty separate logins', 'Hostel, block & room drop picker', 'Live 8-step order timeline'],
    },
    {
      path: '/rider',
      title: 'Delivery Partner App',
      role: 'Student Riders & Staff',
      desc: 'Work only during free hours. Toggle duty online, accept smart-dispatched orders, verify pickup/delivery OTPs & track earnings.',
      accent: 'from-emerald-500 to-teal-600',
      icon: Bike,
      cta: 'Open Rider App',
      bullets: ['Flexible online/pause duty', 'Smart proximity dispatch queue', 'Earnings, wallet & SOS safety'],
    },
    {
      path: '/vendor',
      title: 'Restaurant & Shop App',
      role: 'Campus Vendors',
      desc: 'Real-time kitchen order queue, instant accept/prep/ready flow, menu & inventory CRUD, variants, discounts & sales analytics.',
      accent: 'from-indigo-500 to-violet-600',
      icon: Store,
      cta: 'Open Vendor Studio',
      bullets: ['Own-email login & + Add Shop', 'Scan menu photo into orderable items', 'Peak hours & commission reports'],
    },
    {
      path: '/admin',
      title: 'Admin Console',
      role: 'Super Admin & College Admin',
      desc: 'Onboard new colleges, customize campus branding, approve IDs/vendors/riders, manage coupons, payouts, disputes & audit trails.',
      accent: 'from-slate-800 to-slate-950',
      icon: ShieldCheck,
      cta: 'Open Admin Console',
      bullets: ['Multi-college tenant isolation', 'ID, rider & vendor approvals', 'Payout & financial ledger audit'],
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <BrandMark size="sm" subtitle="Universal Campus Delivery" />
          <EcosystemNavBar />
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button size="sm" variant="outline" className="lg:hidden" onClick={() => navigate('/downloads')}>
              <Download className="h-3.5 w-3.5" /> App
            </Button>
            <ThemeToggle />
            {authUser ? (
              <Button size="sm" variant="outline" onClick={() => navigate('/app')}>
                {profile?.displayName?.split(' ')[0] || 'Account'}
              </Button>
            ) : (
              <Button size="sm" onClick={() => openAuthModal('student')}>
                Sign In
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-12 sm:pt-14 sm:pb-16 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5 animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full bg-orange-500/10 border border-orange-500/20 px-3 py-1 text-xs font-bold text-orange-600 dark:text-orange-400">
              <Sparkles className="h-3.5 w-3.5" /> Multi-College Hyperlocal Delivery Ecosystem
            </div>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.08]">
              Every Indian Campus. <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-500 to-rose-600">One Branded</span> Delivery Network.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Independent apps for students &amp; faculty, student delivery partners, and campus restaurants &amp; shops—isolated per university with verified College IDs, smart dispatch, and live OTP handovers.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Button size="lg" onClick={() => navigate('/app')}>
                Explore {activeCollege?.shortName || 'Campus'} <ArrowRight className="h-4 w-4" />
              </Button>
              <Button size="lg" variant="outline" onClick={() => openAuthModal('student')}>
                Student Login
              </Button>
              <Button size="lg" variant="outline" onClick={() => openAuthModal('faculty')}>
                Faculty Login
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-emerald-500" /> Strict Tenant Isolation</span>
              <span className="flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 text-sky-500" /> College ID Verified</span>
              <span className="flex items-center gap-1.5"><Layers className="h-3.5 w-3.5 text-orange-500" /> 3 Apps + Admin Portal</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl overflow-hidden shadow-2xl shadow-orange-500/15 border border-slate-200 dark:border-slate-800">
              <img src="/images/hero-cafe.jpg" alt="CampusKart food delivery spread" className="w-full h-[300px] sm:h-[380px] object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
                <div className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 py-3 shadow-lg">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-orange-500">Live Campuses</div>
                  <div className="text-lg font-extrabold text-slate-900 dark:text-white">{colleges.length} Universities Active</div>
                </div>
                <div className="rounded-2xl bg-emerald-600/95 text-white backdrop-blur-md px-4 py-3 shadow-lg">
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-85">Avg Campus Drop</div>
                  <div className="text-lg font-extrabold">12–22 mins</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* College Discovery */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Choose Your University Campus</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Search by college name, city, or institutional email domain.</p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Parul, IITGN, MSU, .ac.in..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm outline-none focus:border-orange-500 shadow-sm"
            />
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-5">
          {filtered.map((c) => {
            const isSelected = activeCollege?.id === c.id;
            return (
              <Card key={c.id} className={`overflow-hidden flex flex-col group transition hover:-translate-y-0.5 hover:shadow-lg ${isSelected ? 'ring-2 ring-orange-500' : ''}`}>
                <div className="h-36 relative overflow-hidden shrink-0">
                  <img src={c.bannerUrl || '/images/hero-cafe.jpg'} alt={c.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                  <span
                    className="absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow"
                    style={{ backgroundColor: c.brandPrimary || '#FF5B22' }}
                  >
                    {c.subscriptionPlan}
                  </span>
                  <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                    <div className="font-extrabold text-lg leading-tight">{c.name}</div>
                    <div className="text-xs opacity-90 flex items-center gap-1 mt-0.5">
                      <MapPin className="h-3 w-3" /> {c.city}, {c.state}
                    </div>
                  </div>
                </div>
                <div className="p-4 flex flex-col flex-1 gap-3">
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {c.operatingHours}
                    </span>
                    <span className="rounded-lg bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-300">
                      Student {c.studentDiscountPct}% Off
                    </span>
                    {c.facultyFreeDelivery && (
                      <span className="rounded-lg bg-sky-500/10 px-2 py-1 text-sky-700 dark:text-sky-300">
                        Faculty Free Delivery
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    ID Format: <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{c.idExample}</span> · Domain:{' '}
                    <span className="font-mono">{c.emailDomains?.[0] || 'verified ID'}</span>
                  </div>
                  <Button
                    className="w-full mt-auto"
                    variant={isSelected ? 'primary' : 'secondary'}
                    onClick={async () => {
                      await selectCollege(c.id);
                      navigate('/app');
                    }}
                  >
                    <Building2 className="h-4 w-4" /> Enter {c.shortName} CampusKart
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Four Applications Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="mb-6">
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">Independent Ecosystem Apps</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Four specialized experiences working together in real time across every campus.</p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
          {apps.map((app) => {
            const Icon = app.icon;
            return (
              <Card key={app.path} className="p-5 flex flex-col justify-between hover:shadow-lg transition">
                <div>
                  <div className={`h-11 w-11 rounded-2xl bg-gradient-to-br ${app.accent} flex items-center justify-center text-white shadow-lg mb-4`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{app.role}</div>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">{app.title}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">{app.desc}</p>
                  <ul className="mt-4 space-y-1.5">
                    {app.bullets.map((b) => (
                      <li key={b} className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
                <Button variant="outline" className="w-full mt-5" onClick={() => navigate(app.path)}>
                  {app.cta} <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Unified Android App Download CTA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-14">
        <Card className="p-6 sm:p-8 bg-gradient-to-r from-slate-900 via-slate-900 to-orange-950 text-white border-0 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5 max-w-xl">
            <div className="text-[11px] font-bold uppercase tracking-wider text-orange-400">Android Apps · v1.1.0</div>
            <h2 className="text-2xl font-extrabold">Install CampusKart Directly on Your Phone</h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Grab all three independent signed APKs—Customer, Delivery Partner, and Vendor Studio (with own-email login, + Add Shop &amp; Add Menu by Image).
            </p>
          </div>
          <Button size="lg" className="shrink-0" onClick={() => navigate('/downloads')}>
            <Download className="h-4 w-4" /> Download App (3 APKs)
          </Button>
        </Card>
      </section>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <BrandMark size="sm" />
          <div className="flex items-center gap-4">
            <a href="/api/docs" target="_blank" rel="noopener noreferrer" className="hover:text-orange-500 font-semibold">API Docs</a>
            <button onClick={() => navigate('/admin')} className="hover:text-orange-500 font-semibold cursor-pointer">Admin Portal</button>
            <span>© {new Date().getFullYear()} CampusKart Ecosystem</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
