import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  LogOut,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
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

  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailCode, setEmailCode] = useState('');
  const [emailSandboxCode, setEmailSandboxCode] = useState('');
  const [emailNotice, setEmailNotice] = useState('');
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailBusy, setEmailBusy] = useState(false);

  const [phoneInput, setPhoneInput] = useState('');
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneSandboxCode, setPhoneSandboxCode] = useState('');
  const [phoneNotice, setPhoneNotice] = useState('');
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [phoneBusy, setPhoneBusy] = useState(false);

  useEffect(() => {
    const prefill = (otpStatus?.verifiedPhone || profile?.phone || '').replace(/^\+91/, '');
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

  // Reset transient OTP inputs on account change
  useEffect(() => {
    setEmailOtpSent(false);
    setEmailCode('');
    setEmailSandboxCode('');
    setEmailNotice('');
    setPhoneOtpSent(false);
    setPhoneCode('');
    setPhoneSandboxCode('');
    setPhoneNotice('');
  }, [authUser?.uid]);

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4 shadow-sm text-sm font-medium text-slate-600 dark:text-slate-300">
          <RefreshCw className="w-4 h-4 animate-spin text-brand-500" />
          Checking verification status...
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-[78vh] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-xl">
          <div className="w-12 h-12 rounded-2xl bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center mb-5">
            <Lock className="w-6 h-6" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-3">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-500" />
            Protected Access
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {appName}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {subtitle ||
              'Sign in and confirm both your Email ID and Phone Number with OTP before opening this app.'}
          </p>
          <div className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-brand-500 shrink-0" />
              <span>Step 1: Verify your Email ID via 6-digit OTP</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-brand-500 shrink-0" />
              <span>Step 2: Verify your Mobile Number via 6-digit OTP</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openAuthModal(role)}
            className="mt-6 w-full rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold py-3.5 px-4 shadow-lg shadow-brand-600/20 transition cursor-pointer"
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

  // Wait briefly if otpStatus hasn't loaded from /api/me yet
  if (!otpStatus) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-5 shadow-sm text-sm text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2 font-medium">
            <RefreshCw className="w-4 h-4 animate-spin text-brand-500" />
            Loading your verification status...
          </div>
          <button
            type="button"
            onClick={() => refreshMe()}
            className="text-xs font-semibold text-brand-600 hover:underline cursor-pointer"
          >
            Retry now
          </button>
        </div>
      </div>
    );
  }

  if (otpStatus.fullyVerified) {
    return <>{children}</>;
  }

  const verifiedCount = (otpStatus.emailOtpVerified ? 1 : 0) + (otpStatus.phoneOtpVerified ? 1 : 0);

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
        setEmailSandboxCode(res.sandboxOtp || '');
        setEmailNotice(res.notice || '');
        toast(
          res.mode === 'sandbox' ? 'Email OTP generated (Sandbox)' : 'Email OTP sent',
          'info',
          res.mode === 'sandbox' ? `Check the sandbox code shown on screen.` : `Sent to ${res.target}`
        );
      } else {
        setPhoneOtpSent(true);
        setPhoneCooldown(30);
        setPhoneSandboxCode(res.sandboxOtp || '');
        setPhoneNotice(res.notice || '');
        toast(
          res.mode === 'sandbox' ? 'Phone OTP generated (Sandbox)' : 'SMS OTP sent',
          'info',
          res.mode === 'sandbox' ? `Check the sandbox code shown on screen.` : `Sent to ${res.target}`
        );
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
        setEmailSandboxCode('');
        toast('Email ID verified!', 'success');
      } else {
        setPhoneCode('');
        setPhoneSandboxCode('');
        toast('Phone number verified!', 'success');
      }
      if (res.otpStatus.fullyVerified) {
        await refreshMe();
        toast(`Welcome to ${appName}`, 'success', 'Both Email ID and Phone Number are verified.');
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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/10 text-brand-600 dark:text-brand-400 px-3 py-1 text-xs font-bold mb-3">
              <ShieldCheck className="w-3.5 h-3.5" />
              Mandatory OTP Verification · {verifiedCount}/2 Verified
            </div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Verify Email & Phone to Open {appName}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Signed in as <span className="font-semibold text-slate-800 dark:text-slate-200">{authUser.email}</span>. Both contacts must be confirmed before accessing the app.
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500 transition-all duration-500"
            style={{ width: `${verifiedCount * 50}%` }}
          />
        </div>

        {/* Honest Sandbox Provider Banner when live keys are absent */}
        {(!otpStatus.emailProviderConfigured || !otpStatus.smsProviderConfigured) && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-300/60 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <span className="font-bold">Prototype Sandbox OTP Mode:</span> Live{' '}
              {!otpStatus.emailProviderConfigured && !otpStatus.smsProviderConfigured
                ? 'Email & SMS OTP providers'
                : !otpStatus.emailProviderConfigured
                ? 'Email OTP provider'
                : 'SMS OTP provider'}{' '}
              not configured yet. Generated 6-digit verification codes will appear right below after you tap Send OTP.
            </div>
          </div>
        )}

        <div className="mt-6 space-y-4">
          {/* Step 1: Email OTP */}
          <div
            className={`rounded-2xl border p-4 sm:p-5 transition ${
              otpStatus.emailOtpVerified
                ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/60 dark:bg-emerald-950/20'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    otpStatus.emailOtpVerified
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white dark:bg-slate-800 text-brand-600 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {otpStatus.emailOtpVerified ? <CheckCircle2 className="w-5 h-5" /> : <Mail className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    1. Email ID Verification
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {otpStatus.verifiedEmail || authUser.email}
                  </div>
                </div>
              </div>
              {otpStatus.emailOtpVerified ? (
                <span className="shrink-0 rounded-full bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold">
                  Verified
                </span>
              ) : (
                <button
                  type="button"
                  disabled={emailBusy || emailCooldown > 0}
                  onClick={() => sendOtp('email')}
                  className="shrink-0 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-2 text-xs font-bold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                >
                  {emailBusy && !emailOtpSent
                    ? 'Sending...'
                    : emailCooldown > 0
                    ? `Resend (${emailCooldown}s)`
                    : emailOtpSent
                    ? 'Resend OTP'
                    : 'Send Email OTP'}
                </button>
              )}
            </div>

            {!otpStatus.emailOtpVerified && emailOtpSent && (
              <div className="mt-4 space-y-2.5">
                {emailSandboxCode && (
                  <div className="rounded-xl bg-amber-100/90 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 px-3 py-2 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-2">
                    <span>
                      Sandbox OTP: <strong className="font-mono text-sm tracking-widest">{emailSandboxCode}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setEmailCode(emailSandboxCode)}
                      className="font-bold underline cursor-pointer shrink-0"
                    >
                      Auto-fill
                    </button>
                  </div>
                )}
                {emailNotice && !emailSandboxCode && (
                  <p className="text-[11px] text-slate-500">{emailNotice}</p>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Enter 6-digit Email OTP"
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                  <button
                    type="button"
                    disabled={emailBusy || emailCode.length !== 6}
                    onClick={() => verifyOtp('email')}
                    className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50 transition cursor-pointer"
                  >
                    {emailBusy ? 'Verifying...' : 'Verify Email'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Phone OTP */}
          <div
            className={`rounded-2xl border p-4 sm:p-5 transition ${
              otpStatus.phoneOtpVerified
                ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/60 dark:bg-emerald-950/20'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    otpStatus.phoneOtpVerified
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white dark:bg-slate-800 text-brand-600 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {otpStatus.phoneOtpVerified ? <CheckCircle2 className="w-5 h-5" /> : <Phone className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-white">
                    2. Phone Number Verification
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {otpStatus.phoneOtpVerified ? otpStatus.verifiedPhone : 'Indian mobile number (+91)'}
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
                  <div className="flex items-center flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 overflow-hidden focus-within:ring-2 focus-within:ring-brand-500">
                    <span className="px-3 py-2.5 text-sm font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 border-r border-slate-200 dark:border-slate-700">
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
                      ? 'Resend OTP'
                      : 'Send Phone OTP'}
                  </button>
                </div>

                {phoneOtpSent && (
                  <div className="space-y-2.5">
                    {phoneSandboxCode && (
                      <div className="rounded-xl bg-amber-100/90 dark:bg-amber-900/40 border border-amber-300 dark:border-amber-700 px-3 py-2 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-2">
                        <span>
                          Sandbox OTP: <strong className="font-mono text-sm tracking-widest">{phoneSandboxCode}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setPhoneCode(phoneSandboxCode)}
                          className="font-bold underline cursor-pointer shrink-0"
                        >
                          Auto-fill
                        </button>
                      </div>
                    )}
                    {phoneNotice && !phoneSandboxCode && (
                      <p className="text-[11px] text-slate-500">{phoneNotice}</p>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="Enter 6-digit Phone OTP"
                        value={phoneCode}
                        onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                      />
                      <button
                        type="button"
                        disabled={phoneBusy || phoneCode.length !== 6}
                        onClick={() => verifyOtp('phone')}
                        className="rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-5 py-2.5 text-sm font-bold disabled:opacity-50 transition cursor-pointer"
                      >
                        {phoneBusy ? 'Verifying...' : 'Verify Phone'}
                      </button>
                    </div>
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
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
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
