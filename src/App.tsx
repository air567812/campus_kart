import React, { Suspense, lazy } from 'react';
import { CampusKartProvider, useCampusKart } from './lib/store';
import { AuthGateModal } from './components/AuthGateModal';

const LandingHub = lazy(() => import('./apps/LandingHub').then((m) => ({ default: m.LandingHub })));
const CustomerApp = lazy(() => import('./apps/CustomerApp').then((m) => ({ default: m.CustomerApp })));
const RiderApp = lazy(() => import('./apps/RiderApp').then((m) => ({ default: m.RiderApp })));
const VendorApp = lazy(() => import('./apps/VendorApp').then((m) => ({ default: m.VendorApp })));
const AdminPortal = lazy(() => import('./apps/AdminPortal').then((m) => ({ default: m.AdminPortal })));
const DownloadAppsPage = lazy(() => import('./apps/DownloadAppsPage').then((m) => ({ default: m.DownloadAppsPage })));

function AppRouter() {
  const { route } = useCampusKart();

  let page = <LandingHub />;
  if (route.startsWith('/app')) page = <CustomerApp />;
  else if (route.startsWith('/rider')) page = <RiderApp />;
  else if (route.startsWith('/vendor')) page = <VendorApp />;
  else if (route.startsWith('/super-admin')) page = <AdminPortal portalMode="super_admin" />;
  else if (route.startsWith('/admin')) page = <AdminPortal portalMode="college_admin" />;
  else if (route.startsWith('/downloads')) page = <DownloadAppsPage />;

  return (
    <>
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
            <div className="flex flex-col items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 animate-pulse" />
              <div className="text-xs font-semibold text-slate-500">Loading CampusKart...</div>
            </div>
          </div>
        }
      >
        {page}
      </Suspense>
      <AuthGateModal />
    </>
  );
}

export function App() {
  return (
    <CampusKartProvider>
      <AppRouter />
    </CampusKartProvider>
  );
}
export default App;
