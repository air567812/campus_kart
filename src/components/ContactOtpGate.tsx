import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Lock,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { reloadCurrentUser, sendVerificationEmail } from '../lib/firebase';
import { useCampusKart } from '../lib/store';
import type { OtpStatus, UserRole } from '../lib/types';

interface ContactOtpGateProps {
  appName: string;
  role: UserRole;
  subtitle?: string;
  children: React.ReactNode;
}

interface SendOtpResponse {
  ok: boolean;
  channel: 'email' | 'phone';
  target: string;
  mode: 'live' | 'sandbox';
  expiresInSec: number;
  sandboxOtp?: string;
  notice?: string;
}

export function ContactOtpGate({ appName, role, subtitle, children }: ContactOtpGateProps) {
  const {
    authUser,
    authLoading,
    profile,
    otpStatus,
    setOtpStatus,
    refreshMe,
    openAuthModal,
    handleSignOut,
    navigate,
    toast,
  } = useCampusKart();

  // Real Email verification (Firebase inbox link + optional Resend/SendGrid OTP)
  const [emailLinkSent, setEmailLinkSent] = useState(false);
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailCode, setEmailCode] = useState('');
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailBusy, setEmailBusy] = useState(false);

  // Real Phone SMS OTP (MSG91 / Twilio) or Save Phone while gateway pending
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [phoneBusy, setPhoneBusy] = useState(false);

  useEffect(() => {
    const prefill = (otpStatus?.verifiedPhone || profile?.phone || '').replace(/\D/g, '').slice(-10);
    if (prefill && !phoneInput) setPhoneInput(prefill);
  }, [otpStatus?.verifiedPhone, profile?.phone, phoneInput]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = setTimeout(() => setEmailCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [emailCooldown]);

  useEffect(() => {
    if (phoneCooldown <= 0) return;
    const t = setTimeout(() => setPhoneCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [phoneCooldown]);

  useEffect(() => {
    setEmailLinkSent(false);
    setEmailOtpSent(false);
    setEmailCode('');
    setPhoneOtpSent(false);
    setPhoneCode('');
  }, [authUser?.uid]);

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-sm text-sm font-medium text-slate-600 dark:text-slate-300">
          <RefreshCw className="w-4 h-4 animate-spin text-orange-500" />
          Checking verification status...
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-[78vh] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center mb-5">
            <Lock className="w-6 h-6" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-3">
            <ShieldCheck className="w-3.5 h-3.5 text-orange-500" />
            Protected Access
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {appName}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {subtitle ||
              'Sign in and confirm both your real Email ID and +91 Mobile Number before opening this app.'}
          </p>
          <div className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-orange-500 shrink-0" />
              <span>Step 1: Real Email verification (inbox link or Google)</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-orange-500 shrink-0" />
              <span>Step 2: Mobile Number (+91 SMS OTP when live gateway is active)</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openAuthModal(role)}
            className="mt-6 w-full rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-bold py-3.5 px-4 shadow-lg shadow-orange-600/20 transition cursor-pointer"
          >
            Sign In / Create Account
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to CampusKart Hub
          </button>
        </div>
      </div>
    );
  }

  if (!otpStatus) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-5 shadow-sm text-sm text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2 font-medium">
            <RefreshCw className="w-4 h-4 animate-spin text-orange-500" />
            Loading your verification status...
          </div>
          <button
            type="button"
            onClick={() => refreshMe()}
            className="text-xs font-semibold text-orange-600 hover:underline cursor-pointer"
          >
            Retry now
          </button>
        </div>
      </div>
    );
  }

  const canEnter = Boolean(otpStatus.canEnterApp ?? otpStatus.fullyVerified);
  if (canEnter) {
    return (
      <>
        {!otpStatus.phoneOtpVerified && otpStatus.phoneSaved && (
          <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  <strong>Email Verified</strong> ({otpStatus.verifiedEmail}) · Mobile saved (<strong>{otpStatus.verifiedPhone}</strong>) — SMS OTP verification will activate once MSG91 or Twilio is connected.
                </span>
              </div>
              <span className="rounded-full bg-amber-200/80 dark:bg-amber-800/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0">
                SMS Gateway Pending
              </span>
            </div>
          </div>
        )}
        {children}
      </>
    );
  }

  const completedSteps =
    (otpStatus.emailOtpVerified ? 1 : 0) +
    (otpStatus.phoneOtpVerified || (!otpStatus.smsProviderConfigured && otpStatus.phoneSaved) ? 1 : 0);

  // Step 1A: Send REAL verification link to user's actual email inbox via Firebase Auth
  const handleSendRealEmailLink = async () => {
    setEmailBusy(true);
    try {
      await sendVerificationEmail();
      setEmailLinkSent(true);
      setEmailCooldown(45);
      toast('Real verification email sent!', 'success', `Open ${authUser.email} (check Spam too) and click the link.`);
    } catch (err: any) {
      toast('Could not send verification email', 'error', err?.message || 'Try again in a moment.');
    } finally {
      setEmailBusy(false);
    }
  };

  // Step 1B: Reload Firebase token & sync real email_verified state to backend
  const handleCheckEmailVerified = async () => {
    setEmailBusy(true);
    try {
      const updated = await reloadCurrentUser();
      if (!updated?.emailVerified) {
        toast('Not verified yet', 'info', 'Click the link sent to your email inbox first, then tap Check Again.');
        return;
      }
      const res = await apiRequest<{ ok: boolean; otpStatus: OtpStatus }>('/api/auth/email/sync-verification', {
        method: 'POST',
      });
      setOtpStatus(res.otpStatus);
      toast('Email ID verified!', 'success', `${updated.email} confirmed.`);
      if (res.otpStatus.canEnterApp) {
        await refreshMe();
      }
    } catch (err: any) {
      toast('Could not verify email status', 'error', err?.message);
    } finally {
      setEmailBusy(false);
    }
  };

  // Step 2 (when SMS gateway is not configured yet): save real +91 mobile honestly so user is not locked out
  const handleSavePhoneAndContinue = async () => {
    const clean = phoneInput.replace(/\D/g, '').slice(-10);
    if (clean.length !== 10) {
      toast('Enter a valid 10-digit mobile number', 'error');
      return;
    }
    setPhoneBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; otpStatus: OtpStatus }>('/api/auth/phone/save', {
        method: 'POST',
        body: JSON.stringify({ phone: clean }),
      });
      setOtpStatus(res.otpStatus);
      await refreshMe();
      if (res.otpStatus.canEnterApp) {
        toast(`Mobile saved (+91${clean})`, 'success', 'Opening app — SMS OTP will activate once MSG91/Twilio is connected.');
      } else {
        toast(`Mobile saved (+91${clean})`, 'info', 'Now complete Step 1 (Real Email Verification) to open the app.');
      }
    } catch (err: any) {
      toast('Could not save mobile number', 'error', err?.message);
    } finally {
      setPhoneBusy(false);
    }
  };

  const sendOtp = async (channel: 'email' | 'phone') => {
    const target = channel === 'email' ? authUser.email || '' : phoneInput.trim();
    if (channel === 'phone' && target.replace(/\D/g, '').length < 10) {
      toast('Enter a valid 10-digit mobile number', 'error');
      return;
    }
    if (channel === 'email') setEmailBusy(true);
    else setPhoneBusy(true);
    try {
      const res = await apiRequest<SendOtpResponse>('/api/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({ channel, target }),
      });
      if (channel === 'email') {
        setEmailOtpSent(true);
        setEmailCooldown(30);
        toast('Email OTP sent', 'success', `Check your inbox at ${res.target}`);
      } else {
        setPhoneOtpSent(true);
        setPhoneCooldown(30);
        toast('SMS OTP sent', 'success', `Enter the 6-digit SMS code sent to ${res.target}`);
      }
    } catch (err: any) {
      toast(`Could not send ${channel} OTP`, 'error', err?.message);
    } finally {
      if (channel === 'email') setEmailBusy(false);
      else setPhoneBusy(false);
    }
  };

  const verifyOtp = async (channel: 'email' | 'phone') => {
    const code = (channel === 'email' ? emailCode : phoneCode).replace(/\D/g, '');
    if (code.length !== 6) {
      toast('Enter the 6-digit OTP code', 'error');
      return;
    }
    if (channel === 'email') setEmailBusy(true);
    else setPhoneBusy(true);
    try {
      const res = await apiRequest<{ ok: boolean; otpStatus: OtpStatus }>('/api/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ channel, code }),
      });
      setOtpStatus(res.otpStatus);
      if (channel === 'email') {
        setEmailCode('');
        toast('Email ID verified!', 'success');
      } else {
        setPhoneCode('');
        toast('Phone number verified!', 'success');
      }
      if (res.otpStatus.canEnterApp) {
        await refreshMe();
        toast(`Welcome to ${appName}`, 'success', 'Verification complete.');
      }
    } catch (err: any) {
      toast('Verification failed', 'error', err?.message);
    } finally {
      if (channel === 'email') setEmailBusy(false);
      else setPhoneBusy(false);
    }
  };

  return (
    <div className="min-h-[82vh] flex items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-400 px-3 py-1 text-xs font-bold mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            Real Identity Verification · {completedSteps}/2 Done
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Verify Email &amp; Phone to Open {appName}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Signed in as <span className="font-semibold text-slate-800 dark:text-slate-200">{authUser.email}</span>. Fake/sandbox OTP codes are disabled.
          </p>
        </div>

        {/* Crisp Progress Bar */}
        <div className="mt-5 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-orange-500 to-emerald-500 transition-all duration-500"
            style={{ width: `${Math.min(100, completedSteps * 50)}%` }}
          />
        </div>

        <div className="mt-6 space-y-4">
          {/* Step 1: REAL Email Verification */}
          <div
            className={`rounded-2xl border p-4 sm:p-5 transition ${
              otpStatus.emailOtpVerified
                ? 'border-emerald-400 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/25'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    otpStatus.emailOtpVerified
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-orange-600 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {otpStatus.emailOtpVerified ? <CheckCircle2 className="w-5 h-5" /> : <Mail className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    1. Real Email ID Verification
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {otpStatus.verifiedEmail || authUser.email}
                  </div>
                </div>
              </div>
              {otpStatus.emailOtpVerified && (
                <span className="shrink-0 rounded-full bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold">
                  Verified
                </span>
              )}
            </div>

            {!otpStatus.emailOtpVerified && (
              <div className="mt-4 space-y-3">
                {otpStatus.emailProviderConfigured ? (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={emailBusy || emailCooldown > 0}
                        onClick={() => sendOtp('email')}
                        className="rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-2 text-xs font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                      >
                        {emailCooldown > 0 ? `Resend (${emailCooldown}s)` : emailOtpSent ? 'Resend Email OTP' : 'Send 6-Digit Email OTP'}
                      </button>
                      <button
                        type="button"
                        disabled={emailBusy}
                        onClick={handleSendRealEmailLink}
                        className="rounded-xl border border-slate-300 dark:border-slate-600 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                      >
                        Or Send Verification Link
                      </button>
                    </div>
                    {emailOtpSent && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="Enter 6-digit Email OTP"
                          value={emailCode}
                          onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                        />
                        <button
                          type="button"
                          disabled={emailBusy || emailCode.length !== 6}
                          onClick={() => verifyOtp('email')}
                          className="rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50 transition cursor-pointer"
                        >
                          Verify Email
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      We will send a real verification link to <strong>{authUser.email}</strong>. Open your inbox (or spam folder), click the link, then tap <strong>I&apos;ve Verified</strong>.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={emailBusy || emailCooldown > 0}
                        onClick={handleSendRealEmailLink}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {emailCooldown > 0
                          ? `Resend Link (${emailCooldown}s)`
                          : emailLinkSent
                          ? 'Resend Verification Email'
                          : 'Send Verification Email'}
                      </button>
                      <button
                        type="button"
                        disabled={emailBusy}
                        onClick={handleCheckEmailVerified}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-4 py-2.5 text-xs font-bold disabled:opacity-50 transition cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${emailBusy ? 'animate-spin' : ''}`} />
                        I&apos;ve Verified — Check Now
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 2: REAL Phone SMS OTP (or honest Save Mobile + Continue when SMS gateway pending) */}
          <div
            className={`rounded-2xl border p-4 sm:p-5 transition ${
              otpStatus.phoneOtpVerified
                ? 'border-emerald-400 dark:border-emerald-700/70 bg-emerald-50/70 dark:bg-emerald-950/25'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    otpStatus.phoneOtpVerified
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-slate-800 text-orange-600 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {otpStatus.phoneOtpVerified ? <CheckCircle2 className="w-5 h-5" /> : <Phone className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    2. Phone Number (+91)
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                    {otpStatus.phoneOtpVerified
                      ? otpStatus.verifiedPhone
                      : otpStatus.smsProviderConfigured
                      ? 'Real SMS OTP verification required'
                      : 'Save your mobile number to continue (SMS OTP pending gateway)'}
                  </div>
                </div>
              </div>
              {otpStatus.phoneOtpVerified && (
                <span className="shrink-0 rounded-full bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold">
                  Verified
                </span>
              )}
            </div>

            {!otpStatus.phoneOtpVerified && (
              <div className="mt-4 space-y-3">
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="flex items-center flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-orange-500">
                    <span className="px-3 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="9876543210"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      className="flex-1 px-3 py-2.5 text-sm bg-transparent text-slate-900 dark:text-white focus:outline-none"
                    />
                  </div>
                  {otpStatus.smsProviderConfigured ? (
                    <button
                      type="button"
                      disabled={phoneBusy || phoneCooldown > 0 || phoneInput.replace(/\D/g, '').length < 10}
                      onClick={() => sendOtp('phone')}
                      className="rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer shrink-0"
                    >
                      {phoneBusy && !phoneOtpSent
                        ? 'Sending...'
                        : phoneCooldown > 0
                        ? `Resend (${phoneCooldown}s)`
                        : phoneOtpSent
                        ? 'Resend SMS OTP'
                        : 'Send SMS OTP'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={phoneBusy || phoneInput.replace(/\D/g, '').length < 10}
                      onClick={handleSavePhoneAndContinue}
                      className="rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-4 py-2.5 text-xs font-bold disabled:opacity-50 transition cursor-pointer shrink-0"
                    >
                      {phoneBusy ? 'Saving...' : 'Save Mobile & Open App'}
                    </button>
                  )}
                </div>

                {!otpStatus.smsProviderConfigured && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-700/70 dark:bg-amber-950/40 px-3 py-2.5 text-[11px] text-amber-950 dark:text-amber-200">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      No fake OTP codes are used. Save your real <strong>+91</strong> number above to access the app now; live SMS OTP turns on automatically once <strong>MSG91</strong> or <strong>Twilio</strong> keys are connected.
                    </span>
                  </div>
                )}

                {otpStatus.smsProviderConfigured && phoneOtpSent && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="Enter 6-digit SMS OTP"
                      value={phoneCode}
                      onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                    <button
                      type="button"
                      disabled={phoneBusy || phoneCode.length !== 6}
                      onClick={() => verifyOtp('phone')}
                      className="rounded-xl bg-orange-600 hover:bg-orange-700 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50 transition cursor-pointer"
                    >
                      {phoneBusy ? 'Verifying...' : 'Verify Phone'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Hub
          </button>
          <button
            type="button"
            onClick={async () => {
              await handleSignOut();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out / Switch Account
          </button>
        </div>
      </div>
    </div>
  );
}
