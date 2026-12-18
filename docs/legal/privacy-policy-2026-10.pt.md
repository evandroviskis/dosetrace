<!-- Para o fundador aprovar. Mesmo texto que o app mostra em Ajustes › Política de privacidade (pt). A parte "Para o advogado" não é publicada: sai antes de ir para o site. -->

## Para o advogado (não publicar)

Pontos que o texto abaixo deixa como estão, porque só um advogado pode decidir a redação:

1. **Retenção na Anthropic.** O texto agora diz (fundador 2026-10-16) que a Anthropic "apaga em até 30 dias, guardando por mais tempo apenas quando necessário para fazer cumprir a política de uso dela ou a lei". Confirmar esse prazo nos termos comerciais / DPA da Anthropic e se o DPA cobre texto livre (refeições descritas, respostas ao assistente de protocolos).
2. **RevenueCat ao excluir a conta.** Excluir a conta apaga os dados sincronizados e o login dos nossos servidores, mas o cliente no RevenueCat (ID da conta + histórico de compras) não é apagado. Decidir se precisa ser apagado ou se basta dizer isso na política (DL-83).
3. **Análises de uso ligadas por padrão.** Os eventos de uso vêm ativados (opt-out) com um ID aleatório da instalação. Confirmar se isso é aceitável pela diretiva ePrivacy, art. 5(3), na UE, ou se precisa de consentimento antes (DL-83).
4. **Dados de saúde (GDPR art. 9 / LGPD dados sensíveis).** O perfil completo, inclusive "o que você acompanha" (peptídeos, hormônios / TRT, GLP-1, suplementos), é obrigatório para usar o app (decisão do build 49). Confirmar a base legal e se a obrigatoriedade é aceitável (decisions.md:388).
5. **Prova do consentimento de IA.** O aceite do envio para a IA fica guardado só no aparelho, não na conta nem no servidor; uma próxima conta no mesmo celular herda o aceite (DL-83, A-95).
6. **Transferência internacional.** A seção 10 diz apenas que os dados vão para os EUA "com as proteções descritas nesta política"; confirmar se é preciso citar o mecanismo (cláusulas-padrão / Data Privacy Framework) de cada provedor.

---

# DoseTrace — Política de Privacidade

Última atualização: 17 de dezembro de 2026

A Outcom (“nós”) opera o aplicativo DoseTrace para iPhone e Android. Esta política explica quais informações o app trata, para onde elas vão e o que você pode fazer a respeito. O DoseTrace é um diário pessoal que faz contas com os números que você informa. Ele não dá orientação médica.

## 1. As informações que você nos dá

**Conta.** Seu endereço de e-mail ou os dados da conta que a Apple ou o Google compartilham quando você escolhe “Continuar com a Apple” ou “Continuar com o Google” (seu e-mail, ou um endereço de retransmissão privado da Apple, e o nome que você permitir). Esse login é feito pela Apple e pelo Google. Se você entra com a Apple, guardamos no nosso servidor um token da Apple para poder encerrar o seu login com a Apple quando você excluir a sua conta. Se você usa e-mail, sua senha fica com o nosso provedor de autenticação e nunca é guardada em formato legível.

**Perfil (necessário para usar o app).** Nome, mês e ano de nascimento, país, sexo atribuído no nascimento, seus objetivos, nível de atividade, o que você acompanha (peptídeos, hormônios / TRT, GLP-1 / emagrecimento, suplementos orais) e se você é acompanhado por um profissional de saúde. O app pede todos esses dados antes que você possa usá-lo e os usa para personalizar as telas e fazer os cálculos. Nas telas de cálculo, você também pode informar sua altura, seu peso, seu percentual de gordura corporal e suas medidas.

**Dados de saúde e do diário.** Os protocolos que você cria (compostos, doses, frequências, horários dos lembretes), as doses que você registra (tomadas ou puladas, a quantidade de cada dose, o horário programado e o horário em que você a tomou, locais de aplicação, se tomou uma dose em jejum ou com refeição, a observação que você escreve sobre uma dose e se você alterou uma quantidade manualmente; quando você corrige doses passadas, os valores corrigidos substituem os anteriores), as mudanças de dose de cada protocolo com as datas, frascos, resultados de exames, registros de vacinação, as refeições do registro de comida com os valores nutricionais estimados, as pesagens, os resultados de “Seus números reais” e as anotações que você escreve. Se você usa o diário de medições (insulina, glicemia, pressão arterial e outras medidas), ele também guarda as unidades de insulina que você registra, suas leituras de glicemia, sua pressão arterial (máxima, mínima e, se você informar, o pulso), as outras medidas que você digita (um nome, um valor e uma unidade), o remédio ao qual você liga uma medição, e a refeição e a anotação que você anexa a um registro. Se você marca um protocolo como insulina, também guardamos essa marcação e o tipo dela (basal, rápida, pré-mistura ou outro). O diário fica guardado na sua conta, é sincronizado como o restante dos seus dados e removido com Excluir conta.

**Widget da tela inicial e da tela de bloqueio.** Se você adicionar o widget do DoseTrace, o app guarda no seu celular um pequeno resumo para o widget mostrar (no iPhone, em um App Group compartilhado com o widget; no Android, no armazenamento do próprio app). O app monta esse resumo sozinho e ele leva apenas o que o widget mostra: a próxima dose, o horário e as unidades, o frasco e a quantidade estimada (o nome do composto apenas se você desligar o modo discreto). Ele não leva seu e-mail, seus exames, seu peso, suas leituras de glicemia nem suas anotações. O modo discreto vem ligado e esconde o nome do composto. O resumo é apagado quando você sai da conta. O widget não envia nada para fora do seu celular.

## 2. Onde suas informações ficam

Seus dados ficam salvos em um banco de dados no seu celular. Quando você tem uma conta, eles também são sincronizados com o nosso banco de dados na nuvem, hospedado pela **Supabase** (Estados Unidos), para ter backup e voltar quando você entra em um celular novo. A sua conta fica ativa em um celular por vez: ao entrar em outro, ela passa para ele. Os dados são criptografados em trânsito (TLS) e também criptografados em repouso pelo nosso provedor de hospedagem. Os tokens de acesso ficam no armazenamento seguro do seu celular.

Para manter a sua conta em um celular por vez, o app guarda um identificador do celular em que você entra: no Android, o identificador que o Android atribui ao DoseTrace naquele celular; no iPhone, um identificador aleatório guardado no armazenamento seguro do aparelho. Junto com ele, guardamos o tipo de celular (iPhone, iPad ou a marca do seu Android), a plataforma, a versão do app e quando o celular foi visto pela última vez. O app envia esse identificador e a versão do app em cada solicitação ao nosso servidor. Usamos esses dados apenas para manter a sua conta em um só celular, para informar em qual celular a sua conta está quando você entra em outro e para tentar deixar de enviar notificações a um celular que foi substituído. É uma tentativa, e nem sempre funciona, por exemplo se o app estava fechado ou o celular estava no modo de economia de energia.

Sair da conta remove os seus registros do DoseTrace do app naquele celular; eles continuam na sua conta e voltam quando você entra de novo. Os arquivos que você exportou continuam onde foram salvos.

## 3. Para que usamos

Apenas para fazer o DoseTrace funcionar para você: mostrar o seu diário, calcular os seus números, agendar os seus lembretes, sincronizar a sua conta com a nossa nuvem e manter a sua conta funcionando. Não vendemos suas informações, não mostramos anúncios e não compartilhamos seus dados de saúde com seguradoras, empregadores, anunciantes ou corretores de dados. O seu diário de medições serve apenas para mostrá-lo a você no app, nas exportações que você pedir e para sincronizá-lo com a sua conta. Ele não é usado para anúncios e nenhum recurso de IA o lê.

## 4. Lembretes e notificações

Os lembretes de dose, de frasco, do registro de comida e de check-in são agendados no seu celular. No iPhone, se você não abre o app há algum tempo, alguns deles são enviados pelo nosso servidor (veja abaixo). Para que os lembretes continuem chegando no Android mesmo quando você não abre o app (o Android pode pausar apps que não são abertos), nosso servidor envia ao seu celular Android uma mensagem silenciosa por dia. Ela não tem texto nem dados de saúde; só pede ao app que atualize os lembretes que já estão no seu celular.

Para entregar as notificações, guardamos um token de notificação do aparelho junto com a sua conta, com a plataforma, o fuso horário do celular (para que as notificações do nosso servidor cheguem em um horário adequado para você), a versão do app, o idioma do app e o identificador do celular descrito na seção 2. O app remove esse token quando você sai da conta (se o celular estiver sem internet nesse momento, na próxima vez que o app for aberto com internet; até lá, nosso servidor ainda pode enviar lembretes a esse celular) ou quando as notificações do DoseTrace estão desativadas no celular, e ele também é removido quando a sua conta passa para outro celular. As notificações passam pelo **Expo** (nosso serviço de notificações push), pelo **Google Firebase Cloud Messaging** no Android e pelo **Apple Push Notification service** no iPhone. No iPhone, o app também informa ao nosso servidor até quando os seus lembretes estão agendados e se as notificações estão permitidas. Se você ficar algum tempo sem abrir o app, o nosso servidor prepara os lembretes previstos e envia o texto deles pelo **Expo** e pelo **Apple Push Notification service**. É o mesmo texto que o celular mostraria, como a quantidade da dose; o nome do composto só é incluído quando “Mostrar nomes nas notificações” está ligado. Você pode desativar os lembretes ou usar o Modo silencioso em Ajustes quando quiser. As atualizações do app que corrigem problemas são entregues pelo **Expo**; para isso, o app informa a plataforma, a versão do app e um identificador aleatório da instalação, nunca a sua conta nem dados de saúde. O app verifica se há atualização sempre que é aberto; nessa verificação, também informa ao Expo qual atualização está usando e se uma atualização recente não conseguiu iniciar, para que o Expo conte quantas instalações usam cada atualização e em quantas ela não conseguiu iniciar.

**Novas versões.** Se você aceitar “Novidades do DoseTrace” (quando o app perguntar ou em Ajustes), enviamos uma notificação a cada nova versão, com o que mudou. A sua resposta fica guardada com a sua conta, e o nosso servidor registra de qual versão a notificação foi enviada à sua conta, para que ela nunca seja enviada duas vezes; esses registros são apagados quando você exclui a conta.

**Mensagens da equipe DoseTrace.** Podemos enviar à sua conta uma mensagem curta sobre a conta ou o suporte (por exemplo, que o seu acesso Premium foi liberado ou que um problema relatado por você foi corrigido). Ela chega como notificação, a menos que as notificações estejam desativadas ou o Modo silencioso esteja ligado, e também aparece dentro do app, em Ajustes › Suporte › Mensagens da equipe. Nunca usamos essas mensagens para orientação de saúde, dose ou tratamento. As mensagens ficam guardadas com a sua conta e são apagadas quando você exclui a conta; registramos também quando cada uma foi enviada, para quantos aparelhos e quando foi lida. Para escrever o título da notificação no seu idioma, o app guarda o idioma escolhido junto com a sua conta. As mensagens que escrevemos para você podem ser traduzidas pelo nosso provedor de IA.

## 5. Recursos de IA (opcionais, só com a sua permissão)

Você pode usar a IA para não precisar digitar: escanear um exame de laboratório, uma carteira de vacinação ou o rótulo de um frasco, descrever suas refeições no registro de comida com IA ou responder às perguntas do assistente de protocolos. Só nesses casos, e só depois que você concordar no app (perguntamos de novo quando um novo tipo de dado for enviado), a foto, o PDF ou o texto que você escolheu é enviado à **Anthropic PBC** (Estados Unidos) para extrair ou estimar os valores. A Anthropic atua como nossa operadora de dados apenas nessa tarefa: trata o que você enviou somente para aquele pedido, não usa esse conteúdo para treinar os modelos dela e o apaga em até 30 dias, guardando por mais tempo apenas quando necessário para fazer cumprir a política de uso dela ou a lei. A IA nunca interpreta os seus resultados e nunca dá orientação médica, de doses ou de alimentação. Você sempre pode digitar as informações por conta própria. Guardamos quantos pedidos à IA você fez (para os limites: leituras por mês, registro de comida com IA por dia e assistente de protocolos por semana), não o conteúdo deles. O seu diário de medições (unidades de insulina, glicemia, pressão arterial, outras medidas, refeições e anotações) não é enviado a nenhum recurso de IA. As contagens do assistente de protocolos com mais de 30 dias são apagadas na próxima vez que você o usar; as demais ficam com a sua conta até você excluí-la.

## 6. Compras

As assinaturas são pagas pela **Apple App Store** ou pelo **Google Play**; nunca vemos o seu cartão. O **RevenueCat** informa ao app se a sua assinatura está ativa; para isso, recebe o ID da sua conta DoseTrace e o seu histórico de compras da loja. Nosso servidor também consulta o **RevenueCat** para saber se você tem o Premium e aplicar os limites mensais de IA do seu plano.

## 7. Dados de uso do app (você pode desativar)

Para melhorar o app, registramos eventos de uso (por exemplo, que uma tela foi aberta ou que uma dose foi registrada) no nosso próprio banco de dados na **Supabase**, com um ID aleatório da instalação. Esses eventos não ficam ligados à sua conta: nunca levam o ID da sua conta nem detalhes de saúde, como nomes de compostos, doses ou o que você pesquisou. Isso vem ativado até você desativar: você pode desligar “Análises de uso” quando quiser em Ajustes › Dados e privacidade.

**Este site.** O site dosetrace.io conta as visitas às páginas e os toques nos botões da App Store e do Google Play, por dia e conforme a origem da visita (por exemplo, um link do TikTok ou o link de um criador). Ele não usa cookies, não guarda o seu endereço IP, os dados do seu navegador nem o endereço completo da página de onde você veio, e não associa uma visita a você nem a uma conta do app.

## 8. Por quanto tempo guardamos

Enquanto a sua conta existir. Isso inclui o registro de cada celular em que você entrou, mesmo depois que outro celular o substituiu. Um protocolo que você exclui vai para “Excluídos recentemente” e fica lá, para você poder restaurá-lo, até você escolher “Excluir para sempre”. Excluir para sempre apaga o conteúdo dele (nome, doses, frequência, anotações) e também os registros de dose e os frascos, e a marcação de insulina e o tipo, se ele os tinha; fica só uma marca mínima (um ID, o tipo, a cor e as datas) para que um celular em que você entrar depois saiba que ele foi excluído. Uma medição do diário que você exclui fica marcada como removida, e o que ela guardava (glicemia, pressão arterial, pulso, outra medida, refeição, anotação e o remédio ao qual estava ligada) é apagado do nosso banco de dados; ficam apenas o código dela, o horário e a marca de remoção, pelo mesmo motivo. Excluir a sua conta em Ajustes apaga de forma definitiva dos nossos servidores os seus dados sincronizados (o diário incluído) e o seu login; os dados no seu celular são apagados quando você desinstala o app ou sai da conta.

## 9. Suas escolhas e seus direitos

Você pode ver, alterar e excluir seus dados no app, e excluir a sua conta inteira em Ajustes. “Baixar meus dados”, em Ajustes, exporta os seus registros; para qualquer dado que não esteja ali, ou para pedir a exclusão, escreva para hello@dosetrace.io. Dependendo de onde você mora (por exemplo, na União Europeia, no Reino Unido, no Brasil ou na Califórnia), você tem o direito de acessar, corrigir, excluir e levar seus dados para outro serviço, e de se opor ao uso deles; atendemos a esses pedidos de todas as pessoas.

## 10. Transferência internacional

Nossos provedores tratam os dados nos Estados Unidos. Quando você usa o DoseTrace de outro país, seus dados são transferidos para lá com as proteções descritas nesta política.

## 11. Menores de idade

O DoseTrace é só para adultos: é preciso ter 18 anos ou mais para usá-lo. Se soubermos que foram coletados dados de um menor de idade, nós os apagamos.

## 12. Segurança

Usamos medidas técnicas e organizacionais de proteção (criptografia, regras de acesso por linha para que cada conta só consiga ler os próprios dados, armazenamento seguro dos tokens). Nenhum sistema é totalmente seguro; se você notar algum problema, avise-nos em hello@dosetrace.io.

## 13. Alterações

Quando esta política mudar, atualizamos este texto e a data acima.

## 14. Contato

Outcom — hello@dosetrace.io
