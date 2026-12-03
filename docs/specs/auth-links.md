# Páginas de senha e de confirmação de e-mail no site (/auth/reset, /auth/confirm) — spec e lista de aceite

Escrita em 2026-12-03 pela sessão do painel, que cuida do site. RASCUNHO: o desenho (docs/specs/desenhos/auth-links.html) espera o "aprovo" do Evandro na aba (linha 107). Publicar só com o "pode" dele, dado diretamente a esta sessão.

**Origem:** decisão do Evandro na sessão app, em 03/12 (aba app 214–216: "1 sim, 2 sim, 3 sim"), repassada pela sessão app com a causa provada.
- Uma usuária real não conseguiu trocar a senha. Ela criou a conta no iPad e abriu o e-mail no iPhone.
- O link de hoje usa PKCE: só vale no aparelho que pediu e por 5 minutos (limite fixo do Supabase).
- dosetrace.io/auth responde 404.

**Ordem combinada:**
1. Desenho aprovado.
2. Publicar e testar numa conta de teste.
3. Só depois, a sessão app troca os modelos de e-mail do Supabase para:
   - `https://dosetrace.io/auth/reset?token_hash={{ .TokenHash }}&type=recovery`
   - `https://dosetrace.io/auth/confirm?token_hash={{ .TokenHash }}&type=email`

**Linguagem (Evandro, 03/12, na sessão app):** "Padronizar com o que é visto por aí. O link expirou ao invés de o link não vale mais." As frases seguem o padrão dos apps (Link expirado, Criar nova senha, Redefinir senha, Senha alterada, Confirme seu e-mail, E-mail confirmado) e, na construção, a tabela comum da sessão app (`docs/design/textos-links-padrao.md`, branch feat/referral-link), para o site e o app usarem as mesmas palavras.

## 1. O que muda
1. **/auth/reset?token_hash=…&type=recovery**, em 3 passos:
   - **Passo 1:** a página abre com "Redefinir senha" e um botão **Continuar**. Nada é gasto só por abrir, porque leitores de e-mail e antivírus abrem links sozinhos.
   - **Passo 2:** ao tocar em Continuar, a página confirma o link no Supabase (`POST /auth/v1/verify` com `{ type: 'recovery', token_hash }`, a mesma coisa que `verifyOtp`). Então mostra o formulário: senha nova, repetir senha, botão para mostrar a senha e as regras. Mínimo de 6 caracteres, o mesmo do app (lib/authFlow.js MIN_PASSWORD = 6) e do Supabase; a frase de senha curta é a do app (auth_password_too_short, nos 6 idiomas).
   - **Passo 3:** ao salvar (`PUT /auth/v1/user` com a sessão recebida), aparece "Senha alterada" / "Sua senha foi alterada com sucesso. Abra o DoseTrace e entre com a nova senha." Junto vêm o botão "Abrir o DoseTrace" (no celular) e os botões das lojas. A sessão do navegador é encerrada em seguida (`POST /auth/v1/logout`) e nada fica guardado no navegador.
   - Funciona em qualquer aparelho e em qualquer navegador. Não há o limite de 5 minutos do PKCE; vale o prazo do link do Supabase.
2. **/auth/confirm?token_hash=…&type=email** (aceita também `signup`): botão **Confirmar e-mail** → "E-mail confirmado" / "Seu e-mail foi confirmado com sucesso. Abra o DoseTrace e entre na sua conta." Depois vêm os mesmos botões, e a sessão também é encerrada.
3. **Erros, com texto claro e o caminho seguinte:**
   - link vencido ou já usado: "Link expirado" / "Este link expirou ou já foi usado. Para receber um novo, abra o app e toque em Entrar → Esqueceu a senha?";
   - sem internet: tentar de novo;
   - senha recusada pelo servidor (curta ou fraca): mostrar o motivo;
   - as duas senhas diferentes.
4. **Compatível com os e-mails de hoje:** enquanto os modelos não mudam, um link antigo (`?code=…` ou `#…`) em /auth/reset continua abrindo o app como hoje.
5. **/auth** deixa de dar 404 e leva à página inicial (redirecionamento 308 para /).
6. **Segurança:**
   - O token sai da barra de endereço logo ao abrir (`history.replaceState`).
   - `Referrer-Policy: no-referrer`, `noindex`, nenhum script de fora, só a chave pública (anon) do Supabase.
   - O token e a sessão ficam só na memória da página: nada de localStorage nem de cookie.
7. **Seis idiomas**, pelo idioma do navegador, e tema claro e escuro, nas cores do site.
8. **Depois, item 216:** /.well-known/apple-app-site-association e /.well-known/assetlinks.json, quando a sessão app mandar os valores. Não entra nesta entrega.

## 2. Lista de aceite
| # | Critério | Prova |
|---|---|---|
| AL-1 | Desenho aprovado: reset (3 passos e erro), confirmação (2 passos e erro), celular, claro e escuro | "aprovo" do Evandro |
| AL-2 | Abrir a página não chama o Supabase; só o toque no botão chama `/auth/v1/verify` com type e token_hash | teste |
| AL-3 | Reset: verify → formulário → `PUT /auth/v1/user` com o token recebido → sucesso → logout; o token some da barra de endereço; nada no localStorage nem em cookie | teste |
| AL-4 | Senhas diferentes não chamam o servidor; o erro do servidor aparece em texto claro; link vencido ou usado mostra o caminho seguinte | teste |
| AL-5 | Confirmação: verify type email ou signup → "e-mail confirmado" → logout | teste |
| AL-6 | Link antigo (`?code=` ou fragmento) em /auth/reset continua abrindo o app | teste |
| AL-7 | /auth → 308 para /; cabeçalhos noindex, no-referrer e CSP sem scripts de fora | teste + curl ao vivo |
| AL-8 | 6 idiomas com as mesmas chaves; claro e escuro; 390 px sem rolagem para o lado | teste + fotos |
| AL-9 | Prova ao vivo numa conta de teste (nunca hello@dosetrace.io): pedir a troca num aparelho, abrir o link em outro, trocar a senha, entrar no app com a senha nova | prova ao vivo |
