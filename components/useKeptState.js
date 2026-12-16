// useState whose value survives the screen being built again while it is set (fold / unfold on Android): see
// lib/keptState. Use it for the "which sheet is open" state, never for something that must reset on every mount.
import { useState, useRef, useCallback } from 'react';
import { readKept, writeKept, nextKept } from '../lib/keptState';

export default function useKeptState(key, initial = null) {
  const [value, setValue] = useState(() => readKept(key, initial));
  const ref = useRef(value);
  const set = useCallback((v) => {
    const next = nextKept(ref.current, v);
    ref.current = next;
    writeKept(key, next);
    setValue(next);
  }, [key]);
  return [value, set];
}
