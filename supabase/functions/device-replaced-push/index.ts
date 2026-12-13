// device-replaced-push — one active device, OD-16 iPhone part (founder 2026-12-12). See plan.js.
// Called by the database (pg_net) right after a takeover commits. It needs no secret: it reads the
// queue the takeover filled, clears it, and sends one silent push per replaced iPhone token. A call
// from anyone who finds the URL finds an empty queue and does nothing. The answer is always empty
// (204, or 500 on a failure): nothing about the queue or the tokens leaves this function.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { replacedMessages, isFresh, summarizeTickets } from './plan.js';

Deno.serve(async (_req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    // Take the rows out of the queue (a second call finds none, so a token is sent once).
    const { data, error } = await admin.from('replaced_push_queue').delete().not('expo_token', 'is', null).select('expo_token, platform, queued_at');
    if (error) throw error;
    const now = Date.now();
    const rows = (data || []).filter((r: { queued_at: string }) => isFresh(Date.parse(r.queued_at), now));
    const msgs = replacedMessages(rows);
    if (msgs.length) {
      try {
        const resp = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify(msgs),
        });
        const out = await resp.json().catch(() => null);
        // Counts only, grouped by Expo's own error name — never a token or a user id in the logs.
        const sum = summarizeTickets(resp.ok ? out?.data : []);
        console.log('[device-replaced-push] queued=' + (data || []).length + ' sent=' + msgs.length + ' http=' + resp.status + ' ok=' + sum.ok + ' errors=' + JSON.stringify(sum.errors));
      } catch { /* a failed send changes nothing on the phone: the next open shows the notice */
        console.error('[device-replaced-push] send failed');
      }
    }
    return new Response(null, { status: 204 });
  } catch (_err) {
    console.error('[device-replaced-push] error');
    return new Response(null, { status: 500 });
  }
});
