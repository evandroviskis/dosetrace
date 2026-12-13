# Auditoria ergonômica: uso com uma mão (12/12/2026)

Pedido do Evandro (12/12/2026): botões mais usados embaixo, ao alcance do polegar; os raros mais acima. Auditoria só de leitura do código (worktree diario-insulina), feita pelo agente ux-designer; posições pela ordem de desenho, sem renderizar. Linhas citadas são do ramo feat/diario-insulina em 12/12.

## Dado de uso (servidor, 12/12/2026)
Contas por forma de entrada: Google 138, e-mail 32, Apple 24. Entradas nos últimos 30 dias: e-mail 7, Google 5, Apple 4.

## Já está certo (manter)
- Rodapé do onboarding (OnboardingFlowScreen.js 710-755) e da introdução em vídeo (OnboardingIntro.js 811-839).
- Rodapé do assistente de protocolo (ProtocolsScreen.js 4430-4449): Voltar e Próximo/Salvar na base.
- Folhas inferiores com Cancelar/Salvar na base (BodyMapModal 478-484, DoseEditSheet 124-127, DoseFixSheet 103-106); decisão de 01/10/2026 (docs/decisions.md:47).
- Marcar tomada na base do cartão da dose (TodayScreen.js 2574-2586).
- Saídas e descarte no topo (Sair do onboarding 432, Cancelar do assistente 3704, X das folhas 313).
- Confirmações de Sair, Excluir conta (dupla), Encerrar, Excluir protocolo/relatório.
- Barra de abas na base; grupos recolhíveis de Ajustes; lupa no canto superior direito.

## Pontos ruins encontrados
1. Ação principal só no fim de rolagem longa: oferta de entrada (EntryOfferScreen.js 381/390) e paywall (PaywallScreen.js 380).
2. Apple e Google no topo do formulário de entrada (AuthScreen.js 425-426); botão Entrar/Criar conta (490) some com o teclado aberto.
3. Salvar no canto superior direito: editar protocolo (ProtocolsScreen.js 3709, aprovado em 29/09/2026) e editar perfil (SettingsScreen.js 1912-1916).
4. Em Hoje, o cartão da dose vem depois de alertas, pendentes, anéis e comida (TodayScreen.js 3099, ordem decidida em 29/09/2026); em tela pequena ou no Fold fechado, Marcar tomada pode ficar abaixo da dobra.
5. Telas sem gesto de voltar (EntryOffer, ProtocolBuilder, FoodChat): única saída no topo.
6. Folhas de mês e país do onboarding com Concluir no topo (763, 799); escolher um item já fecha, o que atenua.
7. Ajustes: Sair (1656) e Excluir conta (1663) colados, na base.

## As 10 mudanças de maior ganho
1. Entrada/Criar conta: Apple, Google e o botão principal num bloco fixo na base; formulário acima. Botões das lojas só mudam de posição. Testar com teclado aberto nos dois temas.
2. Oferta de entrada e paywall: rodapé fixo com comprar e "Continuar grátis"; linha curta de preço/renovação junto (Apple 3.1.2); termos no fim.
3. Editar protocolo: Salvar também no rodapé (reabre a aprovação de 29/09/2026; sugestão: manter o do topo como segunda via).
4. Hoje: dose vencida mais perto do polegar. Opção A: subir o cartão vencido acima dos anéis e da comida (reabre a ordem de 29/09/2026). Opção B: um botão fixo acima da barra de abas, "Marcar [nome] tomada", só quando há dose vencida, sem reordenar a tela.
5. Editar perfil: Salvar como botão na base da folha.
6. Telas sem gesto de voltar: Cancelar/Fechar também na base (construtor, chat de comida).
7. Novo protocolo: botão no fim da lista ou fixo acima da barra (mexe na medição do título, AS-1b/AS-22).
8. Confirmação de e-mail: ações fixas na base.
9. Meu corpo, "+ Enviar exame" (BodyScreen.js 1778): para a base da lista (atenção ao modo livro no Fold aberto).
10. Ajustes: mais espaço entre Sair e Excluir conta (reduz toque por engano).

Próximo passo: desenhos lado a lado (hoje × proposta, claro e escuro) para o Evandro escolher antes de construir.
