import React, { useState } from 'react';
import { MapPin, Building2, Home, Plus, Check, Trash2, Crosshair, Loader2 } from 'lucide-react';
import { Modal, Button } from './ui';
import { useCampusKart } from '../lib/store';
import { apiRequest } from '../lib/api';
import type { DeliveryAddress } from '../lib/types';

export function CampusLocationPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { activeCollege, locations, selectedAddress, setSelectedAddress, profile, refreshMe, authUser, toast } =
    useCampusKart();
  const [locType, setLocType] = useState<'hostel' | 'academic_building' | 'admission_cell'>('hostel');
  const [locId, setLocId] = useState('');
  const [block, setBlock] = useState('');
  const [floor, setFloor] = useState('');
  const [roomOrDept, setRoomOrDept] = useState('');
  const [label, setLabel] = useState('Hostel Room');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNote, setGpsNote] = useState('');

  // Delivery points = hostels, academic buildings, admission cell (exclude food courts, gates, and messes M1/M2)
  const deliveryLocations = locations.filter(
    (l) => !l.isFoodCourt && !l.isGate && !l.isMess && !['gate', 'mess'].includes(l.type)
  );
  const filtered = deliveryLocations.filter((l) => {
    if (locType === 'academic_building') return l.type === 'academic_building' || l.type === 'department';
    if (locType === 'admission_cell') return l.type === 'admission_cell' || l.code === 'C2';
    return l.type === 'hostel';
  });
  const chosenLoc = filtered.find((l) => l.id === locId) || filtered[0] || deliveryLocations[0] || locations[0];

  const handleUseLiveGps = () => {
    if (!navigator.geolocation) {
      toast('GPS unavailable on this device', 'error', 'Enable location permission or pick a hostel below.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        let areaLabel = `${activeCollege?.shortName || 'Campus'} Live Location`;
        try {
          const res = await fetch(`/api/geocode/reverse?lat=${lat}&lng=${lng}`);
          if (res.ok) {
            const j = await res.json();
            if (j?.label) areaLabel = j.label;
          }
        } catch {
          // keep clean default label
        }
        const addr: DeliveryAddress = {
          id: `gps-${Date.now()}`,
          label: 'Live GPS',
          locationType: 'live_gps',
          buildingName: gpsNote.trim() || areaLabel,
          block: roomOrDept.trim() || block.trim() || '',
          roomOrDept: roomOrDept.trim() || 'Exact GPS Spot',
          floor: floor.trim() || '',
          dropPoint: 'Customer live GPS pin',
          zone: activeCollege?.deliveryZones?.[0] || 'Central Campus',
          instructions: instructions.trim() || gpsNote.trim(),
          lat,
          lng,
          accuracy,
          capturedAt: new Date().toISOString(),
          isLiveGps: true,
        };
        setSelectedAddress(addr);
        if (authUser && profile) {
          try {
            const next = [addr, ...(profile.savedAddresses || []).filter((a) => !a.isLiveGps)].slice(0, 6);
            await apiRequest('/api/me/addresses', { method: 'PUT', body: JSON.stringify({ savedAddresses: next }) });
            await refreshMe();
          } catch {
            // keep active live GPS in session
          }
        }
        setGpsLoading(false);
        toast('Live GPS location captured!', 'success', accuracy ? `Accuracy ±${accuracy} m · Delivery fee uses real shop distance.` : 'Delivery fee uses real shop distance.');
        onClose();
      },
      (err) => {
        setGpsLoading(false);
        toast('Could not get your GPS location', 'error', err?.message || 'Allow location permission in your phone settings.');
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 5_000 }
    );
  };

  const handleDeleteAddress = async (addr: DeliveryAddress) => {
    if (!window.confirm(`Delete saved location "${addr.label} · ${addr.buildingName}"?`)) return;
    try {
      await apiRequest(`/api/me/addresses/${encodeURIComponent(addr.id)}`, { method: 'DELETE' });
      if (selectedAddress?.id === addr.id) setSelectedAddress(null);
      await refreshMe();
      toast('Saved location deleted', 'info');
    } catch (err: any) {
      toast('Could not delete location', 'error', err?.message);
    }
  };

  const handleSave = async () => {
    if (!chosenLoc) return;
    const addr: DeliveryAddress = {
      id: chosenLoc.id || `addr-${Date.now()}`,
      label: label.trim() || (locType === 'hostel' ? 'Hostel' : locType === 'admission_cell' ? 'Admission Cell' : 'Academic'),
      locationType: locType,
      buildingName: chosenLoc.name,
      block: block || chosenLoc.blocks?.[0] || '',
      floor: floor || chosenLoc.floors?.[0] || '',
      roomOrDept: roomOrDept.trim() || (locType === 'hostel' ? 'Room 101' : 'Reception'),
      dropPoint: chosenLoc.nearestFoodCourt ? `Nearest pickup: ${chosenLoc.nearestFoodCourt}` : '',
      zone: chosenLoc.zone,
      instructions: instructions.trim(),
    };
    setSelectedAddress(addr);
    if (authUser && profile) {
      setSaving(true);
      try {
        const next = [addr, ...(profile.savedAddresses || []).filter((a) => a.buildingName !== addr.buildingName || a.roomOrDept !== addr.roomOrDept)].slice(0, 6);
        await apiRequest('/api/me/addresses', { method: 'PUT', body: JSON.stringify({ savedAddresses: next }) });
        await refreshMe();
        toast('Campus drop point saved', 'success');
      } catch {
        // still keep selectedAddress in session
      } finally {
        setSaving(false);
      }
    } else {
      toast('Drop point updated for this session', 'info');
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Your Delivery Location"
      subtitle={`Use your live GPS directly — no latitude or longitude typing needed`}
    >
      <div className="space-y-4">
        {/* Direct Live GPS Card */}
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2.5">
          <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
            <Crosshair className="h-4 w-4 text-emerald-600" /> Use My Current Live GPS Location
          </div>
          <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
            Directly shares your exact phone location with the nearest rider and calculates the exact delivery distance &amp; rider cut from the shop.
          </p>
          <input
            value={gpsNote}
            onChange={(e) => setGpsNote(e.target.value)}
            placeholder="Optional landmark / room # (e.g. Tagore B, Room 204)"
            className="w-full rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs outline-none focus:border-emerald-500"
          />
          <Button variant="emerald" size="md" className="w-full" onClick={handleUseLiveGps} disabled={gpsLoading}>
            {gpsLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
            {gpsLoading ? 'Detecting your GPS...' : 'Use My Live GPS Now'}
          </Button>
        </div>

        {profile?.savedAddresses && profile.savedAddresses.length > 0 && (
          <div>
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Saved Locations</div>
            <div className="grid gap-2">
              {profile.savedAddresses.map((addr) => {
                const active = selectedAddress?.id === addr.id;
                return (
                  <div
                    key={addr.id}
                    className={`flex items-center justify-between gap-2 rounded-2xl border p-3 ${
                      active
                        ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAddress(addr);
                        onClose();
                      }}
                      className="flex-1 flex items-start gap-2.5 text-left cursor-pointer min-w-0"
                    >
                      <MapPin className="h-4 w-4 text-orange-500 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{addr.label} · {addr.buildingName}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {[addr.block, addr.floor, addr.roomOrDept].filter(Boolean).join(' • ')}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {active && <Check className="h-4 w-4 text-orange-600" />}
                      <button
                        type="button"
                        onClick={() => handleDeleteAddress(addr)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        aria-label={`Delete ${addr.label}`}
                        title="Delete saved location"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5" /> Add Campus Location
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'hostel' as const, label: 'Hostels', icon: Home },
              { id: 'academic_building' as const, label: 'Academic', icon: Building2 },
              { id: 'admission_cell' as const, label: 'Admission C2', icon: MapPin },
            ].map((t) => {
              const Icon = t.icon;
              const active = locType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setLocType(t.id);
                    setLocId('');
                  }}
                  className={`rounded-xl border py-2 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    active
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 text-orange-700 dark:text-orange-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Building / Hostel Name</label>
            <select
              value={chosenLoc?.id || ''}
              onChange={(e) => setLocId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm"
            >
              {(filtered.length ? filtered : deliveryLocations).map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.zone})
                </option>
              ))}
            </select>
            {chosenLoc && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold text-slate-700 dark:text-slate-200">
                  {chosenLoc.zone}
                </span>
                {chosenLoc.nearestFoodCourt && (
                  <span className="rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    Nearest: {chosenLoc.nearestFoodCourt} ({chosenLoc.nearestDistanceM}m{chosenLoc.isEstimated ? ' est.' : ' GPS'})
                  </span>
                )}
                {chosenLoc.secondFoodCourt && (
                  <span className="rounded-full bg-sky-50 dark:bg-sky-950/40 px-2 py-0.5 font-semibold text-sky-700 dark:text-sky-300">
                    2nd: {chosenLoc.secondFoodCourt} ({chosenLoc.secondDistanceM}m{chosenLoc.secondCrossesRoad ? ' · road crossing' : ''})
                  </span>
                )}
                {chosenLoc.crossesRoad && (
                  <span className="rounded-full bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 font-bold text-amber-800 dark:text-amber-300">
                    Across Main Road
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Block / Wing</label>
              <select
                value={block || chosenLoc?.blocks?.[0] || ''}
                onChange={(e) => setBlock(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                {(chosenLoc?.blocks || ['Main']).map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Floor</label>
              <select
                value={floor || chosenLoc?.floors?.[0] || ''}
                onChange={(e) => setFloor(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                {(chosenLoc?.floors || ['Ground']).map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{locType === 'hostel' ? 'Room #' : 'Room / Dept'}</label>
              <input
                value={roomOrDept}
                onChange={(e) => setRoomOrDept(e.target.value)}
                placeholder="204"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label (e.g. My Hostel)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            />
            <input
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Drop instructions (e.g. Call at gate)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs"
            />
          </div>

          <Button className="w-full" onClick={handleSave} disabled={saving || !chosenLoc}>
            {saving ? 'Saving...' : 'Confirm Campus Drop Point'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
