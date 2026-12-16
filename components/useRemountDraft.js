// The draft of a sheet that is built again while it is open (fold / unfold on Android): see lib/sheetDraft. One hook for
// every such sheet: it stamps the window size and the time when the sheet goes away, so a later mount takes the text back
// only right after the fold. Use draft.take() once at mount (when visible), draft.keep(state, typed) on every change and
// draft.sync(visible) at the top of the open effect: it clears only when this instance saw the sheet close.
import { useState, useRef, useEffect } from 'react';
import { createSheetDraft } from '../lib/sheetDraft';
import { nowMs } from '../lib/monoClock';
import { useWindowSize } from '../lib/windowSize';

export default function useRemountDraft(key) {
  const size = useWindowSize();
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [draft] = useState(() => createSheetDraft(key, { now: nowMs(), size, getSize: () => sizeRef.current }));
  useEffect(() => () => draft.unmounted(nowMs(), sizeRef.current), [draft]);
  return draft;
}
