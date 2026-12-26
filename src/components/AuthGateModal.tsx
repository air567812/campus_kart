import React, { useEffect, useState } from 'react';
import { GraduationCap, Briefcase, Bike, Store, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { Modal, Button } from './ui';
import { useCampusKart } from '../lib/store';
import { apiRequest } from '../lib/api';
import type { UserRole } from '../lib/types';

/**
 * Role-isolated authentication modal.
 * Each CampusKart app opens strictly into its OWN login experience — no 4-option role selector!
 */
export function AuthGateModal() {
  const {
    route,
    authModalOpen,
    closeAuthModal,
    authModalRole,
    authUser,
    profile,
    colleges,
    activeCollege,
    selectCollege,
    handleGoogleSignIn,
    handleEmailSignIn,
    handleEmailSignUp,
    handlePasswordReset,
    handleSignOut,
    refreshMe,
    toast,
  } = useCampusKart();

  // Derive strict app context from current route (or explicit authModalRole on Hub)
  const appScope: 'customer' | 'rider' | 'vendor' | 'super_admin' | 'college_admin' =
    route.startsWith('/rider') || authModalRole === 'delivery_partner'
      ? 'rider'
      : route.startsWith('/vendor') || authModalRole === 'vendor'
      ? 'vendor'
      : route.startsWith('/super-admin') || authModalRole === 'super_admin'
      ? 'super_admin'
      : route.startsWith('/admin') || authModalRole === 'college_admin'
      ? 'college_admin'
      : 'customer';

  const [customerType, setCustomerType] = useState<'student' | 'faculty'>(
    authModalRole === 'faculty' ? 'faculty' : 'student'
  );
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [collegeId, setCollegeId] = useState(activeCollege?.id || '');
  const [collegeIdNumber, setCollegeIdNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'bicycle' | 'ev_scooter' | 'walk' | 'bike'>('bicycle');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authModalOpen) {
      setCustomerType(authModalRole === 'faculty' ? 'faculty' : 'student');
      setCollegeId(activeCollege?.id || colleges[0]?.id || '');
      setError('');
    }
  }, [authModalOpen, authModalRole, activeCollege?.id, colleges]);

  const effectiveRole: UserRole =
    appScope === 'rider'
      ? 'delivery_partner'
      : appScope === 'vendor'
      ? 'vendor'
      : appScope === 'super_admin'
      ? 'super_admin'
      : appScope === 'college_admin'
      ? 'college_admin'
      : customerType;

  const targetCollege = colleges.find((c) => c.id === collegeId) || activeCollege;
  const exampleDomain = targetCollege?.emailDomains?.[0] || 'paruluniversity.ac.in';
  const isAdminScope = appScope === 'super_admin' || appScope === 'college_admin';
  const isVendorScope = appScope === 'vendor';
  const isRiderScope = appScope === 'rider';
  const isCustomerScope = appScope === 'customer';

  const title = authUser
    ? isVendorScope
      ? 'Continue to Vendor Studio'
      : isAdminScope
      ? appScope === 'super_admin'
        ? 'CampusKart Super Admin'
        : 'CampusKart College Admin'
      : isRiderScope
      ? 'Complete Rider Registration'
      : 'Complete Campus Verification'
    : isVendorScope
    ? 'Vendor Studio Sign In'
    : isRiderScope
    ? 'CampusKart Rider Login'
    : appScope === 'super_admin'
    ? 'Super Admin Authentication'
    : appScope === 'college_admin'
    ? 'College Admin Authentication'
    : 'CampusKart Customer Login';

  const subtitle = isVendorScope
    ? 'Sign in with your own personal or business email — no university ID required.'
    : isRiderScope
    ? 'Dedicated delivery partner access for your selected university.'
    : isAdminScope
    ? 'Authorized administrator credentials required.'
    : `Students & faculty sign in using your verified @${exampleDomain} university email.`;

  const btnVariant = isVendorScope
    ? 'indigo'
    : isRiderScope
    ? 'emerald'
    : isAdminScope
    ? 'secondary'
    : 'primary';

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!emailInput.trim() || !passwordInput) {
      setError('Enter both email address and password.');
      return;
    }
    // Client-side helpful pre-check for Customer university domain (server ALWAYS re-validates!)
    if (isCustomerScope && authMode === 'signup' && targetCollege?.emailDomains?.length) {
      const domain = (emailInput.trim().toLowerCase().split('@')[1] || '');
      const ok = targetCollege.emailDomains.some((d) => domain === d.toLowerCase() || domain.endsWith(`.${d.toLowerCase()}`));
      if (!ok) {
        setError(`Only verified ${targetCollege.shortName} email addresses (${targetCollege.emailDomains.map((d) => '@' + d).join(', ')}) are allowed for Customer registration.`);
        return;
      }
    }

    setAuthSubmitting(true);
    try {
      const u =
        authMode === 'signup'
          ? await handleEmailSignUp(emailInput, passwordInput, nameInput)
          : await handleEmailSignIn(emailInput, passwordInput);
      if (u) {
        setPasswordInput('');
        if (isVendorScope || isAdminScope) {
          closeAuthModal();
        }
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!authUser) return;
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/onboard', {
        method: 'POST',
        body: JSON.stringify({
          collegeId,
          role: effectiveRole,
          collegeIdNumber: collegeIdNumber.trim().toUpperCase(),
          department: department.trim(),
          phone: phone.trim(),
          emergencyContact: emergencyContact.trim(),
          deliveryMode,
        }),
      });
      await selectCollege(collegeId);
      await refreshMe();
      toast('Profile submitted!', 'success', res.message);
      closeAuthModal();
    } catch (err: any) {
      setError(err?.message || 'Could not submit verification details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={authModalOpen} onClose={closeAuthModal} title={title} subtitle={subtitle} maxWidth="max-w-md">
      {!authUser ? (
        <div className="space-y-4">
          {/* App Identity Badge — NO 4-role selector */}
          <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 text-xs">
            {isVendorScope && <Store className="h-4 w-4 text-indigo-600 shrink-0" />}
            {isRiderScope && <Bike className="h-4 w-4 text-emerald-600 shrink-0" />}
            {isAdminScope && <ShieldCheck className="h-4 w-4 text-slate-700 dark:text-slate-200 shrink-0" />}
            {isCustomerScope && <GraduationCap className="h-4 w-4 text-orange-500 shrink-0" />}
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {isVendorScope
                ? 'Vendor Studio · Restaurant & Shop Access'
                : isRiderScope
                ? 'Delivery Partner · Dedicated Rider Access'
                : appScope === 'super_admin'
                ? 'Super Admin Console · Headquarters'
                : appScope === 'college_admin'
                ? 'College Admin Console · University Portal'
                : `Customer App · ${targetCollege?.name || 'University'}`}
            </span>
          </div>

          {/* Only inside Customer App: Student vs Faculty toggle */}
          {isCustomerScope && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setCustomerType('student')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                  customerType === 'student' ? 'bg-white dark:bg-slate-900 text-orange-600 shadow-sm' : 'text-slate-500'
                }`}
              >
                <GraduationCap className="h-3.5 w-3.5" /> Student
              </button>
              <button
                type="button"
                onClick={() => setCustomerType('faculty')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                  customerType === 'faculty' ? 'bg-white dark:bg-slate-900 text-orange-600 shadow-sm' : 'text-slate-500'
                }`}
              >
                <Briefcase className="h-3.5 w-3.5" /> Faculty
              </button>
            </div>
          )}

          {/* Email & Password form */}
          <form onSubmit={handleEmailAuthSubmit} className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            {!isAdminScope && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => { setAuthMode('signin'); setError(''); }}
                  className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                    authMode === 'signin' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => { setAuthMode('signup'); setError(''); }}
                  className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                    authMode === 'signup' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                  }`}
                >
                  Register
                </button>
              </div>
            )}

            {isCustomerScope && colleges.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">University</label>
                <select
                  value={collegeId}
                  onChange={(e) => setCollegeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm outline-none focus:border-orange-500"
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.city})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {authMode === 'signup' && !isAdminScope && (
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Full Name"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
              />
            )}

            <input
              type="email"
              required
              autoComplete="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder={
                isCustomerScope
                  ? `you@${exampleDomain}`
                  : isVendorScope
                  ? 'shopowner@gmail.com'
                  : isAdminScope
                  ? 'admin@university.ac.in'
                  : 'rider@email.com'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />

            <input
              type="password"
              required
              minLength={6}
              autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Password (min 6 characters)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />

            {error && (
              <div role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-start gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" variant={btnVariant} size="lg" className="w-full" disabled={authSubmitting}>
              {authSubmitting
                ? authMode === 'signup'
                  ? 'Creating Account...'
                  : 'Signing In...'
                : authMode === 'signup' && !isAdminScope
                ? 'Create Account & Continue'
                : 'Sign In'}
            </Button>

            {(authMode === 'signin' || isAdminScope) && (
              <div className="text-right">
                <button
                  type="button"
                  onClick={() => handlePasswordReset(emailInput)}
                  className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            )}
          </form>

          <div className="flex items-center gap-3 text-[11px] font-bold text-slate-400">
            <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            OR
            <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
          </div>

          <Button
            size="md"
            variant="outline"
            className="w-full"
            onClick={async () => {
              const u = await handleGoogleSignIn();
              if (u && (isVendorScope || isAdminScope || profile?.verificationStatus === 'verified')) {
                closeAuthModal();
              }
            }}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </Button>
          <div className="text-[11px] text-center text-slate-500 flex items-center justify-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            {isCustomerScope
              ? `Requires verified @${exampleDomain} domain`
              : isVendorScope
              ? 'Personal or business email accepted'
              : isAdminScope
              ? 'Protected by role-based access control'
              : 'University admin approval required for riders'}
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmitProfile} className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 p-3">
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="text-xs min-w-0">
                <div className="font-bold text-emerald-950 dark:text-emerald-100 truncate">{authUser.displayName || authUser.email}</div>
                <div className="text-emerald-700 dark:text-emerald-300 truncate">{authUser.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="shrink-0 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 hover:underline cursor-pointer"
            >
              Switch ID
            </button>
          </div>

          {isVendorScope ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 p-3.5 text-xs text-indigo-900 dark:text-indigo-200">
                Signed in as <strong>{authUser.email}</strong>. Continue to register or manage your shop inside Vendor Studio.
              </div>
              <Button type="button" variant="indigo" size="lg" className="w-full" onClick={closeAuthModal}>
                <Store className="h-4 w-4" /> Enter Vendor Studio
              </Button>
            </div>
          ) : isAdminScope ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 p-3.5 text-xs text-slate-700 dark:text-slate-200">
                Signed in as <strong>{authUser.email}</strong>. Access is granted strictly by server-verified administrator role.
              </div>
              <Button type="button" variant="secondary" size="lg" className="w-full" onClick={closeAuthModal}>
                Continue to Admin Console
              </Button>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  University / Campus
                </label>
                <select
                  value={collegeId}
                  onChange={(e) => setCollegeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                  required
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.city}, {c.state}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {effectiveRole === 'faculty' ? 'Faculty / Employee ID *' : 'College ID / Enrollment No. *'}
                  </label>
                  <input
                    value={collegeIdNumber}
                    onChange={(e) => setCollegeIdNumber(e.target.value.toUpperCase())}
                    placeholder={effectiveRole === 'faculty' ? targetCollege?.facultyIdExample || 'PUF1048' : targetCollege?.idExample || 'PU23CSE1042'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono outline-none focus:border-orange-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mobile Number *
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                    required
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Department / Hostel
                  </label>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder={effectiveRole === 'faculty' ? 'CSE Department' : 'H5 Sarojini / CSE'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                  />
                </div>
                {isRiderScope && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Delivery Mode
                    </label>
                    <select
                      value={deliveryMode}
                      onChange={(e) => setDeliveryMode(e.target.value as any)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                    >
                      <option value="bicycle">Bicycle</option>
                      <option value="ev_scooter">EV Scooter</option>
                      <option value="walk">On Foot</option>
                      <option value="bike">Motorbike</option>
                    </select>
                  </div>
                )}
              </div>

              {isRiderScope && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Emergency Contact (Name &amp; Phone) *
                  </label>
                  <input
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder="Parent / Warden — +91 98XXXXXXXX"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                    required
                  />
                </div>
              )}

              {error && (
                <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" variant={btnVariant} className="w-full" size="lg" disabled={submitting}>
                {submitting ? 'Submitting...' : isRiderScope ? 'Submit Rider Application' : 'Complete Verification'}
              </Button>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
