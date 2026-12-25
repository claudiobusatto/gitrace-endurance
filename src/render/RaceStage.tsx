// The race world — a large circuit under a close broadcast camera that tracks
// the cars in `focus`. Cars are painted in sy-ascending order (far cars first) so there
// are no z-index fights (Design System §02).

import { useEffect, useRef, useState } from 'react';
import type { RaceSnapshot } from '../engine/sim';
import { sampleLoop } from '../engine/track';
import type { ChassisModel } from '../data/types';
import { IsoCar } from './IsoCar';
import { Track } from './Track';
import { Scenery } from './Scenery';
import { font } from '../theme';

const CAR_SCALE = 1.15;
const LINE = sampleLoop(0, 0);
const LINE_ZOOM = 1.35; // closer in for a photo finish
const CAM_RATE = 7.7; // 1/s, how fast the camera closes on its target
// Default camera zoom. Adjustable live via the on-screen control (App). The
// circuit's physical size is TRACK_SCALE (world geometry); this is just the lens.
export const DEFAULT_ZOOM = 0.7;
export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 4;

// Cheap far-field car — a flat top-down silhouette. Proportions per chassis
// class so a distant car still reads as its own model (nose at +X). Crossing the
// LOD boundary keeps the same shape, so cars never appear to swap models.
const MK: Record<ChassisModel, { l: number; w: number; r: number; wing: boolean }> = {
  gt3: { l: 150, w: 70, r: 16, wing: false },
  proto: { l: 182, w: 60, r: 26, wing: false },
  stock: { l: 150, w: 78, r: 12, wing: false },
  formula: { l: 182, w: 40, r: 10, wing: true },
};

function Marker({ model, color, heading }: { model: ChassisModel; color: string; heading: number }) {
  const m = MK[model] ?? MK.gt3;
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, transform: `rotate(${heading}deg)` }}>
      <div style={{ position: 'absolute', left: 0, top: 0, width: m.l, height: m.w + 8, borderRadius: m.r + 6, background: 'oklch(0.3 0.02 60 / 0.35)', filter: 'blur(4px)', transform: 'translate(-50%,-40%)' }} />
      {m.wing && <div style={{ position: 'absolute', left: 0, top: 0, width: 14, height: m.w + 30, borderRadius: 4, background: 'oklch(0.3 0.012 265)', transform: 'translate(-50%,-50%) translateX(78px)' }} />}
      {m.wing && <div style={{ position: 'absolute', left: 0, top: 0, width: 16, height: m.w + 24, borderRadius: 4, background: 'oklch(0.3 0.012 265)', transform: 'translate(-50%,-50%) translateX(-82px)' }} />}
      <div style={{ position: 'absolute', left: 0, top: 0, width: m.l, height: m.w, borderRadius: m.r, background: color, transform: 'translate(-50%,-50%)', boxShadow: 'inset 0 10px 0 oklch(1 0 0 / 0.18), inset 0 -12px 0 oklch(0 0 0 / 0.22)' }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: m.l * 0.32, height: m.w * 0.6, borderRadius: 8, background: 'oklch(0.56 0.05 235)', transform: 'translate(-50%,-50%) translateX(-10px)' }} />
    </div>
  );
}

// Fuel gauge (commits) under a car's name tag.
function FuelBar({ fuel, max }: { fuel: number; max: number }) {
  const pct = Math.max(0, Math.min(1, fuel / (max || 1)));
  const color = pct > 0.4 ? 'oklch(0.65 0.17 148)' : pct > 0.15 ? 'oklch(0.72 0.16 75)' : 'oklch(0.65 0.17 25)';
  return (
    <span style={{ display: 'block', height: 10, borderRadius: 5, background: 'oklch(0.4 0.02 60)', overflow: 'hidden' }}>
      <span style={{ display: 'block', height: '100%', width: `${pct * 100}%`, background: color, borderRadius: 5 }} />
    </span>
  );
}

function useViewport() {
  const [v, setV] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

export function RaceStage({ snap, focus, zoom = DEFAULT_ZOOM, showSectorLabels = false }: { snap: RaceSnapshot; focus: string[]; zoom?: number; showSectorLabels?: boolean }) {
  const { w, h } = useViewport();

  // Small screens would shrink the cars to dots, so the lens has a floor.
  const fit = Math.max(0.3, Math.min(w / 2500, h / 1200));
  // Camera target = the middle of the cars in focus, smoothed so it glides. When
  // the focus moves to a car far off screen it cuts, as a broadcast would.
  const cam = useRef<{ x: number; y: number; k: number; at: number } | null>(null);
  const inFocus = snap.cars.filter((c) => focus.includes(c.login));
  const wantK = fit * zoom * (snap.atLine ? LINE_ZOOM : 1);
  // The line sits a little low, clear of the banner.
  const target = snap.atLine ? [{ sx: LINE.sx, sy: LINE.sy - (0.04 * h) / wantK }] : inFocus.length ? inFocus : snap.cars.slice(0, 1);
  const cx = target.reduce((m, c) => m + c.sx, 0) / (target.length || 1);
  const cy = target.reduce((m, c) => m + c.sy, 0) / (target.length || 1);
  const far = cam.current && Math.hypot(cx - cam.current.x, cy - cam.current.y) * wantK > w * 0.75;
  const now = performance.now();
  if (!cam.current || far) cam.current = { x: cx, y: cy, k: wantK, at: now };
  // Smoothing by time, not by frame, so a slow phone does not lose the car.
  const glide = 1 - Math.exp((-CAM_RATE * (now - cam.current.at)) / 1000);
  cam.current.x += (cx - cam.current.x) * glide;
  cam.current.y += (cy - cam.current.y) * glide;
  // The lens glides too, except on the start screen, where no frames follow.
  cam.current.k += (wantK - cam.current.k) * (snap.phase === 'grid' ? 1 : glide);
  cam.current.at = now;
  const k = cam.current.k;
  const camX = cam.current.x;
  const camY = cam.current.y;

  const tx = w / 2 - k * camX;
  const ty = h * (w <= 760 ? 0.46 : 0.5) - k * camY; // clear the driver panel on phones
  const tag = Math.min(2.2, Math.max(1, 0.34 / k)); // name tags stay readable when far out

  // LOD with hysteresis: a car becomes detailed inside ENTER and only drops back
  // to the marker past EXIT, so cars near the boundary don't flip every frame.
  const detailed = useRef<Set<string>>(new Set());
  const ENTER = 1000 * 1000;
  const EXIT = 1300 * 1300;
  // Off-screen cars are culled entirely (cheapest LOD). Margin covers car size.
  const cullX = w / 2 + 280;
  const cullY = h / 2 + 280;

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: 'oklch(0.72 0.078 141)' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${k})` }}>
        <Scenery />
        <Track colors={snap.cars.map((c) => c.color)} showSectorLabels={showSectorLabels} />

        {/* Stable DOM order (keyed by login); paint order via z-index from sy so
            React never reorders/reuses car subtrees between frames. */}
        {snap.cars.map((c) => {
          const sdx = (c.sx - camX) * k;
          const sdy = (c.sy - camY) * k;
          const det = detailed.current;

          // Off-screen: draw nothing at all.
          if (Math.abs(sdx) > cullX || Math.abs(sdy) > cullY) {
            det.delete(c.login);
            return null;
          }

          const d2 = sdx * sdx + sdy * sdy;
          const isDet = det.has(c.login) ? d2 < EXIT : d2 < ENTER;
          if (isDet) det.add(c.login);
          else det.delete(c.login);
          const tagged = d2 < 240 * 240;
          return (
            <div key={c.login} style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, transform: `translate(${c.sx}px, ${c.sy}px)`, zIndex: Math.round(c.sy / 4) + 100000 }}>
              <div style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {isDet ? <IsoCar model={c.model} color={c.color} tier={c.tier} heading={c.h} scale={CAR_SCALE} /> : <Marker model={c.model} color={c.color} heading={c.h} />}
              </div>
              {tagged && (
                <div style={{ position: 'absolute', left: 0, top: 0, transformOrigin: '50% 100%', transform: `translate(-50%,-100%) translateY(-120px) scale(${tag})`, whiteSpace: 'nowrap', fontFamily: font.mono, fontSize: 30, fontWeight: 500, color: 'oklch(0.99 0.005 85)', background: 'oklch(0.25 0.02 60)', padding: '7px 15px', borderRadius: 7, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'stretch' }}>
                  <span>{c.login}{c.status === 'pitting' ? '  · PIT' : c.status === 'limping' ? '  · LOW FUEL' : ''}</span>
                  <FuelBar fuel={c.fuel} max={c.maxFuel} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
