// The insulin diary of the signed-in account, read from this phone's database (docs/specs/diario-insulina.md
// DI-24, DI-25): the insulin protocols (active and ended; they decide whether the Meu corpo card shows), the diary
// rows newest first (lib/insulinDiary diaryRows) and the glucose unit of Ajustes. Read again when the data changes
// (a save on Today, an edit here, a sync). Nothing is sent anywhere; no analytics event.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCachedUser } from '../../lib/supabase';
import { getHistoryProtocols, getProtocolById, readInsulinDiary } from '../../lib/database';
import { addSyncListener } from '../../lib/sync';
import { diaryRows, glucoseUnitOf } from '../../lib/insulinDiary';
import { remedyResolver } from '../../lib/measurements';
import { readGlucoseUnit } from '../../lib/glucoseUnitRuntime';
import { isInsulinProtocol } from '../../lib/insulinFlag';
import { protocolDisplayName } from '../../lib/protocolName';
import { useLanguage } from '../../i18n/LanguageContext';

const EMPTY = { ready: false, protocols: [], remedies: [], hasInsulin: false, rows: [], glucoseUnit: 'mg/dL', unit: null, skipped: false, unitReady: false };

export default function useInsulinDiary() {
  const { t } = useLanguage();
  const [state, setState] = useState(EMPTY);
  const tRef = useRef(t);
  tRef.current = t;
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const reload = useCallback(async () => {
    try {
      const user = await getCachedUser();
      if (!user || !user.id) { if (alive.current) setState({ ...EMPTY, ready: true }); return; }
      const history = getHistoryProtocols(user.id) || [];
      const protocols = history.filter(isInsulinProtocol);
      const display = (p) => protocolDisplayName(p, tRef.current);
      const { doses, entries } = readInsulinDiary(user.id);
      const names = new Map(protocols.map((p) => [p.id, protocolDisplayName(p, tRef.current)]));
      const nameOf = (id) => {
        if (names.has(id)) return names.get(id);
        let name = '';
        try { name = protocolDisplayName(getProtocolById(id), tRef.current); } catch { name = ''; } // an ENDED insulin keeps its rows and its name; a DELETED one has no rows here (readDiary leaves them out, DI-38), so this is only a fallback
        names.set(id, name);
        return name;
      };
      const rows = diaryRows({ doses, entries, nameOf, remedyOf: remedyResolver(history, display) });
      // DI-37: the unit is the person's choice (null until made); glucoseUnit is only the fallback for a list's own rows.
      const gu = await readGlucoseUnit();
      if (alive.current) setState({ ready: true, protocols, remedies: history, hasInsulin: protocols.length > 0, rows, glucoseUnit: glucoseUnitOf(gu.unit), unit: gu.unit, skipped: gu.skipped, unitReady: true });
    } catch {
      if (alive.current) setState((s) => ({ ...s, ready: true })); // keeps what it shows; read again on the next change
    }
  }, []);

  useEffect(() => {
    return addSyncListener((e) => {
      if (e.type === 'import_complete' || e.type === 'sync_complete' || e.type === 'data_changed' || e.type === 'pull_table') reload();
    });
  }, [reload]);
  useEffect(() => { reload(); }, [t, reload]); // the insulin names follow the app language

  return { ...state, reload };
}
