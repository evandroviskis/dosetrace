# Aba Decisões como quadro (Kanban) e aviso na hora — spec e lista de aceite

Escrita em 2026-12-02 pela sessão do painel. RASCUNHO: o desenho (docs/specs/desenhos/decisoes-quadro.html) espera o "aprovo" do Evandro na aba. Construir, criar tabela e publicar só com o "pode" dele, dado diretamente a esta sessão.

**Origem:** pedido do Evandro em 02/12 16:27 EST, na sessão Dosetrace (app), repassado com as palavras dele: "passa para o painel criar isso, e vocês 3 conversem entre vocês".
- (1) Quadro visual em vez de texto corrido: uma cor por sessão, arrastar cartões entre colunas, aprovar, recusar ou pedir ajuste no cartão, mensagem em cada cartão.
- (2) Aviso imediato ("webhook"): ao salvar, a sessão dona do cartão é avisada na hora e lê o que ele escreveu, sem precisar ir conferir.
- (3) Uma fonte só da verdade: o que foi resolvido em qualquer conversa é atualizado no quadro na hora. Caso real: no vídeo 10, duas sessões perguntaram algo que ele já tinha decidido.

Base que já existe: `founder_decisions` (origem app/ads/adm; status pendente, aprovado, recusado, ajustar, alterando, depois), `founder_decision_save`, `founder_decision_events`, `founder_decision_pings`, o botão "Avisar as sessões", as chaves de sinal por sessão (`founder_decision_signal_keys`, só o hash) e `founder_decisions_signal` (item 81).

## 1. O quadro
**Colunas** (da esquerda para a direita):

| Coluna | O que entra | Quem move para lá |
|---|---|---|
| Aguarda o senhor | `pendente` | a sessão, ao perguntar |
| Decidido | aprovado, recusado ou ajustar, ainda não começado | o senhor (arrastando ou pelos botões) |
| Em execução | `alterando` ou começado (`started_at`) | a sessão, ao começar |
| Feito | `executed_at` preenchido; últimos 14 dias, o resto em "Ver mais" | a sessão; o senhor só nas "Tarefas suas" |
| Guardado para depois | `depois` | o senhor |

**Cartão:**
- faixa e etiqueta da cor da sessão (App azul, Ads coral, Painel ouro), número e título;
- uma linha de contexto;
- quando houver: a escolha do senhor, "Tarefa sua", o número de mensagens e um ponto de mensagem nova.

**Arrastar no computador:**
- de Aguarda para Decidido: abre a folha de escolha, porque não há aprovação sem opção;
- de Aguarda ou Decidido para Depois, e de Depois de volta para Aguarda: move direto;
- Em execução e Feito são das sessões, então o cartão volta com um aviso curto. Exceção: uma Tarefa sua pode ir para Feito.

**No celular e no Fold fechado:**
- as colunas viram abas com contagem;
- cada cartão tem o botão "Mover";
- tocar abre o cartão inteiro.

**Cartão aberto:**
- contexto, palavras do senhor, recomendação e opções;
- botões Aprovar, Recusar, Precisa ajustar e Depois;
- a conversa do cartão: as mensagens do senhor e da sessão em ordem, com campo de texto (o microfone do teclado funciona nele).

**Chave "Ver" no topo** (Evandro, 02/12: "quero poder olhar o que eu estou devendo só para o Ads, só para o painel, só para a sessão principal, ou visualizar tudo junto... tem uma chave que seleciona"): Tudo · App (sessão principal) · Ads · Painel.
- Cada posição mostra quanto o senhor deve àquela sessão, os cartões em Aguarda o senhor.
- "Tudo" junta as três.
- O quadro inteiro segue a escolha: colunas, contagens e o selo "Aguarda o senhor".
- O painel lembra a última escolha naquele aparelho.
- No celular, a chave fica logo abaixo das abas das colunas.

**Busca:** pelo título.

**Contagem no topo:** "Aguarda o senhor N" sempre visível. Fica no selo da aba e no Resumo.

## 2. Aviso na hora (o "webhook")
Uma sessão do Claude Code não recebe chamada de fora. O aviso tem de nascer dentro dela.

**Caminho escolhido: (a) Supabase Realtime, sem tabela aberta, mais (c) como rede.**
1. **No banco:** um gatilho em `founder_decisions` e em `founder_decision_messages` chama `realtime.send` depois de cada mudança feita pelo senhor (escolha, mover, mensagem).
   - Vai para o canal da sessão dona do cartão.
   - O nome do canal é derivado do hash da chave de sinal daquela sessão, que só ela conhece.
   - O conteúdo vai mínimo: número do cartão, origem e o que mudou. Nenhum texto, e-mail ou dado de saúde.
2. **Na sessão:** um ouvinte pequeno (`ferramentas/ouvinte-decisoes.mjs`) roda com a ferramenta Monitor enquanto a sessão está aberta.
   - Cada aviso vira uma linha, e a linha acorda a sessão.
   - A sessão então lê o cartão inteiro pelo SQL, como hoje.
   - Quando a conexão cai, o ouvinte reconecta e consulta `founder_decisions_signal`, para não perder um aviso dado nesse meio-tempo.
   - **A chave nunca aparece:** o ouvinte lê a chave do arquivo da sessão (`codigo/segredos/painel-sinal-<origem>.key`) e nunca a imprime, porque a saída do Monitor entra no contexto da sessão. Pedido da sessão app, 02/12.
   - **Por que o canal é público com nome secreto:** um canal privado exigiria um login de usuário (JWT) para cada sessão, que elas não têm.
     - Num canal público, quem não sabe o nome não assina nada. O nome é `fd-` mais 64 caracteres hexadecimais: sha256 de "fd-topic:" mais o hash da chave, cerca de 256 bits.
     - Se o nome vazar, a pessoa vê só o número do cartão e a hora, nenhum texto.
     - Trocar a chave de sinal troca o canal.
     - Na construção, prova QD-6: um assinante sem o nome não recebe nada, e o canal de uma sessão não recebe os avisos das outras.
3. **Rede de segurança (c):** o hook por mensagem continua. Sessão fechada não ouve nada, e ao abrir lê tudo pelo hook.

**Por que não (b)** (gatilho pg_net para um endpoint, mais um serviço launchd no Mac): seria mais uma peça pública na internet, um serviço permanente no Mac e um caminho de entrega até a sessão que não existe pronto. Ganha o mesmo que (a), com mais risco.

**Por que não só o hook de hoje:** ele só lê quando o senhor escreve na sessão, e é isso que o senhor quer trocar.

## 3. Uma fonte só da verdade
- **Antes de perguntar:** a sessão lê `founder_decisions` de TODAS as origens. A regra 21 do app já existe; Ads e Painel adotam a mesma.
- **Resposta no chat:** quando o senhor decide no chat, a sessão grava no cartão no mesmo turno: status, escolha e "no chat: palavras dele". O cartão vai para Decidido.
- **Mesmo assunto em duas sessões:** um cartão só. A segunda sessão escreve na conversa do cartão em vez de abrir outro.
- **Assunto que já tem um cartão em cada sessão** (pedido da Ads, 02/12; exemplo: vídeos "Como fazer", app 208 e ads 72):
  1. Antes, ver se é mesmo a mesma pergunta. A app 208 ("subir os 204 vídeos ao servidor", feita) e a ads 72 ("onde publicar", pendente) são perguntas diferentes do mesmo assunto, então as duas ficam. Na conversa de cada uma vai uma linha apontando para a outra.
  2. Se for a mesma pergunta, continua o cartão da sessão que executa o trabalho, pela divisão de 24/11: mudança no app é da sessão app, divulgação é da Ads, painel é do Painel.
  3. O outro cartão fecha: `executed_at` com a nota "unido ao cartão <origem> nº N".
     - A conversa dele é copiada para o cartão que continua.
     - A resposta que o senhor já deu vale no cartão que continua.
  4. Se o senhor deu respostas diferentes nos dois, vale a mais nova. O cartão que continua volta para Aguarda o senhor com as duas respostas escritas, para ele confirmar.
  5. Quem percebe a duplicação avisa a outra sessão. A sessão dona do cartão que fecha é quem fecha.
- **Cartão aberto por mais de 7 dias sem resposta:** ganha a marca "parado". Nenhum aviso novo é mandado ao senhor.

## 4. Dados (migração nova, só com o "pode")
- **`founder_decision_messages`:** id, decision_id (apagada junto com o cartão), author ('evandro', 'app', 'ads' ou 'adm'), body (1 a 4000 caracteres), at e read_at.
  - Acesso: RLS ligado, sem policies, só service_role.
  - O senhor escreve pela API do painel (admin e passo de segurança, como hoje). As sessões escrevem pelo SQL.
- **`founder_decisions.started_at`** (timestamptz, opcional): a sessão marca quando começa. Sem ela, "Em execução" mostra só os cartões em `alterando`.
- **`founder_decisions.position`** (real): a ordem dentro da coluna, que o senhor muda ao arrastar.
- **Gatilho de aviso:** `security definer`, só `realtime.send`, `private = false`.
  - O canal fica protegido pelo nome secreto.
  - O conteúdo leva só id, sort, origem, o evento ("resposta", "mensagem" ou "movido") e o horário.
- **`founder_decision_save`:** aceita também mover para Depois e voltar para Aguarda, como hoje, e grava `position`.

## 5. Lista de aceite
| # | Critério | Prova |
|---|---|---|
| QD-1 | Desenho aprovado: quadro no computador e no celular, cartão aberto com a conversa, cores das sessões, dois temas | "aprovo" do Evandro |
| QD-2 | As 5 colunas mostram os cartões certos para cada status; Feito traz só 14 dias, com "Ver mais" | teste |
| QD-3 | Arrastar: de Aguarda para Decidido abre a escolha; Depois e de volta movem direto; Em execução e Feito recusados para o senhor, menos Tarefa sua | teste + foto |
| QD-11 | Chave Ver: Tudo, App, Ads e Painel; contagem do que ele deve a cada uma; o quadro inteiro segue; lembra a escolha no aparelho | teste + fotos |
| QD-4 | Celular: abas com contagem, botão Mover, cartão aberto; nenhuma função falta (regra de 02/11) | teste + fotos 390 e Fold |
| QD-5 | Conversa do cartão: o senhor escreve pelo painel e a sessão pelo SQL; ordem certa; ponto de nova mensagem; 4000 caracteres no máximo | teste |
| QD-6 | Aviso: cada mudança do senhor chega ao canal da sessão dona em menos de 5 s; o conteúdo não leva texto; outra sessão não recebe | teste no banco + prova ao vivo com as 3 sessões |
| QD-7 | Ouvinte: uma linha por aviso; reconecta sozinho; ao reconectar, confere o sinal; sem chave, não faz nada | teste |
| QD-8 | Tabela nova com RLS ligado, 0 policies, só service_role; anon e authenticated 42501 | SQL depois de aplicar |
| QD-9 | Cor da sessão com contraste nos dois temas; nunca só a cor (há também a etiqueta com o nome) | teste de contraste |
| QD-10 | Suíte completa verde; 6 idiomas; dois temas | teste |

## 6. O que muda nas outras sessões (depois do "pode")
- Rodar o ouvinte com Monitor ao abrir a sessão (uma linha no cartão de regras de cada uma).
- Ao começar um trabalho decidido: `started_at = now()`. Ao terminar: `executed_at` e `executed_note`, como hoje.
- Resposta dada no chat: gravar no cartão no mesmo turno (já é regra desde 30/11).
- Responder ao senhor dentro do cartão: `insert into founder_decision_messages (decision_id, author, body)`, com a própria origem.
- Antes de perguntar: ler todas as origens (regra 21 do app).

## 7. Quarta sessão: Website (cartão adm 111)
Escrita em 2026-12-05 pela sessão do painel. **Origem:** a sessão Dosetrace Website (site com login, programa à parte em dosetrace.io/app) disse que o Evandro pediu as perguntas dela no quadro com origem `website`. Depois, ainda pela sessão Website, ele pediu: "Pede lá para o painel criar a aba website no painel." Construir e testar já; aplicar a migração, criar a chave e publicar só com o "pode publicar" dele dado diretamente a esta sessão.

O que muda:
1. **Banco** (migração nova `20261206000000_founder_decisions_website.sql`): `website` passa a valer em `founder_decisions.origem`, `founder_decision_pings.origem`, `founder_decision_signal_keys.label` e `founder_decision_messages.author`; `founder_decision_ping` e `founder_decisions_signal` passam a conhecer as quatro sessões. O aviso por canal (`founder_decision_notify`) já usa a origem do cartão e não muda. A caixa da Nina continua só da Ads.
2. **Painel:** "Ver" = Tudo · App · Ads · Painel · Website, nessa ordem; etiqueta "Website" (pt "Site", es "Sitio web", fr "Site web", it "Sito web", de "Website"), cor verde-azulada própria nos dois temas; contagens por sessão; "Avisar as sessões" também para ela.
3. **Ouvinte:** a linha leva o nome inteiro da sessão (`decisao website nº N …`); antes cortava em 3 letras.
4. **Chave:** depois de aplicar, uma chave nova `label = 'website'` (só o sha256 no banco), entregue à sessão Website num arquivo fora do git; ela liga o ouvinte e passa as 5 linhas "Site com login: …" de `app` para `website`.

| # | Critério | Prova |
|---|---|---|
| QW-1 | A migração aceita `website` nas quatro checagens e nas duas funções; nada mais muda; os arquivos já aplicados ficam como estão | teste |
| QW-2 | API: `?origem=website` filtra; `by_origem` e `board_by_origem` trazem `website`; origem desconhecida continua 400 | teste |
| QW-3 | Página: "Ver" com 5 botões na ordem acima, etiqueta nos 6 idiomas, cor com contraste nos dois temas (QD-9), "Avisar" só para a Website | teste |
| QW-4 | Ouvinte: `decisao website nº N …` e `aviso website …` | teste |
| QW-5 | Depois de aplicar: constraints e funções com `website` (SQL); chave criada; aviso chega ao canal da Website e não às outras | SQL + prova ao vivo |
| QW-6 | Suíte completa verde | teste |
