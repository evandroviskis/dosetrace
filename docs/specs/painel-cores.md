# Cores Marinho, Marfim e Ouro no painel e no DT Admin — spec e lista de aceite

Escrita em 2026-11-30 pela sessão do painel.
- **Origem:** aba Decisões nº 91. Evandro, 2026-11-30: "O design do painel que você sugeriu também está aprovado, só não quero que troque o logo. O logo se mantém original."
- **Desenho aprovado:** `docs/specs/desenhos/painel-marinho-marfim-ouro.html` (claude.ai/artifact/XwHcmJcZL3zVVAjhKAEEYX).
- **Substitui** a resposta 84 ("manter as cores de agora").
- **Fora do escopo:** o site (dosetrace.io, página inicial e download), que fica como está por decisão dele.

## 1. O que muda
1. **Paleta**, só por tokens em `web/adm.html`:
   - tema Noite, o que abre (escuro, como hoje): fundo marinho #172D4D, letras marfim #F4F1EA, destaque ouro;
   - tema Dia: fundo marfim #F4F1EA, letras marinho #172D4D, destaque ouro escuro #8A6630.
2. **Ouro como texto:** no Noite é #D2AC6B (6,5 de contraste); no Dia é #8A6630 (4,6). O #B58A45 dos cartões fica para preenchimentos: barras, botões e o ponto de destaque dos gráficos.
3. **Logotipo original:** o ponto azul de "DoseTrace Admin" continua azul nos dois temas. O ícone do DT Admin (gota azul com a linha branca) também não muda.
4. **Letra Geist**, guardada no próprio painel (`web/assets/fonts/`), porque a política de segurança do /adm aceita fontes só do próprio site. Os números ficam com largura igual.
5. **Toque:** botões afundam levemente (0,97 em 160 ms). Isso desliga quando o aparelho pede menos movimento.
6. **Gráficos:** séries em ouro e marinho claro, no lugar dos azuis. Verde e vermelho continuam para bom e ruim.
7. **DT Admin**, nas telas que o próprio aplicativo desenha:
   - fundo atrás do painel e barra do sistema: marinho no Noite, marfim no Dia;
   - tela da digital e tela de cadastro do aparelho em marinho, com letras marfim e o botão Salvar em ouro;
   - aviso de lentidão com a cor ouro.
   - O ícone não muda.
8. **Fica para a F1 do redesenho** (já decidida nas perguntas 82–89): a grade de 2 colunas (86), o MRR maior com a linha, e a barra do topo em marinho no tema Dia.

## 2. Lista de aceite
| # | Critério | Prova |
|---|---|---|
| PC1 | Os tokens dos dois temas são os da §1; nenhuma cor solta nova fora dos tokens, salvo o azul do logotipo e as cores dos gráficos | teste |
| PC2 | O ponto do logotipo continua #4FA3E8 no Noite e #2A78C2 no Dia; o ícone do DT Admin não mudou | teste |
| PC3 | Contraste: texto ≥ 4,5 e destaque ≥ 3 nos dois temas, para os pares da tabela do desenho | teste |
| PC4 | Geist carregada do próprio site; a política de segurança do /adm continua `font-src 'self'` | teste |
| PC5 | Painel no computador e a 390 px, Noite e Dia, legível em todas as abas, incluindo janelas, menus e o cartão da conta | fotos |
| PC6 | DT Admin: tela da digital, cadastro do aparelho e barra do sistema nas cores novas, nos dois temas; ícone igual | fotos no Android virtual (dt1 ou fold7) |
| PC7 | Suíte completa verde | teste |
