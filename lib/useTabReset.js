// A tab screen's side of lib/tabReset: registers the latest { isAtStart, toStart, scrollTop } while mounted.
import { useEffect, useRef } from 'react';
import { registerTabReset } from './tabReset';

export function useTabReset(tab, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => registerTabReset(tab, {
    isAtStart: () => ref.current.isAtStart(),
    toStart: () => ref.current.toStart(),
    scrollTop: () => ref.current.scrollTop(),
  }), [tab]);
}
