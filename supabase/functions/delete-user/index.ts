import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getAppleConfig, revokeRefreshToken } from '../_shared/apple.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-dt-device, x-dt-app-version',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Verify the calling user's JWT
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Create a client with the user's JWT to identify who's calling
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      console.error('[delete-user] invalid session:', userError?.message);
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // A-119 OD-10 (one active device per account): a phone that is no longer the account's active
    // device cannot delete it — it gets the replaced answer instead (409) and nothing is deleted. A
    // request without a device id (an older app version) is allowed, as before.
    const device = req.headers.get('x-dt-device');
    if (device) {
      const { data: acc, error: accError } = await adminClient
        .from('account_devices')
        .select('active_device')
        .eq('user_id', user.id)
        .maybeSingle();
      if (!accError && acc && acc.active_device && acc.active_device !== device) {
        return new Response(JSON.stringify({ error: 'device_not_active' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // ── Sign in with Apple: revoke the credential (Apple 5.1.1(v) / TN3194) ──
    // BEST-EFFORT AND NEVER FAIL-CLOSED. GDPR Art. 17 says a deletion the user
    // asked for must complete; Apple asks us to *attempt* revoke, not to trap the
    // user forever when a token is already invalid or a config secret is missing
    // (journey-review F1/F3). So: try revoke, retry ONCE only on a transient 5xx/
    // network error, then proceed with deletion regardless and report what happened.
    //   appleRevoked         — token existed and Apple confirmed revoke (or it was
    //                          already gone; nothing left to revoke).
    //   appleManualRevokeNeeded — an Apple credential likely exists but we had no
    //                          stored token to revoke (pre-feature account, or a
    //                          transient failure) — the app tells the user they can
    //                          remove access in iOS Settings → Apple ID.
    let appleRevoked = false;
    let appleManualRevokeNeeded = false;
    try {
      // apple_tokens is service-role only and may not exist yet (first deploy).
      const { data: tokenRow, error: tokenErr } = await adminClient
        .from('apple_tokens')
        .select('refresh_token')
        .eq('user_id', user.id)
        .maybeSingle();

      const isAppleUser = (user.app_metadata?.providers ?? [user.app_metadata?.provider]).includes('apple');

      if (tokenErr && tokenErr.code !== '42P01' && tokenErr.code !== 'PGRST205') {
        // Unexpected read error — don't block deletion; flag manual revoke.
        console.error('[delete-user] apple_tokens read error:', tokenErr.code, tokenErr.message);
        if (isAppleUser) appleManualRevokeNeeded = true;
      } else if (tokenRow?.refresh_token) {
        const cfg = getAppleConfig();
        if (!cfg) {
          console.warn('[delete-user] Apple secrets not configured; skipping revoke, deleting anyway');
          appleManualRevokeNeeded = true;
        } else {
          let outcome = await revokeRefreshToken(cfg, tokenRow.refresh_token);
          if (outcome === 'transient_error') {
            outcome = await revokeRefreshToken(cfg, tokenRow.refresh_token); // retry once
          }
          if (outcome === 'revoked' || outcome === 'already_gone') {
            appleRevoked = true;
          } else {
            // transient_error after retry, or config_missing — delete anyway.
            appleManualRevokeNeeded = true;
          }
        }
      } else if (isAppleUser) {
        // Apple account but no stored token (signed in before this shipped, and
        // hasn't signed in since to backfill). Can't revoke what we never stored.
        appleManualRevokeNeeded = true;
      }
    } catch (e) {
      console.error('[delete-user] apple revoke step threw (continuing):', (e as Error)?.message);
      appleManualRevokeNeeded = true;
    }

    // A table that was never created surfaces as 42P01 (Postgres "relation does
    // not exist") OR PGRST205 (PostgREST "not found in schema cache", e.g.
    // a table not yet created on this project). Both mean
    // there is nothing to delete there — tolerate them so cleanup never blocks
    // the account deletion.
    const tableMissing = (e) => e && (e.code === '42P01' || e.code === 'PGRST205');

    // Delete all of the user's health/app data BEFORE deleting the auth user,
    // as promised by the in-app privacy policy ("deletion of your account and
    // all associated data"). Ordered children-first to respect foreign keys:
    // dose_logs and vials reference protocols; everything references auth.users.
    // NOTE: this list MUST stay a superset of lib/syncCore.js TABLES — a synced
    // table left off here leaks the user's data past deletion (journey-review F4).
    // __tests__/delete-user-covers-sync-tables enforces that.
    const userDataTables = [
      'dose_logs',
      'vials',
      'protocols',
      'biomarkers',
      'vaccines',
      'food_logs',
      'reality_checks',
      'calc_snapshots',
      'calc_targets',
      'reality_check_open',
      'calc_inputs',
      'lab_prefs',
      'account_profile',
      'diary_entries', // insulin diary (DI-30, migration 20261211000000) and its measurements (DM-26, columns of 20261217000000): health data named so the erasure is provable
      // Same migration: a failed profile copy is logged with the user_id and no link to the account,
      // so it would outlive the deletion unless named (council 1.3.2, 2026-12-03).
      'account_profile_copy_errors',
      'ai_food_usage',
      'ai_scan_usage',
      // DV-011 (DL-93): the assistant's use ledger is named (it cascades too).
      'ai_assistant_usage',
      'reminders',
      'analytics_events',
      'referral_codes',
      'apple_tokens',
      // Server reminders (2026-12-05): the iPhone's plan report (it also goes with its token) and the send
      // records; both cascade, named so the erasure is provable (delta council 1.3.2). Before push_tokens.
      'reminder_device_plans',
      'notification_sends',
      // push_tokens FKs auth.users ON DELETE CASCADE, so it clears on auth-user
      // deletion regardless — listed explicitly so erasure is provable up front
      // (not reliant on the cascade) and so cleanup runs even if the auth delete
      // is retried against an already-detached row.
      'push_tokens',
      // DV-011: the per-user app-release push ledger; listed for the same provable-erasure reason.
      'app_release_pushes',
      // A-163 messages from the DoseTrace team; cascades too (user_id → auth.users), listed
      // for the same provable-erasure reason. Tolerated if the table doesn't exist yet.
      'team_messages',
      // Creators program (spec creators-app-side.md AP9): the account’s referral-code record (first touch).
      // It cascades with the auth user; listed for the same provable-erasure reason.
      'creator_attributions',
    ];
    // A-119: the account's devices (which one is active, each one's last send) are removed AFTER the
    // auth user (below): until then the active-device guard keeps refusing a replaced phone (Gate B).
    const deviceTables = ['user_devices', 'account_devices'];

    for (const table of userDataTables) {
      const { error: rowError } = await adminClient.from(table).delete().eq('user_id', user.id);
      if (rowError && !tableMissing(rowError)) {
        console.error(`[delete-user] failed on table "${table}":`, rowError.code, rowError.message);
        return new Response(
          JSON.stringify({ error: `Failed to delete ${table}: ${rowError.message}` }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    }

    // AP9: the RevenueCat webhook ledger keeps events by app user id (text, no foreign key), so they
    // never cascade; deleted by both ids and by aliases (an anonymous purchase then sign-in; spec AP9). Months already closed stay in creator_payouts.
    const { error: rcError } = await adminClient
      .from('rc_events')
      .delete()
      .or(`app_user_id.eq.${user.id},original_app_user_id.eq.${user.id},aliases.cs.{${user.id}}`);
    if (rcError && !tableMissing(rcError)) {
      console.error('[delete-user] failed on rc_events:', rcError.code, rcError.message);
      return new Response(
        JSON.stringify({ error: `Failed to delete rc_events: ${rcError.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // referrals uses referrer_id/referred_id instead of user_id
    const { error: referralsError } = await adminClient
      .from('referrals')
      .delete()
      .or(`referrer_id.eq.${user.id},referred_id.eq.${user.id}`);
    if (referralsError && !tableMissing(referralsError)) {
      console.error('[delete-user] failed on referrals:', referralsError.code, referralsError.message);
      return new Response(
        JSON.stringify({ error: `Failed to delete referrals: ${referralsError.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Founder panel 229 A (2026-12-05): the admin action log keeps the action but drops the before/after
    // copies of this person's data. Tolerated only while the function is not yet in the database.
    const { error: scrubError } = await adminClient.rpc('scrub_admin_actions_for_user', { p_user_id: user.id });
    if (scrubError && !(scrubError.code === 'PGRST202' || scrubError.code === '42883')) {
      console.error('[delete-user] failed on admin_actions_log scrub:', scrubError.code, scrubError.message);
      return new Response(
        JSON.stringify({ error: `Failed to scrub admin_actions_log: ${scrubError.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // DV-011: the profile row is keyed by id (the core tables cascade from it); deleted by name, after
    // every other row of the user (referrals included), so erasure never relies on the cascade.
    const { error: profileError } = await adminClient
      .from('profiles')
      .delete()
      .eq('id', user.id);
    if (profileError && !tableMissing(profileError)) {
      console.error('[delete-user] failed on profiles:', profileError.code, profileError.message);
      return new Response(
        JSON.stringify({ error: `Failed to delete profiles: ${profileError.message}` }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Finally, delete the auth user itself
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);

    if (deleteError) {
      console.error('[delete-user] admin.deleteUser failed:', deleteError.message);
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Both cascade with the auth user; deleted explicitly so nothing about the account or its
    // devices is kept (DL-93). Tolerated: already gone by the cascade, or not migrated yet.
    for (const table of deviceTables) {
      const { error: devError } = await adminClient.from(table).delete().eq('user_id', user.id);
      if (devError && !tableMissing(devError)) console.error(`[delete-user] after-delete cleanup "${table}":`, devError.code, devError.message);
    }

    return new Response(JSON.stringify({ success: true, appleRevoked, appleManualRevokeNeeded }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[delete-user] unexpected error:', err?.message, err);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
