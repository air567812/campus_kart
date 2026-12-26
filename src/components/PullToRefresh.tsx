import React, { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  refreshing?: boolean;
  children: React.ReactNode;
}

const THRESHOLD_PX = 68;

/**
 * Lightweight touch pull-to-refresh wrapper for mobile web & Android APKs.
 * Triggers real backend refresh when pulled past threshold at scroll top.
 */
export function PullToRefresh({ onRefresh, refreshing = false, children }: PullToRefreshProps) {
  const startYRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const [pullDist, setPullDist] = useState(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY > 4 || refreshing || inFlightRef.current) return;
    startYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null) return;
    const currentY = e.touches[0]?.clientY ?? startYRef.current;
    const delta = currentY - startYRef.current;
    if (delta > 0 && window.scrollY <= 4) {
      setPullDist(Math.min(96, delta * 0.55));
    } else if (delta < 0) {
      startYRef.current = null;
      setPullDist(0);
    }
  };

  const handleTouchEnd = async () => {
    const dist = pullDist;
    startYRef.current = null;
    setPullDist(0);
    if (dist >= THRESHOLD_PX && !inFlightRef.current && !refreshing) {
      inFlightRef.current = true;
      try {
        await onRefresh();
      } finally {
        inFlightRef.current = false;
      }
    }
  };

  const showBar = pullDist > 12 || refreshing;

  return (
    <div onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}>
      {showBar && (
        <div
          className="flex items-center justify-center overflow-hidden transition-all duration-150"
          style={{ height: refreshing ? 40 : Math.min(48, pullDist * 0.65) }}
          aria-live="polite"
        >
          <div className="inline-flex items-center gap-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shadow-sm">
            <RefreshCw className={`h-3.5 w-3.5 text-orange-500 ${refreshing || pullDist >= THRESHOLD_PX ? 'animate-spin' : ''}`} />
            <span>
              {refreshing
                ? 'Refreshing...'
                : pullDist >= THRESHOLD_PX
                ? 'Release to refresh'
                : 'Pull to refresh'}
            </span>
          </div>
        </div>
      )}
      {children}
    </div>
  );
}
