// The whole circuit at a glance: every car as a dot, the cars on camera ringed.

import type { RaceSnapshot } from '../engine/sim';
import { BOX_H, BOX_W, TIP, TRACK_SCALE, paths } from '../engine/track';

export function Minimap({ snap, focus }: { snap: RaceSnapshot; focus: string[] }) {
  const cars = [...snap.cars].sort((a, b) => Number(focus.includes(a.login)) - Number(focus.includes(b.login)));
  return (
    <svg
      className="minimap"
      viewBox={`60 260 ${BOX_W - 120} 1200`}
      role="img"
      aria-label="Track map with every car"
      style={{ position: 'absolute', left: 24, top: 90, width: 250, background: 'oklch(0.25 0.02 60 / 0.94)', borderRadius: 10 }}
    >
      <path d={paths.dAll} fill="none" stroke="oklch(0.52 0.014 258)" strokeWidth={90} />
      <path d="M700 1300 L800 1150 L1780 1150 L1890 1300" fill="none" stroke="oklch(0.44 0.014 258)" strokeWidth={40} />
      <rect x={690} y={1240} width={20} height={120} fill="oklch(0.97 0.01 90)" />
      {cars.map((c) => {
        const on = focus.includes(c.login);
        return (
          <circle
            key={c.login}
            cx={c.sx / TRACK_SCALE + BOX_W / 2}
            cy={c.sy / (TIP * TRACK_SCALE) + BOX_H / 2}
            r={on ? 50 : 32}
            fill={c.color}
            stroke={on ? 'oklch(0.99 0.005 85)' : 'none'}
            strokeWidth={18}
          />
        );
      })}
    </svg>
  );
}
