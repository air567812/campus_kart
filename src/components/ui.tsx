import React from 'react';
import { Moon, Sun, X, ShoppingBag, Bike, Store, ShieldCheck, Home, Download } from 'lucide-react';
import { humanizeStatus, statusBadgeTone } from '../lib/format';
import { useCampusKart } from '../lib/store';

export function BrandMark({
  size = 'md',
  subtitle,
  onClick,
}: {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  onClick?: () => void;
}) {
  const { navigate } = useCampusKart();
  const box = size === 'sm' ? 'h-8 w-8 rounded-xl' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl';
  const text = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';
  return (
    <button
      type="button"
      onClick={onClick || (() => navigate('/'))}
      className="flex items-center gap-2.5 select-none text-left cursor-pointer group focus:outline-none"
      title="Return to CampusKart Hub"
      aria-label="CampusKart Hub"
    >
      <div className={`${box} bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shadow-sm shrink-0 group-hover:opacity-95 transition`}>
        <ShoppingBag className={size === 'sm' ? 'h-4 w-4 text-white' : size === 'lg' ? 'h-6 w-6 text-white' : 'h-5 w-5 text-white'} strokeWidth={2.5} />
      </div>
      <div className="leading-tight min-w-0">
        <div className={`${text} font-extrabold tracking-tight text-slate-900 dark:text-white`}>
          Campus<span className="text-orange-500">Kart</span>
        </div>
        {subtitle && <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[160px]">{subtitle}</div>}
      </div>
    </button>
  );
}

export function StatusBadge({ status, className = '' }: { status: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${statusBadgeTone(status)} ${className}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {humanizeStatus(status)}
    </span>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'emerald' | 'indigo' | 'outline';
  size?: 'sm' | 'md' | 'lg';
}) {
  const variants: Record<string, string> = {
    primary: 'bg-orange-500 hover:bg-orange-600 text-white shadow-sm shadow-orange-500/25 disabled:bg-slate-300 dark:disabled:bg-slate-700',
    emerald: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/25 disabled:bg-slate-300',
    indigo: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/25 disabled:bg-slate-300',
    secondary: 'bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100',
    outline: 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800',
    ghost: 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800',
    danger: 'bg-rose-600 hover:bg-rose-700 text-white',
  };
  const sizes: Record<string, string> = {
    sm: 'px-3 py-1.5 text-xs rounded-xl gap-1.5',
    md: 'px-4 py-2.5 text-sm rounded-xl gap-2',
    lg: 'px-5 py-3 text-sm rounded-2xl gap-2 font-bold',
  };
  return (
    <button
      className={`inline-flex items-center justify-center font-semibold transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4" onClick={onClose}>
      <div
        className={`w-full ${maxWidth} max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl animate-fade-up`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-5 py-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useCampusKart();
  return (
    <button
      onClick={toggleTheme}
      className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
      title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      aria-label="Toggle theme"
    >
      {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export function EcosystemNavBar() {
  const { route, navigate, profile, authUser } = useCampusKart();
  const role = profile?.role;
  const isSuper = role === 'super_admin';
  const isCollegeAdmin = role === 'college_admin';

  // Only show applications authorized for the current user (never show cross-role tabs inside standalone role apps)
  const links: { path: string; label: string; icon: any }[] = [{ path: '/', label: 'Hub', icon: Home }];
  if (authUser && profile) {
    if (isSuper || role === 'student' || role === 'faculty') {
      links.push({ path: '/app', label: 'Customer', icon: ShoppingBag });
    }
    if (isSuper || role === 'delivery_partner') {
      links.push({ path: '/rider', label: 'Rider', icon: Bike });
    }
    if (isSuper || role === 'vendor') {
      links.push({ path: '/vendor', label: 'Vendor', icon: Store });
    }
    if (isSuper || isCollegeAdmin) {
      links.push({ path: '/admin', label: 'College Admin', icon: ShieldCheck });
    }
    if (isSuper) {
      links.push({ path: '/super-admin', label: 'Super Admin', icon: ShieldCheck });
    }
  }
  if (route === '/' || route.startsWith('/downloads')) {
    links.push({ path: '/downloads', label: 'Download APKs', icon: Download });
  }
  if (links.length <= 1) return null;

  return (
    <div className="hidden lg:flex items-center gap-1 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1">
      {links.map((l) => {
        const active =
          l.path === '/'
            ? route === '/'
            : l.path === '/admin'
            ? route.startsWith('/admin')
            : route.startsWith(l.path);
        const Icon = l.icon;
        return (
          <button
            key={l.path}
            onClick={() => navigate(l.path)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              active
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {l.label}
          </button>
        );
      })}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-sm">
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button variant={variant} size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function StatTile({
  label,
  value,
  sub,
  icon,
  tone = 'orange',
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ReactNode;
  tone?: 'orange' | 'emerald' | 'indigo' | 'sky' | 'amber' | 'rose';
}) {
  const tones: Record<string, string> = {
    orange: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
    emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    indigo: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
    sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
    amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
    rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  };
  return (
    <Card className="p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">{label}</div>
        <div className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tracking-tight">{value}</div>
        {sub && <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">{sub}</div>}
      </div>
      <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}>{icon}</div>
    </Card>
  );
}

export function EmptyState({
  icon,
  title,
  desc,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-8 sm:p-10 text-center flex flex-col items-center">
      <div className="h-14 w-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
        {icon}
      </div>
      <div className="text-base font-bold text-slate-900 dark:text-white">{title}</div>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1">{desc}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
