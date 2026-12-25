// Pre-race car choice. Cars are listed in grid order, pole first.

import type { GridSlot } from '../engine/sim';
import { font } from '../theme';

// Speed and tank size both decide how hard a car is. The grid is reversed, so
// a later slot means a faster car.
function level(car: GridSlot, grid: GridSlot[]): string {
  const last = Math.max(1, grid.length - 1);
  const tank = grid.filter((c) => c.tank < car.tank).length / last;
  const ease = (car.slot / last + tank) / 2;
  return ease >= 0.67 ? 'easy' : ease >= 0.33 ? 'medium' : 'hard';
}

const cell = {
  display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '6px 8px', borderRadius: 7,
  color: 'oklch(0.96 0.01 85)', fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer',
} as const;

export function CarPicker({ grid, value, onChange }: { grid: GridSlot[]; value: string | null; onChange: (login: string | null) => void }) {
  const style = (on: boolean) => ({
    ...cell,
    background: on ? 'oklch(0.45 0.09 25)' : 'oklch(0.28 0.02 60 / 0.92)',
    border: `2px solid ${on ? 'oklch(0.98 0.01 85)' : 'transparent'}`,
  });
  return (
    <div className="car-picker" role="group" aria-label="Choose your car" style={{ width: 'min(1130px, 100%)', maxHeight: '34vh', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(218px, 1fr))', gap: 6, marginTop: 22, flexShrink: 0 }}>
      {grid.map((c) => (
        <button key={c.login} aria-pressed={value === c.login} onClick={() => onChange(c.login)} style={style(value === c.login)}>
          <span style={{ width: 14, height: 14, borderRadius: 3, background: c.color, flex: 'none' }} />
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.login}</span>
            <span style={{ display: 'block', fontFamily: font.mono, fontSize: 10.5, fontWeight: 400, whiteSpace: 'nowrap', color: 'oklch(0.82 0.02 80)' }}>
              {level(c, grid)} · {c.tank.toFixed(1)} laps · {c.boosts} boosts
            </span>
          </span>
        </button>
      ))}
      <button aria-pressed={value === null} onClick={() => onChange(null)} style={style(value === null)}>Just watch</button>
    </div>
  );
}
