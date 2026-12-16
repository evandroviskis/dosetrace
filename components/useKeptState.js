// useState whose value survives the screen being built again while it is set (fold / unfold on Android): see
// lib/keptState. Use it for the "which sheet is open" state, never for something that must reset on every mount.
// A value is taken back only right after the old screen went away, or at another window size (lib/draftLife); a screen
// that mounts hours later starts from `initial`. validate(kept) may return null to drop a window whose row is gone.
import { useState, useRef, useEffect } from 'react';
import { readKept, holdKept, releaseKept, makeKeptSetter } from '../lib/keptState';
import { nowMs } from '../lib/monoClock';
import { useWindowSize } from '../lib/windowSize';

export default function useKeptState(key, initial = null, validate = null) {
  const size = useWindowSize();
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [value, setValue] = useState(() => readKept(key, initial, { size, validate }));
  const ref = useRef(value);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    holdKept(key);
    return () => { alive.current = false; releaseKept(key, nowMs(), sizeRef.current); };
  }, [key]);
  const setRef = useRef(null);
  if (!setRef.current || setRef.current.key !== key) {
    setRef.current = { key, set: makeKeptSetter({ key, ref, isMounted: () => alive.current, setValue }) };
  }
  return [value, setRef.current.set];
}
