import type { OrderStatus } from './types';

export function formatINR(amount: number | undefined | null): string {
  const n = Number(amount ?? 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(Number.isFinite(n) ? n : 0);
}

export function formatTimeAgo(iso?: string): string {
  if (!iso) return 'just now';
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function formatShortTime(iso?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ORDER_LIFECYCLE: { status: OrderStatus; label: string; desc: string }[] = [
  { status: 'placed', label: 'Placed', desc: 'Waiting for restaurant confirmation' },
  { status: 'accepted', label: 'Accepted', desc: 'Vendor accepted & notifying riders' },
  { status: 'preparing', label: 'Preparing', desc: 'Freshly being prepared in kitchen' },
  { status: 'ready_for_pickup', label: 'Ready', desc: 'Packed & waiting at counter' },
  { status: 'rider_assigned', label: 'Rider Assigned', desc: 'Partner heading to pickup point' },
  { status: 'picked_up', label: 'Picked Up', desc: 'Collected with verified pickup OTP' },
  { status: 'out_for_delivery', label: 'On the Way', desc: 'Heading to your campus drop point' },
  { status: 'delivered', label: 'Delivered', desc: 'Handed over with verified delivery OTP' },
];

export function statusBadgeTone(status: string): string {
  switch (status) {
    case 'delivered':
    case 'verified':
    case 'approved':
    case 'completed':
    case 'active':
    case 'resolved':
    case 'authorized_sandbox':
    case 'paid_cod':
      return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
    case 'placed':
    case 'accepted':
    case 'preparing':
    case 'ready_for_pickup':
    case 'pending':
    case 'pending_sandbox':
    case 'processing':
    case 'in_progress':
    case 'requested':
      return 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25';
    case 'rider_assigned':
    case 'picked_up':
    case 'out_for_delivery':
      return 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25';
    case 'cancelled':
    case 'rejected':
    case 'suspended':
    case 'failed':
    case 'failed_sandbox':
    case 'refunded':
    case 'critical':
      return 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25';
    default:
      return 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25';
  }
}

export function humanizeStatus(s: string): string {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function safeUnitPrice(
  product: { price: number; facultyPrice?: number; discountPct?: number },
  role?: string
): number {
  const base =
    role === 'faculty' && product.facultyPrice && product.facultyPrice > 0
      ? product.facultyPrice
      : product.price;
  const disc = product.discountPct && product.discountPct > 0 ? product.discountPct : 0;
  return Math.max(1, Math.round(base * (1 - disc / 100)));
}
