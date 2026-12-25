// Big news in the middle of the screen: final lap, lead changes, photo finish.

import type { BannerState } from '../engine/sim';
import { font } from '../theme';

const FIELD: Record<BannerState['tone'], string> = {
  final: 'oklch(0.98 0.01 85)',
  up: 'oklch(0.86 0.15 148)',
  down: 'oklch(0.8 0.12 40)',
  photo: 'oklch(0.86 0.15 85)',
  result: 'oklch(0.98 0.01 85)',
};

export function Banner({ banner }: { banner: BannerState | null }) {
  return (
    <div className="banner" role="status">
      {banner && (
        <span key={banner.id} style={{ background: FIELD[banner.tone], fontFamily: font.display }}>{banner.text}</span>
      )}
    </div>
  );
}
