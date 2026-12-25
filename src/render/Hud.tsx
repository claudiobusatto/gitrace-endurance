// In-stage HUD overlays — dark chips on a bright world, mono for anything that
// changes (Design System §06). Lap/timer top-right, event ticker bottom-left.

import type { RaceSnapshot } from '../engine/sim';
import { font } from '../theme';

export function Hud({ snap }: { snap: RaceSnapshot }) {
  const sector = snap.phase === 'checkered' || snap.phase === 'podium' ? ' · FINISH' : '';
  return (
    <>
      <div className="clock" style={{ position: 'absolute', right: 22, top: 22, background: 'oklch(0.25 0.02 60 / 0.94)', color: 'oklch(0.94 0.01 85)', borderRadius: 10, padding: '14px 18px', textAlign: 'right' }}>
        <div style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: '0.14em', color: 'oklch(0.72 0.03 80)' }}>
          LAP {snap.lap}/{snap.totalLaps}{sector}
        </div>
        <div style={{ fontFamily: font.mono, fontSize: 22, fontWeight: 600, marginTop: 6 }}>
          {snap.clock}
          <span style={{ animation: 'pw-blink 1s steps(1) infinite' }}>_</span>
        </div>
      </div>

      <div className="ticker" style={{ position: 'absolute', left: 22, bottom: 22, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
        {snap.events.map((e) => (
          <span key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 9, background: 'oklch(0.25 0.02 60 / 0.94)', color: 'oklch(0.94 0.01 85)', borderRadius: 20, padding: '8px 14px', fontSize: 13 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: e.color }} />
            {e.text}
            <span style={{ fontFamily: font.mono, fontSize: 11, color: 'oklch(0.72 0.03 80)' }}>{e.t}</span>
          </span>
        ))}
      </div>
    </>
  );
}
