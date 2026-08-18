// Ported verbatim from "IsoCar.dc.html" renderVals(). A car is a list of
// stacked boxes ("slabs"), not a sprite: give it a hue and its five faces fall
// out of it, and shading/shadow/heading maths come along for free (Garage).

import type { CSSProperties } from 'react';
import type { ChassisModel } from '../data/types';

const CARBON = 'oklch(0.29 0.012 265)';
const TYRE = 'oklch(0.235 0.008 260)';
const RIM = 'oklch(0.6 0.015 250)';
const GLASS = 'oklch(0.56 0.05 235)';
const PLATE = 'oklch(0.95 0.01 95)';

// [kind, l, w, h, x, y, z, r, minTier?]
type Part = [string, number, number, number, number, number, number, number, number?];

interface ModelSpec {
  shadow: [number, number];
  parts: Part[];
  wheels: {
    fx: number; rx: number; hy: number; l: number; w: number; h: number;
    rl?: number; rw?: number; rh?: number;
  };
}

const M: Record<ChassisModel, ModelSpec> = {
  gt3: {
    shadow: [178, 84],
    parts: [
      ['dark', 146, 56, 5, 0, 0, 3, 4],
      ['dark', 14, 68, 4, 76, 0, 5, 2],
      ['body', 44, 22, 9, 46, 33, 22, 5],
      ['body', 44, 22, 9, 46, -33, 22, 5],
      ['body', 46, 22, 9, -46, 33, 22, 5],
      ['body', 46, 22, 9, -46, -33, 22, 5],
      ['body', 142, 66, 9, 0, 0, 9, 5],
      ['body', 134, 62, 13, -2, 0, 18, 6],
      ['body', 46, 54, 5, 46, 0, 27, 4],
      ['glass', 48, 48, 15, -8, 0, 31, 5],
      ['body', 38, 44, 4, -10, 0, 41, 4],
      ['plate', 14, 18, 1, -10, 0, 43.6, 2],
      ['body', 32, 58, 6, -52, 0, 26, 4],
      ['body', 5, 9, 4, 18, 35, 31, 2],
      ['body', 5, 9, 4, 18, -35, 31, 2],
      ['dark', 6, 6, 13, -64, 20, 32, 1, 2],
      ['dark', 6, 6, 13, -64, -20, 32, 1, 2],
      ['dark', 18, 64, 4, -66, 0, 40, 2, 2],
      ['dark', 78, 6, 5, 0, 34, 8, 2, 3],
      ['dark', 78, 6, 5, 0, -34, 8, 2, 3],
      ['dark', 14, 56, 8, -76, 0, 7, 2, 3],
    ],
    wheels: { fx: 46, rx: -46, hy: 33, l: 30, w: 15, h: 28 },
  },
  proto: {
    shadow: [198, 88],
    parts: [
      ['dark', 172, 62, 5, 0, 0, 3, 6],
      ['body', 166, 70, 11, 0, 0, 9, 7],
      ['body', 52, 52, 9, 60, 0, 16, 8],
      ['body', 92, 66, 10, -10, 0, 18, 7],
      ['glass', 42, 42, 13, 2, 0, 28, 8],
      ['body', 44, 4, 13, -36, 0, 30, 2],
      ['body', 40, 52, 8, -52, 0, 26, 5],
      ['plate', 12, 16, 1, -52, 0, 30.6, 2],
      ['body', 34, 16, 6, 56, 36, 30, 4],
      ['body', 34, 16, 6, 56, -36, 30, 4],
      ['body', 34, 16, 6, -52, 36, 30, 4],
      ['body', 34, 16, 6, -52, -36, 30, 4],
      ['dark', 6, 6, 14, -76, 24, 32, 1, 2],
      ['dark', 6, 6, 14, -76, -24, 32, 1, 2],
      ['dark', 18, 72, 4, -78, 0, 40, 2, 2],
      ['dark', 10, 14, 3, 62, 30, 14, 1, 3],
      ['dark', 10, 14, 3, 62, -30, 14, 1, 3],
      ['dark', 90, 5, 5, 0, 36, 8, 2, 3],
    ],
    wheels: { fx: 56, rx: -52, hy: 36, l: 32, w: 14, h: 30 },
  },
  stock: {
    shadow: [172, 86],
    parts: [
      ['dark', 146, 60, 5, 0, 0, 3, 4],
      ['body', 146, 70, 12, 0, 0, 9, 5],
      ['body', 140, 66, 13, 0, 0, 20, 6],
      ['body', 40, 58, 4, 48, 0, 28, 3],
      ['body', 12, 70, 11, 70, 0, 11, 3],
      ['body', 42, 22, 10, 48, 33, 22, 5],
      ['body', 42, 22, 10, 48, -33, 22, 5],
      ['body', 44, 22, 10, -46, 33, 22, 5],
      ['body', 44, 22, 10, -46, -33, 22, 5],
      ['glass', 58, 54, 19, -10, 0, 34, 5],
      ['body', 54, 52, 5, -10, 0, 45, 5],
      ['plate', 20, 22, 1, -10, 0, 48, 2],
      ['dark', 8, 64, 9, -68, 0, 28, 2, 2],
      ['dark', 84, 5, 5, 0, 35, 8, 2, 3],
      ['dark', 84, 5, 5, 0, -35, 8, 2, 3],
      ['dark', 12, 60, 7, -72, 0, 7, 2, 3],
    ],
    wheels: { fx: 48, rx: -46, hy: 33, l: 30, w: 15, h: 28 },
  },
  formula: {
    shadow: [190, 76],
    parts: [
      ['dark', 168, 36, 4, 0, 0, 3, 3],
      ['body', 62, 20, 9, 58, 0, 11, 6],
      ['body', 72, 32, 13, -2, 0, 13, 6],
      ['body', 50, 14, 11, -6, 24, 12, 5],
      ['body', 50, 14, 11, -6, -24, 12, 5],
      ['dark', 20, 22, 3, 10, 0, 24, 6],
      ['body', 16, 16, 15, -24, 0, 25, 5],
      ['body', 44, 28, 11, -46, 0, 19, 6],
      ['plate', 10, 14, 1, -46, 0, 25, 2],
      ['dark', 16, 74, 3, 80, 0, 6, 1, 2],
      ['dark', 16, 4, 10, 80, 36, 9, 1, 2],
      ['dark', 16, 4, 10, 80, -36, 9, 1, 2],
      ['dark', 6, 6, 14, -78, 0, 25, 1, 2],
      ['dark', 14, 62, 4, -80, 0, 34, 1, 2],
      ['dark', 14, 4, 12, -80, 30, 34, 1, 2],
      ['dark', 14, 4, 12, -80, -30, 34, 1, 2],
      ['dark', 14, 34, 8, -84, 0, 7, 2, 3],
    ],
    wheels: { fx: 58, rx: -56, hy: 40, l: 30, w: 14, h: 30, rl: 34, rw: 16, rh: 34 },
  },
};

const mix = (c: string, o: string, p: number) => `color-mix(in oklab, ${c}, ${o} ${p}%)`;

interface Slab {
  l: number; w: number; h: number; x: number; y: number; z: number; r: number;
  hz: number; lz: number; wz: number;
  top: string; xp: string; xm: string; yp: string; ym: string;
}

function buildCar(model: ChassisModel, livery: string, tier: number) {
  const spec = M[model] ?? M.gt3;
  const base: Record<string, string> = {
    body: livery, dark: CARBON, glass: GLASS, tyre: TYRE, rim: RIM, plate: PLATE,
  };

  const wh = spec.wheels;
  const wheelParts: Part[] = [];
  ([[wh.fx, wh.l, wh.w, wh.h], [wh.rx, wh.rl ?? wh.l, wh.rw ?? wh.w, wh.rh ?? wh.h]] as const).forEach(
    ([x, l, w, h]) => {
      [wh.hy, -wh.hy].forEach((y) => {
        wheelParts.push(['tyre', l, w, h, x, y, h / 2, Math.round(h / 3)]);
        wheelParts.push(['rim', Math.round(l * 0.34), w + 2, Math.round(h * 0.34), x, y, h / 2, Math.round(h / 5)]);
      });
    },
  );

  const slabs: Slab[] = spec.parts
    .concat(wheelParts)
    .filter((p) => (p[8] || 1) <= tier)
    .map(([k, l, w, h, x, y, z, r]) => {
      const c = base[k] || livery;
      const light = k === 'glass' ? 20 : k === 'plate' ? 0 : 7;
      return {
        l, w, h, x, y, z, r: r || 0,
        hz: h / 2, lz: l / 2, wz: w / 2,
        top: light ? mix(c, 'white', light) : c,
        xp: mix(c, 'black', 12),
        xm: mix(c, 'black', 26),
        yp: mix(c, 'black', 19),
        ym: mix(c, 'black', 34),
      };
    });

  return { slabs, shadowL: spec.shadow[0], shadowW: spec.shadow[1] };
}

const abs: CSSProperties = { position: 'absolute', left: 0, top: 0 };

export interface IsoCarProps {
  model?: ChassisModel;
  color: string;
  tier: number;
  heading?: number;
  scale?: number;
}

export function IsoCar({ model = 'gt3', color, tier, heading = 0, scale = 1 }: IsoCarProps) {
  const { slabs, shadowL, shadowW } = buildCar(model, color, tier);
  const hasTrail = tier >= 4;
  const zrot = 45 + heading;

  return (
    <div style={{ position: 'relative', width: 0, height: 0, transformStyle: 'preserve-3d', transform: `scale(${scale})` }}>
      <div style={{ ...abs, transformStyle: 'preserve-3d', transform: `rotateX(60deg) rotateZ(${zrot}deg)` }}>
        <div
          style={{
            ...abs, width: shadowL, height: shadowW, borderRadius: '50%',
            background: 'rgba(28,22,12,0.32)', filter: 'blur(10px)',
            transform: 'translate(-50%,-50%) translateZ(0.5px)',
          }}
        />
        {hasTrail && (
          <div
            style={{
              ...abs, width: 210, height: 30, borderRadius: '50%', filter: 'blur(8px)', opacity: 0.8,
              transform: 'translate(-50%,-50%) translateZ(3px) translateX(-150px)',
              background: `linear-gradient(to right, rgba(255,255,255,0) 0%, ${color} 100%)`,
            }}
          />
        )}
        {slabs.map((p, i) => (
          <div key={i} style={{ ...abs, transformStyle: 'preserve-3d', transform: `translateZ(${p.z}px) translateX(${p.x}px) translateY(${p.y}px)` }}>
            <div style={{ ...abs, width: p.l, height: p.w, borderRadius: p.r, background: p.top, transform: `translate(-50%,-50%) translateZ(${p.hz}px)` }} />
            <div style={{ ...abs, width: p.h, height: p.w, background: p.xp, transform: `translate(-50%,-50%) rotateY(90deg) translateZ(${p.lz}px)` }} />
            <div style={{ ...abs, width: p.h, height: p.w, background: p.xm, transform: `translate(-50%,-50%) rotateY(-90deg) translateZ(${p.lz}px)` }} />
            <div style={{ ...abs, width: p.l, height: p.h, background: p.yp, transform: `translate(-50%,-50%) rotateX(-90deg) translateZ(${p.wz}px)` }} />
            <div style={{ ...abs, width: p.l, height: p.h, background: p.ym, transform: `translate(-50%,-50%) rotateX(90deg) translateZ(${p.wz}px)` }} />
          </div>
        ))}
      </div>
    </div>
  );
}
