import React, { useEffect, useState } from 'react';
import { GraduationCap, Briefcase, Bike, Store, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { Modal, Button } from './ui';
import { useCampusKart } from '../lib/store';
import { apiRequest } from '../lib/api';
import type { UserRole } from '../lib/types';

export function AuthGateModal() {
  const {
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

  const [role, setRole] = useState<UserRole>(authModalRole === 'faculty' ? 'faculty' : authModalRole === 'delivery_partner' ? 'delivery_partner' : 'student');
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
      setRole(
        authModalRole === 'faculty' || authModalRole === 'delivery_partner' || authModalRole === 'vendor'
          ? authModalRole
          : 'student'
      );
      setCollegeId(activeCollege?.id || colleges[0]?.id || '');
      setError('');
    }
  }, [authModalOpen, authModalRole, activeCollege?.id, colleges]);

  const targetCollege = colleges.find((c) => c.id === collegeId) || activeCollege;
  const allowedDomains = (targetCollege?.emailDomains || []).map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  const isCustomerRole = role === 'student' || role === 'faculty';

  const checkDomainMatch = (em: string) => {
    const clean = em.trim().toLowerCase();
    const dom = clean.split('@')[1] || '';
    if (!dom || allowedDomains.length === 0) return true;
    return allowedDomains.some((d) => dom === d || dom.endsWith(`.${d}`));
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!emailInput.trim() || !passwordInput) {
      setError('Enter both email address and password.');
      return;
    }
    if (isCustomerRole && allowedDomains.length > 0 && !checkDomainMatch(emailInput)) {
      setError(
        `Only ${targetCollege?.name || 'university'} email addresses (${allowedDomains.map((d) => '@' + d).join(', ')}) can sign in as a customer.`
      );
      return;
    }
    setAuthSubmitting(true);
    try {
      const u =
        authMode === 'signup'
          ? await handleEmailSignUp(emailInput, passwordInput, nameInput)
          : await handleEmailSignIn(emailInput, passwordInput);
      if (u) {
        setPasswordInput('');
        if (role === 'vendor') {
          closeAuthModal();
          window.history.pushState({}, '', '/vendor');
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      }
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!authUser) {
      const u = await handleGoogleSignIn();
      if (!u) return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/auth/onboard', {
        method: 'POST',
        body: JSON.stringify({
          collegeId,
          role,
          collegeIdNumber: collegeIdNumber.trim().toUpperCase(),
          department: department.trim(),
          phone: phone.trim(),
          emergencyContact: emergencyContact.trim(),
          deliveryMode,
        }),
      });
      await selectCollege(collegeId);
      await refreshMe();
      toast('Profile submitted for verification', 'success', res.message);
      closeAuthModal();
    } catch (err: any) {
      setError(err?.message || 'Could not submit verification details.');
    } finally {
      setSubmitting(false);
    }
  };

  const roleTabs = [
    { id: 'student' as UserRole, label: 'Student', icon: GraduationCap, desc: 'College ID' },
    { id: 'faculty' as UserRole, label: 'Faculty', icon: Briefcase, desc: 'Employee ID' },
    { id: 'delivery_partner' as UserRole, label: 'Rider', icon: Bike, desc: 'Delivery Partner' },
    { id: 'vendor' as UserRole, label: 'Shop Owner', icon: Store, desc: 'Own Email ID' },
  ];
  const isVendorMode = role === 'vendor';
  const exampleDomain = allowedDomains[0] || 'paruluniversity.ac.in';

  return (
    <Modal
      open={authModalOpen}
      onClose={closeAuthModal}
      title={authUser ? (isVendorMode ? 'Continue as Shop Owner' : 'Verify Your Campus Identity') : (isVendorMode ? 'Shop & Restaurant Owner Sign In' : 'Sign in to CampusKart')}
      subtitle={
        isVendorMode
          ? 'Sign in or create an account with ANY personal or business email — no College ID required'
          : isCustomerRole
          ? `Use your verified @${exampleDomain} email address for ${targetCollege?.name || 'your university'}`
          : 'Works with Email/Password (APKs & browsers) or Google Sign-In'
      }
      maxWidth="max-w-xl"
    >
      {/* Step 1: Email/Password OR Google Sign-In */}
      {!authUser ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {roleTabs.map((t) => {
              const Icon = t.icon;
              const active = role === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRole(t.id)}
                  className={`rounded-2xl border p-2.5 text-left transition cursor-pointer ${
                    active
                      ? isVendorMode && t.id === 'vendor'
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10'
                        : 'border-orange-500 bg-orange-50 dark:bg-orange-500/10'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? (t.id === 'vendor' ? 'text-indigo-600 dark:text-indigo-400' : 'text-orange-600 dark:text-orange-400') : 'text-slate-400'}`} />
                  <div className="text-xs font-bold mt-1.5 text-slate-900 dark:text-white">{t.label}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">{t.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Email & Password Sign In / Sign Up */}
          <form onSubmit={handleEmailAuthSubmit} className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => { setAuthMode('signin'); setError(''); }}
                className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                  authMode === 'signin' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                }`}
              >
                Sign In with Email
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('signup'); setError(''); }}
                className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                  authMode === 'signup' ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'
                }`}
              >
                Create Account
              </button>
            </div>

            {authMode === 'signup' && (
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Full Name (optional)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
              />
            )}

            {isCustomerRole && colleges.length > 0 && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  University (requires @{exampleDomain} email)
                </label>
                <select
                  value={collegeId}
                  onChange={(e) => { setCollegeId(e.target.value); setError(''); }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold outline-none focus:border-orange-500"
                >
                  {colleges.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (@{(c.emailDomains || ['college.ac.in'])[0]})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <input
              type="email"
              required
              autoComplete="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder={isVendorMode ? 'shopowner@gmail.com' : `you@${exampleDomain}`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />

            <input
              type="password"
              required
              minLength={6}
              autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder="Password (min 6 characters)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
            />

            {error && (
              <div role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-semibold">{error}</div>
            )}

            <Button type="submit" variant={isVendorMode ? 'indigo' : 'primary'} size="lg" className="w-full" disabled={authSubmitting}>
              {authSubmitting
                ? (authMode === 'signup' ? 'Creating Account...' : 'Signing In...')
                : (authMode === 'signup' ? 'Create Account & Continue' : 'Sign In')}
            </Button>

            {authMode === 'signin' && (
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
              if (u && (isVendorMode || profile?.verificationStatus === 'verified')) {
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
            {isVendorMode ? 'No college email or ID needed for shops.' : 'Students/faculty submit College ID after login.'}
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {roleTabs.map((t) => {
              const Icon = t.icon;
              const active = role === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setRole(t.id)}
                  className={`rounded-2xl border p-2.5 text-center transition cursor-pointer ${
                    active
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  <Icon className="h-4 w-4 mx-auto" />
                  <div className="text-[11px] font-bold mt-1">{t.label}</div>
                </button>
              );
            })}
          </div>

          {isVendorMode ? (
            <div className="space-y-4">
              <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 p-4 text-xs text-indigo-900 dark:text-indigo-200">
                You are signed in with your own email (<strong>{authUser.email}</strong>). No College ID or institutional email is required for shop &amp; restaurant owners.
              </div>
              <Button
                type="button"
                variant="indigo"
                size="lg"
                className="w-full"
                onClick={() => {
                  closeAuthModal();
                  window.history.pushState({}, '', '/vendor');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }}
              >
                <Store className="h-4 w-4" /> Continue to Vendor Studio &amp; Add Shop
              </Button>
            </div>
          ) : (
          <>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Institution / College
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
                {role === 'faculty' ? 'Faculty / Employee ID *' : 'College ID / Enrollment No. *'}
              </label>
              <input
                value={collegeIdNumber}
                onChange={(e) => setCollegeIdNumber(e.target.value.toUpperCase())}
                placeholder={role === 'faculty' ? targetCollege?.facultyIdExample || 'PUF1048' : targetCollege?.idExample || 'PU23CSE1042'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-mono outline-none focus:border-orange-500"
                required
              />
              {targetCollege && (
                <div className="text-[10px] text-slate-500 mt-1">
                  Format example: <span className="font-mono font-semibold">{role === 'faculty' ? targetCollege.facultyIdExample : targetCollege.idExample}</span>
                </div>
              )}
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
                placeholder={role === 'faculty' ? 'CSE Department' : 'Tagore Bhavan / CSE'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
              />
            </div>
            {role === 'delivery_partner' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Approved Delivery Mode
                </label>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm outline-none focus:border-orange-500"
                >
                  <option value="bicycle">Bicycle (Campus Eco)</option>
                  <option value="ev_scooter">EV Scooter</option>
                  <option value="walk">On Foot (Short Zone)</option>
                  <option value="bike">Motorbike</option>
                </select>
              </div>
            )}
          </div>

          {role === 'delivery_partner' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Emergency Contact (Name & Phone) *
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

          <div className="flex items-center justify-between pt-2">
            <div className="text-[11px] text-slate-500">
              Shop owner? Select <strong>Shop Owner</strong> above.
            </div>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit for Verification'}
            </Button>
          </div>
          </>
          )}
        </form>
      )}
    </Modal>
  );
}
