import { useCallback, useEffect, useRef, useState } from 'react';
import type { RaceSnapshot } from '../engine/sim';
import { Sound } from './sound';

const KEY = 'gitrace-muted';

// Storage can be blocked, for example in a private window.
function load(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Plays the race as heard from `ear`. Call `unlock` from a click. */
export function useSound(snap: RaceSnapshot, ear: string | undefined) {
  const [muted, setMuted] = useState(load);
  const sound = useRef<Sound | null>(null);

  useEffect(() => {
    const s = new Sound(load());
    sound.current = s;
    const onHide = () => s.setHidden(document.hidden);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      s.close();
    };
  }, []);

  useEffect(() => {
    sound.current?.setMuted(muted);
    try {
      localStorage.setItem(KEY, muted ? '1' : '0');
    } catch {
      // the choice then lasts until the page closes
    }
  }, [muted]);

  useEffect(() => sound.current?.update(snap, ear), [snap, ear]);

  return {
    muted,
    toggle: useCallback(() => setMuted((m) => !m), []),
    unlock: useCallback(() => sound.current?.unlock(), []),
  };
}
