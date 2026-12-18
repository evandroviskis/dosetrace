# Widget DoseTrace: plano tecnico (passo 1, sem codigo de app) - revisado apos a revisao senior (2026-12-15)

Spec assinada: docs/specs/widget.md (WG-1..42). Desenho aprovado: docs/design/widget-dosetrace.html (secao 6 "Tamanhos que faltavam" acrescentada em 2026-12-15: Doses de hoje pequeno, Frasco medio, Quantidade estimada pequeno; capturas widget-dosetrace-1/2/3.png). Versoes reais do app: Expo ~58.1.0, React Native 0.88.1 (nova arquitetura), expo-notifications ~58.1.10, deploymentTarget iOS 16.4 (app.json), ios/ e android/ gerados (git-ignored, CNG), plugins locais em plugins/, modulo local Android modules/dt-exact-alarm.

Rastreio: cada mudanca exigida pela revisao tem um codigo R1..R13 (secao 0). O codigo aparece entre colchetes onde a mudanca e aplicada, para conferir que nenhuma ficou de fora.

## 0. Mudancas da revisao senior (indice)

| R | Mudanca | Onde esta no plano |
|---|---|---|
| R1 | Desfazer = o desfazer real do Hoje (`lib/undoTake.js`) | 3.4, 6 (Pacote A) |
| R2 | Guarda de dose cedo + so hoje + horario escolhido como o cartao do Hoje | 2.3, 3.2 |
| R3 | UM widget: um Widget no iOS (familias), um provider no Android; chave `widgetKind` | 1, 2.1, 5 |
| R4 | Autorizacao de escrita x duplicados: segredo por conta, chave de duplicidade, dono e id do protocolo nas acoes | 3.3 |
| R5 | Um predicado `widgetMayShow()` | 3.1 |
| R6 | Pontos de apagar, contador de geracao, fila Android | 4 |
| R7 | Entrega Android: fila nativa, trabalho expedited unico, "ocupado" com validade, PendingIntents | 3.5 |
| R8 | Horario compartilhado ou ambiguo abre o Hoje | 2.3 |
| R9 | Extracao do `concludeSlot` com `markTaken` fino, `tapMs`, `r.source` | 3.2 |
| R10 | iOS/EAS: team id, spike do App Group e perfil, impressao digital, versao desconhecida, modulo opcional, iOS 16.4, `widgetURL` no pequeno | 1 (iOS), 7 |
| R11 | Sem `premium.until`; horizonte de 48 h do Nivel limita o vencimento | 2.2, 8 |
| R12 | Fuso horario no snapshot, neutro se o fuso mudou, Android redesenha em TIMEZONE_CHANGED/TIME_SET | 2.4 |
| R13 | Tema do widget segue a escolha Claro/Escuro/Sistema do app | 2.5 |

## 1. Escolhas (com o motivo em uma linha)

| Parte | Escolha | Por que |
|---|---|---|
| iOS: alvo WidgetKit | `@bacons/apple-targets` 5.0.0 com a extensao escrita a mao em SwiftUI em `targets/widget/`; `ios.appleTeamId` no app.json [R10] | Cria o alvo no Xcode, o App Group e as credenciais no prebuild, repetivel (WG-38); o `appleTeamId` e exigido para o alvo ser assinado. |
| iOS: UM Widget (uma `kind`) [R3] | Um `StaticConfiguration` com familias `systemSmall`, `systemMedium`, `accessoryInline`, `accessoryRectangular`; a view troca por `family` e por `snapshot.kind` | O widget da tela inicial e um so; o conteudo segue a escolha em Ajustes (`widgetKind`), entao cada conteudo precisa dos dois tamanhos (desenho, secao 6). |
| iOS: NAO usar `expo-widgets` | rejeitado | Runtime JS isolada, sem Swift proprio, sem deep link documentado no Button: nao chama o nosso caminho do Concluir nem reproduz o desenho. |
| iOS: sem AppIntent | decidido | A spec manda abrir o app (como a notificacao no iPhone). `Link(destination:)` em `systemMedium`; em `systemSmall` so `widgetURL` (Link nao funciona la) [R10]; funciona no iOS 16.4. `containerBackground` com `#available(iOS 17)` e fallback `.background` para 16.4 [R10]. |
| Android: UM `AppWidgetProvider` [R3] | Um provider com `widgetCategory="home_screen\|keyguard"`; o layout da tela de bloqueio (keyguard) e so o horario | Um widget na galeria; RemoteViews nativos em `modules/dt-widget` (autolink, como o dt-exact-alarm). |
| Android: NAO usar `react-native-android-widget` | rejeitado | Desenha como imagem: quebra fonte grande, DE/FR e redimensionar (WG-29, WG-36). |
| Modulo nativo | `modules/dt-widget` (Android + iOS), carregado por `requireOptionalNativeModule` [R10] | Falta do modulo (Expo Go, teste, build antigo) nunca derruba o app: a face JS vira no-op. |
| Dados compartilhados | UM snapshot JSON "pronto para exibir" escrito pelo app: iOS arquivo no App Group `group.io.outcom.dosetrace` (protecao ate o primeiro desbloqueio), Android SharedPreferences privadas (backup ja desligado) | O widget nunca le SQLite nem Supabase; nenhuma regra de dose no nativo. |
| Textos dentro do widget | Prontos no snapshot, na lingua do app, de `i18n/translations.js` (`widget_*`) | A lingua do app pode diferir da do telefone; strings nativas so para galeria e estado neutro, geradas do mesmo translations.js. |
| Tema [R13] | O widget segue a escolha Claro/Escuro/Sistema DENTRO do app (ver 2.5) | A pre-visualizacao em Ajustes precisa ser igual ao widget real, e o app ja sobrepoe o esquema do telefone. |

Fonte e icones: fonte do sistema (SF / Roboto) com algarismos tabulares; a Geist do desenho nao entra (desvio pequeno, a aceitar na revisao no aparelho). Icones: SVG de assets/feature-icons viram vetor no asset catalog (iOS) e VectorDrawable (Android) por script; faltam "list" e "curve" (criar no mesmo traco monolinha, WG-31). Cores geradas de lib/theme.js (duas paletas); nada fixo no Swift/Kotlin.

## 2. Contrato: o snapshot (lib/widgetData.js e o unico construtor)

### 2.1 Forma [R3, R11, R12, R13]

`buildWidgetSnapshot({ now, tz, protocols, doseLogs, vials, diary, premium, showName, widgetKind, theme, language, hour12, owner })` -> objeto serializavel (sem email, id de conta, token, peso, exame, valor de glicemia ou nota: WG-23; nome do composto so com `showName`).

`{ v, rev, gen, builtAt, horizonMs, tz:<id do fuso, ex. "America/Sao_Paulo">, theme:'light'|'dark'|'system', discreet, premium:<bool>, kind:'next'|'today'|'vial'|'level'|'shortcuts', entries:[{ from, view:{...so o conteudo escolhido...}, lock:{ time }, actions:{...} }] }`

- O snapshot leva SO o conteudo escolhido (`kind` = `widgetKind`) mais a parte da tela de bloqueio (`lock`, so horario). Trocar `widgetKind` em Ajustes reescreve o snapshot; o nativo troca a view por `family` x `kind`.
- `widgetKind` (padrao `'next'`) e `widgetShowName` ficam lado a lado no perfil sincronizado `account_profile`; nenhuma das duas esta em `EXCLUDED_KEYS` de lib/profileStore.js (conferir no codigo, com teste).
- Sem `premium.until` [R11]: o snapshot leva so o booleano `premium`. Uma assinatura que vence com o app fechado mostra o Nivel ate o fim do horizonte; as entradas do Nivel valem no maximo 48 h (de hora em hora), depois disso o widget vira estado neutro, nunca valor velho. O app reescreve na hora quando o Premium muda (`subscribePremium`).
- `v` desconhecido pelo nativo (snapshot de versao mais nova ou mais velha) -> estado neutro [R10].
- Sem snapshot, sem entry valida, horizonte vencido, fuso diferente (2.4) ou `widgetMayShow()` falso -> estado neutro.
- Reusa sem copiar regra: `lib/schedule.js`, `lib/supplyLow.js`, `lib/serumModel.js` (mesmo caminho da tela Quantidade estimada no corpo, WG-18), `lib/insulinFlag.js`, `lib/siteQuestion.js`, `lib/timeFormat.js`, `lib/earlyDose.js`, `lib/cardPlan`/`splitTodayDoses` (2.3).

### 2.2 Entries

Cada entry vale de `from` ate a proxima; o construtor gera as viradas (cada horario de dose, meia-noite, fim do estado "concluida/Desfazer", e a virada de `slot - 2 h`, ver 2.3), para 7 dias (Nivel: 48 h). Fim do horizonte: neutro.

### 2.3 Acoes pre-montadas: guarda de dose cedo, so hoje, horario ambiguo [R2, R8]

- O horario do botao e escolhido como o cartao do Hoje (`cardPlan` / `splitTodayDoses`, A-78), NAO por `schedule.js nextDoseAt` [R2].
- O construtor oferece `mode:'direct'` (Concluir sem abrir o app) SOMENTE quando: o horario e HOJE, nao e cedo (`lib/earlyDose.js isEarlyTake`, regra das 2 h), nao e injetavel (S-25) nem insulina (DI-23a) [R2]. `slot - 2 h` e uma virada de entry: antes dela o botao e `mode:'open'` (abre o Hoje, que pergunta como o Hoje ja pergunta), depois vira `direct`.
- Horario compartilhado entre protocolos ou ambiguo (dois protocolos no mesmo horario) -> o botao abre o Hoje (`mode:'open'`), nunca grava [R8].
- Todo o resto e `mode:'open'` com a URL (pergunta do local S-25; folha de dose DI-23a; corpo do widget -> Hoje).
- O gatilho da acao recebe `tapMs` (hora do toque) e o handler REVALIDA com `tapMs`: recusa se agora esta cedo para o horario e recusa `dayKey` depois de hoje [R2].
- Acoes carregam `owner` (id do dono dos dados) e o id do protocolo do cliente/remoto, nunca o id local do SQLite [R4].

### 2.4 Fuso horario [R12]

O snapshot guarda o id do fuso em que foi montado. O widget mostra o estado neutro quando o fuso do telefone difere do gravado (os horarios viraram errados). Android: o receiver ouve `TIMEZONE_CHANGED` e `TIME_SET` e redesenha/avisa o app para reconstruir; iOS: o app reconstroi ao voltar ao primeiro plano e o fuso do snapshot cobre o intervalo.

### 2.5 Tema [R13]

Decidido pela presidencia (logica: a pre-visualizacao em Ajustes deve ser igual ao widget real, e o app ja sobrepoe o esquema do telefone). O widget segue a escolha Claro/Escuro/Sistema DENTRO do app. O snapshot leva `theme:'light'|'dark'|'system'`. iOS: `.environment(\.colorScheme, ...)` quando `light`/`dark`; `system` usa o do telefone. Android: cores em tempo de execucao a partir das paletas geradas (`RemoteViews` com cor por codigo) para `light`/`dark`; `system` mantem `values-night`. Mudar o tema no app reescreve o snapshot.

Tamanho: poucos KB por dia de entries; a curva do Nivel vai uma vez (`curve` ~60 pontos) e cada entry so referencia `nowX` e o valor.

## 3. Caminhos de acao

### 3.1 O predicado unico `widgetMayShow()` [R5]

`widgetMayShow()` e verdadeiro somente se: (a) existe usuario armazenado; E (b) o dono dos dados locais e igual ao usuario armazenado (caso da folha DV-242); E (c) nao ha `DEVICE_VERDICT` (celular substituido, WG-27); E (d) nao ha `WIPE_PENDING`. Usado por: `widgetBridge.refresh()` (falso -> escreve neutro), `handleWidgetAction` (falso -> recusa) e o caminho de link do iOS. No iOS, o link de partida a frio espera a guarda de conta e a etapa de dispositivo, como a navegacao pendente (`flushPendingNav`), antes de agir.

### 3.2 `concludeSlot` [R9]

1. `lib/notificationActions.js` ganha `concludeSlot(r, { source, tapMs })` extraida do corpo atual de `markTaken(r)`; `markTaken(r)` fica um invólucro fino: `concludeSlot(r, { source: r.source || 'notification', tapMs })`.
2. Usa `tapMs` no lugar de `new Date()` em toda a funcao (hora da dose, `isEarlyTake`, `notificationTakeTarget`).
3. `newQuestion` usa `r.source` (a pergunta S-25 sabe de onde veio).
4. Evento de analitica: `source = r.source || 'notification'` (`widget` nunca para insulina). `notifyNothingLogged` so quando `source !== 'widget'`. Retorno: `'asked' | 'insulin' | 'logged' | 'nothing' | 'same'`.
5. Os novos imports entram nos fakes do harness `notificationActionRetry` (senao o teste existente quebra).
6. Testes ANTES: comportamento atual da notificacao travado (S-25, DI-23a, replay, horario) antes de extrair; a mesma bateria com `source:'widget'` mais cedo/amanha/ja completo/`tapMs`.

### 3.3 Autorizacao de escrita e duplicados [R4]

- UM segredo aleatorio por conta, gravado uma vez, trocado SOMENTE por `clearWidgetData` (substitui o `rev` que mudava a cada escrita: o `rev` continua so para detectar snapshot velho). Ele vai no snapshot e e conferido pelo handler; um link de pagina web ou de outro app nao grava dose.
- Chave de duplicidade no `source_key` da linha: `widget|<id do protocolo cliente/remoto>|dayKey|ti|undoGen`. `undoGen` sobe a cada Desfazer, liberando um novo Concluir.
- O handler recusa quando a contagem de Tomadas do dia JA excede `ti` (outra via, ex. notificacao ou o app, ja concluiu esse horario).
- Acoes carregam o id do dono e o id cliente/remoto do protocolo; nunca o id local do SQLite.
- Segredo, registros de desfazer e `undoGen` entram em `ACCOUNT_KEYS` (lib/accountKeys.js).

### 3.4 Desfazer = o desfazer real do Hoje [R1]

- Mover a parte de dados de `TodayScreen.js applyUndo` (~1522-1570) e `lib/markTaken.js planUndoTake` para `lib/undoTake.js`, usado pelo Hoje E pelo widget (uma so implementacao). Ele restaura: linha virada de Skipped/Missed/NoDose, devolve `doses_taken` do frasco e REABRE um frasco que acabou, devolve `units_taken` oral e replaneja os lembretes.
- Registro de desfazer = o retorno completo de `recordDoseTaken`, guardado no AsyncStorage por chave de origem; a chave entra em `ACCOUNT_KEYS`. Marca "ja desfeito" gravada em disco (um segundo toque em Desfazer nao desfaz de novo).
- Substitui a parte de WG-10 que dizia so "remove a linha" (ver WG-42).

### 3.5 Entrega no Android [R7]

1. O receiver grava a acao (`tapMs`, `owner`, chave) numa FILA NATIVA primeiro; so depois agenda o trabalho.
2. Trabalho expedited unico por acao: `enqueueUniqueWork(nome da acao, KEEP)`, com fallback nao expedited quando a cota acaba.
3. O JS drena a fila em segundo plano (tarefa headless `DoseTraceWidgetAction`, registrada em `index.js`) E quando o app fica ativo, gravando com `tapMs`; ao terminar chama o nativo `done`.
4. Flag "ocupado" com validade pelo horario gravado, conferida em `onUpdate` mais um redesenho unico atrasado; ao expirar mostra "Ainda nao concluida. Abra o app." (texto i18n x6).
5. PendingIntents explicitos com `FLAG_IMMUTABLE` para um receiver `exported=false`, com URI de dados unica por (id do widget, acao). Botoes "abrir" sao `PendingIntent.getActivity` com `setPackage`. Links `dosetrace://` recusam `conclude` e `undo` no Android (so o PendingIntent do proprio widget conclui).
6. Teste "app morto": `adb shell am kill` e deslizar para fechar; `force-stop` separado (o sistema nao entrega broadcasts a um app parado: comportamento documentado, nao falha do widget).

### 3.6 iOS

`Link(destination:)` (medio) / `widgetURL` (pequeno) abre `dosetrace://widget/...`; `App.js handleUrl` entrega a `lib/widgetLinks.js` (so interpreta a URL), que chama `handleWidgetAction` depois de `widgetMayShow()` e da guarda de conta/dispositivo (3.1). Resultado `'asked'` -> `goPending(tab('Today'))` (pergunta S-25), `'insulin'` -> `tab('Today', { insulinSheet })`, `'logged'` -> Hoje com toast "Dose concluida". Atalhos: `dosetrace://widget/food` -> `FoodChat`; `dosetrace://widget/glucose` -> `tab('Today', { glucoseSheet })` (parametro novo lido em TodayScreen perto de `insulinSheet`; so existe com insulina ativa); corpo: `today` ou `vial`.

## 4. Quando o snapshot e reescrito, apagado e recarregado [R6]

- `lib/widgetSync.js`: assina `addSyncListener`, `subscribePremium`, volta ao primeiro plano, mudanca de lingua, horario, tema, fuso, `widgetKind` e `widgetShowName`; junta com `coalesceReload`/`debouncedSave` e chama `widgetBridge.refresh()`. Tambem chamado no fim de `refreshNow` (lib/backgroundTasks.js) e de `syncAllNotifications`.
- Virada de entries: iOS = a propria `Timeline`; Android = `AlarmManager.set` inexato para a proxima `from`, mais `updatePeriodMillis` (30 min) como rede.
- Contador de geracao (`gen`): `clearWidgetData` o incrementa; `widgetBridge.refresh()` o reconfere IMEDIATAMENTE antes da escrita nativa e descarta a escrita se mudou (fecha a corrida: refresh iniciado antes do apagar terminando depois dele).
- APAGAR (WG-26/27/28), `clearWidgetData()` (modulo `dt-widget`: apaga snapshot e preferencias, esvazia a FILA de acoes do Android, recarrega os widgets, troca o segredo, sobe a geracao) nestes pontos, todos fora do callback sincrono de `onAuthStateChange`:
  1. `lib/signedOut.js runWipeSteps`: novo passo `d.clearWidgetData`; cobre sair, apagar conta e o veredito "celular substituido".
  2. `lib/signedOut.js afterAccountGone`, ramo "cancelled" (~92-97): TAMBEM chama `clearWidgetData` [R6]. Regra: qualquer SIGNED_OUT -> reconstrucao adiada -> neutro; entrar de novo com o MESMO dono -> reconstroi (renovacao de token nunca emite SIGNED_OUT).
  3. `lib/accountGuard.js discardPreviousAccount`: ao lado de `cancelAllNotifications` (~43-44), mais o objeto de deps em `App.js` (`wipeDeps`, ~780/830).
  4. `lib/deviceRuntime.js`, callback `cancelReminders` (~87): somar `clearWidgetData()` (celular substituido em segundo plano, WG-27).
- Em `ACCOUNT_KEYS`: segredo, registros de desfazer, `undoGen` [R4, R6].
- Reescrita com a sessao ausente: `refresh()` recusa e escreve o neutro (`widgetMayShow()`).
- `onAuthStateChange` continua sincrono.

## 5. Premium, ajustes, tela Ajustes > Widget, linguas

- Premium: `hasPremium()` (lib/entitlement.js) e `subscribePremium`; o construtor recebe so `premium` (sem `until`, R11). Gratis: tudo menos Quantidade estimada (WG-1).
- Chaves de perfil `widgetShowName` (padrao false) e `widgetKind` (padrao `'next'`) em `account_profile` (lib/profileWrite.js mescla sem apagar chaves) [R3]. A escolha do conteudo em "O que o widget mostra" agora e SINCRONIZADA e e a mesma que o widget real usa (antes era so da pre-visualizacao). Escolher Quantidade estimada sem Premium mostra o convite Premium dentro do widget (WG-19), nao bloqueia a escolha.
- Tela: `screens/WidgetSettingsScreen.js`, linha em `screens/SettingsScreen.js`, `components/WidgetPreview.js` alimentado pelo MESMO `buildWidgetSnapshot` (WG-4) e pelo mesmo tema [R13]. Android: `requestPinAppWidget` opcional.
- i18n: chaves `widget_*` x6 (pt formal, "40 unidades" por extenso, sem regionalismo); `scripts/widget-resources.cjs` gera os recursos nativos e as cores; teste falha se strings ou cores gerados estiverem fora de sincronia.

## 6. Ordem segura e testes antes do codigo

### 6.1 Testes ANTES do codigo (todos vermelhos primeiro)

1. Comportamento da notificacao travado antes da extracao (`markTaken`, S-25, DI-23a, replay, horario).
2. A mesma bateria com `source:'widget'` + cedo / amanha / ja completo / `tapMs`.
3. Executor de desfazer (`lib/undoTake.js`): linha virada, frasco devolvido e reaberto, oral, replanejar lembretes, "ja desfeito".
4. Duplicados: chave `widget|id|dayKey|ti|undoGen`, contagem de Tomadas > `ti`, replay, apos Desfazer.
5. `widgetMayShow()`: sem usuario, dono diferente (DV-242), `DEVICE_VERDICT`, `WIPE_PENDING`.
6. Apagar, incluindo a CORRIDA (refresh em curso x `clearWidgetData`, geracao reconferida antes da escrita nativa); `afterAccountGone` "cancelled"; troca de conta.
7. Construtor: discreto x nomeado, `widgetKind`, so hoje / nao cedo / horario ambiguo / compartilhado, fuso, `v` desconhecido, 48 h do Nivel, campos permitidos (WG-23).
8. Fila do Android: gravar, drenar com `tapMs`, `done`, expirar "ocupado", chave unica KEEP.
9. Strings e cores geradas em sincronia com translations.js e theme.js.

### 6.2 Passos

- **Passo 0 (A)**: congelar o esquema do snapshot (secao 2.1), a API JS do modulo nativo (`writeSnapshot`, `clear`, `setBusy`, `done`), o formato da fila, os nomes das tarefas e `modules/dt-widget/expo-module.config.json` com as DUAS plataformas em stub, e commitar as pastas de saida dos geradores. Publicar `docs/specs/widget-snapshot.md` e fixtures `__tests__/fixtures/widget/{discreto,nomeado,vazio}.json`.
- **Passo 1**: A (mudancas R1, R2, R4, R5, R6, R9, com os testes primeiro) EM PARALELO com B (spike iOS) em worktree descartavel.
- **Passo 2**: B (iOS) e C (Android) sobre as fixtures. SO o A toca `App.js`, `index.js`, `i18n/`, `screens/TodayScreen.js`. SO o B toca `app.json` e `package.json`.
- **Passo 3**: UM integrador funde A, B e C e roda um prebuild limpo nos dois sistemas.

## 7. Como testar sem build pago do EAS (e spike iOS) [R10]

- JS: `node --test` dos itens de 6.1.
- Spike iOS (B, 1 h, worktree descartavel): `npx expo prebuild --platform ios --no-install`, `pod install`, `xcodebuild` Release no simulador com assinatura ad-hoc (o App Group precisa dos entitlements), instalar no iPhone 8F0CF1C2 e no Duo 5CBE62A3, widget na tela inicial e de bloqueio, toques por `xcrun simctl openurl`. O spike TAMBEM verifica: (a) se o EAS cria o App Group e o perfil da extensao usando a chave do ASC (sem submeter nada); (b) se mudancas em `targets/**` alteram a impressao digital (fingerprint) do EAS Update, e, se nao alterarem, acrescentar `targets/` as fontes da impressao digital (senao um update chega a um binario sem a extensao); (c) publicar updates sempre de uma copia limpa.
- Android: prebuild, `assembleRelease` (R8 ligado, regras de keep para as classes do widget), `adb install` em dt1, fold7 (aberto) e fold7c (fechado); relogio do emulador para a virada; `adb shell am broadcast` no receiver; logcat; app morto por `am kill` e por deslizar; `force-stop` a parte (3.5.6). Tela de bloqueio so no Android 16 QPR2+ (imagem API 36 se houver).
- Dois temas (incluindo a escolha do app diferente da do telefone, R13), DE/FR e fonte grande em cada tamanho nos 4 aparelhos virtuais (WG-36). Capturas em docs/evidence/, apagadas depois da conferencia pre-build.

## 8. Mapa WG -> arquivo/passo

Pacotes: A = JS compartilhado + Ajustes; B = iOS; C = Android.

| WG | Entrega |
|---|---|
| 1 | A: so `level` exige Premium; B/C: sem compra nos widgets gratis. |
| 2 | A: `WidgetSettingsScreen`, `WidgetPreview`, linha em SettingsScreen, i18n; escolha do conteudo sincronizada (`widgetKind`, R3). |
| 3 | A: `widgetShowName` no perfil; `widgetSync` regrava; B/C recarregam. |
| 4 | A: preview usa `buildWidgetSnapshot` e o tema (R13). |
| 5, 6 | A: `lib/widgetData.js` discreto/nomeado, unidades, "Frasco 1". |
| 7, 8 | A: entries `next` small/medium com R2/R8; B: view `next` por familia; C: layouts 2x2/4x2. |
| 9 | A: `concludeSlot` + `widgetActions` (R9, R4); C: receiver + fila + worker (R7); B: `Link`/`widgetURL` + `widgetLinks` (3.6). |
| 10 | A: entry "concluida/Desfazer" + `lib/undoTake.js` (R1); B/C: layout `done`. Ver WG-42. |
| 11, 12 | A: `mode:'open'`; teste "nada escrito". |
| 13, 25 | A: mesmo `concludeSlot`; `widgetSync` em `dose_logs`. |
| 14 | A: `concludeSlot` devolve `'nothing'`; handler recusa dia futuro e contagem > `ti` (R2, R4). |
| 15, 16 | A: view `today` (corte "+N", "40 unidades"); B/C: `today` em medio e PEQUENO (secao 6 do desenho). |
| 17 | A: `supplyState`/`daysOfSupply`; B/C: `vial` pequeno e MEDIO (secao 6). |
| 18, 19, 20 | A: `estimatedLevelNow`, chip e textos fixos, convite Premium sem curva, entradas de 48 h (R11); B/C: `level` pequeno e medio (no pequeno, "no corpo, segundo o modelo" nao cabe: desvio a aceitar). |
| 21 | A: URLs `food`/`glucose`, `glucoseSheet`; B/C: `shortcuts`. |
| 22 | A: `lock` so horario; B: `accessoryInline/Rectangular`; C: `keyguard`. |
| 23 | A: construtor e teste de campos permitidos. |
| 24 | A: `widgetSync`, `refreshNow`, entries 7 dias; B: Timeline; C: alarme inexato + `updatePeriodMillis`, TIMEZONE_CHANGED/TIME_SET (R12). |
| 26, 27, 28 | A: `widgetMayShow()` e `clearWidgetData` nos pontos da secao 4 (R5, R6) + testes; B/C: neutro, `clear` nativo, fila esvaziada. |
| 29 | A: `theme` no snapshot (R13); B/C: `.environment(\.colorScheme)` / cores em tempo de execucao; 2 temas, papel de parede, bloqueio. |
| 30 | A: `widget_*` x6 + script; B/C: strings nativas geradas. |
| 31 | A/B/C: icones gerados; teste "sem emoji". |
| 32 | A: textos (so registro e lembrete); revisor regulatorio. |
| 33 | B/C: sem mudar bundle/App Group existente; teste de update sobre a versao antiga. |
| 34 | A: URLs `today`/`vial`; abertura fria e quente (R5 no iOS). |
| 35 | B: leitura protegida; C: `try/catch` antes do desbloqueio. |
| 36 | B/C: tamanhos, fonte grande, 4 aparelhos. |
| 37 | A: testes de 6.1. |
| 38 | B: `@bacons/apple-targets` + `appleTeamId` + entitlement (R10); C: modulo local; `prebuild --clean` nos dois. |
| 39 | A: passada do app-map e Concluir offline. |
| 40 | A: guarda de dose cedo e so hoje (R2), construtor e handler. |
| 41 | A: horario ambiguo/compartilhado abre o Hoje (R8). |
| 42 | A: `lib/undoTake.js` (R1), testes do executor. |

## 9. Pacotes (fronteiras de arquivo, sem colisao)

- **A. JS compartilhado + Ajustes**: `lib/widgetData.js`, `widgetBridge.js`, `widgetActions.js`, `widgetLinks.js`, `widgetSync.js`, `undoTake.js`, `lib/notificationActions.js`, `lib/markTaken.js` (so a extracao), `lib/signedOut.js`, `lib/accountGuard.js`, `lib/accountKeys.js`, `lib/deviceRuntime.js` (so `cancelReminders`), `lib/backgroundTasks.js` (so a chamada), `lib/profileWrite.js`/`profileStore.js` (chaves), `App.js`, `index.js`, `screens/WidgetSettingsScreen.js`, `SettingsScreen.js`, `TodayScreen.js` (`applyUndo` -> `undoTake` e `glucoseSheet`), `components/WidgetPreview.js`, `i18n/translations.js`, `modules/dt-widget/index.js` + `package.json` (face JS com `requireOptionalNativeModule`), `__tests__/widget*.test.js`, `scripts/widget-resources.cjs`, docs/specs/widget*.md.
- **B. iOS**: `targets/widget/**`, `modules/dt-widget/ios/**`, `app.json` (apple-targets, `appleTeamId`, App Group), `package.json`/lock; fontes da impressao digital se o spike pedir. Nao toca lib/ nem screens/.
- **C. Android**: `modules/dt-widget/android/**` (manifesto, receiver, fila, worker, `res/`, Kotlin). Nao toca dt-exact-alarm, lib/navBarIcons.js, app.json.
- B/C precisando de arquivo de A: pedem a A.

## 10. Riscos e recomendacao

1. iOS/EAS: provisioning do App Group e da extensao, impressao digital do EAS Update, imagem Xcode. Recomendacao: spike (secao 7); App Group criado uma vez no portal Apple (passo do fundador: senha/2FA); nativo, entra no ciclo de build fechado junto da insulina, nunca por EAS Update.
2. Android com app morto: sobe o ReactHost pelo worker (segundos; OEMs agressivos). Recomendacao: fila nativa + trabalho expedited + "ocupado" com validade + texto honesto (3.5); iPhone abre o app.
3. Privacidade: snapshot legivel fora do app; padrao discreto, lista fechada de campos, segredo por conta, `widgetMayShow()`, apagar nos pontos da secao 4; revisor de privacidade em saude e regulatorio antes do build (WG-32).
4. Dados velhos: entries de 7 dias; vencido ou fuso diferente -> neutro.
5. Tema e lingua: decididos (R13): tema do app; lingua do app.
6. Fidelidade visual: fonte do sistema e RemoteViews; revisao com capturas lado a lado antes do build. No Quantidade estimada pequeno a frase "no corpo, segundo o modelo" nao cabe (desvio a aceitar).
7. Premium vencido com app fechado: limitado pelo horizonte de 48 h das entradas do Nivel (R11).

## 11. Decisoes por logica (para registrar)

Nao-uso de `expo-widgets` e `react-native-android-widget`; Concluir no iPhone por URL; chaves `widgetShowName`/`widgetKind` no perfil sincronizado; um widget so por plataforma; tema do app (R13, pela presidencia); sem `premium.until` (R11); widget no mesmo build da insulina, sem EAS Update. Acoes do fundador no ciclo de build: criar o App Group no portal Apple e decidir quando fechar a rodada.
