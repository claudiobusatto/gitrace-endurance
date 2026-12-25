// Ported from "GITRACE Speedway.dc.html" — the banked tri-oval, infield lake,
// grandstand checker, pit lane, GITRACE billboard and (optional) sector labels.
// Everything is authored flat and tipped once (scaleY 0.5774); no perspective.

import { paths, billboard, SECTOR_LABELS, TRACK_SCALE } from '../engine/track';
import { PitRoad, PitGarage } from './Pit';
import { font } from '../theme';

const abs = { position: 'absolute', left: 0, top: 0 } as const;

export function Track({ colors, showSectorLabels = false }: { colors: string[]; showSectorLabels?: boolean }) {
  return (
    <>
      {/* Ground plane — flat art, tipped into the isometric world and scaled to
          the gigantic circuit (matches iso()'s TRACK_SCALE). */}
      <div style={{ ...abs, transformOrigin: '0 0', transform: `scale(${TRACK_SCALE})` }}>
      <div style={{ ...abs, width: 2600, height: 1700, transform: 'translate(-50%,-50%) scaleY(0.5774)' }}>
        <svg width={2600} height={1700} viewBox="0 0 2600 1700" style={{ ...abs, overflow: 'visible' }}>
          <defs>
            <pattern id="gr-chk" width={34} height={34} patternUnits="userSpaceOnUse">
              <rect width={34} height={34} fill="oklch(0.96 0.01 90)" />
              <rect width={17} height={17} fill="oklch(0.26 0.014 258)" />
              <rect x={17} y={17} width={17} height={17} fill="oklch(0.26 0.014 258)" />
            </pattern>
          </defs>

          <rect x={18} y={18} width={2564} height={1664} rx={150} fill="oklch(0.8 0.075 140)" />
          <rect x={76} y={76} width={2448} height={1548} rx={110} fill="none" stroke="oklch(0.76 0.08 142)" strokeWidth={12} />

          {/* Infield lake */}
          <ellipse cx={1880} cy={880} rx={330} ry={205} fill="oklch(0.7 0.075 232)" />
          <ellipse cx={1880} cy={880} rx={330} ry={205} fill="none" stroke="oklch(0.78 0.06 230)" strokeWidth={14} />

          {/* Front-stretch grandstand shading */}
          <path d={paths.dFront} fill="none" stroke="oklch(0.6 0.012 70)" strokeWidth={10} transform="translate(0,142)" />
          <path d={paths.dFront} fill="none" stroke="oklch(0.87 0.012 80)" strokeWidth={74} transform="translate(0,196)" />
          <path d={paths.dFront} fill="none" stroke="oklch(0.62 0.014 72)" strokeWidth={74} strokeDasharray="6 60" transform="translate(0,196)" />
          <path d={paths.dFront} fill="none" stroke="oklch(0.8 0.014 78)" strokeWidth={52} transform="translate(0,282)" />
          <path d={paths.dBack} fill="none" stroke="oklch(0.87 0.012 80)" strokeWidth={60} transform="translate(0,-150)" />
          <path d={paths.dBack} fill="none" stroke="oklch(0.62 0.014 72)" strokeWidth={60} strokeDasharray="6 60" transform="translate(0,-150)" />

          {/* Asphalt: banked turns, then the running surface + lane lines */}
          <path d={paths.dTurns} fill="none" stroke="oklch(0.4 0.014 258)" strokeWidth={250} strokeLinecap="round" />
          <path d={paths.dAll} fill="none" stroke="oklch(0.31 0.014 258)" strokeWidth={196} />
          <path d={paths.dAll} fill="none" stroke="oklch(0.91 0.02 90)" strokeWidth={152} />
          <path d={paths.dAll} fill="none" stroke="oklch(0.45 0.014 258)" strokeWidth={134} />
          <path d={paths.dAll} fill="none" stroke="oklch(0.72 0.16 75)" strokeWidth={4} strokeDasharray="70 50" opacity={0.3} />

          {/* Pit lane in the infield */}
          <path d={paths.dPit} fill="none" stroke="oklch(0.34 0.014 258)" strokeWidth={86} strokeLinecap="round" />
          <path d={paths.dPit} fill="none" stroke="oklch(0.47 0.014 258)" strokeWidth={70} strokeLinecap="round" />
          <path d={paths.dPit} fill="none" stroke="oklch(0.9 0.02 90)" strokeWidth={52} strokeDasharray="8 104" opacity={0.85} />
          <path d={paths.dPit} fill="none" stroke="oklch(0.9 0.01 80)" strokeWidth={10} transform="translate(0,74)" />
          <path d={paths.dPit} fill="none" stroke="oklch(0.85 0.012 80)" strokeWidth={88} transform="translate(0,-136)" />
          <path d={paths.dPit} fill="none" stroke="oklch(0.6 0.014 70)" strokeWidth={88} strokeDasharray="9 103" transform="translate(0,-136)" />

          {/* Box lane + boxes, flat in the ground plane */}
          <PitRoad colors={colors} />

          {/* Start / finish */}
          <rect x={684} y={1226} width={32} height={150} fill="url(#gr-chk)" />
        </svg>
      </div>
      </div>

      {/* Upright garage building standing behind the boxes */}
      <PitGarage colors={colors} />

      {/* GITRACE billboard */}
      <div style={{ ...abs, transform: `translate(${billboard[0]}px, ${billboard[1]}px)` }}>
        <div style={{ ...abs, transform: 'translate(-50%,-50%)', width: 340, height: 110, borderRadius: '50%', background: 'oklch(0.42 0.05 130 / 0.35)', filter: 'blur(14px)' }} />
        <div style={{ position: 'absolute', left: -22, bottom: 10, width: 28, height: 168, background: 'oklch(0.42 0.02 60)' }} />
        <div style={{ position: 'absolute', left: 110, bottom: 10, width: 28, height: 168, background: 'oklch(0.34 0.02 60)' }} />
        <div
          style={{
            position: 'absolute', left: -268, bottom: 168, width: 560, height: 214,
            background: 'oklch(0.25 0.02 60)', border: '12px solid oklch(0.99 0.005 85)', borderRadius: 10,
            boxShadow: '0 20px 0 oklch(0.3 0.02 60 / 0.22)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12,
          }}
        >
          <div style={{ fontFamily: font.display, fontSize: 82, lineHeight: 1, letterSpacing: '-0.02em', color: 'oklch(0.99 0.005 85)' }}>GITRACE</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: font.mono, fontSize: 27, letterSpacing: '0.18em', color: 'oklch(0.72 0.16 75)' }}>
            <span style={{ width: 48, height: 6, background: 'oklch(0.72 0.16 75)' }} />
            SPEEDWAY
            <span style={{ width: 48, height: 6, background: 'oklch(0.72 0.16 75)' }} />
          </div>
        </div>
      </div>

      {showSectorLabels &&
        SECTOR_LABELS.map((l) => (
          <div
            key={l.ch}
            style={{
              ...abs, transform: `translate(-50%,-50%) translate(${l.sx}px, ${l.sy}px)`,
              padding: '10px 20px', borderRadius: 8, background: 'oklch(0.99 0.005 85)',
              border: '3px solid oklch(0.25 0.02 60)', fontFamily: font.display, fontSize: 36,
              color: 'oklch(0.25 0.02 60)', whiteSpace: 'nowrap',
            }}
          >
            {l.ch}
          </div>
        ))}
    </>
  );
}
