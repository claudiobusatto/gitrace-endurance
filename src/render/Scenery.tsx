// The world around the circuit — so the whole screen is the race scenario, not
// a board the cars sit on. A big mowed-grass ground fills the viewport under the
// follow-camera, with upright props (trees, sponsor boards, grandstands, tyre
// barriers) placed in the in/outfield. Props are drawn in screen space at their
// world anchor via iso(), same trick as the GITRACE billboard.

import { iso } from '../engine/track';
import { font } from '../theme';

const abs = { position: 'absolute', left: 0, top: 0 } as const;
const place = (wx: number, wy: number) => {
  const [x, y] = iso(wx, wy);
  return `translate(${x}px, ${y}px)`;
};

// Deterministic scatter (small LCG) so the layout is stable across renders.
function scatter(n: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const cx = 1300;
  const cy = 850;
  const out: { wx: number; wy: number; k: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const f = 1.4 + rnd() * 1.25; // ring factor — always outside the oval
    out.push({ wx: cx + 1140 * f * Math.cos(a), wy: cy + 1030 * f * Math.sin(a), k: 0.8 + rnd() * 0.6 });
  }
  return out;
}

const TREES = [
  ...scatter(64, 7),
  // a few in the infield grass, clear of pit lane and the lake
  { wx: 640, wy: 660, k: 1 }, { wx: 500, wy: 780, k: 0.85 }, { wx: 780, wy: 560, k: 0.9 }, { wx: 1180, wy: 620, k: 1.05 },
];

function Tree({ wx, wy, k = 1 }: { wx: number; wy: number; k?: number }) {
  const r = 64 * k;
  return (
    <div style={{ ...abs, transform: place(wx, wy) }}>
      <div style={{ ...abs, width: r * 1.5, height: r * 0.5, borderRadius: '50%', background: 'oklch(0.62 0.06 142 / 0.5)', filter: 'blur(6px)', transform: 'translate(-50%,-50%)' }} />
      <div style={{ ...abs, width: 12 * k, height: 34 * k, background: 'oklch(0.42 0.05 60)', transform: 'translate(-50%,-100%)' }} />
      <div style={{ ...abs, width: r, height: r, borderRadius: '50%', background: 'oklch(0.62 0.13 145)', transform: `translate(-50%,-100%) translateY(-${18 * k}px)` }} />
      <div style={{ ...abs, width: r * 0.62, height: r * 0.62, borderRadius: '50%', background: 'oklch(0.7 0.13 143)', transform: `translate(-70%,-100%) translateY(-${30 * k}px)` }} />
    </div>
  );
}

const ADS: { wx: number; wy: number; text: string; color: string }[] = [
  { wx: 520, wy: 1560, text: 'OCTO OIL', color: 'oklch(0.65 0.17 25)' },
  { wx: 1060, wy: 1600, text: 'MERGE CO', color: 'oklch(0.62 0.16 262)' },
  { wx: 1620, wy: 1580, text: 'CI TURBO', color: 'oklch(0.65 0.17 148)' },
  { wx: 2120, wy: 1500, text: 'FORKLIFT', color: 'oklch(0.72 0.16 75)' },
  { wx: 760, wy: 250, text: 'REBASE', color: 'oklch(0.65 0.17 330)' },
  { wx: 1380, wy: 210, text: 'STDOUT', color: 'oklch(0.65 0.17 205)' },
  { wx: 1960, wy: 250, text: 'DIFFCO', color: 'oklch(0.65 0.17 25)' },
];

function AdBoard({ wx, wy, text, color }: { wx: number; wy: number; text: string; color: string }) {
  return (
    <div style={{ ...abs, transform: place(wx, wy) }}>
      <div style={{ position: 'absolute', left: -6, bottom: 4, width: 8, height: 74, background: 'oklch(0.4 0.02 60)' }} />
      <div style={{ position: 'absolute', left: 92, bottom: 4, width: 8, height: 74, background: 'oklch(0.34 0.02 60)' }} />
      <div
        style={{
          position: 'absolute', left: -60, bottom: 74, width: 220, height: 66, background: color,
          border: '5px solid oklch(0.99 0.005 85)', borderRadius: 6, display: 'flex', alignItems: 'center',
          justifyContent: 'center', fontFamily: font.display, fontSize: 30, color: 'oklch(0.99 0.005 85)',
          letterSpacing: '0.02em', boxShadow: '0 8px 0 oklch(0.3 0.02 60 / 0.2)',
        }}
      >
        {text}
      </div>
    </div>
  );
}

function Grandstand({ wx, wy, w = 620 }: { wx: number; wy: number; w?: number }) {
  const rows = 5;
  return (
    <div style={{ ...abs, transform: place(wx, wy) }}>
      {/* seating bank */}
      <div style={{ position: 'absolute', left: -w / 2, bottom: 40, width: w, height: 120, background: 'oklch(0.55 0.015 70)', borderRadius: '6px 6px 0 0', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ height: 120 / rows, background: i % 2 ? 'oklch(0.6 0.015 70)' : 'oklch(0.52 0.015 70)', borderTop: '2px solid oklch(0.72 0.03 80)' }} />
        ))}
      </div>
      {/* roof */}
      <div style={{ position: 'absolute', left: -w / 2 - 10, bottom: 152, width: w + 20, height: 20, background: 'oklch(0.3 0.02 60)', borderRadius: 5 }} />
    </div>
  );
}

const TYRES: [number, number][] = [
  [2560, 720], [2560, 980], [40, 720], [40, 980], [1300, 1500], [1300, 200],
];

function TyreStack({ wx, wy }: { wx: number; wy: number }) {
  return (
    <div style={{ ...abs, transform: place(wx, wy) }}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} style={{ ...abs, width: 34, height: 20, borderRadius: '50%', background: i % 2 ? 'oklch(0.28 0.008 260)' : 'oklch(0.24 0.008 260)', border: '5px solid oklch(0.22 0.008 260)', transform: `translate(-50%,-50%) translate(${(i % 2) * 6 - 3}px, -${i * 12}px)` }} />
      ))}
    </div>
  );
}

export function Scenery() {
  return (
    <>
      {/* Ground plane — large enough to fill the viewport at any follow-cam
          position. Tipped into the world like the track surface. */}
      <div style={{ ...abs, width: 16000, height: 16000, transform: 'translate(-50%,-50%) scaleY(0.5774)' }}>
        <svg width={16000} height={16000} viewBox="0 0 16000 16000" style={{ ...abs }}>
          <defs>
            <pattern id="grass-mow" width={16000} height={280} patternUnits="userSpaceOnUse">
              <rect width={16000} height={280} fill="oklch(0.8 0.075 140)" />
              <rect width={16000} height={140} fill="oklch(0.78 0.078 141)" />
            </pattern>
          </defs>
          <rect width={16000} height={16000} fill="url(#grass-mow)" />
        </svg>
      </div>

      {ADS.map((a) => (
        <AdBoard key={a.text} {...a} />
      ))}
      <Grandstand wx={1300} wy={1620} w={720} />
      <Grandstand wx={1300} wy={150} w={640} />
      {TYRES.map(([x, y]) => (
        <TyreStack key={`${x},${y}`} wx={x} wy={y} />
      ))}
      {TREES.map((t, i) => (
        <Tree key={i} {...t} />
      ))}
    </>
  );
}
