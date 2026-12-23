import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTimeAgo } from '../lib/format';
import { useCampusKart } from '../lib/store';
import type { Order, SupportTicket } from '../lib/types';

interface ComplaintsPanelProps {
  roleLabel: 'customer' | 'delivery_partner' | 'vendor';
  orders?: Order[];
}

const CUSTOMER_CATEGORIES: { value: SupportTicket['category']; label: string; againstRole: string }[] = [
  { value: 'late_delivery', label: 'Late Delivery', againstRole: 'delivery_partner' },
  { value: 'wrong_item', label: 'Wrong or Missing Item', againstRole: 'vendor' },
  { value: 'food_quality', label: 'Food / Product Quality', againstRole: 'vendor' },
  { value: 'rider_behavior', label: 'Delivery Partner Behavior', againstRole: 'delivery_partner' },
  { value: 'payment', label: 'Payment / Refund Issue', againstRole: 'platform' },
  { value: 'safety_sos', label: 'Safety / Emergency SOS', againstRole: 'platform' },
  { value: 'other', label: 'Other Complaint', againstRole: 'platform' },
];

const RIDER_CATEGORIES: { value: SupportTicket['category']; label: string; againstRole: string }[] = [
  { value: 'customer_unavailable', label: 'Customer Unavailable / Unreachable', againstRole: 'customer' },
  { value: 'vendor_delay', label: 'Vendor Delay / Order Not Ready', againstRole: 'vendor' },
  { value: 'payout_issue', label: 'Earnings / Payout Discrepancy', againstRole: 'platform' },
  { value: 'order_issue', label: 'Order / Drop Location Issue', againstRole: 'customer' },
  { value: 'safety_sos', label: 'Safety / Emergency SOS', againstRole: 'platform' },
  { value: 'other', label: 'Other Complaint', againstRole: 'platform' },
];

const VENDOR_CATEGORIES: { value: SupportTicket['category']; label: string; againstRole: string }[] = [
  { value: 'order_issue', label: 'Order Issue', againstRole: 'customer' },
  { value: 'rider_behavior', label: 'Delivery Partner Issue', againstRole: 'delivery_partner' },
  { value: 'payout_issue', label: 'Settlement / Payout Issue', againstRole: 'platform' },
  { value: 'technical', label: 'Menu / App Issue', againstRole: 'platform' },
  { value: 'other', label: 'Other Complaint', againstRole: 'platform' },
];

function categoryLabel(cat: string) {
  return cat.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function ComplaintsPanel({ roleLabel, orders = [] }: ComplaintsPanelProps) {
  const { toast, activeCollege } = useCampusKart();
  const categories =
    roleLabel === 'delivery_partner'
      ? RIDER_CATEGORIES
      : roleLabel === 'vendor'
      ? VENDOR_CATEGORIES
      : CUSTOMER_CATEGORIES;

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [category, setCategory] = useState<SupportTicket['category']>(categories[0].value);
  const [priority, setPriority] = useState<SupportTicket['priority']>('normal');
  const [orderId, setOrderId] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ tickets: SupportTicket[] }>('/api/tickets');
      setTickets(res.tickets || []);
    } catch (err: any) {
      toast('Could not load complaints', 'error', err?.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) {
      toast('Please fill in subject and details', 'error');
      return;
    }
    const chosenCat = categories.find((c) => c.value === category);
    const chosenOrder = orders.find((o) => o.id === orderId);
    setSubmitting(true);
    try {
      await apiRequest('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          collegeId: activeCollege?.id,
          category,
          priority: category === 'safety_sos' ? 'critical' : priority,
          orderId: chosenOrder?.id || '',
          orderNumber: chosenOrder?.orderNumber || '',
          againstRole: chosenCat?.againstRole || 'platform',
          subject: subject.trim(),
          description: description.trim(),
        }),
      });
      toast('Complaint submitted', 'success', 'Your college admin has been notified and will respond shortly.');
      setSubject('');
      setDescription('');
      setOrderId('');
      setPriority('normal');
      await loadTickets();
    } catch (err: any) {
      toast('Could not submit complaint', 'error', err?.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteTicket = async (ticket: SupportTicket) => {
    if (!window.confirm(`Delete complaint "${ticket.subject}"?`)) return;
    try {
      await apiRequest(`/api/tickets/${encodeURIComponent(ticket.id)}`, { method: 'DELETE' });
      toast('Complaint deleted', 'info');
      await loadTickets();
    } catch (err: any) {
      toast('Could not delete complaint', 'error', err?.message);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      {/* File a complaint form */}
      <div className="lg:col-span-2 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm h-fit">
        <div className="flex items-center gap-2.5 mb-1">
          <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <MessageSquareWarning className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Raise a Complaint
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {roleLabel === 'delivery_partner'
                ? 'Report customer, vendor, payout, or safety issues'
                : 'Report late deliveries, wrong items, quality, or rider issues'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Complaint Category
            </label>
            <select
              value={category}
              onChange={(e) => {
                const v = e.target.value as SupportTicket['category'];
                setCategory(v);
                if (v === 'safety_sos') setPriority('critical');
              }}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicket['priority'])}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="critical">Critical / Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Related Order (Optional)
              </label>
              <select
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
              >
                <option value="">General / No Order</option>
                {orders.slice(0, 20).map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.orderNumber} · ₹{o.totalAmount}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Subject
            </label>
            <input
              type="text"
              maxLength={140}
              required
              placeholder="Short summary of your complaint"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <textarea
              rows={4}
              maxLength={1000}
              required
              placeholder="Explain what happened, including any helpful details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 px-4 shadow-md disabled:opacity-50 transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Submit Complaint'}
          </button>
        </form>
      </div>

      {/* Live complaint history */}
      <div className="lg:col-span-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
              My Complaints & Resolutions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Track status updates and replies from your college admin team
            </p>
          </div>
          <button
            type="button"
            onClick={loadTickets}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loading && tickets.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading complaints...</div>
        ) : tickets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 py-12 px-6 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2.5 opacity-80" />
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
              No complaints filed yet
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              If anything goes wrong with an order, delivery, or payout, submit it here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map((t) => (
              <div
                key={t.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        t.status === 'resolved'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : t.status === 'in_progress'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {t.status === 'resolved' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : t.status === 'in_progress' ? (
                        <Clock className="w-3 h-3" />
                      ) : t.priority === 'critical' ? (
                        <ShieldAlert className="w-3 h-3" />
                      ) : (
                        <AlertCircle className="w-3 h-3" />
                      )}
                      {t.status.replace('_', ' ')}
                    </span>
                    <span className="rounded-full bg-slate-200/80 dark:bg-slate-700 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {categoryLabel(t.category)}
                    </span>
                    {t.orderNumber && (
                      <span className="rounded-full bg-brand-500/10 text-brand-700 dark:text-brand-300 px-2.5 py-0.5 text-[11px] font-mono font-bold">
                        Order #{t.orderNumber}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {formatTimeAgo(t.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTicket(t)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      aria-label={`Delete complaint ${t.subject}`}
                      title="Delete complaint"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <h4 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                  {t.subject}
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {t.description}
                </p>

                {t.resolution && (
                  <div className="mt-3 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/30 p-3 text-xs text-emerald-900 dark:text-emerald-200">
                    <div className="font-bold mb-0.5">Admin Resolution</div>
                    <div>{t.resolution}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
