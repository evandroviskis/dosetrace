#!/bin/bash
# UserPromptSubmit hook (founder 2026-11-28, "não posso depender de imaginar uma solução"): prints the TODOS OS
# CAMINHOS checklist at every prompt. Its own hook so it is never cut by the 10 KB limit of the other prompt hooks.
# Same script in the Ads (dosetrace/.claude) and Painel (admin-panel/.claude) sessions. Never blocks.
F="$HOME/Desktop/Second Brain/dosetrace/00-caminhos.md"
[ -f "$F" ] && cat "$F"
exit 0
