// LIVE ORDER — vertical standings panel, a dark chip on the bright world
// (ported from "Pitwall Design System.dc.html" §06 HUD).

import type { BoardRow } from '../engine/sim';
import { font } from '../theme';

export function Leaderboard({ board, metricLabel, player, following, onFollow }: { board: BoardRow[]; metricLabel: string; player: string | null; following: string | null; onFollow: (login: string) => void }) {
  return (
    <div style={{ width: 300, background: 'oklch(0.25 0.02 60 / 0.94)', borderRadius: 10, padding: 16, color: 'oklch(0.94 0.01 85)', backdropFilter: 'blur(2px)' }}>
      <div className="board-head" style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
        <span style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: '0.14em', color: 'oklch(0.72 0.03 80)' }}>LIVE ORDER</span>
        <span style={{ fontFamily: font.mono, fontSize: 11, color: 'oklch(0.72 0.03 80)' }}>{metricLabel}</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {board.map((r) => (
          <button key={r.login} data-me={r.login === player} onClick={() => onFollow(r.login)} aria-pressed={following === r.login} title={`Follow ${r.login}`} style={{ font: 'inherit', color: 'inherit', textAlign: 'left', border: 'none', cursor: 'pointer', width: '100%', display: 'grid', gridTemplateColumns: '24px 14px 1fr auto auto', gap: 10, alignItems: 'center', padding: '8px 8px', borderRadius: 5, boxShadow: r.login === player ? 'inset 0 0 0 2px oklch(0.98 0.01 85)' : 'none', background: following === r.login ? 'oklch(0.45 0.09 25)' : 'oklch(0.3 0.02 60)' }}>
            <span style={{ fontFamily: font.mono, fontSize: 14, fontWeight: 600 }}>P{r.pos}</span>
            <span style={{ width: 14, height: 14, borderRadius: 3, background: r.color }} />
            <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.login}</span>
            <span className="board-metric" style={{ fontFamily: font.mono, fontSize: 13, color: 'oklch(0.8 0.02 80)' }}>{r.metric}</span>
            <span style={{ fontFamily: font.mono, fontSize: 12, color: 'oklch(0.68 0.03 80)', width: 52, textAlign: 'right' }}>{r.gap}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
