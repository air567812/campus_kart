import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  Bike,
  Store,
  AlertCircle,
} from 'lucide-react';
import type { CampusLocation, Vendor } from '../lib/types';

const TILE_SIZE = 256;

function latLngToWorld(lat: number, lng: number, zoom: number) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function worldToLatLng(x: number, y: number, zoom: number) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

export interface MapRiderPin {
  lat: number;
  lng: number;
  label?: string;
}

interface CampusMapProps {
  center?: { lat: number; lng: number };
  locations: CampusLocation[];
  vendors?: Vendor[];
  riderPin?: MapRiderPin | null;
  routeCoords?: { lat: number; lng: number }[];
  distanceLabel?: string;
  routeSource?: string;
  mode?: 'customer' | 'rider' | 'vendor' | 'admin';
  height?: number;
  onSelectLocation?: (loc: CampusLocation) => void;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
}

const DEFAULT_CENTER = { lat: 22.2876424, lng: 73.3646937 }; // Parul University verified campus pin

export function CampusMap({
  center = DEFAULT_CENTER,
  locations,
  vendors = [],
  riderPin,
  routeCoords = [],
  distanceLabel,
  routeSource,
  mode = 'customer',
  height = 360,
  onSelectLocation,
  onPickCoords,
}: CampusMapProps) {
  const [zoom, setZoom] = useState(16);
  const [viewCenter, setViewCenter] = useState(center);
  const [layer, setLayer] = useState<'satellite' | 'street'>('satellite');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedLoc, setSelectedLoc] = useState<CampusLocation | null>(null);
  const dragRef = useRef<{ x: number; y: number; startCenter: { lat: number; lng: number }; moved: boolean } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const width = 900; // internal projection box; scaled responsively via CSS/Resize? Use actual clientWidth when needed
  const getBoxSize = () => ({
    w: boxRef.current?.clientWidth || 640,
    h: height,
  });

  const pinnedLocations = useMemo(
    () =>
      locations.filter((l) => {
        const hasPin = l.lat !== null && l.lat !== undefined && l.lng !== null && l.lng !== undefined && Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng));
        if (!hasPin) return false;
        if (catFilter === 'food_court' && !l.isFoodCourt) return false;
        if (catFilter === 'hostel' && l.type !== 'hostel') return false;
        if (catFilter === 'academic' && l.type !== 'academic_building') return false;
        if (catFilter === 'admin_hospital' && !['admin_block', 'admission_cell', 'hospital'].includes(l.type)) return false;
        if (catFilter === 'parking_gate' && !['parking', 'gate', 'transport', 'pickup_point'].includes(l.type)) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          return (l.name || '').toLowerCase().includes(q) || (l.code || '').toLowerCase().includes(q);
        }
        return true;
      }),
    [locations, catFilter, search]
  );

  const unpinnedCount = useMemo(
    () => locations.filter((l) => l.lat === null || l.lat === undefined || l.lng === null || l.lng === undefined).length,
    [locations]
  );

  const project = (lat: number, lng: number) => {
    const { w, h } = getBoxSize();
    const c = latLngToWorld(viewCenter.lat, viewCenter.lng, zoom);
    const p = latLngToWorld(lat, lng, zoom);
    return { x: p.x - c.x + w / 2, y: p.y - c.y + h / 2 };
  };

  // Calculate visible slippy map tiles
  const tiles = useMemo(() => {
    const { w, h } = { w: boxRef.current?.clientWidth || width, h: height };
    const c = latLngToWorld(viewCenter.lat, viewCenter.lng, zoom);
    const minTx = Math.floor((c.x - w / 2) / TILE_SIZE);
    const maxTx = Math.floor((c.x + w / 2) / TILE_SIZE);
    const minTy = Math.floor((c.y - h / 2) / TILE_SIZE);
    const maxTy = Math.floor((c.y + h / 2) / TILE_SIZE);
    const maxTile = Math.pow(2, zoom) - 1;
    const out: { tx: number; ty: number; left: number; top: number; url: string }[] = [];
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        if (ty < 0 || ty > maxTile) continue;
        const wrappedX = ((tx % (maxTile + 1)) + (maxTile + 1)) % (maxTile + 1);
        const url =
          layer === 'satellite'
            ? `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${wrappedX}`
            : `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`;
        out.push({
          tx,
          ty,
          left: tx * TILE_SIZE - c.x + w / 2,
          top: ty * TILE_SIZE - c.y + h / 2,
          url,
        });
      }
    }
    return out;
  }, [viewCenter, zoom, layer, height]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, a')) return;
    dragRef.current = { x: e.clientX, y: e.clientY, startCenter: { ...viewCenter }, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    const startWorld = latLngToWorld(dragRef.current.startCenter.lat, dragRef.current.startCenter.lng, zoom);
    setViewCenter(worldToLatLng(startWorld.x - dx, startWorld.y - dy, zoom));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && !drag.moved && onPickCoords && boxRef.current) {
      const rect = boxRef.current.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const c = latLngToWorld(viewCenter.lat, viewCenter.lng, zoom);
      const picked = worldToLatLng(c.x + (px - rect.width / 2), c.y + (py - rect.height / 2), zoom);
      onPickCoords({ lat: Number(picked.lat.toFixed(6)), lng: Number(picked.lng.toFixed(6)) });
    }
  };

  const categories =
    mode === 'rider'
      ? [
          { id: 'all', label: 'All' },
          { id: 'food_court', label: 'Pickup Courts' },
          { id: 'hostel', label: 'Hostels' },
          { id: 'academic', label: 'Academic' },
        ]
      : [
          { id: 'all', label: 'All' },
          { id: 'food_court', label: 'Food Courts' },
          { id: 'hostel', label: 'Hostels' },
          { id: 'academic', label: 'Academic' },
          { id: 'admin_hospital', label: 'Admin & Hospital' },
          { id: 'parking_gate', label: 'Gates & Parking' },
        ];

  const routeSvg = useMemo(() => {
    if (!routeCoords || routeCoords.length < 2) return '';
    return routeCoords
      .map((pt) => {
        const p = project(pt.lat, pt.lng);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');
  }, [routeCoords, viewCenter, zoom]);

  const googleEarthUrl = (lat: number, lng: number) =>
    `https://earth.google.com/web/@${lat},${lng},85a,350d,35y,0h,0t,0r`;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
      {/* Top Toolbar */}
      <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => {
              const val = e.target.value;
              setSearch(val);
              const q = val.trim().toLowerCase();
              const match = q
                ? locations.find(
                    (l) =>
                      l.lat != null &&
                      l.lng != null &&
                      ((l.code || '').toLowerCase() === q || (l.name || '').toLowerCase().includes(q))
                  )
                : null;
              if (match && match.lat != null && match.lng != null) {
                setViewCenter({ lat: Number(match.lat), lng: Number(match.lng) });
                setSelectedLoc(match);
              }
            }}
            placeholder="Search code (H5, F2, A19, E2)..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1.5 text-xs outline-none focus:border-orange-500"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatFilter(c.id)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                catFilter === c.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Slippy Map Canvas */}
      <div
        ref={boxRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{ height }}
        className={`relative w-full overflow-hidden bg-slate-200 dark:bg-slate-800 select-none ${
          onPickCoords ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        {/* Satellite / OSM Tiles */}
        {tiles.map((t) => (
          <img
            key={`${layer}-${zoom}-${t.tx}-${t.ty}`}
            src={t.url}
            alt=""
            draggable={false}
            style={{ position: 'absolute', left: t.left, top: t.top, width: TILE_SIZE, height: TILE_SIZE }}
            className="pointer-events-none"
          />
        ))}

        {/* Route Polyline */}
        {routeSvg && (
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            <polyline points={routeSvg} fill="none" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={routeSvg} fill="none" stroke="#FF5B22" strokeWidth="3.5" strokeDasharray="8 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}

        {/* Campus anchor pin when viewing Parul */}
        {(() => {
          const anchor = project(center.lat, center.lng);
          return (
            <div
              style={{ left: anchor.x, top: anchor.y }}
              className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            >
              <div className="h-4 w-4 rounded-full bg-orange-500 border-2 border-white shadow-md" />
            </div>
          );
        })()}

        {/* Verified Building Pins */}
        {pinnedLocations.map((loc) => {
          const pos = project(Number(loc.lat), Number(loc.lng));
          const bg = loc.isFoodCourt
            ? 'bg-orange-500'
            : loc.type === 'hostel'
            ? 'bg-sky-600'
            : loc.type === 'hospital'
            ? 'bg-rose-600'
            : loc.type === 'academic_building'
            ? 'bg-indigo-600'
            : 'bg-slate-800';
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => {
                setSelectedLoc(loc);
                onSelectLocation?.(loc);
              }}
              style={{ left: pos.x, top: pos.y }}
              className={`absolute -translate-x-1/2 -translate-y-full px-1.5 py-0.5 rounded-md text-[10px] font-bold text-white shadow-md border border-white/90 cursor-pointer ${bg}`}
              title={loc.name}
            >
              {loc.code || loc.shortLabel || 'Pin'}
            </button>
          );
        })}

        {/* Pinned Vendor Markers */}
        {vendors
          .filter((v) => v.lat != null && v.lng != null)
          .map((v) => {
            const pos = project(Number(v.lat), Number(v.lng));
            return (
              <div
                key={v.id}
                style={{ left: pos.x, top: pos.y }}
                className="absolute -translate-x-1/2 -translate-y-full inline-flex items-center gap-1 rounded-full bg-white text-slate-900 border border-orange-500 px-2 py-0.5 text-[10px] font-bold shadow-md"
              >
                <Store className="h-2.5 w-2.5 text-orange-500" />
                {v.foodCourt || v.name.slice(0, 12)}
              </div>
            );
          })}

        {/* Live Rider GPS Marker */}
        {riderPin && Number.isFinite(riderPin.lat) && Number.isFinite(riderPin.lng) && (() => {
          const pos = project(riderPin.lat, riderPin.lng);
          return (
            <div
              style={{ left: pos.x, top: pos.y }}
              className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full bg-emerald-600 text-white px-2.5 py-1 text-[10px] font-bold shadow-lg border-2 border-white"
            >
              <Bike className="h-3 w-3" /> {riderPin.label || 'Rider Live'}
            </div>
          );
        })()}

        {/* Map Controls */}
        <div className="absolute right-3 top-3 flex flex-col gap-1.5 z-10">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(19, z + 1))}
            className="h-8 w-8 rounded-lg bg-white/95 text-slate-800 shadow border border-slate-200 flex items-center justify-center cursor-pointer"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(13, z - 1))}
            className="h-8 w-8 rounded-lg bg-white/95 text-slate-800 shadow border border-slate-200 flex items-center justify-center cursor-pointer"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setLayer((l) => (l === 'satellite' ? 'street' : 'satellite'))}
            className="h-8 w-8 rounded-lg bg-white/95 text-slate-800 shadow border border-slate-200 flex items-center justify-center cursor-pointer"
            title="Switch Satellite / Street view"
            aria-label="Toggle map layer"
          >
            <Layers className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewCenter(center)}
            className="h-8 w-8 rounded-lg bg-white/95 text-slate-800 shadow border border-slate-200 flex items-center justify-center cursor-pointer"
            title="Recenter on campus"
            aria-label="Recenter map"
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>

        {/* Attribution & Info Pill */}
        <div className="absolute left-3 bottom-2 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 text-white px-2.5 py-1 text-[10px] font-semibold backdrop-blur-sm">
            <MapPin className="h-3 w-3 text-orange-400" />
            {layer === 'satellite' ? 'Satellite' : 'Street'} · {pinnedLocations.length} verified pins
            {unpinnedCount > 0 ? ` · ${unpinnedCount} awaiting Google Earth` : ''}
          </div>
          {distanceLabel && (
            <div className="rounded-full bg-orange-600 text-white px-2.5 py-1 text-[10px] font-bold shadow">
              {distanceLabel}{routeSource ? ` (${routeSource.replace(/_/g, ' ')})` : ''}
            </div>
          )}
        </div>
      </div>

      {/* Selected Building / Admin Click Hint Bar */}
      <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50/70 dark:bg-slate-900">
        {selectedLoc ? (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-bold text-slate-900 dark:text-white">{selectedLoc.name}</span>
            <span className="text-[11px] font-mono text-slate-500">
              {Number(selectedLoc.lat).toFixed(6)}, {Number(selectedLoc.lng).toFixed(6)}
            </span>
            <a
              href={googleEarthUrl(Number(selectedLoc.lat), Number(selectedLoc.lng))}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-orange-600 font-semibold hover:underline"
            >
              Google Earth <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : onPickCoords ? (
          <span className="text-[11px] text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 text-orange-500 shrink-0" />
            Click any building roof on the Satellite layer to capture coordinates for verification.
          </span>
        ) : (
          <span className="text-[11px] text-slate-500">
            Campus Anchor: {center.lat.toFixed(6)}, {center.lng.toFixed(6)}
          </span>
        )}
        <a
          href={googleEarthUrl(viewCenter.lat, viewCenter.lng)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-orange-600"
        >
          Open in Google Earth <ExternalLink className="h-3 w-3" />
        </a>
      </div>
    </div>
  );
}
