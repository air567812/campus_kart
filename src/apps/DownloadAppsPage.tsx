import React from 'react';
import {
  Download,
  ShoppingBag,
  Bike,
  Store,
  ShieldCheck,
  Smartphone,
  CheckCircle2,
  ArrowRight,
  Mail,
  Sparkles,
} from 'lucide-react';
import { BrandMark, Button, Card, EcosystemNavBar, ThemeToggle } from '../components/ui';
import { useCampusKart } from '../lib/store';

const APKS = [
  {
    name: 'CampusKart Customer App',
    pkg: 'in.campuskart.customer',
    version: 'v1.3.0',
    size: 'Android 7–15',
    audience: 'Students & Faculty',
    href: '/downloads/CampusKart-Customer.apk',
    previewRoute: '/app',
    accent: 'from-orange-500 to-rose-500',
    btnVariant: 'primary' as const,
    icon: ShoppingBag,
    highlights: [
      'Dedicated Customer login with university email check',
      'Pure Veg shops + Veg / Non-Veg switch everywhere',
      'Order Again, Campus Map & single Profile tab',
      'Pull-to-refresh & live delivery tracking',
    ],
  },
  {
    name: 'CampusKart Delivery Partner',
    pkg: 'in.campuskart.rider',
    version: 'v1.3.0',
    size: 'Android 7–15',
    audience: 'Student Riders & Staff',
    href: '/downloads/CampusKart-Rider.apk',
    previewRoute: '/rider',
    accent: 'from-emerald-500 to-teal-600',
    btnVariant: 'emerald' as const,
    icon: Bike,
    highlights: [
      'Dedicated Rider login (no Customer/Vendor tabs)',
      'Live GPS broadcasting while online',
      'Interactive campus pickup/drop map & OTP handover',
      'Earnings wallet, SOS & pull-to-refresh',
    ],
  },
  {
    name: 'CampusKart Vendor Studio',
    pkg: 'in.campuskart.vendor',
    version: 'v1.3.0',
    size: 'Android 7–15',
    audience: 'Restaurants, Stalls & Shops',
    href: '/downloads/CampusKart-Vendor.apk',
    previewRoute: '/vendor',
    accent: 'from-indigo-500 to-violet-600',
    btnVariant: 'indigo' as const,
    icon: Store,
    highlights: [
      'Dedicated Vendor login with own email ID',
      'Mandatory UPI handle & 14-digit FSSAI validation',
      'Compressed Camera/Gallery Add Menu by Image OCR',
      'Logout confirmation & pull-to-refresh',
    ],
  },
  {
    name: 'CampusKart Super Admin',
    pkg: 'in.campuskart.admin',
    version: 'v1.3.0',
    size: 'Android 7–15',
    audience: 'Headquarters & Platform Admins',
    href: '/downloads/CampusKart-SuperAdmin.apk',
    previewRoute: '/super-admin',
    accent: 'from-slate-800 to-slate-950',
    btnVariant: 'secondary' as const,
    icon: ShieldCheck,
    highlights: [
      'Dedicated Super Admin authentication screen',
      'Multi-university & email domain management',
      'Satellite campus map & building pin verification',
      'Order monitoring, approvals & pull-to-refresh',
    ],
  },
];

export function DownloadAppsPage() {
  const { navigate } = useCampusKart();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-16 overflow-x-hidden">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          <BrandMark subtitle="Download Android APKs" />
          <EcosystemNavBar />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button size="sm" variant="outline" onClick={() => navigate('/')}>
              Hub
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {/* Hero */}
        <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-orange-950 text-white p-6 sm:p-10 shadow-xl border border-slate-800">
          <div className="max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-xs font-bold text-orange-300">
              <Smartphone className="h-3.5 w-3.5" /> Official Android Apps · v1.3.0 · Target SDK 35
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              Download All Four CampusKart Apps
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Each app opens directly into its own independent login with a unique package ID, launcher icon, camera/GPS permissions, and pull-to-refresh.
            </p>
            <div className="flex flex-wrap gap-3 text-xs font-semibold text-slate-200 pt-1">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-emerald-400" /> Signed v2 &amp; v3 APK</span>
              <span className="inline-flex items-center gap-1.5"><Sparkles className="h-4 w-4 text-amber-400" /> Camera &amp; GPS Ready</span>
              <span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4 text-indigo-400" /> Role-Isolated Logins</span>
            </div>
          </div>
        </section>

        {/* Four APK Cards */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {APKS.map((app) => {
            const Icon = app.icon;
            return (
              <Card key={app.pkg} className="p-5 flex flex-col justify-between hover:shadow-lg transition">
                <div>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className={`h-12 w-12 rounded-2xl bg-gradient-to-br ${app.accent} flex items-center justify-center text-white shadow-lg`}>
                      <Icon className="h-6 w-6" />
                    </div>
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                      {app.version} · {app.size}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{app.audience}</div>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">{app.name}</h2>
                  <div className="font-mono text-[10px] text-slate-400 mt-1">{app.pkg}</div>
                  <ul className="mt-4 space-y-2">
                    {app.highlights.map((h) => (
                      <li key={h} className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 space-y-2">
                  <a
                    href={app.href}
                    download
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-sm transition active:scale-[0.98] ${
                      app.btnVariant === 'emerald'
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : app.btnVariant === 'indigo'
                        ? 'bg-indigo-600 hover:bg-indigo-700'
                        : 'bg-orange-500 hover:bg-orange-600'
                    }`}
                  >
                    <Download className="h-4 w-4" /> Download APK
                  </a>
                  <Button variant="ghost" size="sm" className="w-full" onClick={() => navigate(app.previewRoute)}>
                    Open Web App <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </section>

        {/* Quick Install Instructions */}
        <Card className="p-6 space-y-3">
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">How to Install on Android</h3>
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600 dark:text-slate-300">
            <li className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
              <div className="font-extrabold text-slate-900 dark:text-white mb-1">1. Tap Download</div>
              Download any of the three signed APKs directly to your Android phone.
            </li>
            <li className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
              <div className="font-extrabold text-slate-900 dark:text-white mb-1">2. Allow Install</div>
              Open the downloaded file and allow <em>Install unknown apps</em> for your browser if prompted.
            </li>
            <li className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
              <div className="font-extrabold text-slate-900 dark:text-white mb-1">3. Side-by-Side</div>
              All three apps use distinct package IDs and update cleanly over v1.0.0.
            </li>
            <li className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3.5">
              <div className="font-extrabold text-slate-900 dark:text-white mb-1">4. Sign In</div>
              Shop owners can use any personal/business email ID. Google Sign-In opens your device browser for security.
            </li>
          </ol>
        </Card>
      </main>
    </div>
  );
}
