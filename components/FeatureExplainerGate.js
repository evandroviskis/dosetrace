// Shows a free-feature explainer the first time the user reaches a screen whose feature they
// have not used (Today redesign part 18; rules in lib/featureExplainers.js). Placed on the
// feature's own screen — never on Today (the dose-logging path) and never on launch: it runs
// when the screen gains focus, after a short pause, at most one explainer a day.
// `candidates`: (userId) => [{ key, used }], read at focus time from the user's own synced data.
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCachedUser } from '../lib/supabase';
import { pickExplainer, loadExplainerState, saveShown } from '../lib/featureExplainers';
import { FeatureExplainerSheet } from './FeatureExplainers';
import { mayShowDiscovery, rootSheetPending, openSheetCount, onSheetsChange } from '../lib/sheetPresence';

const SETTLE_MS = 700; // let the screen settle before the sheet slides up

// onTry: what "Try it" opens on that screen (A-202: the lab journal's upload choice); without it
// both buttons only close.
export default function FeatureExplainerGate({ candidates, onTry }) {
  const [key, setKey] = useState(null);
  const candRef = useRef(candidates);
  candRef.current = candidates;
  // A root sheet (the takeover notice) pending or visible: never two Modals at once (iOS leaves one invisible
  // and touch-blocking). A shown explainer is hidden meanwhile and comes back after.
  const [blocked, setBlocked] = useState(() => rootSheetPending());
  const keyRef = useRef(null);
  keyRef.current = key;
  useFocusEffect(
    useCallback(() => {
      let live = true;
      let timer = null;
      const run = async () => {
        timer = null;
        try {
          if (keyRef.current || !mayShowDiscovery({ rootPending: rootSheetPending(), otherSheetsOpen: openSheetCount() > 0 })) return; // the change below retries
          const user = await getCachedUser();
          if (!user || !live) return;
          const list = typeof candRef.current === 'function' ? candRef.current(user.id) : candRef.current;
          const state = await loadExplainerState(AsyncStorage, user.id);
          const k = pickExplainer(state, list, Date.now());
          if (!k || !live) return;
          // A sheet may have opened during the awaits: stay unrecorded, the change above retries.
          if (keyRef.current || !mayShowDiscovery({ rootPending: rootSheetPending(), otherSheetsOpen: openSheetCount() > 0 })) return;
          // Shown now (no await since the check), then remembered: a closed app never shows it twice, and a
          // blocked one is never recorded unseen.
          setKey(k);
          await saveShown(AsyncStorage, user.id, k, Date.now());
        } catch { /* an explainer is never worth an error */ }
      };
      const arm = () => { if (timer) clearTimeout(timer); timer = setTimeout(run, SETTLE_MS); };
      arm();
      const off = onSheetsChange(() => { if (live) { setBlocked(rootSheetPending()); if (!keyRef.current) arm(); } });
      return () => { live = false; if (timer) clearTimeout(timer); off(); setKey(null); };
    }, [])
  );
  return <FeatureExplainerSheet featureKey={blocked ? null : key} onClose={() => setKey(null)} onTry={onTry ? () => { setKey(null); onTry(key); } : undefined} />;
}
