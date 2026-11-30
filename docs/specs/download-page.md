# Página de download e origem das visitas — spec e lista de aceite

Escrita em 2026-11-29 pela sessão do painel.
- **Origem:** decisão do Evandro de 2026-11-29 19:50 EST, tomada na sessão Ads e registrada em `Second Brain/dosetrace/02-decisoes.md` com as palavras dele.
- **Decisão:** não haverá a pergunta "Como conheceu o DoseTrace?" no app. Em vez dela, uma página única, dosetrace.io/download, registra de onde a pessoa veio e alimenta o painel com:
  1. a origem dos cliques em baixar;
  2. o tráfego do site por origem (ex.: 90% TikTok).
- **Perda aceita por ele:** só quem digita "DoseTrace" direto na loja.
- **Estado:** APROVADO pelo Evandro em 2026-11-30 ("90 Aprovado", aba nº 90); desenho versão 5 (`docs/specs/desenhos/pagina-download.html`, fotos em `docs/evidence/download/`). Código em construção. A migração e a publicação ainda precisam do "pode" dele.
- **Revisão com as skills taste e emil-design-eng (2026-11-30, pedido dele):** página ocupa a tela, três avisos com visto em vez de uma linha com dois pontos, botões afundam ao toque (0,97 em 160 ms) e o hover só em mouse, entrada suave de 420 ms que desliga com "menos movimento", título e descrição sem travessão, botão repetido do menu removido, ícone e texto alinhados nos dois botões. **Acréscimo para o OK dele:** no computador, um código QR (`web/assets/qr/download.svg`) que abre `dosetrace.io/download?src=qr` no celular; a origem desses toques aparece como "qr".
- **Pedidos dele de 29/11 sobre a página** (aplicados na versão 4): seguir o layout do site com o logotipo; mais objetiva e direta; logotipo da Apple para iPhone e do Google para Android; botão para a página inicial; fácil voltar à página de download (o botão "Baixar o app" do menu do site abre /download; a página inicial mantém os botões das lojas no topo); página exclusiva para baixar; usar logotipos que todos reconhecem (os das lojas: Apple e Google Play) e não escrever modelos de celular.

**Registro consultado antes de propor:**
- `creators.md` §3: `/go/<criador>/<plataforma>` já conta cliques em `creator_clicks`, sem IP, user agent, cookie ou referer. Esta spec segue a mesma regra e não muda esses links.
- Redesenho do painel, nota 027 item 8: a linha "Direto / loja" engana (é o total) e sai. A coluna "Horas" também sai. O bloco "De onde vêm e qual canal compensa?" passa a usar estes números.
- `analytics_events` não guarda user_id desde 05/10. Aqui também não há pessoa: só contadores por dia.

## 1. O que muda (uma frase por parte)
1. **Página nova `dosetrace.io/download`** (`web/download.html`), nos 6 idiomas e nos dois temas, com o menu, o logotipo, as cores e as letras do site.
   - Só para baixar: título "Baixe o DoseTrace", a linha "Grátis · Sem anúncios · Seus dados nunca são vendidos", dois botões grandes das lojas ("Baixar na App Store" com o logotipo da Apple; "Disponível no Google Play" com o logotipo do Google Play) e o botão "Conhecer o aplicativo" (página inicial).
   - A loja do aparelho de quem abre vem primeiro.
   - Não redireciona sozinha, para que o clique seja contado e o código do criador apareça.
2. **A origem vem do link.**
   - `?src=` aceita: tiktok, instagram, facebook, youtube, x, reddit, threads, email, site, ou o código de um criador.
   - `?cmp=` dá o nome da campanha.
   - Sem `src`, a página usa só o domínio de quem mandou (`document.referrer`), reduzido a um grupo: TikTok, Instagram, Facebook, YouTube, X, Reddit, Google, Bing, outro site, ou "direto" quando não há referer.
   - O endereço completo nunca é guardado.
3. **Com criador** (`?c=<criador>` ou `src=<criador>` ativo), a página mostra o código e o botão "Copiar código", como a página `/go` de hoje. Assim o iPhone continua passando o código.
4. **Link curto `/go/<criador>`:** leva para `/download?c=<criador>`. Os links `/go/<criador>/<plataforma>` já publicados continuam iguais.
5. **As lojas recebem a origem:**
   - App Store: `ct=<origem>` e `pt=117222982`, visto no App Store Connect;
   - Google Play: `referrer=utm_source=<origem>&utm_campaign=<campanha>`, e `utm_content=<CÓDIGO>` quando há criador. O app já lê esse referrer.
6. **O site inteiro conta visitas:** início, download e política de privacidade. Cada página manda um aviso ao servidor ao abrir, e cada botão de loja manda outro ao ser tocado.
   - Recarregar a mesma página na mesma aba não conta de novo (`sessionStorage`, que fica só no navegador).
7. **As suas próprias visitas não contam.**
   - Abrir o painel (`/adm`) marca aquele navegador como "não contar" (`localStorage dt_nocount`).
   - No celular, o DT Admin e o Chrome têm memórias separadas, então o Chrome precisa ser marcado uma vez: o painel terá "Não contar este navegador" em Mais.
8. **No painel**, o bloco "De onde vêm?" ganha duas tabelas:
   - **Visitas ao site por origem:** visitas e %;
   - **Toques em baixar por origem:** iPhone, Android, total e % das visitas. Os criadores aparecem com o nome, somando a página e os links `/go` antigos.
   - Saem "Direto / loja" e "Horas".

## 2. Limites honestos (aparecem junto do número)
| Número | Rótulo no painel |
|---|---|
| Visitas | "visitas (aberturas de página), não pessoas": sem cookie, a mesma pessoa em dois dias conta duas vezes |
| Toques em baixar | "toques no botão da loja, não downloads": a instalação continua no número das lojas |
| Origem "direto" | "sem link marcado e sem referer". Apps como TikTok e Instagram às vezes não mandam referer, por isso os links devem levar `?src=` |
| Robôs | Só conta quem roda JavaScript; user agents de robô conhecidos são descartados. Pode haver algum robô: "pode incluir robôs" no glossário |
| Teste | Não há conta nem pessoa para separar. As visitas do Evandro saem pela marca "não contar"; as dos testadores, não |
| Quem busca na loja | "não medido: a loja não informa a origem de quem digita o nome" |

## 3. Dados (migração nova, só com o "pode")
- **Tabela `site_hits`**, uma linha por (dia UTC, página, origem, criador, campanha, evento, aparelho), com o contador `n`.
  - Páginas: '/', '/download', '/privacy', 'outra'.
  - Eventos: 'visit', 'click_ios', 'click_android'.
  - Aparelhos: 'ios', 'android', 'desktop'.
  - Origem: grupo fixo, ou 'criador' com `creator_id`.
  - Campanha: texto `[a-z0-9_-]{1,32}` ou vazio.
  - Nada mais: sem IP, user agent, cookie, referer completo ou hora.
- **Função `site_hit(...)`**, executável só por service_role, que soma 1 ao contador.
  - Origem fora da lista vira 'outro'.
  - Criador inexistente ou parado vira 'outro'.
  - Limite de 200 campanhas distintas por dia; acima disso, a campanha fica vazia.
- RLS ligado, sem policies. anon e authenticated recebem 42501.
- Leitura só pelo `api/adm.js`, para administradores.

## 4. Código
- `web/download.html` é a página (estática, como o resto do site; textos em `web/i18n.js`). Os links das lojas recebem a origem no navegador. Com criador, a caixa do código é preenchida por uma leitura a `api/go.js` (só código e nome de criador ativo).
- `api/hit.js` recebe o aviso `{p, e, src, ref, c, cmp}` por POST com `sendBeacon`.
  - Recusa Origin diferente de https://dosetrace.io e corpo acima de 512 bytes.
  - Responde 204 sempre, para não dar pista a robôs.
- `vercel.json`: `/download` → `/download.html`; `/go/:creator` → `/download?c=:creator`.
- `web/index.html`: o botão "Baixar o app" do menu abre `/download`.
- `web/track.js` (site; em vez de `web/main.js`, para ter um arquivo só e testável): o aviso de visita e de toque nos botões de loja das páginas início, download e privacidade, e a origem nos links das lojas. Testes: `__tests__/siteTrack.test.js`.
- `web/adm.html`: as duas tabelas, a marca "não contar" e "Não contar este navegador" em Mais.
- Política de privacidade: uma frase nos idiomas em que ela existe, dizendo que o site conta visitas e toques por dia, sem dados pessoais e sem cookies.

## 5. Lista de aceite
| # | Critério | Prova |
|---|---|---|
| DW1 | /download abre nos 6 idiomas, claro e escuro, a 390 px e no computador; um botão grande para a loja do aparelho | fotos no iPhone virtual, no dt1 e no fold7/fold7c, e no computador |
| DW2 | `?src=tiktok&cmp=natal` vai para a App Store com `ct=tiktok&pt=117222982` e para o Play com `utm_source=tiktok&utm_campaign=natal` | teste |
| DW3 | Origem desconhecida ou maliciosa (`src=<script>`, 200 caracteres) é gravada como 'outro'; a página não reflete o texto | teste |
| DW4 | Sem `src`, um referer de l.instagram.com vira 'instagram'; sem referer vira 'direto'; o endereço completo nunca chega ao servidor | teste |
| DW5 | `?c=<criador ativo>` mostra o código e "Copiar código"; criador parado ou desconhecido mostra a página sem código | teste |
| DW6 | `/go/<criador>` leva a `/download?c=<criador>`; `/go/<criador>/<plataforma>` continua como hoje | teste |
| DW7 | Uma visita mais um toque em iPhone gravam visit=1 e click_ios=1 no dia; recarregar a aba não soma outra visita | teste + uma visita real conferida no banco |
| DW8 | Navegador marcado "não contar" não grava nada | teste |
| DW9 | `api/hit.js`: Origin errada, corpo grande ou evento fora da lista → 204 sem gravar; user agent de robô → 204 sem gravar | teste |
| DW10 | `site_hits` sem IP, user agent, cookie ou referer completo; anon/authenticated 42501; função só service_role | SQL após aplicar |
| DW11 | Painel: as duas tabelas com os rótulos da §2; "Direto / loja" e "Horas" fora; período segue o seletor da tela | foto nos dois temas, computador e 390 px |
| DW12 | Supabase fora do ar: a página abre e os botões levam à loja | teste |
| DW13 | A frase da política de privacidade foi publicada | live |
