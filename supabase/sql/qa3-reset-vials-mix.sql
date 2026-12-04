-- Reset between takes of the how-to video "vials_mix" (re-recording 2026-12-04), account evandro1985+qa3 only.
-- Each take mixes a new vial on Composto 2, and the app cannot undo it. This puts Composto 2 back to the starting
-- state of qa3-estado-de-partida.sql: every 4 days 09:00, started D-25, active vial "0 de 7" (7 of 7 used,
-- still active), 7 Taken doses D-25 ... D-1 at 09:00. Composto 1, the profile and the food log are not touched.
--
-- Why a remount and not an UPDATE: vials and dose_logs never disappear from a phone by a server delete
-- (lib/syncCore.js NO_ABSENCE_DELETE). So the old Composto 2 gets the "Apagar de vez" tombstone (the phone
-- drops it with its vials and doses on the next pull) and a new Composto 2 is inserted (new id). Never a hard
-- delete of a protocol row.
--
-- Run: execute_sql with this file as is (no values to fill; the name follows the account's app language).
-- Then on the phone: force-stop and reopen the app (or pull to refresh on Today) and wait until Composto 2
-- shows "0 de 7". Never run it for hello@dosetrace.io (the email is fixed below).
DO $$
DECLARE
  tz      text := 'America/New_York'; -- the virtual devices' zone (Mac clock)
  v_email text := 'evandro1985+qa3@gmail.com';
  uid uuid; lang text; nm text; d0 date; k int;
  p2 uuid := gen_random_uuid();
  old_ids uuid[];
BEGIN
  SELECT id, coalesce(raw_user_meta_data->>'language', 'pt') INTO uid, lang FROM auth.users WHERE email = v_email;
  IF uid IS NULL THEN RAISE EXCEPTION 'no account %', v_email; END IF;
  d0 := (now() AT TIME ZONE tz)::date;
  nm := CASE lang WHEN 'pt' THEN 'Composto' WHEN 'en' THEN 'Compound' WHEN 'es' THEN 'Compuesto' WHEN 'fr' THEN 'Produit' WHEN 'de' THEN 'Wirkstoff' ELSE 'Composto' END;

  -- 1. the old Composto 2 (whatever language it was mounted in): its doses and vials go, the protocol gets the tombstone
  SELECT array_agg(id) INTO old_ids FROM public.protocols
   WHERE user_id = uid AND purged_at IS NULL
     AND name IN ('Composto 2', 'Compound 2', 'Compuesto 2', 'Produit 2', 'Wirkstoff 2');
  IF old_ids IS NOT NULL THEN
    DELETE FROM public.dose_logs WHERE user_id = uid AND protocol_id = ANY (old_ids);
    DELETE FROM public.vials WHERE user_id = uid AND protocol_id = ANY (old_ids);
    UPDATE public.protocols
       SET active = false, deleted_at = coalesce(deleted_at, now()), purged_at = now(), updated_at = now()
     WHERE id = ANY (old_ids);
  END IF;

  -- 2. a new Composto 2, same shapes as qa3-estado-de-partida.sql section 4
  INSERT INTO public.protocols (id, user_id, name, type, color, unit, amount, water, dose, dose_unit, syringe_size,
      concentration_unit, frequency, reminder_time, active, created_at, updated_at, interval_days, doses_per_day,
      start_date, vial_valid_days, units_taken)
  VALUES (p2, uid, nm || ' 2', 'recon', '#098964', 'mg', 10, 2, 1.4, 'mg', 100,
      'mg', 'Every 4 days', '09:00', true, ((d0 - 25) + time '08:00') AT TIME ZONE tz, now(), 4, 1,
      d0 - 25, 30, 0);
  INSERT INTO public.vials (id, user_id, protocol_id, mixed_on, water_ml, total_doses, doses_taken, expiry_alert_days, active, created_at, updated_at)
  VALUES (gen_random_uuid(), uid, p2, d0 - 25, 2, 7, 7, 5, true, ((d0 - 25) + time '08:00') AT TIME ZONE tz, now());
  FOR k IN 0..6 LOOP
    INSERT INTO public.dose_logs (id, user_id, protocol_id, logged_at, outcome, dose_amount, dose_unit, outcome_by_person, checkin_completed, created_at, updated_at)
    VALUES (gen_random_uuid(), uid, p2, ((d0 - 25 + 4 * k) + time '09:00') AT TIME ZONE tz, 'Taken', 1.4, 'mg', true, false, now(), now());
  END LOOP;
END $$;

-- Check: one live protocol ending in " 2", one active vial 7 of 7, 7 Taken doses.
SELECT p.name, p.start_date,
       (SELECT count(*) FROM public.vials v WHERE v.protocol_id = p.id AND v.active) AS active_vials,
       (SELECT doses_taken || ' of ' || total_doses FROM public.vials v WHERE v.protocol_id = p.id AND v.active) AS vial,
       (SELECT count(*) FROM public.dose_logs d WHERE d.protocol_id = p.id) AS doses
  FROM public.protocols p JOIN auth.users u ON u.id = p.user_id
 WHERE u.email = 'evandro1985+qa3@gmail.com' AND p.purged_at IS NULL AND p.name LIKE '% 2';
