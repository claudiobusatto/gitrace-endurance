// The driver's panel: fuel against distance to go, the pit call and the boost.

import type { PlayerState } from '../engine/sim';
import { font } from '../theme';

const btn = {
  flex: 1, minHeight: 48, border: 'none', borderRadius: 8, padding: '8px 14px', fontSize: 15, fontWeight: 700,
  color: 'oklch(0.98 0.01 85)', cursor: 'pointer', whiteSpace: 'nowrap',
} as const;
const RED = 'oklch(0.58 0.18 25)';
const BLUE = 'oklch(0.52 0.14 250)';
const OFF = 'oklch(0.38 0.02 60)';

function hint(p: PlayerState): string {
  if (p.finished) return `Finished P${p.pos}`;
  if (p.refuelling) return p.fuel >= p.need ? 'Enough to finish. Go!' : 'Refuelling. Leave early or fill up?';
  if (p.status === 'pitting') return 'In the box lane';
  if (p.status === 'limping') return 'Out of fuel. Crawling to the pits';
  if (p.pitCall) return 'Boxing at the end of this lap';
  if (p.fuel >= p.need) return 'Enough fuel to finish';
  if (p.toGo <= p.toLine + 0.001) return p.fuel >= p.toGo ? 'Save fuel: too low for every boost' : 'You will run dry before the flag';
  return p.fuel < p.toLine ? 'You will run dry before the pits' : p.fuel < p.toLine + 1 ? 'Pit this lap or run dry' : 'You need one more stop';
}

export function Controls({ p, onPit, onBoost }: { p: PlayerState; onPit: () => void; onBoost: () => void }) {
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / p.tank) * 100))}%`;
  const lastLap = p.toGo <= p.toLine + 0.001; // the next line is the flag
  const canPit = !p.finished && (p.refuelling || (p.status === 'running' && !lastLap));
  const canBoost = !p.finished && p.status === 'running' && p.boosts > 0 && !p.boosting;
  const short = p.fuel < p.need;
  return (
    <div className="driver-panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, fontWeight: 600 }}>
        <span>P{p.pos} · {p.login}</span>
        <span role="status" style={{ color: short && !p.pitCall ? 'oklch(0.82 0.14 75)' : 'oklch(0.85 0.1 148)' }}>{hint(p)}</span>
      </div>
      <div style={{ position: 'relative', height: 12, borderRadius: 6, background: OFF, margin: '10px 0 6px', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: pct(p.fuel), background: short ? 'oklch(0.72 0.16 75)' : 'oklch(0.65 0.17 148)' }} />
        {p.need < p.tank && <div style={{ position: 'absolute', top: 0, bottom: 0, left: pct(p.need), width: 3, background: 'oklch(0.99 0.005 85)' }} />}
      </div>
      <div style={{ fontFamily: font.mono, fontSize: 12, color: 'oklch(0.8 0.02 80)', marginBottom: 10 }}>
        fuel {p.fuel.toFixed(1)} laps · {p.toGo.toFixed(1)} to go
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={onPit} disabled={!canPit} aria-pressed={p.pitCall} style={{ ...btn, background: !canPit ? OFF : p.refuelling || p.pitCall ? RED : BLUE }}>
          {p.refuelling ? 'Go now' : p.pitCall ? 'Cancel stop' : 'Pit this lap'}<span className="key"> (P)</span>
        </button>
        <button onClick={onBoost} disabled={!canBoost} style={{ ...btn, background: canBoost || p.boosting ? RED : OFF }}>
          {p.boosting ? 'Boosting' : `Boost ×${p.boosts}`}<span className="key"> (B)</span>
        </button>
      </div>
    </div>
  );
}
