// The pit complex, styled to the Pitwall design system (warm matte surfaces,
// oklch palette, curb + checker language, amber accents, Archivo / IBM Plex Mono).
//
// PitRoad  — flat art in the tipped ground plane (embed inside the track SVG):
//            the box lane, red/white curbs, one marked box per car, chevrons.
// PitGarage — an upright garage building standing behind the boxes (screen-space
//            at a world anchor, same trick as the GITRACE billboard).
//
// Every size comes from engine/pits.ts, so cars stop in the box drawn for them.
// `colors` holds the cars' liveries in grid order.

import { BAYS, BAY_W, BOX_DEPTH, LANE_X0, LANE_X1, LANE_Y, bayX } from '../engine/pits';
import { iso, TRACK_SCALE } from '../engine/track';
import { font } from '../theme';

const LANE = `M700 1300 L${LANE_X0} ${LANE_Y} L${LANE_X1} ${LANE_Y} L1900 1300`;
const LEFT = bayX(0) - BAY_W / 2;
const WIDTH = BAYS * BAY_W;
const HALF = 28; // half the lane's width
const BACK = LANE_Y - BOX_DEPTH - 20; // where the boxes meet the garage
const EMPTY = 'oklch(0.55 0.01 260)';
const bays = Array.from({ length: BAYS }, (_, i) => i);

export function PitRoad({ colors }: { colors: string[] }) {
  return (
    <g>
      <defs>
        <pattern id="pit-curb" width={64} height={8} patternUnits="userSpaceOnUse">
          <rect width={64} height={8} fill="oklch(0.97 0.01 90)" />
          <rect width={32} height={8} fill="oklch(0.62 0.19 25)" />
        </pattern>
      </defs>

      {/* concrete apron the boxes sit on, in front of the garages */}
      <rect x={LEFT - 18} y={BACK} width={WIDTH + 36} height={LANE_Y - BACK} fill="oklch(0.83 0.008 85)" />

      {/* box lane asphalt */}
      <path d={LANE} fill="none" stroke="oklch(0.32 0.014 258)" strokeWidth={HALF * 2 + 12} strokeLinejoin="round" strokeLinecap="round" />
      <path d={LANE} fill="none" stroke="oklch(0.44 0.014 258)" strokeWidth={HALF * 2} strokeLinejoin="round" strokeLinecap="round" />

      {/* red/white curb between the lane and the circuit */}
      <rect x={LANE_X0 + 20} y={LANE_Y + HALF} width={LANE_X1 - LANE_X0 - 40} height={8} fill="url(#pit-curb)" />

      {/* blue pit-lane speed line + painted label */}
      <path d={`M${LANE_X0 + 4} ${LANE_Y + HALF - 7} L${LANE_X1 - 4} ${LANE_Y + HALF - 7}`} fill="none" stroke="oklch(0.6 0.15 250)" strokeWidth={4} strokeDasharray="34 26" opacity={0.9} />
      <text x={LEFT + WIDTH / 2} y={LANE_Y + 8} textAnchor="middle" fill="oklch(0.9 0.02 90)" fontFamily="'IBM Plex Mono', monospace" fontSize={24} letterSpacing={16} opacity={0.4}>PIT LANE</text>

      {/* one box per car, edged in its livery */}
      {bays.map((i) => (
        <g key={i}>
          <rect x={bayX(i) - 19} y={LANE_Y - BOX_DEPTH - 13} width={38} height={28} rx={2} fill="oklch(0.74 0.008 85)" stroke="oklch(0.97 0.01 90)" strokeWidth={2} />
          <rect x={bayX(i) - 19} y={LANE_Y - BOX_DEPTH + 11} width={38} height={5} fill={colors[i] ?? EMPTY} />
        </g>
      ))}

      {/* yellow merge chevrons at the entry and exit tapers */}
      {[0, 1, 2].map((i) => (
        <path key={`en${i}`} d={`M${712 + i * 22} ${1282 - i * 33} l16 -24 l9 6 l-16 24 z`} fill="oklch(0.78 0.15 90)" opacity={0.85} />
      ))}
      {[0, 1, 2].map((i) => (
        <path key={`ex${i}`} d={`M${1816 + i * 22} ${1195 + i * 28} l17 22 l-8 6 l-17 -22 z`} fill="oklch(0.78 0.15 90)" opacity={0.85} />
      ))}
    </g>
  );
}

const abs = { position: 'absolute', left: 0, top: 0 } as const;

export function PitGarage({ colors }: { colors: string[] }) {
  const [ax, ay] = iso(LEFT + WIDTH / 2, BACK); // front-base centre, behind the boxes
  const pad = 12 * TRACK_SCALE;
  const w = WIDTH * TRACK_SCALE + pad * 2;
  const h = 620;
  const roofH = 150;
  const bayW = BAY_W * TRACK_SCALE;

  return (
    <div style={{ ...abs, transform: `translate(${ax}px, ${ay}px)` }}>
      {/* whole building rises up from the base anchor */}
      <div style={{ ...abs, transform: 'translate(-50%,-100%)', width: w, height: h }}>
        {/* body */}
        <div style={{ ...abs, width: w, height: h, background: 'oklch(0.29 0.02 60)', borderRadius: '40px 40px 0 0' }} />

        {/* overhanging roof cap + wordmark */}
        <div style={{ ...abs, left: -w * 0.008, width: w * 1.016, height: roofH, background: 'oklch(0.22 0.02 60)', borderRadius: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: roofH * 0.5 }}>
          <span style={{ width: roofH * 0.9, height: roofH * 0.24, background: 'oklch(0.72 0.16 75)' }} />
          <span style={{ fontFamily: font.display, fontSize: roofH * 0.6, letterSpacing: '0.04em', color: 'oklch(0.97 0.01 85)' }}>PITWALL GARAGES</span>
          <span style={{ width: roofH * 0.9, height: roofH * 0.24, background: 'oklch(0.72 0.16 75)' }} />
        </div>

        {/* one garage per car, lined up with its box */}
        {bays.map((i) => (
          <div key={i} style={{ position: 'absolute', left: pad + i * bayW + 18, width: bayW - 36, top: roofH + 30, bottom: 0, background: 'linear-gradient(oklch(0.24 0.02 80), oklch(0.14 0.01 260))', borderRadius: '20px 20px 0 0', overflow: 'hidden' }}>
            <div style={{ height: 130, background: colors[i] ?? EMPTY, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: font.mono, fontWeight: 600, fontSize: 96, color: 'oklch(0.15 0.02 60)' }}>{i + 1}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
