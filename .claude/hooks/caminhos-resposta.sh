#!/bin/bash
# Stop hook of the Painel session (founder 2026-11-28, same TODOS OS CAMINHOS rule as the app and Ads sessions): a
# reply that waits, postpones or says it cannot be done needs a line "Caminhos considerados:". Never loops.
input="$(cat)"
[ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false' 2>/dev/null)" = "true" ] && exit 0
printf '%s' "$input" | jq -r '.last_assistant_message // empty' 2>/dev/null | "$HOME/Desktop/Second Brain/dosetrace/ferramentas/caminhos-espera.sh" 2>/dev/null
exit 0
