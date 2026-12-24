import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  IndianRupee,
  MapPin,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useCampusKart } from '../lib/store';
import type { CampusLocation, MoneySplitConfig } from '../lib/types';
import { Button, Card } from './ui';

interface GpsPinManagerProps {
  collegeId: string;
  locations: CampusLocation[];
  onChanged: () => Promise<void>;
  onDelete: (endpoint: string, label: string) => Promise<void>;
}

export function CampusGpsPinManager({ collegeId, locations, onChanged, onDelete }: GpsPinManagerProps) {
  const { toast } = useCampusKart();
  const [filter, setFilter] = useState<'all' | 'food_court' | 'academic' | 'hostel' | 'gate_c2' | 'mess'>('all');
  const [search, setSearch] = useState('');
  const [pinDrafts, setPinDrafts] = useState<Record<string, { lat: string; lng: string }>>({});
  const [savingId, setSavingId] = useState('');
  const [recalculating, setRecalculating] = useState(false);

  const visible = locations.filter((l) => {
    if (filter === 'food_court' && !l.isFoodCourt && !/^F[1-8]$/i.test(l.code || '')) return false;
    if (filter === 'academic' && l.type !== 'academic_building') return false;
    if (filter === 'hostel' && l.type !== 'hostel') return false;
    if (filter === 'gate_c2' && !l.isGate && l.type !== 'admission_cell' && l.code !== 'C2') return false;
    if (filter === 'mess' && !l.isMess && l.type !== 'mess') return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (l.name || '').toLowerCase().includes(q) || (l.code || '').toLowerCase().includes(q) || (l.zone || '').toLowerCase().includes(q);
    }
    return true;
  });

  const getDraft = (l: CampusLocation) =>
    pinDrafts[l.id] || {
      lat: l.lat !== null && l.lat !== undefined ? String(l.lat) : '',
      lng: l.lng !== null && l.lng !== undefined ? String(l.lng) : '',
    };

  const setDraft = (id: string, patch: Partial<{ lat: string; lng: string }>, base: CampusLocation) => {
    setPinDrafts((prev) => ({
      ...prev,
      [id]: { ...getDraft(base), ...prev[id], ...patch },
    }));
  };

  const useMyGps = (l: CampusLocation) => {
    if (!navigator.geolocation) {
      toast('GPS not available on this browser', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDraft(l.id, {
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }, l);
        toast(`Captured GPS for ${l.code || l.name}`, 'success');
      },
      (err) => toast('GPS permission denied or unavailable', 'error', err.message),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const savePin = async (l: CampusLocation) => {
    const d = getDraft(l);
    const lat = Number(d.lat);
    const lng = Number(d.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !d.lat.trim() || !d.lng.trim()) {
      toast('Enter valid latitude and longitude', 'error');
      return;
    }
    setSavingId(l.id);
    try {
      await apiRequest(`/api/admin/locations/${encodeURIComponent(l.id)}/pin`, {
        method: 'PUT',
        body: JSON.stringify({ lat, lng }),
      });
      toast(`GPS pin saved for ${l.code || l.name}`, 'success');
      await onChanged();
    } catch (err: any) {
      toast('Could not save GPS pin', 'error', err?.message);
    } finally {
      setSavingId('');
    }
  };

  const recalculate = async () => {
    setRecalculating(true);
    try {
      const res = await apiRequest<{ updatedCount: number; pinnedFoodCourts: number }>('/api/admin/locations/recalculate-distances', {
        method: 'POST',
        body: JSON.stringify({ collegeId }),
      });
      toast(
        `Distances recalculated (${res.updatedCount} points)`,
        'success',
        `Computed real walking metres from ${res.pinnedFoodCourts} pinned food court(s).`
      );
      await onChanged();
    } catch (err: any) {
      toast('Recalculation failed', 'error', err?.message);
    } finally {
      setRecalculating(false);
    }
  };

  const pinnedCount = locations.filter((l) => Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng)) && l.lat !== null && l.lng !== null).length;

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold flex items-center gap-2 text-sm sm:text-base">
            <MapPin className="h-4 w-4 text-orange-500" />
            Campus GPS Pin &amp; Distance Tool ({pinnedCount}/{locations.length} pinned)
          </h3>
          <p className="text-xs text-slate-500">
            Drop real GPS pins on food courts (F1–F8), gates, academic buildings (A1–A26), hostels (H1–H34), and C2. M1 &amp; M2 are messes only.
          </p>
        </div>
        <Button size="sm" variant="emerald" onClick={recalculate} disabled={recalculating}>
          <RefreshCw className={`h-3.5 w-3.5 ${recalculating ? 'animate-spin' : ''}`} />
          {recalculating ? 'Calculating...' : 'Recalculate Walking Distances'}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search A19, H30, F5, C2, Zone 2..."
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs flex-1 min-w-[180px]"
        />
        <div className="flex flex-wrap gap-1">
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'food_court' as const, label: 'Food Courts (F1–F8)' },
            { id: 'academic' as const, label: 'Academic (A1–A26)' },
            { id: 'hostel' as const, label: 'Hostels (H1–H34)' },
            { id: 'gate_c2' as const, label: 'Gates & C2' },
            { id: 'mess' as const, label: 'Messes (M1–M2)' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                filter === f.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[460px] overflow-y-auto space-y-2 pr-1">
        {visible.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">No campus points match this filter.</p>
        ) : (
          visible.map((l) => {
            const d = getDraft(l);
            return (
              <div key={l.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/35 p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-bold flex flex-wrap items-center gap-1.5">
                      <span>{l.name}</span>
                      {l.crossesRoad && (
                        <span className="rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold">
                          Road Crossing
                        </span>
                      )}
                      {l.isMess && (
                        <span className="rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 px-2 py-0.5 text-[10px] font-bold">
                          Mess (Not Pickup)
                        </span>
                      )}
                      {l.isEstimated === false && (
                        <span className="rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 text-[10px] font-bold">
                          GPS Exact
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {l.zone}
                      {l.nearestFoodCourt ? ` · Nearest: ${l.nearestFoodCourt} ${l.nearestDistanceM}m` : ''}
                      {l.secondFoodCourt ? ` · 2nd: ${l.secondFoodCourt} ${l.secondDistanceM}m${l.secondCrossesRoad ? ' (crossing)' : ''}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDelete(`/api/admin/locations/${encodeURIComponent(l.id)}`, `location "${l.name}"`)}
                    className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                    aria-label={`Delete ${l.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Lat (e.g. 22.2876)"
                    value={d.lat}
                    onChange={(e) => setDraft(l.id, { lat: e.target.value }, l)}
                    className="w-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Lng (e.g. 73.3647)"
                    value={d.lng}
                    onChange={(e) => setDraft(l.id, { lng: e.target.value }, l)}
                    className="w-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-mono"
                  />
                  <Button size="sm" variant="outline" onClick={() => useMyGps(l)}>
                    <Crosshair className="h-3 w-3" /> Use GPS
                  </Button>
                  <Button size="sm" variant="secondary" disabled={savingId === l.id} onClick={() => savePin(l)}>
                    <Save className="h-3 w-3" /> {savingId === l.id ? 'Saving...' : 'Save Pin'}
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}

interface MoneySplitEditorProps {
  config: MoneySplitConfig;
  collegeId?: string;
  isSuperAdmin: boolean;
  onSaved: () => Promise<void>;
}

export function MoneySplitConfigEditor({ config, collegeId, isSuperAdmin, onSaved }: MoneySplitEditorProps) {
  const { toast } = useCampusKart();
  const [draft, setDraft] = useState<MoneySplitConfig>(config);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiRequest('/api/admin/money-split-config', {
        method: 'PUT',
        body: JSON.stringify({ moneySplitConfig: draft, collegeId: collegeId || 'parul-university' }),
      });
      toast('Money split & fee slabs updated', 'success', 'New orders will use these rates immediately.');
      await onSaved();
    } catch (err: any) {
      toast('Could not save split rules', 'error', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-extrabold flex items-center gap-2 text-sm sm:text-base">
            <IndianRupee className="h-4 w-4 text-emerald-500" />
            Money Split, Vendor Reward &amp; Distance Fee Slabs
          </h3>
          <p className="text-xs text-slate-500">
            Calculated strictly on the backend. College &amp; platform cuts come out of vendor payout; delivery fee goes 100% to the rider.
          </p>
        </div>
        {isSuperAdmin && (
          <Button size="sm" variant="emerald" onClick={handleSave} disabled={saving}>
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Rules'}
          </Button>
        )}
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
          <label className="font-bold text-slate-600 dark:text-slate-300">College Fixed Cut (₹)</label>
          <input
            type="number"
            disabled={!isSuperAdmin}
            value={draft.collegeFixedCutINR}
            onChange={(e) => setDraft({ ...draft, collegeFixedCutINR: Number(e.target.value) })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
          />
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
          <label className="font-bold text-slate-600 dark:text-slate-300">Reward Every N Orders (IST)</label>
          <input
            type="number"
            min={1}
            disabled={!isSuperAdmin}
            value={draft.vendorRewardEveryN}
            onChange={(e) => setDraft({ ...draft, vendorRewardEveryN: Number(e.target.value) })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
          />
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
          <label className="font-bold text-slate-600 dark:text-slate-300">Vendor Reward Amount (₹)</label>
          <input
            type="number"
            min={0}
            disabled={!isSuperAdmin}
            value={draft.vendorRewardAmountINR}
            onChange={(e) => setDraft({ ...draft, vendorRewardAmountINR: Number(e.target.value) })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
          />
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
          <label className="font-bold text-slate-600 dark:text-slate-300">GPS Walking Factor</label>
          <input
            type="number"
            step="0.05"
            min={1}
            disabled={!isSuperAdmin}
            value={draft.walkingDistanceFactor}
            onChange={(e) => setDraft({ ...draft, walkingDistanceFactor: Number(e.target.value) })}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono"
          />
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
          <div className="font-bold text-slate-700 dark:text-slate-200">Platform Commission Slabs (by Food Amount)</div>
          {draft.platformSlabs.map((slab, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="w-24 text-slate-500">
                {slab.maxAmount === null ? `Above ₹${draft.platformSlabs[idx - 1]?.maxAmount ?? 300}` : `Up to ₹${slab.maxAmount}`}
              </span>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={slab.pct}
                onChange={(e) => {
                  const next = [...draft.platformSlabs];
                  next[idx] = { ...slab, pct: Number(e.target.value) };
                  setDraft({ ...draft, platformSlabs: next });
                }}
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono"
              />
              <span className="text-slate-500">%</span>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
          <div className="font-bold text-slate-700 dark:text-slate-200">Rider Delivery Fee Slabs (by Walking Distance)</div>
          {draft.deliveryFeeSlabs.map((slab, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <span className="w-28 text-slate-500">
                {slab.maxMeters === null ? `Over ${draft.deliveryFeeSlabs[idx - 1]?.maxMeters ?? 500} m` : `Up to ${slab.maxMeters} m`}
              </span>
              <span className="text-slate-500">₹</span>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={slab.fee}
                onChange={(e) => {
                  const next = [...draft.deliveryFeeSlabs];
                  next[idx] = { ...slab, fee: Number(e.target.value) };
                  setDraft({ ...draft, deliveryFeeSlabs: next });
                }}
                className="w-20 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono"
              />
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
