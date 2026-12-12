# Diário de insulina e glicemia — relatório da sessão na nuvem (2026-12-12)

Branch: feat/diario-insulina. Checklist: docs/specs/diario-insulina.md. Plano e perguntas: docs/specs/diario-insulina-plano.md ("Perguntas da nuvem").

## Estado
- npm test: 5861 testes, 5858 passam, 0 falhas (2 skipped, 1 todo já existentes).
- npx expo export --platform ios: ok (o 403 de cdp.expo.dev é telemetria).
- Migração supabase/migrations/20261211000000_insulin_diary.sql e supabase/functions/delete-user/index.ts: escritas, NÃO aplicadas em lugar nenhum.
- spec-audit (Gate S): FALHA de propósito. As linhas com tela estão "partial, simulator pending"; DI-36 "missing" (desenho aprovado depois do handoff). Nenhuma build pode sair antes da passada no simulador.
- Construído e provado por teste (built): DI-8, DI-10, DI-19, DI-22a, DI-22, DI-23a, DI-23, DI-29, DI-30a, DI-30, DI-31.
- Código e testes feitos, falta simulador ou aparelho (partial): DI-1..7, 9, 11..18, 20, 21, 24..28, 32..35.
- Desvios aguardando o fundador: DI-9 (assistente e onboarding), DI-18 (refeição em botões de tipo), cartão agrupado "Insulinas" da lista de Protocolos (tela 5) não feito, DI-36.

## Commits na branch (mais novo primeiro; inclui os da sessão do Mac)
- 8fc3585 Insulin diary review fix 5b: at the free limit, Sim on E uma insulina (or the Insulina card) opens Premium on to
- 38b0dfd Insulin diary steps 10-12 (DI-24, DI-25, DI-26, DI-27, DI-28): the Meu corpo card, the diary list, edit and dele
- 4fe1889 Insulin diary (DI-27, DI-28, DI-29): the pure sheet for the consultation (lib/insulinSheet: rows of the last 14 
- 9014fae Insulin diary review fix 5: a free account at its limit sees Premium when it starts the diary (Insulina card / S
- c99c249 Insulin diary review fix 4: createInsulins inserts every insulin in one transaction (all or none), so a failed s
- 1533ec0 Insulin diary review fix 3: closing the dose or glucose sheet (scrim, X, back) with anything typed asks first in
- 2494cf4 Insulin diary review fix 1 (follow-up): the re-plan goes through syncAllNotifications (the serialized path the R
- 22854f3 Insulin diary spec: evidence for the rows built in the cloud session (simulator pending where a screen is involv
- e19f32a Insulin diary review fix 1: saving an insulin dose cancels today's reminder only for a dose logged today (dosesL
- 5438042 Insulin diary review fix 2: one helper of reminder times (protocolReminderTimes) read by doseSlots, reminderProt
- 3a6431a Insulin diary (DI-22): test that the app search never reads the diary (no glucose, meal or note). Token sweep of
- 50b17ba Insulin diary (DI-11, DI-12, DI-17, DI-26): the protocol page's 'E uma insulina' switch on an injectable protoco
- 7db61c8 Insulin diary step 9 (DI-13..DI-20, DI-22, DI-23a): Today. Insulin rows leave Today's dose machinery (rings, car
- ca6f746 Insulin diary step 8 (DI-1, DI-2, DI-4, DI-5, DI-6, DI-7, DI-9, DI-10): the creation path. A fourth card Insulin
- 431621d CLAUDE.md and agents: cheaper models for execution (founder 2026-12-11): subagents on sonnet/haiku, opus only fo
- 717d9c9 Insulin diary spec signed by the founder (panel 606fe915 A).
- d166ae9 Insulin diary (DI-2, DI-6): the shown-once notice store (lib/insulinNotice + runtime: one account key and this p
- bb4ee0a Insulin diary step 7 (DI-23, DI-23a): insulin reminders. lib/notificationPlan insulinReminder: no dose, no units
- 1f5c6b0 Insulin diary: each dose shows its own unit and an edit rewrites only changed doses; the reinsert fallback re-po
- 4ce58b1 Insulin migration: order guard (copper_form and account_profile must exist first)
- c177ed0 Sync: a rebuild from the cloud keeps the values still waiting in optional_pending (insulin and copper columns)
- fc60e45 Insulin diary step 6 (DI-7, DI-8): the free-plan count in every gate. lib/insulinDiary freeLimitBlocks / hasActi
- 7ce7961 Insulin diary spec: evidence for DI-19, DI-26, DI-30, DI-30a, DI-31, DI-32 after steps 4-5 (data layer, sync, mi
- 71fe776 Insulin diary step 4-5 (DI-19, DI-26, DI-30, DI-30a, DI-31, DI-32): data layer, sync and the migration file (NOT
- e61d35b Insulin diary spec: DI-36 design approved by the founder (panel 82349ef9 A).
- 4f5e694 Insulin diary step 2b (DI-22, DI-12, DI-22a): no analytics dose event at all 3 call sites (Taken, Pular, notific
- 423ec0d Insulin diary steps 2-3 (DI-10, DI-12, DI-22): exclusions and pure rules. Every curve reader goes through serumM
- 589bcf8 Insulin diary step 1 (DI-22a): explicit as-needed schedule mode in lib/schedule.js. An insulin row (lib/insulinF
- cdc35e9 Insulin diary: injection-site step design (DI-36), awaiting founder approval; one optional site row per insulin,
- 0e7c9e0 Insulin diary spec: founder answers of 2026-12-11 (Meu corpo card full width, option A; Sim on 'É uma insulina?
- 0ce731b Insulin and glucose diary: technical plan, draft acceptance checklist (unsigned) and the approved design (founde

## O que precisa de simulador ou aparelho
Cada tela em claro e escuro, iPhone e Fold aberto e fechado, letra 130%:
1. Novo protocolo: quarto cartão "Insulina", aviso (Entendi uma vez), escolha das insulinas com busca, "Outra insulina", horários e lembretes, linha do plano grátis, Premium no limite.
2. "É uma insulina?" no formulário (Pronto para uso e Pó para diluir): Sim pula direto para o fluxo de insulina.
3. Página do protocolo: interruptor "É uma insulina", linha do tipo, sem bloco de dose, sem Apagar (só Encerrar).
4. Hoje: bloco Insulinas, Concluir e Pular, folha "Concluir dose" (teclado com a vírgula ou o ponto do idioma, linha neutra acima de 50 U, Quando, glicemia, refeição, nota, pergunta ao fechar com algo digitado), "+ Glicemia".
5. Ajustes: unidade da glicemia (só com insulina).
6. Meu corpo: cartão do diário em largura cheia, lista do diário, folha da linha, apagar com confirmação, editar.
7. Folha para a consulta: papel branco também no tema escuro, 14 e 30 dias, CSV, PDF com selo Premium.
8. Aparelho: folhas de compartilhar do CSV e do PDF, saída A4 do expo-print, conta grátis (prévia do PDF e depois paywall).
9. Notificações reais: lembrete de insulina sem dose nem unidade, toque abre Hoje na folha, ação "Registrar" abre o app e nunca grava dose; lembrete do servidor depois da migração.
10. Atualização por cima da 1.3.2 mantendo todos os dados digitados; sair da conta, trocar de conta e apagar conta sem sobrar dosetrace_insulin_diary.* no cache.

## Pontos de sync, auth e delete para a revisão sênior
- lib/syncCore.js: diary_entries em TABLES e LATE_TABLES, insert com client_id = id da nuvem, reinserção de linha sumida, tombstone que limpa is_insulin / insulin_kind / insulin_no_reminder, diary_entry_id em dose_logs, rebuild mantendo optional_pending.
- lib/syncMappers.js: CLEARABLE (is_insulin, insulin_kind, insulin_no_reminder), OPTIONAL (diary_entry_id), mapeamento de diary_entries.
- lib/schema.js e lib/database.js: upgradeInsulinColumns, tabela diary_entries, wipe da tabela no sign-out, getLocalDataUserId.
- lib/insulinDiaryStore.js: gravação numa transação, apagar linha (doses como deleted, entrada com removed_at), editar.
- screens/ProtocolsScreen.js createInsulins (uma transação) e o interruptor (desligar limpa as três colunas).
- lib/notificationActions.js (insulina nunca grava pela notificação), supabase/functions/send-reminders (index.ts com fallback antes da migração, plan.js, shared.gen.js gerado).
- lib/exportFile.js: os dois arquivos novos na lista de remoção (sign-out, troca e apagar conta).
- Migração: colunas, tabela com RLS do dono, trigger set_updated_at, lista do dt_pre_request, guarda de ordem; delete-user com diary_entries.
- onAuthStateChange não foi mexido.

## Perguntas abertas
Ver "Perguntas da nuvem" no fim de docs/specs/diario-insulina-plano.md (6 itens). Além delas: aplicar a migração só com a ordem do fundador.
