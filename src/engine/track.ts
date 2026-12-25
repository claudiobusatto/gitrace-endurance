// Tri-oval geometry + isometric projection — ported from "GITRACE Speedway.dc.html"
// renderVals(). One source of truth shared by the SVG renderer (Track.tsx) and
// the sim loop (sim.ts): the same centreline that draws the asphalt also places
// the cars on it.

export const BOX_W = 2600;
export const BOX_H = 1700;
export const TIP = 0.5774; // tan(30°) — the 2:1 dimetric vertical squash.

// How much bigger the racing surface is than the base design geometry. Scales
// the whole projected world (track, car positions, scenery anchors) so the
// circuit is gigantic while cars keep their own size and the camera stays put.
// Sized so a full grid of ~500 cars can ring the oval without overlapping.
export const TRACK_SCALE = 9;

type Pt = [number, number];
type Seg = [Pt, Pt, Pt, Pt]; // p0, c1, c2, p1

// Centreline, clockwise from the start line on the front stretch.
const start: Pt = [700, 1300];
const OVAL: [string, number[]][] = [
  ['tri', [1050, 1398, 1550, 1398, 1900, 1300]],
  ['t1', [2240, 1205, 2440, 1050, 2440, 850]],
  ['t2', [2440, 650, 2240, 495, 1900, 400]],
  ['bs', [1550, 368, 1050, 368, 700, 400]],
  ['t3', [360, 495, 160, 650, 160, 850]],
  ['t4', [160, 1050, 360, 1205, 700, 1300]],
];

const seg: Record<string, Seg> = {};
const dSeg: Record<string, string> = {};
let dAll = `M${start[0]} ${start[1]}`;
{
  let cur: Pt = start;
  for (const [k, s] of OVAL) {
    dAll += ' C' + s.join(' ');
    dSeg[k] = `M${cur[0]} ${cur[1]} C${s.join(' ')}`;
    seg[k] = [cur, [s[0], s[1]], [s[2], s[3]], [s[4], s[5]]];
    cur = [s[4], s[5]];
  }
  dAll += ' Z';
}

export const paths = {
  dAll,
  dTurns: [dSeg.t1, dSeg.t2, dSeg.t3, dSeg.t4].join(' '),
  dPit: 'M820 1168 C1110 1228 1490 1228 1780 1168',
  dFront: dSeg.tri,
  dBack: dSeg.bs,
};

/** World -> screen, enlarged by TRACK_SCALE. The plane carries no rotation. */
export function iso(bx: number, by: number): Pt {
  return [(bx - BOX_W / 2) * TRACK_SCALE, (by - BOX_H / 2) * TIP * TRACK_SCALE];
}

export interface Sample {
  sx: number;
  sy: number;
  h: number; // heading in degrees, already de-rotated by 45° for the car mesh
}

/** Sample a cubic segment at parameter t, offset `off` px along its normal. */
export function cubic(k: string, t: number, off = 0): Sample {
  const [p0, c1, c2, p1] = seg[k];
  const u = 1 - t;
  const f = (a: number, b: number, c: number, e: number) =>
    u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e;
  const g = (a: number, b: number, c: number, e: number) =>
    3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (e - c);
  let x = f(p0[0], c1[0], c2[0], p1[0]);
  let y = f(p0[1], c1[1], c2[1], p1[1]);
  const dx = g(p0[0], c1[0], c2[0], p1[0]);
  const dy = g(p0[1], c1[1], c2[1], p1[1]);
  const len = Math.hypot(dx, dy) || 1;
  if (off) {
    x += (-dy / len) * off;
    y += (dx / len) * off;
  }
  const [sx, sy] = iso(x, y);
  // The car mesh bakes in a 45° world rotation; this plane has none.
  return { sx: Math.round(sx), sy: Math.round(sy), h: Math.round((Math.atan2(dy, dx) * 180) / Math.PI) - 45 };
}

const ORDER = ['tri', 't1', 't2', 'bs', 't3', 't4'];

/**
 * Sample the whole loop at normalised progress p in [0,1), offset `off` px
 * toward the infield/outside for lanes. Each of the six segments owns an equal
 * slice of progress — good enough for a legible draft train.
 */
export function sampleLoop(p: number, off = 0): Sample {
  const q = ((p % 1) + 1) % 1;
  const scaled = q * ORDER.length;
  const idx = Math.min(ORDER.length - 1, Math.floor(scaled));
  const t = scaled - idx;
  return cubic(ORDER[idx], t, off);
}

// Billboard anchor (GITRACE sign), world -> screen.
export const billboard = iso(560, 1010);

// Sector labels along the centreline (label, screen pos).
export const SECTOR_LABELS = (
  [
    ['TRI-OVAL', 'tri', 0.5, 250],
    ['TURN 1-2', 't1', 0.5, 250],
    ['BACK STRAIGHT', 'bs', 0.5, -250],
    ['TURN 3-4', 't3', 0.5, 250],
  ] as [string, string, number, number][]
).map(([ch, k, t, off]) => {
  const s = cubic(k, t, off);
  return { ch, sx: s.sx, sy: s.sy };
});
