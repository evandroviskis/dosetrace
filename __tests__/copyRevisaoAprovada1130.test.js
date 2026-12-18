'use strict';
// Founder 2026-11-30, on the writer's review (docs/review/revisao-textos-2026-11-30.md):
// "1 aprovo todas, 2 diluir, 3 juntar, 4 trocar". (1) the wording items; (2) the vial is "diluído"
// in every screen, "reconstituição" explained once in the FAQ; (3) the near-duplicate goals merged,
// old saved keys still readable; (4) the curve's fasting note says "dose no corpo", not "no sangue".
const test = require('node:test');
const assert = require('node:assert/strict');
const T = (() => { const m = require('../i18n/translations.js'); return m.translations || m.default || m; })();
const L6 = ['pt', 'en', 'es', 'fr', 'de', 'it'];
const faqA = (l, id, f = 'a') => { for (const c of T[l].faq_categories) for (const q of c.questions) if (q.id === id) return q[f]; return null; };

test('1: approved wording, a sample of each area (pt)', () => {
  const want = {
    ob_limit_title: 'Você chegou ao limite do plano grátis',
    ob_reminders_sub: 'Um lembrete no horário de cada dose.',
    today_novial_title: 'Nenhum frasco em uso',
    rc_refresh: 'Renovação automática dos lembretes',
    rcv_check_on: 'Confira se ficou ligado',
    eo_title_sub: 'Com o Premium, acompanhe quantos protocolos quiser.',
    eo_cmp_ai_food: 'Registro de comida com IA',
    eo_cmp_ai_reads: T.pt.pw_scans_row,
    nutri_locked_cta: 'Ver o Premium',
    protocols_lyophilized: 'Pó para diluir',
    protocols_step_name: 'Qual é o composto?',
    protocols_draw_label: 'Na seringa', // founder 2026-12-04: the syringe result is neutral, never "Puxar"
    protocols_syringe_draw_to: 'Na seringa',
    protocols_diluent_nacl: 'Soro fisiológico (cloreto de sódio 0,9%)',
    protocols_three_times: 'Três vezes',
    protocols_missing_name: 'Falta o nome',
    protocols_vial_past: 'Vencido',
    rtu_testosterone_cypionate: 'Cipionato de testosterona',
    oral_red_yeast: 'Levedura de arroz vermelho',
    pa_title: 'Seu plano e o que você comeu',
    notif_food_body: 'Ainda falta registrar algo que você comeu hoje?',
    cal_tdee: 'Gasto diário total',
    settings_checkin: 'Lembrete semanal de peso e cintura',
    group_vastus: 'Coxa, lateral',
    group_flank: 'Lateral do abdômen',
    account_guard_save: 'Entrar como {previous} para salvar',
    error_deletion_failed: 'Não foi possível excluir a conta. Tente novamente.',
    consent_required: 'Para criar uma conta, aceite as práticas de dados e privacidade descritas acima.',
  };
  for (const [k, v] of Object.entries(want)) assert.equal(T.pt[k], v, k);
  // Question 5 of the review: "outro" / "mais um" with nothing logged today (lib/nutrition mustAskWhichEarlier).
  // Never founder-approved wording; the curt "Outro o quê?" now says why the app asks.
  assert.equal(T.pt.nutri_which_earlier, 'Ainda não há nada registrado hoje para repetir. Diga o que você comeu.');
  for (const l of L6) assert.doesNotMatch(T[l].nutri_which_earlier, /^(Another what|¿Otro qué|Outro o quê|Un autre quoi|Noch ein was|Un altro cosa)/, l);
  assert.match(faqA('pt', 'start_what'), /^O DoseTrace é um diário pessoal/);
});

test('1: one name for the same thing in every language', () => {
  for (const l of L6) {
    for (const k of ['nutri_locked_cta', 'nutri_grace_cta', 'preview_unlock_cta']) assert.equal(T[l][k], T[l].ob_limit_premium, `${l} ${k}`);
    // the AI-scans row is a name + a detail line since pick B (panel 220, 2026-12-03): both equal on both screens
    assert.equal(T[l].eo_cmp_ai_reads, T[l].pw_scans_row, l);
    assert.equal(T[l].eo_cmp_ai_reads_detail, T[l].pw_scans_row_detail, l);
    assert.equal(T[l].paywall_free_feat_1, T[l].eo_cmp_syringe, l);
    assert.equal(T[l].protocols_vial_past, T[l].vials_expired, l);
  }
  // pt says "puxar" for drawing into the syringe, never "aspirar", in the screens in use.
  for (const k of ['protocols_syringe_draw_to', 'protocols_draw_label', 'protocols_iu_hint', 'ap_fit_fact_ml', 'ob_ready_prep_body']) assert.doesNotMatch(T.pt[k], /aspir/i, k);
  assert.doesNotMatch(faqA('pt', 'recon_calculator'), /aspir/i);
  assert.doesNotMatch(T.it.ob_help_syringe, /aspir/i);
  assert.doesNotMatch(T.it.ob_ready_prep_body, /aspir/i);
});

test('2: the vial is diluted in every screen; "reconstituição" only once, in the FAQ', () => {
  const VIAL = ['today_vial_mixed', 'today_vial_mix_date', 'vial_edit_future_body', 'vial_edit_day_empty_title', 'vial_edit_day_empty_body', 'notif_vial_exp_valid', 'notif_vial_exp_valid_one', 'protocols_step_vial', 'protocols_step_vial_sub', 'protocols_date_mixed', 'protocols_skip_vial', 'protocols_skipped_msg', 'protocols_add_date', 'paywall_free_feat_1', 'today_novial_title',
    'ap_q_form', 'ap_q_form_named', 'ap_q_mix', 'ap_q_mixed', 'ap_mixed_future', 'ap_fit_fact_powder', 'ap_row_mixed_with', 'ap_row_mixed_on', 'ap_chg_mix', 'ap_chg_mixed', 'ap_part_water', 'ap_opt_powder', 'ap_opt_not_mixed', 'ap_mixed_old'];
  for (const k of VIAL) assert.doesNotMatch(T.pt[k], /reconstitu|mistur/i, `pt ${k}: ${T.pt[k]}`);
  assert.equal(T.pt.today_vial_mixed, 'Diluído');
  assert.equal(T.pt.ap_opt_powder, 'Pó que eu diluo');
  for (const l of ['es', 'fr', 'it']) for (const k of VIAL) assert.doesNotMatch(T[l][k], /reconstitu|ricostitu|mezcl/i, `${l} ${k}: ${T[l][k]}`);
  // the FAQ explains the technical word once, in the syringe-math answer
  assert.match(faqA('pt', 'recon_calculator'), /reconstituição/);
  const faqPt = JSON.stringify(T.pt.faq_categories);
  assert.equal((faqPt.match(/reconstitu/gi) || []).length, 1, 'one mention in the pt FAQ');
});

test('3: merged goals — old saved keys still show, new picks save the merged key', () => {
  const P = require('../lib/protocolPurpose');
  assert.ok(P.GOAL_ALIASES && typeof P.canonicalGoal === 'function', 'alias map exported');
  for (const [old, kept] of Object.entries(P.GOAL_ALIASES)) {
    assert.ok(!P.WELLNESS_KEYS_INJECTABLE.includes(old), `${old} left the list`);
    assert.ok(P.WELLNESS_KEYS_INJECTABLE.includes(kept), `${kept} in the list`);
    assert.equal(P.canonicalGoal(old), kept);
    for (const l of L6) assert.ok(T[l][P.canonicalGoal(old)], `${l} label for ${old}`);
  }
  assert.deepEqual(P.goalKeys('wt_sexual,wt_libido,wt_rest'), ['wt_libido', 'wt_recovery_support']);
  assert.equal(P.canonicalGoal('wt_weight'), 'wt_weight');
  // the form opens an old protocol with its goals mapped, so the tile shows selected and saving keeps it
  const F = require('../lib/protocolForm');
  const f = F.formFromProtocol ? F.formFromProtocol({ goal: 'wt_hormonal_wellness,wt_tissue' }, null, new Date(2026, 10, 30)) : null;
  if (f) assert.deepEqual(f.goals, ['wt_hormone_balance', 'wt_recovery_support']);
  assert.equal(T.pt.wt_libido, 'Libido');
  assert.equal(T.pt.wt_sleep_opt, 'Sono e ritmo circadiano');
  for (const k of P.WELLNESS_KEYS_INJECTABLE) assert.doesNotMatch(T.pt[k], /^Suporte|^Apoio/, `${k}: ${T.pt[k]}`);
  assert.equal(P.PROFILE_PURPOSE.sexual_health.injectable, 'wt_libido');
});

test('4: the curve fasting note says "dose no corpo" (the name of the curve), in all 6 languages', () => {
  assert.equal(T.pt.curve_fast_note, 'Neste modelo, {names} sai do sangue em poucas horas após cada dose. A curva mostra só uma estimativa da quantidade no corpo; ela não mede efeitos.');
  for (const l of L6) assert.doesNotMatch(T[l].curve_fast_note, /nível estimado|blood level|nivel estimado|niveau sanguin|Blutspiegel|livello stimato/i, l);
  const NAME = { pt: /quantidade no corpo/, en: /amount in the body/, es: /cantidad en el cuerpo/, fr: /quantité dans le corps/, de: /Menge im Körper/, it: /quantità nel corpo/ }; // cbb3157a: Quantidade estimada no corpo
  for (const l of L6) assert.match(T[l].curve_fast_note, NAME[l], `${l}: names the dose in the body`);
  assert.equal(T.pt.curve_doses_in_level, 'Doses contadas', 'cbb3157a renames 8.2');
});
