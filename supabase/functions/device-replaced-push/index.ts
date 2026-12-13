// device-replaced-push — one active device, OD-16 iPhone part (founder 2026-12-12). See plan.js.
// Called by the database (pg_net) right after a takeover commits. It needs no secret: it reads the
// queue the takeover filled, clears it, and sends one silent push per replaced iPhone token. A call
// from anyone who finds the URL finds an empty queue and does nothing.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { replacedMessages, isFresh } from './plan.js';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (_req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    // Take the rows out of the queue (a second call finds none, so a token is sent once).
    const { data, error } = await admin.from('replaced_push_queue').delete().not('expo_token', 'is', null).select('expo_token, platform, queued_at');
    if (error) throw error;
    const now = Date.now();
    const rows = (data || []).filter((r: { queued_at: string }) => isFresh(Date.parse(r.queued_at), now));
    const msgs = replacedMessages(rows);
    let sent = 0;
    if (msgs.length) {
      try {
        const resp = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(msgs),
        });
        const out = await resp.json().catch(() => null);
        sent = (resp.ok ? (out?.data || []) : []).filter((r: { status?: string }) => r?.status === 'ok').length;
      } catch { /* a failed send changes nothing on the phone: the next open shows the notice */ }
    }
    // Counts only — never a token or a user id in the logs.
    return json({ ok: true, queued: (data || []).length, sent });
  } catch (_err) {
    console.error('[device-replaced-push] error');
    return json({ ok: false }, 500);
  }
});
