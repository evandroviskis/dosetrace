// Has the session's first pull had its say? (lib/firstSyncGate hasSettledOnce) Re-renders when the
// gate settles, resets on a full import. Screens show the skeleton, not the empty state, until true.
import { useEffect, useState } from 'react';
import { firstSyncGate } from './firstSyncGate';

export function useFirstPullSettled() {
  const [settled, setSettled] = useState(() => firstSyncGate.hasSettledOnce());
  useEffect(() => {
    const sync = () => setSettled(firstSyncGate.hasSettledOnce());
    sync();
    return firstSyncGate.subscribe(sync);
  }, []);
  return settled;
}
