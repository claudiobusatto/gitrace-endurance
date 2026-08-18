// End-of-heat podium — ported from "Pitwall Design System.dc.html" §06.
// Columns are ordered 2 · 1 · 3 with the winner tallest in the middle.

import type { BoardRow } from '../engine/sim';
import { font } from '../theme';

const HEIGHTS: Record<number, number> = { 1: 120, 2: 74, 3: 52 };
const NUM_SIZE: Record<number, number> = { 1: 30, 2: 24, 3: 22 };

function Step({ row }: { row: BoardRow }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: row.pos === 1 ? 15 : 14, fontWeight: row.pos === 1 ? 700 : 600 }}>{row.login}</span>
      <div
        style={{
          width: '100%', height: HEIGHTS[row.pos], background: row.color, borderRadius: '6px 6px 0 0',
          display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 10,
          fontFamily: font.display, fontSize: NUM_SIZE[row.pos], color: 'oklch(0.98 0.01 85)',
        }}
      >
        {row.pos}
      </div>
    </div>
  );
}

export function Podium({ board }: { board: BoardRow[] }) {
  const top = board.slice(0, 3);
  const p1 = top.find((r) => r.pos === 1);
  const p2 = top.find((r) => r.pos === 2);
  const p3 = top.find((r) => r.pos === 3);
  return (
    <div style={{ background: 'oklch(0.99 0.005 85)', border: '1px solid oklch(0.885 0.01 80)', borderRadius: 10, padding: 24, marginTop: 14 }}>
      <div style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: '0.14em', color: 'oklch(0.54 0.015 70)', marginBottom: 18 }}>PODIUM</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 14, alignItems: 'end', height: 170 }}>
        {p2 && <Step row={p2} />}
        {p1 && <Step row={p1} />}
        {p3 && <Step row={p3} />}
      </div>
    </div>
  );
}
