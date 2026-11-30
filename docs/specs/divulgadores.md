# Programa de divulgadores: página pública, convite pessoal e e-mail — spec e lista de aceite

Escrita em 2026-11-30 pela sessão do painel. DESENHO APROVADO (aba 95, 2026-11-30: "Na assinatura, equipe ... O resto eu concordo"; desenho docs/specs/desenhos/divulgadores.html): o e-mail assina "Equipe DoseTrace"; "Olá, <nome>" num cartão acima do título. a migração, a publicação e o primeiro e-mail de verdade precisam do "pode" do Evandro.

**Origem:** decisão do Evandro de 2026-11-30, na sessão Ads, registrada em `Second Brain/dosetrace/02-decisoes.md` com as palavras dele:
- "a página de criadores ... gostei, tá aprovado. Passa para o painel aqui ADM ... do painel eu cadastro um criador, eu coloco o nome de um criador e envio para o criador essa página. Aí ele clica ali em quero ser criador ... Talvez até enviar de dentro do painel um e-mail para o criador fazendo convite ... Essa mesma página também tem que ir para o site, mas não precisa ficar no menu principal ... no rodapé".
- O nome muda: "divulgadores". Em inglês, "Affiliate program" (Evandro: "Eu prefiro o affiliate program"), com o botão "Become a DoseTrace affiliate"; es/fr/de/it usam a palavra mais comum para afiliado (afiliados, affiliés, Affiliates/Partnerprogramm, affiliati).

**Base que já existe** (`creators.md`, construída em 2026-11-20):
- "Novo criador" grava o criador, os códigos, os links e o convite de 14 dias;
- o convite (`/criador/convite#<token>`) leva ao cadastro: país, contato, pagamento e regras;
- a tela do criador mostra a situação.

Esta spec reaproveita tudo isso; nada é feito em paralelo.

**Decisão antiga que muda:** Q5, de 2026-10-21 ("o painel não envia nada"), deixa de valer só para o convite, por pedido dele. O envio continua sendo um toque dele para cada e-mail: nada sai em lote nem sozinho.

## 1. O que muda
1. **Nome:** "Criadores" passa a "Divulgadores" em todo texto que se vê (painel, páginas, e-mail; 6 idiomas). Os nomes internos (tabelas, arquivos) não mudam.
2. **Página pública `dosetrace.io/divulgadores`** (en `/affiliates`), feita da página aprovada `reels-videos/criadores/programa-criadores.tpl.html`, no layout do site.
   - O link fica no rodapé de todas as páginas do site, perto de Perguntas e Contato. Nada no menu do topo.
   - Sem convite, ela mostra o e-mail hello@dosetrace.io com o botão Copiar.
3. **Convite pessoal:** `dosetrace.io/divulgadores#i=<token>`.
   - O token vai depois do `#`, como no convite de hoje: nunca chega ao servidor, ao log nem ao referer. O pedido de `?i=` vira `#i=` por isso.
   - A página mostra "Olá, <nome>" no topo e o botão **"Quero ser divulgador DoseTrace"**.
   - O toque grava o aceite (data e hora), põe uma linha no "Precisa de você" do painel e abre os próximos passos, que são o cadastro de hoje (país, contato, pagamento, regras).
4. **Cadastrar divulgador** no painel: o formulário "Novo criador" de hoje ganha e-mail, rede, @ e idioma do convite.
5. **Botões no cartão do divulgador:**
   - "Gerar link de convite" (já existe, com Copiar);
   - "Enviar convite por e-mail": um e-mail curto, no idioma escolhido, com o link. Cada toque envia um e-mail, depois de uma confirmação que mostra o destinatário e o texto.
6. **Situação por divulgador:** cadastrado, convite enviado, aberto, aceito, código ativo. Cada uma com data e hora.

**Bônus escondido por enquanto:** o trecho "E o seu público também ganha: 1 mês extra de Premium depois do primeiro pagamento" fica fora da página até a sessão do app provar nas duas lojas o resgate do código de oferta (decisões de 20/11 e 24/11). Não se promete o que o app ainda não entrega.

## 2. Como o e-mail sai (escolha do Evandro, pergunta na aba)
| Caminho | Custo e trabalho | Observação |
|---|---|---|
| A. O botão abre o e-mail do aparelho dele, já escrito (de hello@dosetrace.io) | nada; funciona no dia | Ele toca Enviar no próprio e-mail; o painel marca "convite enviado" quando ele confirma |
| B. Serviço de envio (ex.: Resend), saindo de convites@dosetrace.io | conta nova + registros DNS no domínio; grátis até 3 mil por mês | Envio direto do painel; precisa da conta criada por ele |

Recomendação: A agora; B se o volume crescer.

## 3. Dados (migração nova, só com o "pode")
- `creators`: `email`, `handle`, `invite_lang`.
- `creator_invites`: `sent_at`, `opened_at`, `accepted_at`.
- RLS ligado, sem policies, só service_role, como as outras tabelas `creator_*`. O e-mail do divulgador só aparece no painel; nunca na página pública.

## 4. Lista de aceite
| # | Critério | Prova |
|---|---|---|
| DV1 | Desenhos aprovados: página pública, página do convite, cadastro e cartão no painel; computador e 390 px; dois temas | "aprovo" do Evandro |
| DV2 | /divulgadores e /affiliates abrem no layout do site; link só no rodapé, nunca no menu do topo | teste + fotos nos aparelhos virtuais |
| DV3 | `#i=<token>` válido mostra "Olá, <nome>"; token vencido ou errado mostra a página pública, sem dizer por quê | teste |
| DV4 | "Quero ser divulgador DoseTrace" grava `accepted_at` uma vez só, mostra os próximos passos e cria a linha no "Precisa de você" | teste + prova com divulgador de teste |
| DV5 | O token nunca vai na URL de servidor, no log nem no referer | teste |
| DV6 | Cadastro com e-mail, rede, @ e idioma; e-mail inválido é recusado | teste |
| DV7 | Enviar convite: confirmação com destinatário e texto; um toque, um e-mail; marca `sent_at` | teste + envio para um endereço de teste |
| DV8 | Situação mostra cadastrado, enviado, aberto, aceito e código ativo, com datas | teste |
| DV9 | Todo texto visível diz "divulgador(es)" nos 6 idiomas | teste |
