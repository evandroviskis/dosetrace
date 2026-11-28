#!/bin/bash
# Stop hook (founder 2026-11-26, "as regras estão escapando"): a reply to the founder must end with the
# decisions block ("O que o senhor precisa decidir" or "Nada a decidir"). If the last assistant text lacks it,
# the stop is blocked once with the reason, so Claude fixes the reply before it reaches him. Never loops
# (stop_hook_active), never blocks on any failure.
input="$(cat)"
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null)" = "true" ] && exit 0
tp="$(printf '%s' "$input" | jq -r '.transcript_path // empty' 2>/dev/null)"
[ -n "$tp" ] && [ -f "$tp" ] || exit 0
# The text after the last user message only: take the final assistant text block.
# The reply's text may reach the transcript a moment after Stop fires (2026-11-26: a reply ending with the list was
# blocked): use the hook's own last_assistant_message when given, else read, and if the list is missing wait and re-read.
read_final() { tail -n 3000 "$tp" | jq -rs '[.[] | select(.type=="assistant" or (.type=="user" and ((.message.content|type)=="string" or ([.message.content[]?|select(.type=="text")]|length>0))))] | (map(.type) | rindex("user")) as $u | .[($u // -1)+1:] | map(select(.type=="assistant") | .message.content[]? | select(.type=="text") | .text) | join("\n")' 2>/dev/null; }
final="$(printf '%s' "$input" | jq -r '.last_assistant_message // empty' 2>/dev/null)"
[ -z "$final" ] && final="$(read_final)"
if ! printf '%s' "$final" | grep -Eqi "precisa decidir|nada a decidir"; then sleep 2; final="$(read_final)"; fi
[ -z "$final" ] && exit 0 # no text after the last message: nothing to check
# Founder 2026-11-28 ("não posso depender de imaginar uma solução"): a reply that waits, postpones or says it cannot
# be done must show, in one line "Caminhos considerados:", the ways around it that were weighed (dosetrace/00-caminhos.md).
# Deferral phrases only: a bare "amanhã" or "janela" in a report ("o despertador de amanhã foi cancelado") is not a wait
# (two false blocks 2026-11-28).
WAIT='(fica|ficam|deixo|deixamos|deixar|adio|adiar|adiamos|gravamos|gravar|fazemos|faço|retomo|retomamos)( isso| as tomadas| o resto)? (para |s(ó|o) )?amanh(ã|a)|s(ó|o) amanh(ã|a)|amanh(ã|a) (cedo|de manh(ã|a)|a partir)|esperar (at(é|e)|pel[ao]|a |o |que)|aguard(ar|ando|amos|o) |n(ã|a)o d(á|a) para|n(ã|a)o (é|e) poss(í|i)vel|imposs(í|i)vel|quando (ele|o senhor|a ads|a sess(ã|a)o) (avisar|mandar|pedir)'
# The rule's own name ("antes de esperar", "sem esperar") is not a wait (2026-11-28 false block).
if printf '%s' "$final" | sed -E 's/(antes de|sem) esperar//Ig' | grep -Eqi "$WAIT" && ! printf '%s' "$final" | grep -qi "caminhos considerados"; then
  printf '%s\n' '{"decision":"block","reason":"CAMINHOS (regra do Evandro 2026-11-28): a resposta fala em esperar, adiar ou não dá, sem a linha \"Caminhos considerados:\". Liste todos os caminhos pelas alavancas de dosetrace/00-caminhos.md (aparelho, servidor, código, Mac e sessões), execute o mais rápido e seguro (ou chame o agente desbloqueador) e reescreva a resposta com a linha \"Caminhos considerados:\"."}'
  exit 0
fi
if printf '%s' "$final" | grep -Eqi "precisa decidir|nada a decidir"; then exit 0; fi
printf '%s\n' '{"decision":"block","reason":"CARTÃO DE REGRAS 9: a resposta ao Evandro não terminou com a lista \"O que o senhor precisa decidir\" (completa e acumulada, ver dosetrace/91-decisoes-pendentes.md) nem com \"Nada a decidir agora.\". Reescreva o fim da resposta. Confira também o cartão inteiro: dosetrace/00-cartao-de-regras.md."}'
exit 0
