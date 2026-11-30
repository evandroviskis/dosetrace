# Redesenho do painel, segunda parte (F2) — spec e lista de aceite

Escrita em 2026-11-30 pela sessão do painel. DESENHO APROVADO (aba 101, "101 A", 2026-11-30; docs/specs/desenhos/redesenho-f2.html): o número de cada filtro conta com os outros filtros escolhidos; na coluna Plano só "pago" tem cor. As tabelas novas só com o "pode" do Evandro.

**Origem:**
- Respostas do Evandro ao redesenho, em 29/11 (`Second Brain/dosetrace/admin-panel/02-decisoes.md`): 89 "Sim" (cópia diária do plano de cada conta no servidor).
- Ordem das fases na nota 027: F1 (já no ar) e F2 Contas (filtros em barra, coluna Plano, cortesia a vencer, funil clicável).
- Base de regras: nota 022 item 6. Pagante é assinatura de loja ativa e paga de conta real. Cortesia é o Premium dado pelo painel, numa linha própria, que nunca soma em pagantes. Conta de teste fica fora de tudo.

## 1. O que muda
1. **Cópia diária (89).** Uma vez por dia, o servidor guarda o plano de cada conta real e os totais do dia.
   - **Plano:** pago (assinatura da loja ativa e paga), teste grátis da loja, cortesia (Premium dado pelo painel), vitalício ou grátis. Junto vão a loja e a data de término.
   - **Totais do dia:** MRR, assinaturas ativas, testes grátis, cortesias e contas reais.
   - **Quando roda:** às 06:00 UTC, pela Vercel. Se nesse dia ainda não rodou, roda também na primeira abertura do painel.
   - Cada dia é gravado uma vez só. Rodar de novo não muda nada e não chama a RevenueCat outra vez.
   - Contas de teste ficam fora.
2. **MRR com a linha.** O cartão do MRR mostra a linha dos últimos 90 dias, a partir da cópia diária. Dias sem cópia ficam em branco, sem número inventado.
3. **Pagantes separados.** O número "Pagantes" passa a contar só pago. Ao lado aparecem testes grátis e cortesias, cada um com o seu número.
4. **Contas:**
   - coluna "Plano" na lista;
   - filtros em barra: plano, plataforma, onboarding e protocolo, com a contagem de cada um;
   - no celular, os filtros ficam numa folha que abre de baixo.
5. **Cortesia a vencer** em "Precisa de você": cortesia que termina em até 7 dias, com o botão para abrir a conta.
6. **Funil clicável:** tocar numa etapa do funil ("Onde se perde gente?") abre Contas já filtrada nas pessoas paradas naquela etapa. A contagem é a mesma do funil.

## 2. Dados (migração nova, só com o "pode")
- **`admin_plan_days`:** dia, conta, plano, loja e término.
  - Plano é um destes: pago, trial, cortesia, vitalicio, gratis.
  - Uma linha por dia e conta.
  - A linha é apagada junto com a conta (`on delete cascade` em `auth.users`).
  - Guarda 400 dias.
- **`admin_metric_days`:** dia, MRR em centavos, moeda, assinaturas ativas, testes grátis, cortesias e contas reais. Uma linha por dia.
- **Acesso:** RLS ligado, sem policies, só service_role, como as outras tabelas `admin_*`. Nada de e-mail ou dado de saúde.
- **Endpoint `api/adm-snapshot.js`:**
  - a Vercel chama uma vez por dia e o painel chama na abertura;
  - se a cópia do dia já existe, responde 204 sem fazer nada;
  - senão lê a RevenueCat por conta real, como `adm-premium.js` já faz para uma conta, e grava;
  - limite: uma execução por dia;
  - não devolve dados, então chamar sem login não revela nada.

## 3. Lista de aceite
| # | Critério | Prova |
|---|---|---|
| F2-1 | Desenho aprovado: cartão do MRR com a linha, Pagantes separados, Contas com a coluna Plano e os filtros (computador e folha no celular), cortesia a vencer, funil clicável; dois temas | "aprovo" do Evandro |
| F2-2 | A cópia do dia grava uma linha por conta real e uma linha de totais; teste fora; rodar duas vezes no mesmo dia não grava de novo nem chama a RevenueCat | teste |
| F2-3 | Plano certo para pago, trial, cortesia, vitalício e grátis, com a loja e o término | teste com contas de exemplo |
| F2-4 | Tabelas sem e-mail e sem dado de saúde; RLS ligado, 0 policies, só service_role; anon e authenticated 42501; linha apagada com a conta | SQL depois de aplicar |
| F2-5 | Linha do MRR em 90 dias; dia sem cópia fica em branco | teste + foto |
| F2-6 | Pagantes conta só pago; trial e cortesia separados; os três somam com o total da RevenueCat (diferença explicada se houver) | teste |
| F2-7 | Contas: coluna Plano, filtros com contagem, folha no celular; os filtros se combinam | teste + fotos 1280 e 390 |
| F2-8 | Cortesia que vence em até 7 dias aparece em "Precisa de você" e abre a conta | teste |
| F2-9 | Tocar numa etapa do funil abre Contas filtrada, com a mesma contagem do funil | teste |
| F2-10 | Suíte completa verde; 6 idiomas; dois temas | teste |
