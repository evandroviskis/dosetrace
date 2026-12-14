// Has the session's first pull had its say? (lib/firstSyncGate hasSettledOnce) Re-renders when the
// gate settles, resets on a full import. Screens show the skeleton, not the empty state, until true.
// { listedEpoch, reload }: the screen's last list-read epoch and its list reload. When the gate settles
// on an event the screen does not reload for (sync_error, import_error, the foreground cap) the epoch
// rises above listedEpoch and the reload runs once, so the skeleton never outlives the settle.
import { useEffect, useRef, useState } from 'react';
import { firstSyncGate } from './firstSyncGate';
import { needsSettleReload } from './stillGoingGate';

export function useFirstPullSettled({ listedEpoch, reload } = {}) {
  const [settled, setSettled] = useState(() => firstSyncGate.hasSettledOnce());
  const listedRef = useRef(listedEpoch);
  listedRef.current = listedEpoch;
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const requestedRef = useRef(0);
  const check = () => {
    if (typeof reloadRef.current !== 'function' || listedRef.current == null) return;
    const epoch = firstSyncGate.settleEpoch();
    if (!needsSettleReload({ settleEpoch: epoch, listedEpoch: listedRef.current, requestedEpoch: requestedRef.current })) return;
    requestedRef.current = epoch;
    try { reloadRef.current(); } catch { /* the screen's own reload paths still run */ }
  };
  useEffect(() => {
    const sync = () => { setSettled(firstSyncGate.hasSettledOnce()); check(); };
    sync();
    return firstSyncGate.subscribe(sync);
  }, []);
  // A read that began before the settle ends with the old epoch: look again.
  useEffect(() => { check(); }, [listedEpoch]);
  return settled;
}
