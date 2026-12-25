// The pit complex, styled to the Pitwall design system (warm matte surfaces,
// oklch palette, curb + checker language, amber accents, Archivo / IBM Plex Mono).
//
// PitRoad  — flat art in the tipped ground plane (embed inside the track SVG):
//            the box lane, red/white curbs, marked boxes, entry/exit chevrons.
// PitGarage — an upright garage building standing behind the boxes (screen-space
//            at a world anchor, same trick as the GITRACE billboard).

import { iso, TRACK_SCALE } from '../engine/track';
import { font, liveries } from '../theme';

const TEAM = Object.values(liveries);
const BAYS = 12;
const LANE = 'M700 1300 L800 1150 L1780 1150 L1890 1300';
const X0 = 812; // first box lane x
const XW = 80; // box pitch

export function PitRoad() {
  return (
    <g>
      <defs>
        <pattern id="pit-curb" width={64} height={12} patternUnits="userSpaceOnUse" patternTransform="rotate(0)">
          <rect width={64} height={12} fill="oklch(0.97 0.01 90)" />
          <rect width={32} height={12} fill="oklch(0.62 0.19 25)" />
        </pattern>
      </defs>

      {/* concrete apron the boxes sit on, in front of the garages */}
      <rect x={744} y={1088} width={1112} height={66} rx={6} fill="oklch(0.83 0.008 85)" />
      <rect x={744} y={1088} width={1112} height={66} rx={6} fill="none" stroke="oklch(0.75 0.008 85)" strokeWidth={3} />

      {/* box lane asphalt */}
      <path d={LANE} fill="none" stroke="oklch(0.32 0.014 258)" strokeWidth={106} strokeLinejoin="round" strokeLinecap="round" />
      <path d={LANE} fill="none" stroke="oklch(0.44 0.014 258)" strokeWidth={86} strokeLinejoin="round" strokeLinecap="round" />

      {/* red/white curbs down both edges of the straight */}
      <rect x={800} y={1092} width={982} height={12} fill="url(#pit-curb)" />
      <rect x={800} y={1196} width={982} height={12} fill="url(#pit-curb)" />

      {/* blue pit-lane speed line + painted label */}
      <path d="M804 1150 L1776 1150" fill="none" stroke="oklch(0.6 0.15 250)" strokeWidth={5} strokeDasharray="34 26" opacity={0.9} />
      <text x={1290} y={1163} textAnchor="middle" fill="oklch(0.9 0.02 90)" fontFamily="'IBM Plex Mono', monospace" fontSize={34} letterSpacing={16} opacity={0.5}>PIT LANE</text>

      {/* individual boxes with team-coloured number plates */}
      {Array.from({ length: BAYS }).map((_, i) => {
        const x = X0 + i * XW;
        const col = TEAM[i % TEAM.length];
        return (
          <g key={i}>
            <rect x={x} y={1118} width={64} height={64} rx={4} fill="none" stroke="oklch(0.9 0.02 90)" strokeWidth={3} opacity={0.7} />
            <rect x={x} y={1118} width={64} height={16} fill={col} opacity={0.9} />
            <rect x={x + 24} y={1150} width={16} height={30} fill="oklch(0.24 0.008 260)" />
          </g>
        );
      })}

      {/* yellow/black merge chevrons at the entry and exit tapers */}
      {[0, 1, 2].map((i) => (
        <path key={`en${i}`} d={`M${724 + i * 26} 1286 l40 -60 l14 8 l-40 60 z`} fill="oklch(0.78 0.15 90)" opacity={0.85} />
      ))}
      {[0, 1, 2].map((i) => (
        <path key={`ex${i}`} d={`M${1806 + i * 26} 1226 l40 60 l-14 8 l-40 -60 z`} fill="oklch(0.78 0.15 90)" opacity={0.85} />
      ))}
    </g>
  );
}

const abs = { position: 'absolute', left: 0, top: 0 } as const;

export function PitGarage() {
  const [ax, ay] = iso(1290, 1150); // front-base centre, behind the boxes
  const w = 992 * TRACK_SCALE;
  const h = w * 0.11;
  const pad = h * 0.16;
  const gap = h * 0.1;
  const bayW = (w - pad * 2 - gap * (BAYS - 1)) / BAYS;
  const roofH = h * 0.2;

  return (
    <div style={{ ...abs, transform: `translate(${ax}px, ${ay - 20}px)` }}>
      {/* whole building rises up from the base anchor */}
      <div style={{ ...abs, transform: 'translate(-50%,-100%)', width: w, height: h }}>
        {/* soft cast shadow onto the apron */}
        <div style={{ position: 'absolute', left: -w * 0.02, bottom: -h * 0.14, width: w * 1.04, height: h * 0.22, borderRadius: '50%', background: 'oklch(0.3 0.02 60 / 0.25)', filter: `blur(${h * 0.05}px)` }} />

        {/* body */}
        <div style={{ ...abs, width: w, height: h, background: 'oklch(0.29 0.02 60)', borderRadius: h * 0.06 }} />

        {/* overhanging roof cap + wordmark */}
        <div style={{ ...abs, left: -w * 0.012, width: w * 1.024, height: roofH, background: 'oklch(0.22 0.02 60)', borderRadius: h * 0.06, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: roofH * 0.5 }}>
          <span style={{ width: roofH * 0.9, height: roofH * 0.24, background: 'oklch(0.72 0.16 75)' }} />
          <span style={{ fontFamily: font.display, fontSize: roofH * 0.6, letterSpacing: '0.04em', color: 'oklch(0.97 0.01 85)' }}>PITWALL GARAGES</span>
          <span style={{ width: roofH * 0.9, height: roofH * 0.24, background: 'oklch(0.72 0.16 75)' }} />
        </div>

        {/* garage bays */}
        <div style={{ position: 'absolute', left: pad, right: pad, top: roofH + gap, bottom: gap, display: 'flex', gap }}>
          {Array.from({ length: BAYS }).map((_, i) => {
            const col = TEAM[i % TEAM.length];
            return (
              <div key={i} style={{ width: bayW, height: '100%', background: 'oklch(0.17 0.015 260)', borderRadius: h * 0.03, overflow: 'hidden', display: 'flex', flexDirection: 'column', boxShadow: `inset 0 ${h * 0.03}px ${h * 0.06}px oklch(0 0 0 / 0.5)` }}>
                <div style={{ height: '22%', background: col, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: font.mono, fontWeight: 600, fontSize: bayW * 0.34, color: 'oklch(0.15 0.02 60)' }}>{i + 1}</div>
                <div style={{ flex: 1, background: `linear-gradient(oklch(0.26 0.03 80 / 0.55), oklch(0.14 0.01 260))` }} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
