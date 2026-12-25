// GITRACE Speedway — full-screen game shell. The circuit fills the viewport;
// title, HUD, live order and podium are overlays on top of the world. Roster
// comes from a RacerSource: a fetched GitHub repo, or mock cars.

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { GitHubSource, listRosters, type RosterInfo } from './data/githubSource';
import type { Racer } from './data/types';
import { FieldSource } from './data/mockSource';
import { score } from './engine/score';
import { useRaceSim } from './engine/sim';
import { RaceStage, DEFAULT_ZOOM, ZOOM_MIN, ZOOM_MAX } from './render/RaceStage';
import { Leaderboard } from './render/Leaderboard';
import { CarPicker } from './render/CarPicker';
import { Controls } from './render/Controls';
import { Minimap } from './render/Minimap';
import { Podium } from './render/Podium';
import { Hud } from './render/Hud';
import { Banner } from './render/Banner';
import { useSound } from './audio/useSound';
import { font, surface } from './theme';

const CARS = 22;
const mock = new FieldSource(CARS);

const btnStyle: CSSProperties = {
  fontFamily: font.mono, fontSize: 14, letterSpacing: '0.1em', textTransform: 'uppercase',
  color: 'oklch(0.98 0.01 85)', background: 'oklch(0.65 0.17 25)', border: 'none', borderRadius: 10,
  padding: '16px 34px', boxShadow: '0 3px 0 oklch(0.42 0.13 25)',
};

export default function App() {
  const [rosters, setRosters] = useState<RosterInfo[]>([]);
  const [roster, setRoster] = useState<RosterInfo | null>(null); // null = mock cars
  const [racers, setRacers] = useState<Racer[]>([]);
  const [error, setError] = useState('');
  // The car you drive; null = just watch.
  const [player, setPlayer] = useState<string | null>(null);

  const choose = useCallback((next: RosterInfo | null) => {
    const source = next ? new GitHubSource(next, CARS) : mock;
    return source.list().then(
      (list) => {
        setRoster(next);
        setRacers(list);
        setError('');
        // Start in the fourth-strongest car: it can win, but only if driven well.
        const byScore = [...list].sort((a, b) => score(b.activity) - score(a.activity));
        setPlayer(byScore[Math.min(3, byScore.length - 1)]?.login ?? null);
      },
      (e: Error) => setError(e.message),
    );
  }, []);

  useEffect(() => {
    listRosters().then((list) => {
      setRosters(list);
      return choose(list[0] ?? null);
    });
  }, [choose]);

  const [zoom, setZoom] = useState(DEFAULT_ZOOM);

  const { snap, slots, running, start, reset, pit, boost, steer } = useRaceSim(racers, player);
  // null = the TV director picks the shot.
  const [following, setFollowing] = useState<string | null>(null);
  const focus = following ? [following] : snap.shot.logins;
  const atGrid = snap.phase === 'grid';
  const atPodium = snap.phase === 'podium';
  const { muted, toggle, unlock } = useSound(snap, focus[0]);
  const startHeat = () => {
    unlock();
    setFollowing(player);
    start();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'm' || e.key === 'M') toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  useEffect(() => {
    if (!running || !player) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'p' || e.key === 'P') pit();
      if (e.key === 'b' || e.key === 'B') boost();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault(); // the zoom slider may have the focus
        steer(e.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [running, player, pit, boost, steer]);

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: surface.canvas }}>
      <RaceStage snap={snap} focus={focus} zoom={zoom} />

      <ZoomControl zoom={zoom} onChange={setZoom} />

      {/* Title chip — top left */}
      <div className="title" style={{ position: 'absolute', left: 24, top: 22 }}>
        <div style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: '0.18em', textTransform: 'uppercase', color: surface.inkSoft }}>Pitwall · circuit 01</div>
        <div style={{ fontFamily: font.display, fontSize: 30, lineHeight: 1, letterSpacing: '-0.03em', color: surface.ink, marginTop: 4 }}>GITRACE SPEEDWAY</div>
      </div>

      <Minimap snap={snap} focus={focus} />

      {/* What the camera shows, and the way back to the TV director */}
      {!atGrid && !atPodium && (
        <div className="cam" style={{ position: 'absolute', top: 22, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 12, background: 'oklch(0.25 0.02 60 / 0.94)', color: 'oklch(0.94 0.01 85)', borderRadius: 10, padding: '10px 16px', fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap' }}>
          {snap.atLine ? 'Finish line' : following ? `Following ${following}` : snap.shot.label}
          {following && (
            <button onClick={() => setFollowing(null)} style={{ ...btnStyle, fontSize: 12, padding: '6px 12px', borderRadius: 6, boxShadow: 'none' }}>TV camera</button>
          )}
        </div>
      )}

      {/* HUD: lap/timer top-right, event ticker bottom-left */}
      <Hud snap={snap} />

      {/* Live order — right rail, under the lap card */}
      <div className="board" style={{ position: 'absolute', right: 22, top: 108 }}>
        <Leaderboard board={snap.board} metricLabel={snap.metricLabel} player={player} following={following} onFollow={(l) => setFollowing((f) => (f === l ? null : l))} />
      </div>

      {snap.player && !atGrid && !atPodium && <Controls p={snap.player} onPit={pit} onBoost={boost} onSteer={steer} />}

      {!atGrid && !atPodium && (
        <>
          <div className="sound"><SoundButton muted={muted} onClick={toggle} /></div>
          <Banner banner={snap.banner} />
        </>
      )}

      {/* Start / title screen */}
      {atGrid && (
        <Overlay>
          <div style={{ fontFamily: font.mono, fontSize: 13, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'oklch(0.72 0.16 75)' }}>Isometric contributor racing</div>
          <h1 style={{ fontFamily: font.display, fontSize: 'clamp(40px, 6vw, 76px)', lineHeight: 0.9, letterSpacing: '-0.03em', color: 'oklch(0.98 0.01 85)', margin: '14px 0 0', textAlign: 'center' }}>GITRACE<br />SPEEDWAY</h1>
          <p className="intro" style={{ maxWidth: 720, textAlign: 'center', margin: '20px 0 0', fontSize: 17, lineHeight: 1.5, color: 'oklch(0.82 0.02 80)' }}>
            Every car is a GitHub account. Commits, PRs and reviews are the engine, and commits fill the tank. Pick a car, choose when to pit, and save your boosts. Follow a car closely to build up a tow, then steer out to sling past. The strongest cars start at the back. The weakest get the most boosts and the strongest tow.
          </p>
          {rosters.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 18, fontSize: 15, fontWeight: 600, color: 'oklch(0.96 0.01 85)' }}>
              Race the contributors of
              <select
                value={roster?.file ?? ''}
                onChange={(e) => choose(rosters.find((r) => r.file === e.target.value) ?? null)}
                style={{ font: 'inherit', minHeight: 44, padding: '0 12px', borderRadius: 7, border: 'none', background: 'oklch(0.98 0.01 85)', color: 'oklch(0.25 0.02 60)' }}
              >
                {rosters.map((r) => <option key={r.file} value={r.file}>{r.repo}, last {r.days} days</option>)}
                <option value="">Mock cars</option>
              </select>
            </label>
          )}
          {error && <p role="alert" style={{ color: 'oklch(0.85 0.12 60)', margin: '12px 0 0' }}>{error}</p>}
          <CarPicker grid={slots} value={player} onChange={setPlayer} />
          <button onClick={startHeat} disabled={!racers.length} style={{ ...btnStyle, marginTop: 20, opacity: racers.length ? 1 : 0.5 }}>
            Start heat
          </button>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 14, fontFamily: font.mono, fontSize: 12, color: 'oklch(0.72 0.03 80)' }}>
            <SoundButton muted={muted} onClick={toggle} />
            {roster ? roster.repo : 'mock'} roster · {racers.length} cars · {snap.totalLaps} laps
          </div>
        </Overlay>
      )}

      {/* Podium / results screen */}
      {atPodium && (
        <Overlay>
          <div style={{ fontFamily: font.mono, fontSize: 13, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'oklch(0.72 0.16 75)' }}>Checkered flag · {snap.clock}</div>
          <h2 style={{ fontFamily: font.display, fontSize: 'clamp(32px, 5vw, 56px)', letterSpacing: '-0.02em', color: 'oklch(0.98 0.01 85)', margin: '10px 0 22px' }}>FINAL STANDINGS</h2>
          <div style={{ width: 'min(520px, 86vw)' }}>
            <Podium board={snap.board} />
          </div>
          {snap.player && (
            <div style={{ fontFamily: font.display, fontSize: 24, color: 'oklch(0.98 0.01 85)', marginTop: 22 }}>
              {snap.player.pos === 1 ? 'You win!' : `You finished P${snap.player.pos}`}
            </div>
          )}
          <div style={{ display: 'flex', gap: 12, marginTop: 22 }}>
            <button onClick={startHeat} disabled={running} style={btnStyle}>Race again</button>
            <button onClick={reset} disabled={running} style={{ ...btnStyle, background: 'oklch(0.38 0.02 60)', boxShadow: 'none' }}>Change car</button>
          </div>
        </Overlay>
      )}
    </div>
  );
}

function SoundButton({ muted, onClick }: { muted: boolean; onClick: () => void }) {
  return <button className="sound-button" onClick={onClick}>Sound {muted ? 'off' : 'on'}<span className="key"> (M)</span></button>;
}

function ZoomControl({ zoom, onChange }: { zoom: number; onChange: (z: number) => void }) {
  const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 10) / 10));
  const step = 0.1;
  const btn: CSSProperties = {
    width: 30, height: 30, borderRadius: 7, border: 'none', background: 'oklch(0.3 0.02 60)',
    color: 'oklch(0.94 0.01 85)', fontSize: 18, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center',
  };
  return (
    <div className="zoom" style={{ position: 'absolute', right: 22, bottom: 22, display: 'flex', alignItems: 'center', gap: 12, background: 'oklch(0.25 0.02 60 / 0.94)', borderRadius: 10, padding: '12px 16px', color: 'oklch(0.94 0.01 85)', backdropFilter: 'blur(2px)' }}>
      <span style={{ fontFamily: font.mono, fontSize: 11, letterSpacing: '0.14em', color: 'oklch(0.72 0.03 80)' }}>ZOOM</span>
      <button style={btn} onClick={() => onChange(clamp(zoom - step))} aria-label="Zoom out">−</button>
      <input
        type="range"
        min={ZOOM_MIN}
        max={ZOOM_MAX}
        step={step}
        value={zoom}
        onChange={(e) => onChange(clamp(Number(e.target.value)))}
        style={{ width: 160, accentColor: 'oklch(0.65 0.17 25)' }}
      />
      <button style={btn} onClick={() => onChange(clamp(zoom + step))} aria-label="Zoom in">+</button>
      <span style={{ fontFamily: font.mono, fontSize: 13, fontWeight: 600, width: 40, textAlign: 'right' }}>{zoom.toFixed(1)}×</span>
    </div>
  );
}

function Overlay({ children }: { children: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', overflowY: 'auto', padding: 24, background: 'oklch(0.2 0.02 60 / 0.62)', backdropFilter: 'blur(3px)' }}>
      {children}
    </div>
  );
}
