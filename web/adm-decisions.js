/* Admin panel — "Decisões" tab as a board (founder 2026-12-02, aba nº 105: "105 A, pode construir e publicar";
   spec docs/specs/decisoes-quadro.md, approved design docs/specs/desenhos/decisoes-quadro.html). Five columns —
   Aguarda o senhor · Decidido · Em execução · Feito · Guardado para depois — one colour and named tag per Claude
   session (App, Ads, Painel), the "Ver" switch (Tudo · App · Ads · Painel, with what he owes each one, remembered on
   this device), drag and drop on the computer (Mover menu for the keyboard), tabs and a Mover button on the phone,
   and the open card: context, options, Aprovar · Recusar · Precisa ajustar · Guardar para depois, and the card
   conversation. Every write goes through the panel session with the 15-minute step-up (or the registered device).
   Loaded by web/adm.html after its main script; uses only window.DTADM (session, step-up, toast, language, external
   links). Colours: the panel tokens only, plus the three session colours below (both themes). No emoji. */
(function () {
  'use strict';
  var T = {
    en: {
      refresh: 'Refresh', ping_all: 'Notify the sessions', ping_one: 'Notify {s}', refreshed_at: 'Refreshed at {d}', last_ping: 'Last notice: {d}', no_ping: 'none yet',
      news_h: 'What changed since {d}', news_close: 'Close', n_executed: 'Carried out: {t}', n_rework: 'Being changed: {t}', n_new: 'New: {t}', n_version: 'New version waiting for you: {t}',
      sent_h: 'Notice sent at {d} to {s}', sent_all: 'the three sessions', sent_hint1: '1 of your answers waits to be carried out. The sessions start as soon as they read the notice.', sent_hint: '{n} of your answers wait to be carried out. The sessions start as soon as they read the notice.',
      e_transition: 'This card changed meanwhile. Open it again.', e_ping: 'Could not send the notice ({m}).',
      title_h: 'Decisions', o_all: 'All', o_app: 'App', o_adm: 'Panel', o_ads: 'Ads', o_website: 'Website', ver: 'View', wait_pill: 'Waiting for you · {n}', search_ph: 'Search by title',
      loading: 'Loading the decisions…', e_conf: 'The Decisions tab is not active on the server yet (the migration has not been applied).', e_load: 'Could not load the decisions ({n}).', retry: 'Try again',
      col_aguarda: 'Waiting for you', col_decidido: 'Decided', col_execucao: 'In progress', col_feito: 'Done', col_depois: 'Kept for later', tab_aguarda: 'Waiting', tab_depois: 'Later',
      feito_14: '14 days', more: 'See more ({n})', less: 'See less', empty_col: 'No card here.', empty_ses: 'No card from the {s} session here.', empty_search: 'No title matches the search.',
      stale: 'idle for {n} days', started: 'started {d}', done_on: 'done {d}', today: 'today {t}', num: 'No. {n}', msgs_aria: '{n} messages', unread_aria: '{n} messages, a new one from the session', k_tarefa: 'Your task',
      move: 'Move', move_h: 'Move “{t}” to', move_choose: 'opens the choice', move_up: 'Up in the column', move_down: 'Down in the column', cancel: 'Cancel',
      e_sessions: 'In progress and Done belong to the sessions.', e_move: 'This card cannot go to that column.', choose_hint: 'Choose your answer to move the card to Decided.', done_ok: 'Done. The card is under Done.',
      h_question: 'What to decide', h_context: 'Context', h_said: 'What you said', h_rec: 'Claude’s recommendation', h_pics: 'Pictures', h_links: 'Links', h_options: 'Options', h_note: 'Note (optional)', h_answer: 'Your answer',
      note_ph: 'Write here what needs to change, or any note.', unsaved: 'The note stays on this device until you answer.',
      approve: 'Approve', approve_opt: 'Approve {o}', refuse: 'Refuse', adjust: 'Needs changes', later: 'Keep for later', back_pending: 'Back to Waiting', mark_done: 'Mark as done', need_choice: 'Choose an option to approve.', saving: 'Saving…',
      st_pendente: 'Waiting for you', st_aprovado: 'Approved', st_recusado: 'Refused', st_ajustar: 'Needs changes', st_alterando: 'Being changed', st_depois: 'For later',
      saved_at: 'Saved on {d}', saved_later: 'Saved. It is under Kept for later.', saved_back: 'Back under Waiting for you.', decided_on: 'Decided on {d}', executed_at: 'Carried out on {d}', created: 'Created on {d}', from: 'Source: {s}',
      chosen: 'Option chosen: {c}', no_choice: 'No option chosen', locked: 'This decision has been carried out and can no longer be changed.', reworking_since: 'Being changed by Claude since {d}',
      reworking_hint: 'You cannot decide while it is being changed. The new version will appear under Waiting for you.', later_since: 'Kept for later on {d}', started_since: 'The session started on {d}.',
      e_reworking: 'This card is being changed by Claude. The new version will appear under Waiting for you.', e_executed: 'This decision has already been carried out and can no longer be changed.',
      e_rate: 'Too many saves in a short time. Try again in {m} min.', e_choice: 'This option no longer exists on this card. Open it again.', e_generic: 'Could not save ({m}). Your text is still here.', e_code: 'Code not confirmed.', e_unknown: 'This card no longer exists. Refresh the board.',
      tap_pic: 'Tap a picture to see it full size.', open_html: 'Open the design', open_browser: 'Open in the browser', close: 'Close', real_size: 'Actual size', fit: 'Fit to screen', pic_missing: 'Picture unavailable (the link expires after 10 minutes; open the card again).',
      h_thread: 'Card conversation', thread_empty: 'No message yet.', you: 'You', msg_ph: 'Write to the {s} session…', mic_hint: 'The keyboard microphone works in this field.', send: 'Send', sending: 'Sending…', msg_sent: 'Message sent to the {s} session.', e_msg: 'Could not send ({m}). Your text is still here.',
    },
    es: {
      refresh: 'Actualizar', ping_all: 'Avisar a las sesiones', ping_one: 'Avisar a {s}', refreshed_at: 'Actualizado a las {d}', last_ping: 'Último aviso: {d}', no_ping: 'ninguno aún',
      news_h: 'Novedades desde las {d}', news_close: 'Cerrar', n_executed: 'Ejecutada: {t}', n_rework: 'En cambio: {t}', n_new: 'Nueva: {t}', n_version: 'Nueva versión esperándote: {t}',
      sent_h: 'Aviso enviado a las {d} a {s}', sent_all: 'las tres sesiones', sent_hint1: '1 respuesta tuya espera ejecución. Las sesiones empiezan en cuanto leen el aviso.', sent_hint: '{n} respuestas tuyas esperan ejecución. Las sesiones empiezan en cuanto leen el aviso.',
      e_transition: 'Esta tarjeta cambió mientras tanto. Ábrela de nuevo.', e_ping: 'No se pudo enviar el aviso ({m}).',
      title_h: 'Decisiones', o_all: 'Todo', o_app: 'App', o_adm: 'Panel', o_ads: 'Ads', o_website: 'Sitio web', ver: 'Ver', wait_pill: 'Te esperan · {n}', search_ph: 'Buscar por título',
      loading: 'Cargando las decisiones…', e_conf: 'La pestaña Decisiones aún no está activa en el servidor (falta aplicar la migración).', e_load: 'No se pudieron cargar las decisiones ({n}).', retry: 'Intentar de nuevo',
      col_aguarda: 'Te esperan', col_decidido: 'Decidido', col_execucao: 'En ejecución', col_feito: 'Hecho', col_depois: 'Guardado para después', tab_aguarda: 'Esperan', tab_depois: 'Después',
      feito_14: '14 días', more: 'Ver más ({n})', less: 'Ver menos', empty_col: 'Ninguna tarjeta aquí.', empty_ses: 'Ninguna tarjeta de la sesión {s} aquí.', empty_search: 'Ningún título coincide con la búsqueda.',
      stale: 'parada hace {n} días', started: 'empezada {d}', done_on: 'hecha {d}', today: 'hoy {t}', num: 'n.º {n}', msgs_aria: '{n} mensajes', unread_aria: '{n} mensajes, uno nuevo de la sesión', k_tarefa: 'Tarea tuya',
      move: 'Mover', move_h: 'Mover «{t}» a', move_choose: 'abre la elección', move_up: 'Subir en la columna', move_down: 'Bajar en la columna', cancel: 'Cancelar',
      e_sessions: 'En ejecución y Hecho son de las sesiones.', e_move: 'Esta tarjeta no puede ir a esa columna.', choose_hint: 'Elige la respuesta para mover la tarjeta a Decidido.', done_ok: 'Hecho. La tarjeta está en Hecho.',
      h_question: 'Qué decidir', h_context: 'Contexto', h_said: 'Lo que dijiste', h_rec: 'Recomendación de Claude', h_pics: 'Imágenes', h_links: 'Enlaces', h_options: 'Opciones', h_note: 'Nota (opcional)', h_answer: 'Tu respuesta',
      note_ph: 'Escribe aquí lo que hay que cambiar, o cualquier nota.', unsaved: 'La nota queda en este dispositivo hasta que respondas.',
      approve: 'Aprobar', approve_opt: 'Aprobar {o}', refuse: 'Rechazar', adjust: 'Hay que ajustar', later: 'Guardar para después', back_pending: 'Volver a Te esperan', mark_done: 'Marcar como hecha', need_choice: 'Elige una opción para aprobar.', saving: 'Guardando…',
      st_pendente: 'Te espera', st_aprovado: 'Aprobado', st_recusado: 'Rechazado', st_ajustar: 'Hay que ajustar', st_alterando: 'En cambio', st_depois: 'Para después',
      saved_at: 'Guardado el {d}', saved_later: 'Guardado. Está en Guardado para después.', saved_back: 'Volvió a Te esperan.', decided_on: 'Decidido el {d}', executed_at: 'Ejecutado el {d}', created: 'Creada el {d}', from: 'Origen: {s}',
      chosen: 'Opción elegida: {c}', no_choice: 'Ninguna opción elegida', locked: 'Esta decisión ya se ejecutó y no se puede cambiar.', reworking_since: 'En cambio por Claude desde el {d}',
      reworking_hint: 'Mientras se cambia, no puedes decidir. La nueva versión aparecerá en Te esperan.', later_since: 'Guardada para después el {d}', started_since: 'La sesión empezó el {d}.',
      e_reworking: 'Claude está cambiando esta tarjeta. La nueva versión aparecerá en Te esperan.', e_executed: 'Esta decisión ya se ejecutó y no se puede cambiar.',
      e_rate: 'Demasiados guardados en poco tiempo. Inténtalo de nuevo en {m} min.', e_choice: 'Esta opción ya no existe en esta tarjeta. Ábrela de nuevo.', e_generic: 'No se pudo guardar ({m}). Tu texto sigue aquí.', e_code: 'Código no confirmado.', e_unknown: 'Esta tarjeta ya no existe. Actualiza el tablero.',
      tap_pic: 'Toca una imagen para verla en grande.', open_html: 'Abrir el diseño', open_browser: 'Abrir en el navegador', close: 'Cerrar', real_size: 'Tamaño real', fit: 'Ajustar a la pantalla', pic_missing: 'Imagen no disponible (el enlace caduca a los 10 minutos; abre la tarjeta de nuevo).',
      h_thread: 'Conversación de la tarjeta', thread_empty: 'Ningún mensaje aún.', you: 'Tú', msg_ph: 'Escribir a la sesión {s}…', mic_hint: 'El micrófono del teclado funciona en este campo.', send: 'Enviar', sending: 'Enviando…', msg_sent: 'Mensaje enviado a la sesión {s}.', e_msg: 'No se pudo enviar ({m}). Tu texto sigue aquí.',
    },
    pt: {
      refresh: 'Atualizar', ping_all: 'Avisar as sessões', ping_one: 'Avisar {s}', refreshed_at: 'Atualizado às {d}', last_ping: 'Último aviso: {d}', no_ping: 'nenhum ainda',
      news_h: 'Novidades desde {d}', news_close: 'Fechar', n_executed: 'Executou: {t}', n_rework: 'Em alteração: {t}', n_new: 'Nova: {t}', n_version: 'Nova versão aguardando o senhor: {t}',
      sent_h: 'Aviso enviado às {d} para {s}', sent_all: 'as três sessões', sent_hint1: '1 resposta do senhor aguarda execução. As sessões começam assim que lerem o aviso.', sent_hint: '{n} respostas do senhor aguardam execução. As sessões começam assim que lerem o aviso.',
      e_transition: 'Este cartão mudou enquanto isso. Abra de novo.', e_ping: 'Não foi possível enviar o aviso ({m}).',
      title_h: 'Decisões', o_all: 'Tudo', o_app: 'App', o_adm: 'Painel', o_ads: 'Ads', o_website: 'Site', ver: 'Ver', wait_pill: 'Aguarda o senhor · {n}', search_ph: 'Buscar pelo título',
      loading: 'Carregando as decisões…', e_conf: 'A aba Decisões ainda não está ativa no servidor (falta aplicar a migração).', e_load: 'Não foi possível carregar as decisões ({n}).', retry: 'Tentar de novo',
      col_aguarda: 'Aguarda o senhor', col_decidido: 'Decidido', col_execucao: 'Em execução', col_feito: 'Feito', col_depois: 'Guardado para depois', tab_aguarda: 'Aguarda', tab_depois: 'Depois',
      feito_14: '14 dias', more: 'Ver mais ({n})', less: 'Ver menos', empty_col: 'Nenhum cartão aqui.', empty_ses: 'Nenhum cartão da sessão {s} aqui.', empty_search: 'Nenhum título corresponde à busca.',
      stale: 'parado há {n} dias', started: 'começado {d}', done_on: 'feito {d}', today: 'hoje {t}', num: 'nº {n}', msgs_aria: '{n} mensagens', unread_aria: '{n} mensagens, com mensagem nova da sessão', k_tarefa: 'Tarefa sua',
      move: 'Mover', move_h: 'Mover “{t}” para', move_choose: 'abre a escolha', move_up: 'Subir na coluna', move_down: 'Descer na coluna', cancel: 'Cancelar',
      e_sessions: 'Em execução e Feito são das sessões.', e_move: 'Este cartão não pode ir para essa coluna.', choose_hint: 'Escolha a resposta para mover o cartão para Decidido.', done_ok: 'Feito. O cartão está em Feito.',
      h_question: 'O que decidir', h_context: 'Contexto', h_said: 'O que o senhor disse', h_rec: 'Recomendação do Claude', h_pics: 'Imagens', h_links: 'Links', h_options: 'Opções', h_note: 'Observação (opcional)', h_answer: 'Resposta do senhor',
      note_ph: 'Escreva aqui o que precisa mudar, ou qualquer observação.', unsaved: 'A observação fica guardada neste aparelho até o senhor responder.',
      approve: 'Aprovar', approve_opt: 'Aprovar {o}', refuse: 'Recusar', adjust: 'Precisa ajustar', later: 'Guardar para depois', back_pending: 'Voltar para Aguarda', mark_done: 'Marcar como feito', need_choice: 'Escolha uma opção para aprovar.', saving: 'Salvando…',
      st_pendente: 'Aguarda o senhor', st_aprovado: 'Aprovado', st_recusado: 'Recusado', st_ajustar: 'Precisa ajustar', st_alterando: 'Em alteração', st_depois: 'Para depois',
      saved_at: 'Salvo em {d}', saved_later: 'Salvo. Está em Guardado para depois.', saved_back: 'Voltou para Aguarda o senhor.', decided_on: 'Decidido em {d}', executed_at: 'Executado em {d}', created: 'Criado em {d}', from: 'Origem: {s}',
      chosen: 'Opção escolhida: {c}', no_choice: 'Nenhuma opção escolhida', locked: 'Esta decisão já foi executada e não pode mais ser alterada.', reworking_since: 'Em alteração pelo Claude desde {d}',
      reworking_hint: 'Enquanto está em alteração, o senhor não decide. A nova versão aparecerá em Aguarda o senhor.', later_since: 'Guardado para depois em {d}', started_since: 'A sessão começou em {d}.',
      e_reworking: 'Este cartão está em alteração pelo Claude. A nova versão aparecerá em Aguarda o senhor.', e_executed: 'Esta decisão já foi executada e não pode mais ser alterada.',
      e_rate: 'Muitas gravações em pouco tempo. Tente de novo em {m} min.', e_choice: 'Esta opção não existe mais neste cartão. Abra de novo.', e_generic: 'Não foi possível salvar ({m}). O texto continua aqui.', e_code: 'Código não confirmado.', e_unknown: 'Este cartão não existe mais. Atualize o quadro.',
      tap_pic: 'Toque em uma imagem para ver em tamanho grande.', open_html: 'Abrir o desenho', open_browser: 'Abrir no navegador', close: 'Fechar', real_size: 'Tamanho real', fit: 'Ajustar à tela', pic_missing: 'Imagem indisponível (o link expira em 10 minutos; abra o cartão de novo).',
      h_thread: 'Conversa do cartão', thread_empty: 'Nenhuma mensagem ainda.', you: 'O senhor', msg_ph: 'Escrever para a sessão {s}…', mic_hint: 'O microfone do teclado funciona neste campo.', send: 'Enviar', sending: 'Enviando…', msg_sent: 'Mensagem enviada à sessão {s}.', e_msg: 'Não foi possível enviar ({m}). O texto continua aqui.',
    },
    fr: {
      refresh: 'Actualiser', ping_all: 'Prévenir les sessions', ping_one: 'Prévenir {s}', refreshed_at: 'Actualisé à {d}', last_ping: 'Dernier avis : {d}', no_ping: 'aucun pour l’instant',
      news_h: 'Nouveautés depuis {d}', news_close: 'Fermer', n_executed: 'Exécutée : {t}', n_rework: 'En modification : {t}', n_new: 'Nouvelle : {t}', n_version: 'Nouvelle version qui vous attend : {t}',
      sent_h: 'Avis envoyé à {d} à {s}', sent_all: 'les trois sessions', sent_hint1: '1 de vos réponses attend d’être exécutée. Les sessions commencent dès qu’elles lisent l’avis.', sent_hint: '{n} de vos réponses attendent d’être exécutées. Les sessions commencent dès qu’elles lisent l’avis.',
      e_transition: 'Cette carte a changé entre-temps. Ouvrez-la à nouveau.', e_ping: 'Impossible d’envoyer l’avis ({m}).',
      title_h: 'Décisions', o_all: 'Tout', o_app: 'App', o_adm: 'Panneau', o_ads: 'Ads', o_website: 'Site web', ver: 'Voir', wait_pill: 'Vous attendent · {n}', search_ph: 'Rechercher par titre',
      loading: 'Chargement des décisions…', e_conf: 'L’onglet Décisions n’est pas encore actif sur le serveur (la migration n’est pas appliquée).', e_load: 'Impossible de charger les décisions ({n}).', retry: 'Réessayer',
      col_aguarda: 'Vous attendent', col_decidido: 'Décidé', col_execucao: 'En cours', col_feito: 'Fait', col_depois: 'Gardé pour plus tard', tab_aguarda: 'Attente', tab_depois: 'Plus tard',
      feito_14: '14 jours', more: 'Voir plus ({n})', less: 'Voir moins', empty_col: 'Aucune carte ici.', empty_ses: 'Aucune carte de la session {s} ici.', empty_search: 'Aucun titre ne correspond à la recherche.',
      stale: 'arrêtée depuis {n} jours', started: 'commencée {d}', done_on: 'faite {d}', today: 'aujourd’hui {t}', num: 'n° {n}', msgs_aria: '{n} messages', unread_aria: '{n} messages, dont un nouveau de la session', k_tarefa: 'Votre tâche',
      move: 'Déplacer', move_h: 'Déplacer « {t} » vers', move_choose: 'ouvre le choix', move_up: 'Monter dans la colonne', move_down: 'Descendre dans la colonne', cancel: 'Annuler',
      e_sessions: 'En cours et Fait appartiennent aux sessions.', e_move: 'Cette carte ne peut pas aller dans cette colonne.', choose_hint: 'Choisissez la réponse pour passer la carte dans Décidé.', done_ok: 'Fait. La carte est dans Fait.',
      h_question: 'Que décider', h_context: 'Contexte', h_said: 'Ce que vous avez dit', h_rec: 'Recommandation de Claude', h_pics: 'Images', h_links: 'Liens', h_options: 'Options', h_note: 'Note (facultative)', h_answer: 'Votre réponse',
      note_ph: 'Écrivez ici ce qui doit changer, ou toute remarque.', unsaved: 'La note reste sur cet appareil jusqu’à votre réponse.',
      approve: 'Approuver', approve_opt: 'Approuver {o}', refuse: 'Refuser', adjust: 'À modifier', later: 'Garder pour plus tard', back_pending: 'Remettre en attente', mark_done: 'Marquer comme faite', need_choice: 'Choisissez une option pour approuver.', saving: 'Enregistrement…',
      st_pendente: 'Vous attend', st_aprovado: 'Approuvé', st_recusado: 'Refusé', st_ajustar: 'À modifier', st_alterando: 'En modification', st_depois: 'Pour plus tard',
      saved_at: 'Enregistré le {d}', saved_later: 'Enregistré. Elle est dans Gardé pour plus tard.', saved_back: 'De retour dans Vous attendent.', decided_on: 'Décidé le {d}', executed_at: 'Exécuté le {d}', created: 'Créée le {d}', from: 'Origine : {s}',
      chosen: 'Option choisie : {c}', no_choice: 'Aucune option choisie', locked: 'Cette décision a été exécutée et ne peut plus être modifiée.', reworking_since: 'En modification par Claude depuis le {d}',
      reworking_hint: 'Pendant la modification, vous ne pouvez pas décider. La nouvelle version apparaîtra dans Vous attendent.', later_since: 'Gardée pour plus tard le {d}', started_since: 'La session a commencé le {d}.',
      e_reworking: 'Claude modifie cette carte. La nouvelle version apparaîtra dans Vous attendent.', e_executed: 'Cette décision a déjà été exécutée et ne peut plus être modifiée.',
      e_rate: 'Trop d’enregistrements en peu de temps. Réessayez dans {m} min.', e_choice: 'Cette option n’existe plus sur cette carte. Ouvrez-la à nouveau.', e_generic: 'Impossible d’enregistrer ({m}). Votre texte est toujours là.', e_code: 'Code non confirmé.', e_unknown: 'Cette carte n’existe plus. Actualisez le tableau.',
      tap_pic: 'Touchez une image pour l’agrandir.', open_html: 'Ouvrir le dessin', open_browser: 'Ouvrir dans le navigateur', close: 'Fermer', real_size: 'Taille réelle', fit: 'Ajuster à l’écran', pic_missing: 'Image indisponible (le lien expire après 10 minutes ; rouvrez la carte).',
      h_thread: 'Conversation de la carte', thread_empty: 'Aucun message pour l’instant.', you: 'Vous', msg_ph: 'Écrire à la session {s}…', mic_hint: 'Le micro du clavier fonctionne dans ce champ.', send: 'Envoyer', sending: 'Envoi…', msg_sent: 'Message envoyé à la session {s}.', e_msg: 'Impossible d’envoyer ({m}). Votre texte est toujours là.',
    },
    de: {
      refresh: 'Aktualisieren', ping_all: 'Sitzungen benachrichtigen', ping_one: '{s} benachrichtigen', refreshed_at: 'Aktualisiert um {d}', last_ping: 'Letzte Nachricht: {d}', no_ping: 'noch keine',
      news_h: 'Neu seit {d}', news_close: 'Schließen', n_executed: 'Umgesetzt: {t}', n_rework: 'Wird geändert: {t}', n_new: 'Neu: {t}', n_version: 'Neue Version wartet auf Sie: {t}',
      sent_h: 'Nachricht um {d} an {s} gesendet', sent_all: 'die drei Sitzungen', sent_hint1: '1 Ihrer Antworten wartet auf Umsetzung. Die Sitzungen beginnen, sobald sie die Nachricht lesen.', sent_hint: '{n} Ihrer Antworten warten auf Umsetzung. Die Sitzungen beginnen, sobald sie die Nachricht lesen.',
      e_transition: 'Diese Karte hat sich inzwischen geändert. Öffnen Sie sie erneut.', e_ping: 'Die Nachricht konnte nicht gesendet werden ({m}).',
      title_h: 'Entscheidungen', o_all: 'Alle', o_app: 'App', o_adm: 'Panel', o_ads: 'Ads', o_website: 'Website', ver: 'Ansicht', wait_pill: 'Wartet auf Sie · {n}', search_ph: 'Nach Titel suchen',
      loading: 'Entscheidungen werden geladen…', e_conf: 'Der Tab Entscheidungen ist auf dem Server noch nicht aktiv (die Migration fehlt).', e_load: 'Entscheidungen konnten nicht geladen werden ({n}).', retry: 'Erneut versuchen',
      col_aguarda: 'Wartet auf Sie', col_decidido: 'Entschieden', col_execucao: 'In Arbeit', col_feito: 'Erledigt', col_depois: 'Für später', tab_aguarda: 'Wartet', tab_depois: 'Später',
      feito_14: '14 Tage', more: 'Mehr anzeigen ({n})', less: 'Weniger anzeigen', empty_col: 'Keine Karte hier.', empty_ses: 'Keine Karte der Sitzung {s} hier.', empty_search: 'Kein Titel passt zur Suche.',
      stale: 'seit {n} Tagen offen', started: 'begonnen {d}', done_on: 'erledigt {d}', today: 'heute {t}', num: 'Nr. {n}', msgs_aria: '{n} Nachrichten', unread_aria: '{n} Nachrichten, eine neue von der Sitzung', k_tarefa: 'Ihre Aufgabe',
      move: 'Verschieben', move_h: '„{t}“ verschieben nach', move_choose: 'öffnet die Auswahl', move_up: 'In der Spalte nach oben', move_down: 'In der Spalte nach unten', cancel: 'Abbrechen',
      e_sessions: 'In Arbeit und Erledigt gehören den Sitzungen.', e_move: 'Diese Karte kann nicht in diese Spalte.', choose_hint: 'Wählen Sie die Antwort, um die Karte nach Entschieden zu verschieben.', done_ok: 'Erledigt. Die Karte steht unter Erledigt.',
      h_question: 'Was zu entscheiden ist', h_context: 'Kontext', h_said: 'Was Sie gesagt haben', h_rec: 'Empfehlung von Claude', h_pics: 'Bilder', h_links: 'Links', h_options: 'Optionen', h_note: 'Notiz (optional)', h_answer: 'Ihre Antwort',
      note_ph: 'Schreiben Sie hier, was sich ändern soll, oder eine Notiz.', unsaved: 'Die Notiz bleibt auf diesem Gerät, bis Sie antworten.',
      approve: 'Freigeben', approve_opt: '{o} freigeben', refuse: 'Ablehnen', adjust: 'Änderung nötig', later: 'Für später aufheben', back_pending: 'Zurück zu Wartet', mark_done: 'Als erledigt markieren', need_choice: 'Wählen Sie eine Option zum Freigeben.', saving: 'Speichern…',
      st_pendente: 'Wartet auf Sie', st_aprovado: 'Freigegeben', st_recusado: 'Abgelehnt', st_ajustar: 'Änderung nötig', st_alterando: 'Wird geändert', st_depois: 'Für später',
      saved_at: 'Gespeichert am {d}', saved_later: 'Gespeichert. Sie steht unter Für später.', saved_back: 'Zurück unter Wartet auf Sie.', decided_on: 'Entschieden am {d}', executed_at: 'Umgesetzt am {d}', created: 'Erstellt am {d}', from: 'Quelle: {s}',
      chosen: 'Gewählte Option: {c}', no_choice: 'Keine Option gewählt', locked: 'Diese Entscheidung wurde umgesetzt und kann nicht mehr geändert werden.', reworking_since: 'Wird seit {d} von Claude geändert',
      reworking_hint: 'Während der Änderung können Sie nicht entscheiden. Die neue Version erscheint unter Wartet auf Sie.', later_since: 'Für später aufgehoben am {d}', started_since: 'Die Sitzung hat am {d} begonnen.',
      e_reworking: 'Claude ändert diese Karte gerade. Die neue Version erscheint unter Wartet auf Sie.', e_executed: 'Diese Entscheidung wurde bereits umgesetzt und kann nicht mehr geändert werden.',
      e_rate: 'Zu viele Speicherungen in kurzer Zeit. Versuchen Sie es in {m} Min. erneut.', e_choice: 'Diese Option gibt es auf dieser Karte nicht mehr. Öffnen Sie sie erneut.', e_generic: 'Speichern nicht möglich ({m}). Ihr Text ist noch da.', e_code: 'Code nicht bestätigt.', e_unknown: 'Diese Karte gibt es nicht mehr. Aktualisieren Sie das Board.',
      tap_pic: 'Tippen Sie auf ein Bild, um es groß zu sehen.', open_html: 'Entwurf öffnen', open_browser: 'Im Browser öffnen', close: 'Schließen', real_size: 'Originalgröße', fit: 'An Bildschirm anpassen', pic_missing: 'Bild nicht verfügbar (der Link läuft nach 10 Minuten ab; öffnen Sie die Karte erneut).',
      h_thread: 'Gespräch zur Karte', thread_empty: 'Noch keine Nachricht.', you: 'Sie', msg_ph: 'An die Sitzung {s} schreiben…', mic_hint: 'Das Mikrofon der Tastatur funktioniert in diesem Feld.', send: 'Senden', sending: 'Wird gesendet…', msg_sent: 'Nachricht an die Sitzung {s} gesendet.', e_msg: 'Senden nicht möglich ({m}). Ihr Text ist noch da.',
    },
    it: {
      refresh: 'Aggiorna', ping_all: 'Avvisa le sessioni', ping_one: 'Avvisa {s}', refreshed_at: 'Aggiornato alle {d}', last_ping: 'Ultimo avviso: {d}', no_ping: 'ancora nessuno',
      news_h: 'Novità dalle {d}', news_close: 'Chiudi', n_executed: 'Eseguita: {t}', n_rework: 'In modifica: {t}', n_new: 'Nuova: {t}', n_version: 'Nuova versione in attesa: {t}',
      sent_h: 'Avviso inviato alle {d} a {s}', sent_all: 'le tre sessioni', sent_hint1: '1 tua risposta attende l’esecuzione. Le sessioni iniziano appena leggono l’avviso.', sent_hint: '{n} tue risposte attendono l’esecuzione. Le sessioni iniziano appena leggono l’avviso.',
      e_transition: 'Questa scheda è cambiata nel frattempo. Riaprila.', e_ping: 'Impossibile inviare l’avviso ({m}).',
      title_h: 'Decisioni', o_all: 'Tutto', o_app: 'App', o_adm: 'Pannello', o_ads: 'Ads', o_website: 'Sito web', ver: 'Vedi', wait_pill: 'Attende te · {n}', search_ph: 'Cerca per titolo',
      loading: 'Caricamento delle decisioni…', e_conf: 'La scheda Decisioni non è ancora attiva sul server (manca la migrazione).', e_load: 'Impossibile caricare le decisioni ({n}).', retry: 'Riprova',
      col_aguarda: 'Attende te', col_decidido: 'Deciso', col_execucao: 'In corso', col_feito: 'Fatto', col_depois: 'Messo da parte', tab_aguarda: 'In attesa', tab_depois: 'Dopo',
      feito_14: '14 giorni', more: 'Mostra altri ({n})', less: 'Mostra meno', empty_col: 'Nessuna scheda qui.', empty_ses: 'Nessuna scheda della sessione {s} qui.', empty_search: 'Nessun titolo corrisponde alla ricerca.',
      stale: 'ferma da {n} giorni', started: 'iniziata {d}', done_on: 'fatta {d}', today: 'oggi {t}', num: 'n. {n}', msgs_aria: '{n} messaggi', unread_aria: '{n} messaggi, uno nuovo della sessione', k_tarefa: 'Compito tuo',
      move: 'Sposta', move_h: 'Sposta «{t}» in', move_choose: 'apre la scelta', move_up: 'Su nella colonna', move_down: 'Giù nella colonna', cancel: 'Annulla',
      e_sessions: 'In corso e Fatto sono delle sessioni.', e_move: 'Questa scheda non può andare in quella colonna.', choose_hint: 'Scegli la risposta per spostare la scheda in Deciso.', done_ok: 'Fatto. La scheda è in Fatto.',
      h_question: 'Cosa decidere', h_context: 'Contesto', h_said: 'Cosa hai detto', h_rec: 'Raccomandazione di Claude', h_pics: 'Immagini', h_links: 'Link', h_options: 'Opzioni', h_note: 'Nota (facoltativa)', h_answer: 'La tua risposta',
      note_ph: 'Scrivi qui cosa va cambiato, o qualsiasi nota.', unsaved: 'La nota resta su questo dispositivo finché non rispondi.',
      approve: 'Approva', approve_opt: 'Approva {o}', refuse: 'Rifiuta', adjust: 'Da modificare', later: 'Metti da parte', back_pending: 'Torna in attesa', mark_done: 'Segna come fatto', need_choice: 'Scegli un’opzione per approvare.', saving: 'Salvataggio…',
      st_pendente: 'Attende te', st_aprovado: 'Approvato', st_recusado: 'Rifiutato', st_ajustar: 'Da modificare', st_alterando: 'In modifica', st_depois: 'Per dopo',
      saved_at: 'Salvato il {d}', saved_later: 'Salvato. È in Messo da parte.', saved_back: 'Tornata in Attende te.', decided_on: 'Deciso il {d}', executed_at: 'Eseguito il {d}', created: 'Creata il {d}', from: 'Origine: {s}',
      chosen: 'Opzione scelta: {c}', no_choice: 'Nessuna opzione scelta', locked: 'Questa decisione è stata eseguita e non può più essere modificata.', reworking_since: 'In modifica da parte di Claude dal {d}',
      reworking_hint: 'Durante la modifica non puoi decidere. La nuova versione apparirà in Attende te.', later_since: 'Messa da parte il {d}', started_since: 'La sessione ha iniziato il {d}.',
      e_reworking: 'Claude sta modificando questa scheda. La nuova versione apparirà in Attende te.', e_executed: 'Questa decisione è già stata eseguita e non può più essere modificata.',
      e_rate: 'Troppi salvataggi in poco tempo. Riprova tra {m} min.', e_choice: 'Questa opzione non esiste più in questa scheda. Riaprila.', e_generic: 'Impossibile salvare ({m}). Il testo è ancora qui.', e_code: 'Codice non confermato.', e_unknown: 'Questa scheda non esiste più. Aggiorna la bacheca.',
      tap_pic: 'Tocca un’immagine per vederla in grande.', open_html: 'Apri il progetto', open_browser: 'Apri nel browser', close: 'Chiudi', real_size: 'Dimensione reale', fit: 'Adatta allo schermo', pic_missing: 'Immagine non disponibile (il link scade dopo 10 minuti; riapri la scheda).',
      h_thread: 'Conversazione della scheda', thread_empty: 'Ancora nessun messaggio.', you: 'Tu', msg_ph: 'Scrivi alla sessione {s}…', mic_hint: 'Il microfono della tastiera funziona in questo campo.', send: 'Invia', sending: 'Invio…', msg_sent: 'Messaggio inviato alla sessione {s}.', e_msg: 'Impossibile inviare ({m}). Il testo è ancora qui.',
    },
  };
  window.DC_T = T;

  // Board columns, left to right (spec §1). Sessions in the order of the "Ver" switch: App (main session) · Ads · Painel.
  var COLS = ['aguarda', 'decidido', 'execucao', 'feito', 'depois'];
  var ORIGENS = ['app', 'ads', 'adm', 'website'];
  var DECIDED = ['aprovado', 'recusado', 'ajustar'];
  var FEITO_DAYS = 14;
  var MAX_NOTE = 4000, MAX_MSG = 4000;
  var SEEN_KEY = 'dt_adm_dc_seen', DRAFT_KEY = 'dt_adm_dc_draft_', MSG_KEY = 'dt_adm_dc_msg_', VER_KEY = 'dt_adm_dc_ver';
  var MSG_SVG = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/></svg>';

  function L() { try { return (window.DTADM && window.DTADM.lang()) || 'en'; } catch (e) { return 'en'; } }
  function t(k, v) { var l = T[L()] ? L() : 'en'; var s = T[l][k] != null ? T[l][k] : (T.en[k] != null ? T.en[k] : k); if (v) Object.keys(v).forEach(function (p) { s = String(s).split('{' + p + '}').join(v[p]); }); return s; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ms(iso) { var n = iso ? Date.parse(iso) : NaN; return isNaN(n) ? null : n; }
  function nowMs() { return typeof DC.now === 'number' ? DC.now : Date.now(); }
  function when(iso) { if (!iso) return '—'; try { return new Date(iso).toLocaleString(L(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso); } }
  function hm(iso) { if (!iso) return '—'; try { return new Date(iso).toLocaleTimeString(L(), { hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso); } }
  function dm(iso) { try { return new Date(iso).toLocaleDateString(L(), { day: '2-digit', month: '2-digit' }); } catch (e) { return String(iso); } }
  function sameDay(iso) { try { return new Date(iso).toDateString() === new Date(nowMs()).toDateString(); } catch (e) { return false; } }
  // Card footer: "hoje 15:10" today, otherwise the day ("01/12"). Thread: the time today, otherwise day and time.
  function shortWhen(iso) { if (!ms(iso)) return '—'; return sameDay(iso) ? t('today', { t: hm(iso) }) : dm(iso); }
  function threadWhen(iso) { if (!ms(iso)) return '—'; return sameDay(iso) ? hm(iso) : dm(iso) + ' ' + hm(iso); }
  function safeUrl(u) { var s = String(u || '').trim(); return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : null; }
  function chars(s) { return Array.from(String(s || '')).length; }
  function mob() { try { return !!window.DTADM.isMobile(); } catch (e) { return false; } }
  function ext(u) { var s = safeUrl(u); if (!s) return; try { if (window.DTADM.openExternal) { window.DTADM.openExternal(s); return; } } catch (e) {} window.open(s, '_blank', 'noopener,noreferrer'); }
  function toast(m, k) { try { window.DTADM.toast(m, k); } catch (e) {} }

  // ------------------------------------------------------------------ this device (drafts, the Ver choice, the last look)
  function store() { try { return window.localStorage || null; } catch (e) { return null; } }
  function sget(k) { try { var s = store(); return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function sset(k, v) { try { var s = store(); if (s) s.setItem(k, v); } catch (e) {} }
  function sdel(k) { try { var s = store(); if (s) s.removeItem(k); } catch (e) {} }
  function readDraft(id) { try { var x = JSON.parse(sget(DRAFT_KEY + id) || 'null'); return x && typeof x === 'object' ? { choice: x.choice || null, note: String(x.note || '') } : null; } catch (e) { return null; } }
  function writeDraft(id, d) { sset(DRAFT_KEY + id, JSON.stringify(d)); }
  function dropDraft(id) { sdel(DRAFT_KEY + id); }
  function readVer() { var v = sget(VER_KEY); return ORIGENS.indexOf(v) >= 0 ? v : ''; }

  // ------------------------------------------------------------------ state
  var DC = { root: null, data: null, err: null, loading: false, ver: '', pcol: 'aguarda', q: '', moreFeito: false,
    sel: null, det: null, detErr: null, msgs: null, draft: null, choose: false, busy: false, saveErr: null, msg: '', sending: false, msgErr: null,
    mv: null, drag: null, box: null, news: null, newsSince: null, mine: {}, sent: null, pinging: false, scrollEnd: false, now: null };
  DC.ver = readVer();
  function api(m, b, q) { return window.DTADM.api(m, b, '/api/adm-decisions' + (q || '')); }

  // ------------------------------------------------------------------ the board model
  function items() { return (DC.data && Array.isArray(DC.data.items)) ? DC.data.items : []; }
  function find(id) { var r = items().filter(function (x) { return x.id === id; })[0]; return r || (DC.det && DC.det.id === id ? DC.det : null); }
  function owner(r) { return r && ORIGENS.indexOf(r.origem) >= 0 ? r.origem : 'app'; }
  // Same rule as the server (api/adm-decisions.js columnOf); the server's column wins when it sends one.
  function derive(r) { if (!r) return 'aguarda'; if (r.executed_at) return 'feito'; if (r.status === 'pendente') return 'aguarda'; if (r.status === 'depois') return 'depois'; if (r.status === 'alterando' || r.started_at) return 'execucao'; return 'decidido'; }
  function colOf(r) { return r && COLS.indexOf(r.column) >= 0 ? r.column : derive(r); }
  function zero() { return { aguarda: 0, decidido: 0, execucao: 0, feito: 0, depois: 0 }; }
  function counts(ver) {
    var d = DC.data || {}, s = ver ? (d.board_by_origem && d.board_by_origem[ver]) : d.board;
    var c = zero();
    if (s) { COLS.forEach(function (k) { c[k] = Number(s[k]) || 0; }); return c; }
    items().forEach(function (r) { if (!ver || owner(r) === ver) c[colOf(r)]++; });
    return c;
  }
  // The tab badge: cards waiting for him, all sessions, whatever "Ver" shows.
  function pending() { return DC.data ? counts('').aguarda : null; }
  function paintBadge() {
    var n = pending(), els = [];
    try { els = document.querySelectorAll('.dc-badge'); } catch (e) {}
    for (var i = 0; i < els.length; i++) { els[i].textContent = n ? String(n) : ''; els[i].hidden = !n; }
  }
  function eff(r) { return typeof r.position === 'number' && isFinite(r.position) ? r.position : (Number(r.sort) || 0); }
  function matches(r) { var q = String(DC.q || '').trim().toLowerCase(); if (!q) return true; return String(r.title || '').toLowerCase().indexOf(q) >= 0 || String(r.sort) === q.replace(/^(n[º°o.]*\s*)/, ''); }
  function colItems(col) {
    var list = items().filter(function (r) { return colOf(r) === col && (!DC.ver || owner(r) === DC.ver) && matches(r); });
    if (col === 'feito') return list.sort(function (a, b) { return (ms(b.executed_at) || 0) - (ms(a.executed_at) || 0); });
    return list.sort(function (a, b) { return eff(a) - eff(b) || (Number(a.sort) || 0) - (Number(b.sort) || 0); });
  }
  // Feito shows the last 14 days (by executed_at); the rest behind "Ver mais".
  function feitoSplit(list) {
    var lim = nowMs() - FEITO_DAYS * 864e5, recent = [], older = [];
    list.forEach(function (r) { ((ms(r.executed_at) || 0) >= lim ? recent : older).push(r); });
    return { recent: recent, older: older };
  }
  // What a move of card r to column `to` does (spec §1 "Arrastar no computador"):
  // 'sheet' = open the card to choose · 'depois' / 'pendente' = PATCH that status · 'done' = POST done ("Tarefa sua")
  // · 'no_sessions' = Em execução and Feito are the sessions' · 'no_move' = not a place for it · 'same'.
  function verdict(r, to) {
    var from = colOf(r);
    if (to === from) return 'same';
    if (to === 'feito') return r.kind === 'tarefa' && from !== 'feito' && !r.executed_at ? 'done' : 'no_sessions';
    if (to === 'execucao' || from === 'execucao' || from === 'feito') return 'no_sessions';
    if (to === 'decidido') return from === 'aguarda' || from === 'depois' ? 'sheet' : 'no_move';
    if (to === 'depois') return from === 'aguarda' || (from === 'decidido' && !r.started_at) ? 'depois' : 'no_move';
    if (to === 'aguarda') return from === 'depois' ? 'pendente' : 'no_move';
    return 'no_move';
  }
  function moves(r) { return COLS.filter(function (c) { var v = verdict(r, c); return v !== 'same' && v.indexOf('no_') !== 0; }); }
  // A new position between the neighbours at the drop place; null when the card would not move.
  function reorderPos(list, id, beforeId) {
    var ids = list.map(function (r) { return r.id; });
    var rest = list.filter(function (r) { return r.id !== id; });
    var i = beforeId == null ? rest.length : rest.map(function (r) { return r.id; }).indexOf(beforeId);
    if (i < 0) i = rest.length;
    var me = list.filter(function (r) { return r.id === id; })[0]; if (!me) return null;
    var after = rest.slice(0, i).concat([me], rest.slice(i)).map(function (r) { return r.id; });
    if (after.join('|') === ids.join('|')) return null;
    var prev = rest[i - 1], next = rest[i];
    if (prev && next) return (eff(prev) + eff(next)) / 2;
    if (prev) return eff(prev) + 1;
    if (next) return eff(next) - 1;
    return null;
  }

  // ------------------------------------------------------------------ "Novidades": what the sessions did since his last look on this device
  function news(list, seen) {
    var s0 = ms(seen); if (s0 == null) return [];
    var out = [];
    (list || []).forEach(function (r) {
      if (DC.mine[r.id]) return;
      var ex = ms(r.executed_at), rw = ms(r.rework_at), cr = ms(r.created_at), up = ms(r.updated_at), w = null, at = null;
      if (ex != null && ex > s0) { w = 'executed'; at = ex; }
      else if (r.status === 'alterando' && rw != null && rw > s0) { w = 'rework'; at = rw; }
      else if (cr != null && cr > s0) { w = 'new'; at = cr; }
      else if (r.status === 'pendente' && up != null && up > s0) { w = 'version'; at = up; }
      if (w) out.push({ id: r.id, what: w, at: at, origem: r.origem, title: r.title, note: w === 'executed' ? (r.executed_note || '') : '' });
    });
    return out.sort(function (a, b) { return b.at - a.at; });
  }

  // ------------------------------------------------------------------ reads
  function load(silent, look) {
    if (!silent) { DC.loading = true; draw(); }
    return api('GET').then(function (x) {
      DC.loading = false;
      if (x.expired) { if (!silent) window.DTADM.expired(); return; }
      if (x.noauth) { if (!silent) window.DTADM.noauth(); return; }
      if (x.status === 200 && x.j && Array.isArray(x.j.items)) {
        DC.data = x.j; DC.err = null;
        if (look) { var prev = sget(SEEN_KEY), n = news(x.j.items, prev); if (n.length) { DC.news = n; DC.newsSince = prev; } if (x.j.generated_at) sset(SEEN_KEY, x.j.generated_at); DC.mine = {}; }
      } else if (!silent || !DC.data) DC.err = x.status === 503 ? t('e_conf') : t('e_load', { n: x.status || '—' });
      paintBadge(); draw();
    }, function () { DC.loading = false; if (!DC.data) DC.err = t('e_load', { n: '—' }); draw(); });
  }
  function fromItem(it) { return { choice: it.choice || null, note: it.note || '' }; }
  // Opens a card (GET ?id= also marks the sessions' messages as seen). silent = refresh the open card in place.
  function openCard(id, o) {
    o = o || {};
    if (!o.silent) {
      var same = DC.sel === id && DC.det;
      DC.sel = id; DC.choose = !!o.choose; DC.mv = null; DC.saveErr = null; DC.msgErr = null; DC.box = null;
      if (!same) { DC.det = null; DC.msgs = null; DC.detErr = null; DC.msg = sget(MSG_KEY + id) || ''; DC.draft = null; }
      draw();
    }
    return api('GET', null, '?id=' + encodeURIComponent(id)).then(function (x) {
      if (x.expired) { window.DTADM.expired(); return; }
      if (x.noauth) { window.DTADM.noauth(); return; }
      if (DC.sel !== id) return;
      if (x.status === 200 && x.j && x.j.item) {
        var it = x.j.item; DC.det = it; DC.msgs = Array.isArray(x.j.messages) ? x.j.messages : [];
        if (!(o.keepDraft && DC.draft)) DC.draft = readDraft(id) || fromItem(it);
        var r = items().filter(function (z) { return z.id === id; })[0]; if (r) r.unread = 0;
        if (o.end) DC.scrollEnd = true;
      } else if (!DC.det) DC.detErr = x.status === 503 ? t('e_conf') : x.status === 404 ? t('e_unknown') : t('e_load', { n: x.status || '—' });
      draw();
    }, function () { if (!DC.det) { DC.detErr = t('e_load', { n: '—' }); draw(); } });
  }
  function closeCard() { DC.sel = null; DC.det = null; DC.msgs = null; DC.detErr = null; DC.choose = false; DC.box = null; DC.saveErr = null; DC.msgErr = null; draw(); }
  function readOnly() { var it = DC.det; return !!(it && (it.executed_at || it.status === 'alterando')); }

  // ------------------------------------------------------------------ writes (same session, step-up and device rule as before)
  // flag = the state field that marks this write as running (buttons disabled), set only once it is really sent.
  function write(m, body, flag) {
    return new Promise(function (resolve) {
      function send(retried) {
        if (flag) DC[flag] = true; draw();
        api(m, body).then(function (x) {
          if (flag) DC[flag] = false;
          if (x.expired) { window.DTADM.expired(); resolve(null); return; }
          if (x.noauth) { window.DTADM.noauth(); resolve(null); return; }
          if (x.stepUp) { if (retried) { resolve({ status: 401, j: null, code: true }); return; } window.DTADM.openStepUp(function () { send(true); }); return; }
          resolve(x);
        }, function () { if (flag) DC[flag] = false; resolve({ status: 0, j: null }); });
      }
      if (window.DTADM.needsStepUp()) window.DTADM.openStepUp(function () { send(true); }); else send(false);
    });
  }
  function errText(x, kind) {
    var j = x && x.j;
    if (x && x.code) return t('e_code');
    if (x && x.status === 409) return j && j.error === 'reworking' ? t('e_reworking') : j && j.error === 'executed' ? t('e_executed') : t('e_transition');
    if (x && x.status === 429) return t('e_rate', { m: Math.max(1, Math.ceil(((j && j.retry_after) || 60) / 60)) });
    if (x && x.status === 404) return t('e_unknown');
    if (x && x.status === 400 && j && j.field === 'choice') return t('e_choice');
    if (x && x.status === 503 && j && j.error === 'not_configured') return t('e_conf');
    return t(kind === 'msg' ? 'e_msg' : 'e_generic', { m: (j && (j.field || j.error)) || (x && x.status) || '—' });
  }
  function okText(st, at) { return st === 'depois' ? t('saved_later') : st === 'pendente' ? t('saved_back') : t('saved_at', { d: when(at) }); }
  // One answer or one move: PATCH { id, status, choice, note }.
  function patch(body) {
    return write('PATCH', body, 'busy').then(function (x) {
      if (!x) { draw(); return null; }
      if (x.status === 200 && x.j && x.j.ok) {
        DC.mine[body.id] = true; dropDraft(body.id);
        [find(body.id), DC.det && DC.det.id === body.id ? DC.det : null].forEach(function (r) {
          if (!r) return;
          r.status = x.j.status; r.choice = x.j.choice == null ? null : x.j.choice; r.note = x.j.note == null ? null : x.j.note;
          r.decided_at = x.j.decided_at || null; r.later_at = x.j.later_at || null; r.column = derive(r);
        });
        toast(okText(x.j.status, x.j.decided_at), 'ok');
        if (DC.sel === body.id) { DC.saveErr = null; DC.choose = false; DC.draft = DC.det ? fromItem(DC.det) : null; openCard(body.id, { silent: true }); }
        draw(); load(true);
        return 'ok';
      }
      var m = errText(x); toast(m, 'warn');
      if (DC.sel === body.id) DC.saveErr = m;
      draw();
      return 'err';
    });
  }
  // "Tarefa sua" finished by him → Feito.
  function markDone(id) {
    return write('POST', { action: 'done', id: id }, 'busy').then(function (x) {
      if (!x) { draw(); return null; }
      if (x.status === 200 && x.j && x.j.state === 'saved') {
        DC.mine[id] = true;
        [find(id), DC.det && DC.det.id === id ? DC.det : null].forEach(function (r) { if (r) { r.executed_at = x.j.executed_at || new Date(nowMs()).toISOString(); r.column = 'feito'; } });
        toast(t('done_ok'), 'ok');
        if (DC.sel === id) openCard(id, { silent: true, keepDraft: true });
        draw(); load(true);
        return 'ok';
      }
      var m = errText(x); toast(m, 'warn'); if (DC.sel === id) DC.saveErr = m; draw();
      return 'err';
    });
  }
  // Order inside a column: shown at once, written as POST order, put back if refused.
  function reorder(id, beforeId) {
    var r = find(id); if (!r) return Promise.resolve(null);
    var col = colOf(r); if (col === 'feito') return Promise.resolve(null);
    var pos = reorderPos(colItems(col), id, beforeId); if (pos == null) return Promise.resolve(null);
    var old = r.position; r.position = pos; draw();
    return write('POST', { action: 'order', id: id, position: pos }).then(function (x) {
      if (x && x.status === 200 && x.j && x.j.state === 'saved') { DC.mine[id] = true; load(true); return 'ok'; }
      r.position = old; if (x) toast(errText(x), 'warn'); draw();
      return 'err';
    });
  }
  // A move asked by a drag, the Mover menu or the phone sheet.
  function perform(id, to) {
    var r = find(id); if (!r) return Promise.resolve(null);
    var v = verdict(r, to);
    if (v === 'same') return Promise.resolve(v);
    if (v === 'no_sessions' || v === 'no_move') { toast(t(v === 'no_sessions' ? 'e_sessions' : 'e_move'), 'warn'); draw(); return Promise.resolve(v); }
    if (v === 'sheet') { openCard(id, { choose: true }); return Promise.resolve(v); }
    if (v === 'done') return markDone(id);
    // depois / pendente: his answer and note travel with the card.
    return patch({ id: id, status: v, choice: r.choice || null, note: r.note || null });
  }
  // The answer from the open card: Aprovar (an option is needed when the card has options) · Recusar · Precisa ajustar · Depois · Voltar.
  function decide(status) {
    var it = DC.det, d = DC.draft || {};
    if (!it || DC.busy || readOnly()) return Promise.resolve(null);
    if (['aprovado', 'recusado', 'ajustar', 'depois', 'pendente'].indexOf(status) < 0) return Promise.resolve(null);
    if (status === 'aprovado' && (it.options || []).length && !d.choice) { DC.saveErr = t('need_choice'); draw(); return Promise.resolve(null); }
    var keep = status === 'depois' || status === 'pendente';
    var choice = keep ? (it.choice || null) : (d.choice || null);
    var note = String(d.note || '').trim() || null;
    return patch({ id: it.id, status: status, choice: choice, note: note });
  }
  // A message on the card (spec §1 "Cartão aberto"): POST message, then the thread and the board reload.
  function sendMsg() {
    var it = DC.det; if (!it || DC.sending) return Promise.resolve(null);
    var body = String(DC.msg || '').replace(/\r\n?/g, '\n').trim();
    if (!body) return Promise.resolve(null);
    if (chars(body) > MAX_MSG) { DC.msgErr = t('e_msg', { m: chars(body) + ' / ' + MAX_MSG }); draw(); return Promise.resolve(null); }
    DC.msgErr = null;
    return write('POST', { action: 'message', id: it.id, body: body }, 'sending').then(function (x) {
      if (!x) { draw(); return null; }
      if (x.status === 200 && x.j && x.j.state === 'saved') {
        DC.msg = ''; sdel(MSG_KEY + it.id); DC.mine[it.id] = true;
        var r = find(it.id); if (r && r !== DC.det) r.messages_count = (Number(r.messages_count) || 0) + 1;
        toast(t('msg_sent', { s: t('o_' + owner(it)) }), 'ok');
        return openCard(it.id, { silent: true, keepDraft: true, end: true }).then(function () { load(true); return 'ok'; });
      }
      DC.msgErr = x.code ? t('e_code') : errText(x, 'msg'); draw();
      return 'err';
    });
  }
  // "Avisar as sessões" (founder 2026-11-24): follows "Ver"; the count = his answers waiting to be carried out (Decidido).
  function pingOrigem() { return ORIGENS.indexOf(DC.ver) >= 0 ? DC.ver : null; }
  function waiting() { return counts(DC.ver).decidido; }
  function ping() {
    if (DC.pinging) return Promise.resolve(null);
    var o = pingOrigem();
    return write('POST', { action: 'ping', origem: o }, 'pinging').then(function (x) {
      if (!x) { draw(); return null; }
      if (x.status === 200 && x.j && x.j.state === 'sent') {
        DC.sent = { at: x.j.at, origem: x.j.origem, n: waiting() };
        if (DC.data) DC.data.last_ping_at = x.j.at;
        toast(t('sent_h', { d: hm(x.j.at), s: x.j.origem ? t('o_' + x.j.origem) : t('sent_all') }), 'ok');
        draw(); return 'ok';
      }
      toast(x.code ? t('e_code') : x.status === 429 ? errText(x) : t('e_ping', { m: (x.j && x.j.error) || x.status || '—' }), 'warn');
      draw(); return 'err';
    });
  }

  // ------------------------------------------------------------------ the board
  function sesName(o) { return t('o_' + o); }
  function ansText(r) { var s = t('st_' + r.status); if (r.status === 'aprovado') return r.choice || s; return r.choice ? s + ' · ' + r.choice : s; }
  function firstLine(s) { return String(s || '').split(/\n/).filter(function (x) { return x.trim(); })[0] || ''; }
  function days(iso) { var n = ms(iso); return n == null ? 0 : Math.max(0, Math.floor((nowMs() - n) / 864e5)); }
  function card(r) {
    var o = owner(r), col = colOf(r), f = [], mc = Number(r.messages_count) || 0, un = Number(r.unread) || 0;
    if (col === 'decidido' && DECIDED.indexOf(r.status) >= 0) f.push('<span class="dc-ans">' + esc(ansText(r)) + '</span>');
    if (r.kind === 'tarefa') f.push('<span class="dc-yours">' + esc(t('k_tarefa')) + '</span>');
    if (mc > 0) f.push('<span class="dc-msg' + (un > 0 ? ' new' : '') + '" aria-label="' + esc(t(un > 0 ? 'unread_aria' : 'msgs_aria', { n: mc })) + '">' + MSG_SVG + mc + '</span>');
    if (col === 'aguarda' && r.stale) f.push('<span class="dc-stale">' + esc(t('stale', { n: days(r.created_at) })) + '</span>');
    if (col === 'execucao') f.push('<span>' + esc(t('started', { d: shortWhen(r.started_at || r.rework_at || r.decided_at) })) + '</span>');
    if (col === 'feito') f.push('<span class="dc-ok">' + esc(t('done_on', { d: shortWhen(r.executed_at) })) + '</span>');
    if (col !== 'feito') f.push('<button type="button" class="dc-mv" data-a="move" data-v="' + esc(r.id) + '" aria-label="' + esc(t('move_h', { t: r.title })) + '">' + esc(t('move')) + '</button>');
    var line = col === 'feito' ? r.executed_note : col === 'decidido' ? '' : (r.question || r.context);
    return '<div class="dc-k dc-o-' + o + '" role="button" tabindex="0" data-a="open" data-v="' + esc(r.id) + '" data-id="' + esc(r.id) + '"' + (mob() ? '' : ' draggable="true"') + '>'
      + '<div class="dc-kh"><span class="dc-tag">' + esc(sesName(o)) + '</span><span class="dc-n">' + esc(t('num', { n: r.sort })) + '</span></div>'
      + '<div class="dc-kt">' + esc(r.title) + '</div>'
      + (firstLine(line) ? '<div class="dc-kc">' + esc(firstLine(line)) + '</div>' : '')
      + '<div class="dc-kf">' + f.join('') + '</div></div>';
  }
  function emptyText() { if (String(DC.q || '').trim()) return t('empty_search'); return DC.ver ? t('empty_ses', { s: sesName(DC.ver) }) : t('empty_col'); }
  function cardsHtml(col) {
    var list = colItems(col), shown = list, more = 0;
    if (col === 'feito') { var s = feitoSplit(list); shown = DC.moreFeito ? s.recent.concat(s.older) : s.recent; more = s.older.length; }
    var h = shown.map(card).join('');
    if (!list.length) h += '<div class="dc-none">' + esc(emptyText()) + '</div>';
    if (col === 'feito' && more) h += '<button type="button" class="dc-more" data-a="more">' + esc(DC.moreFeito ? t('less') : t('more', { n: more })) + '</button>';
    return h;
  }
  function verSeg(phone) {
    var all = counts('');
    return '<div class="dc-seg" role="tablist" aria-label="' + esc(t('ver')) + '">' + (phone ? '' : '<span class="dc-sl">' + esc(t('ver')) + '</span>')
      + [''].concat(ORIGENS).map(function (o) {
        var n = o ? counts(o).aguarda : all.aguarda, on = DC.ver === o;
        return '<button type="button" role="tab" data-a="ver" data-v="' + o + '" class="' + (o ? 'dc-o-' + o : 'dc-o-all') + (on ? ' on' : '') + '" aria-selected="' + on + '">' + (o ? '<i></i>' : '') + esc(o ? sesName(o) : t('o_all')) + ' <b>' + n + '</b></button>';
      }).join('') + '</div>';
  }
  function search() { return '<input id="dc-q" class="dc-q" type="search" autocomplete="off" placeholder="' + esc(t('search_ph')) + '" aria-label="' + esc(t('search_ph')) + '" value="' + esc(DC.q) + '">'; }
  function topBar() {
    var d = DC.data || {}, c = counts(DC.ver), o = pingOrigem();
    var lbl = (o ? t('ping_one', { s: sesName(o) }) : t('ping_all')) + ' · ' + waiting();
    var h = '<div class="dc-top"><h2 class="dc-h1">' + esc(t('title_h')) + '</h2><span class="dc-wait">' + esc(t('wait_pill', { n: c.aguarda })) + '</span>'
      + '<div class="dc-acts"><span class="dc-stamp"><span>' + esc(t('refreshed_at', { d: hm(d.generated_at) })) + '</span><span>' + esc(t('last_ping', { d: d.last_ping_at ? hm(d.last_ping_at) : t('no_ping') })) + '</span></span>'
      + '<button type="button" class="dc-btn" data-a="refresh"' + (DC.loading ? ' disabled' : '') + '>' + esc(t('refresh')) + '</button>'
      + '<button type="button" class="dc-btn pri" data-a="ping"' + (DC.pinging ? ' disabled' : '') + '>' + esc(lbl) + '</button></div></div>';
    if (DC.sent) h += '<div class="dc-sent" role="status"><b>' + esc(t('sent_h', { d: hm(DC.sent.at), s: DC.sent.origem ? sesName(DC.sent.origem) : t('sent_all') })) + '</b> <span>' + esc(DC.sent.n === 1 ? t('sent_hint1') : t('sent_hint', { n: DC.sent.n })) + '</span></div>';
    if (DC.news && DC.news.length) {
      h += '<div class="dc-new"><div class="dc-new-h"><span>' + esc(t('news_h', { d: hm(DC.newsSince) })) + '</span><button type="button" class="dc-btn" data-a="newsclose">' + esc(t('news_close')) + '</button></div>';
      h += DC.news.map(function (n) { var o2 = ORIGENS.indexOf(n.origem) >= 0 ? n.origem : 'app'; return '<button type="button" class="dc-new-i dc-o-' + o2 + '" data-a="open" data-v="' + esc(n.id) + '"><span class="dc-tag">' + esc(sesName(o2)) + '</span> <span class="dc-new-t">' + esc(t('n_' + n.what, { t: n.title })) + '</span>' + (n.note ? '<span class="dc-new-n">' + esc(n.note) + '</span>' : '') + '</button>'; }).join('');
      h += '</div>';
    }
    return h;
  }
  function board() {
    var h = topBar(), c = counts(DC.ver);
    if (mob()) {
      h += '<div class="dc-ptabs" role="tablist" data-keep="ptabs">' + COLS.map(function (col) {
        var on = DC.pcol === col, lb = col === 'aguarda' ? t('tab_aguarda') : col === 'depois' ? t('tab_depois') : t('col_' + col);
        return '<button type="button" role="tab" data-a="pcol" data-v="' + col + '" class="' + (on ? 'on' : '') + '" aria-selected="' + on + '">' + esc(lb) + '<b>' + c[col] + '</b></button>';
      }).join('') + '</div>';
      h += verSeg(true) + '<div class="dc-row2">' + search() + '</div>';
      return h + '<div class="dc-list">' + cardsHtml(DC.pcol) + '</div>';
    }
    h += '<div class="dc-row2">' + verSeg(false) + search() + '</div>';
    h += '<div class="dc-board" data-keep="board">' + COLS.map(function (col) {
      return '<div class="dc-col" data-col="' + col + '"><div class="dc-ch">' + esc(t('col_' + col)) + ' <small>' + c[col] + '</small>' + (col === 'feito' ? '<em>' + esc(t('feito_14')) + '</em>' : '') + '</div>' + cardsHtml(col) + '</div>';
    }).join('') + '</div><!--board-->';
    return h;
  }

  // ------------------------------------------------------------------ the open card
  function block(title, text, cls) { if (!text) return ''; return '<section class="dc-sec"><h3 class="dc-lbl">' + esc(title) + '</h3><div class="dc-body' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</div></section>'; }
  function optKey(o) { var m = /^\s*([A-Za-z0-9]{1,3})\s*[).:-]\s/.exec(String(o || '')); return m ? m[1] : null; }
  function approveLabel(it, choice) { if (!it || !(it.options || []).length || !choice) return t('approve'); var k = optKey(choice); return k ? t('approve_opt', { o: k }) : t('approve'); }
  function sheetBody() {
    if (DC.detErr) return '<div class="dc-err" role="alert">' + esc(DC.detErr) + '</div>';
    var it = DC.det;
    if (!it) return '<div class="dc-none">' + esc(t('loading')) + '</div>';
    var locked = readOnly(), rework = it.status === 'alterando' && !it.executed_at, col = colOf(it), d = DC.draft || { choice: null, note: '' }, h = '';
    h += '<div class="dc-small">' + esc(t('created', { d: when(it.created_at) })) + (it.source ? ' · ' + esc(t('from', { s: it.source })) : '') + '</div>';
    if (it.executed_at) h += '<div class="dc-banner good"><b>' + esc(t('executed_at', { d: when(it.executed_at) })) + '</b>' + (it.executed_note ? ' — ' + esc(it.executed_note) : '') + '</div>';
    else if (rework) h += '<div class="dc-banner acc"><b>' + esc(t('reworking_since', { d: when(it.rework_at) })) + '</b><br>' + esc(t('reworking_hint')) + '</div>';
    else if (it.status === 'depois') h += '<div class="dc-banner later"><b>' + esc(t('later_since', { d: when(it.later_at) })) + '</b>' + (it.note ? '<br>' + esc(it.note) : '') + '</div>';
    else if (col === 'execucao') h += '<div class="dc-banner acc">' + esc(t('started_since', { d: when(it.started_at) })) + '</div>';
    else if (DECIDED.indexOf(it.status) >= 0) h += '<div class="dc-banner"><b>' + esc(t('decided_on', { d: when(it.decided_at) })) + '</b> · ' + esc(ansText(it)) + '</div>';
    if (DC.choose && col !== 'decidido' && !locked) h += '<div class="dc-banner acc" role="status">' + esc(t('choose_hint')) + '</div>';
    h += block(t('h_question'), it.question, 'q');
    h += block(t('h_context'), it.context);
    h += block(t('h_said'), it.founder_said, 'said');
    h += block(t('h_rec'), it.recommendation, 'rec');
    if (it.images && it.images.length) {
      h += '<section class="dc-sec"><h3 class="dc-lbl">' + esc(t('h_pics')) + '</h3><div class="dc-small">' + esc(t('tap_pic')) + '</div>';
      it.images.forEach(function (p, i) {
        var url = safeUrl(p.url);
        if (p.kind === 'html') { h += '<figure class="dc-fig"><figcaption>' + esc(p.label) + '</figcaption>' + (url ? '<button type="button" class="dc-link" data-a="ext" data-v="' + esc(url) + '">' + esc(t('open_html')) + '</button>' : '<div class="dc-small">' + esc(t('pic_missing')) + '</div>') + '</figure>'; return; }
        h += '<figure class="dc-fig"><figcaption>' + esc(p.label) + '</figcaption>' + (url ? '<button type="button" class="dc-pic" data-a="pic" data-v="' + i + '"><img class="dc-img" src="' + esc(url) + '" alt="' + esc(p.label) + '"></button>' : '<div class="dc-small">' + esc(t('pic_missing')) + '</div>') + '</figure>';
      });
      h += '</section>';
    }
    var links = (it.links || []).filter(function (l) { return safeUrl(l && l.url); });
    if (links.length) h += '<section class="dc-sec"><h3 class="dc-lbl">' + esc(t('h_links')) + '</h3><div class="dc-links">' + links.map(function (l) { return '<button type="button" class="dc-link" data-a="ext" data-v="' + esc(safeUrl(l.url)) + '">' + esc(l.label || l.url) + '</button>'; }).join('') + '</div></section>';
    if (locked) {
      h += '<section class="dc-sec"><h3 class="dc-lbl">' + esc(t('h_answer')) + '</h3><div class="dc-body said">' + (rework ? '' : esc(t('st_' + it.status)) + '\n') + esc(it.choice ? t('chosen', { c: it.choice }) : t('no_choice')) + (it.note ? '\n\n' + esc(it.note) : '') + '</div>'
        + '<div class="dc-small">' + esc(rework ? t('decided_on', { d: when(it.decided_at) }) : t('locked')) + '</div></section>';
    } else {
      var opts = it.options || [];
      if (opts.length) h += '<section class="dc-sec"><h3 class="dc-lbl">' + esc(t('h_options')) + '</h3><div class="dc-opts" role="radiogroup" aria-label="' + esc(t('h_options')) + '">' + opts.map(function (o, i) { var on = d.choice === o; return '<button type="button" class="dc-opt' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-a="choice" data-v="' + i + '"><i></i><span>' + esc(o) + '</span></button>'; }).join('') + '</div></section>';
      h += '<section class="dc-sec"><h3 class="dc-lbl"><label for="dc-note">' + esc(t('h_note')) + '</label></h3><textarea id="dc-note" class="dc-note" maxlength="' + MAX_NOTE + '" placeholder="' + esc(t('note_ph')) + '">' + esc(d.note || '') + '</textarea>'
        + '<div class="dc-hint"><span id="dc-note-h">' + (String(d.note || '').trim() && String(d.note || '').trim() !== String(it.note || '') ? esc(t('unsaved')) : '') + '</span><span id="dc-note-n">' + chars(d.note) + ' / ' + MAX_NOTE + '</span></div></section>';
      var need = opts.length && !d.choice, dis = DC.busy ? ' disabled' : '';
      var fourth = col === 'aguarda' || (col === 'decidido' && !it.started_at) ? ['depois', t('later')] : col === 'depois' ? ['pendente', t('back_pending')] : null;
      h += '<div class="dc-acts2">'
        + '<button type="button" data-a="decide" data-v="aprovado" class="pri"' + (need || DC.busy ? ' disabled' : '') + '>' + esc(approveLabel(it, d.choice)) + '</button>'
        + '<button type="button" data-a="decide" data-v="recusado" class="bad"' + dis + '>' + esc(t('refuse')) + '</button>'
        + '<button type="button" data-a="decide" data-v="ajustar" class="warn"' + dis + '>' + esc(t('adjust')) + '</button>'
        + (fourth ? '<button type="button" data-a="decide" data-v="' + fourth[0] + '" class="wide"' + dis + '>' + esc(fourth[1]) + '</button>' : '')
        + (it.kind === 'tarefa' && !it.executed_at ? '<button type="button" data-a="done" class="wide done"' + dis + '>' + esc(t('mark_done')) + '</button>' : '')
        + '</div>';
      if (need && !DC.saveErr) h += '<div class="dc-small">' + esc(t('need_choice')) + '</div>';
      if (DC.busy) h += '<div class="dc-small" role="status">' + esc(t('saving')) + '</div>';
      if (DC.saveErr) h += '<div class="dc-err" role="alert">' + esc(DC.saveErr) + '</div>';
    }
    h += '<section class="dc-sec"><h3 class="dc-lbl">' + esc(t('h_thread')) + '</h3>';
    if (DC.msgs == null) h += '<div class="dc-none">' + esc(t('loading')) + '</div>';
    else if (!DC.msgs.length) h += '<div class="dc-none">' + esc(t('thread_empty')) + '</div>';
    else h += '<div class="dc-thread">' + DC.msgs.map(function (m) {
      var me = m.author === 'evandro', a = ORIGENS.indexOf(m.author) >= 0 ? m.author : owner(it);
      return '<div class="dc-bub ' + (me ? 'me' : 'ses dc-o-' + a) + '"><small>' + esc((me ? t('you') : sesName(a)) + ' · ' + threadWhen(m.at)) + '</small>' + esc(m.body) + '</div>';
    }).join('') + '</div>';
    return h + '</section>';
  }
  function composer() {
    var it = DC.det; if (!it) return '';
    var empty = !String(DC.msg || '').trim();
    return '<div class="dc-comp"><div class="dc-comp-row"><textarea id="dc-msg" class="dc-in" rows="1" maxlength="' + MAX_MSG + '" placeholder="' + esc(t('msg_ph', { s: sesName(owner(it)) })) + '" aria-label="' + esc(t('h_thread')) + '">' + esc(DC.msg) + '</textarea>'
      + '<button type="button" class="dc-send" data-a="send"' + (DC.sending || empty ? ' disabled' : '') + '>' + esc(DC.sending ? t('sending') : t('send')) + '</button></div>'
      + '<div class="dc-hint"><span>' + esc(t('mic_hint')) + '</span><span id="dc-msg-n">' + chars(DC.msg) + ' / ' + MAX_MSG + '</span></div>'
      + (DC.msgErr ? '<div class="dc-err" role="alert">' + esc(DC.msgErr) + '</div>' : '') + '</div>';
  }
  function sheet() {
    if (!DC.sel) return '';
    var it = DC.det || find(DC.sel) || { id: DC.sel, title: '' }, o = owner(it);
    return '<div class="dc-scrim" data-a="close"></div><aside class="dc-sheet dc-o-' + o + '" role="dialog" aria-modal="true" aria-labelledby="dc-sh-t">'
      + '<div class="dc-grab"></div><div class="dc-sh"><div class="dc-kh"><span class="dc-tag">' + esc(sesName(o)) + '</span><span class="dc-n">' + esc(t('num', { n: it.sort })) + '</span>'
      + (it.status ? '<span class="dc-colchip">' + esc(t('col_' + colOf(it))) + '</span>' : '')
      + (it.kind === 'tarefa' ? '<span class="dc-yours">' + esc(t('k_tarefa')) + '</span>' : '')
      + '<button type="button" class="dc-x" data-a="close" id="dc-x">' + esc(t('close')) + '</button></div>'
      + '<h3 class="dc-st" id="dc-sh-t">' + esc(it.title) + '</h3></div>'
      + '<div class="dc-sb" data-keep="sb">' + sheetBody() + '</div>' + composer() + '</aside>';
  }
  function moveSheet() {
    if (!DC.mv) return '';
    var r = find(DC.mv); if (!r) return '';
    var col = colOf(r), list = col === 'feito' ? [] : colItems(col), i = list.map(function (x) { return x.id; }).indexOf(r.id);
    var h = '<div class="dc-scrim mv" data-a="mvclose"></div><div class="dc-mvs" role="dialog" aria-modal="true" aria-labelledby="dc-mv-h"><div class="dc-mvs-h" id="dc-mv-h">' + esc(t('move_h', { t: r.title })) + '</div>';
    moves(r).forEach(function (c) { h += '<button type="button" data-a="moveto" data-v="' + c + '">' + esc(t('col_' + c)) + (verdict(r, c) === 'sheet' ? ' <small>· ' + esc(t('move_choose')) + '</small>' : '') + '</button>'; });
    if (i > 0) h += '<button type="button" data-a="reorder" data-v="up">' + esc(t('move_up')) + '</button>';
    if (i >= 0 && i < list.length - 1) h += '<button type="button" data-a="reorder" data-v="down">' + esc(t('move_down')) + '</button>';
    h += '<div class="dc-small">' + esc(t('e_sessions')) + '</div><button type="button" class="dc-mv-x" data-a="mvclose">' + esc(t('cancel')) + '</button></div>';
    return h;
  }
  function lightbox() {
    var b = DC.box; if (!b || !DC.det || !DC.det.images) return '';
    var p = DC.det.images[b.i], url = p && safeUrl(p.url); if (!url) return '';
    return '<div class="dc-box" role="dialog" aria-modal="true" aria-label="' + esc(p.label) + '"><div class="dc-box-bar"><button type="button" class="dc-btn" data-a="boxclose">' + esc(t('close')) + '</button><button type="button" class="dc-btn" data-a="boxsize">' + esc(b.real ? t('fit') : t('real_size')) + '</button><button type="button" class="dc-btn" data-a="ext" data-v="' + esc(url) + '">' + esc(t('open_browser')) + '</button></div><div class="dc-box-cap">' + esc(p.label) + '</div><div class="dc-box-img' + (b.real ? ' real' : '') + '"><img src="' + esc(url) + '" alt="' + esc(p.label) + '" data-a="boxsize"></div></div>';
  }
  function html() {
    var h = '<div class="dc' + (mob() ? ' dcm' : '') + '">';
    if (DC.err && !DC.data) h += '<div class="dc-none dc-big">' + esc(DC.err) + '<br><button type="button" class="dc-btn" data-a="retry">' + esc(t('retry')) + '</button></div>';
    else if (!DC.data) h += '<div class="dc-none dc-big">' + esc(t('loading')) + '</div>';
    else h += board();
    return h + sheet() + moveSheet() + lightbox() + '</div>';
  }
  // Redraw keeping the focus, the caret and the scroll of the board, the tabs and the open card.
  function draw() {
    if (!DC.root || !document.body.contains(DC.root)) return;
    var ae = document.activeElement, fid = ae && ae.id && DC.root.contains(ae) ? ae.id : null, s0 = null, s1 = null, keep = {};
    try { if (fid && typeof ae.selectionStart === 'number') { s0 = ae.selectionStart; s1 = ae.selectionEnd; } } catch (e) {}
    var ks = DC.root.querySelectorAll('[data-keep]');
    for (var i = 0; i < ks.length; i++) keep[ks[i].getAttribute('data-keep')] = [ks[i].scrollTop, ks[i].scrollLeft];
    var hadSheet = !!DC.root.querySelector('.dc-sheet');
    DC.root.innerHTML = html();
    ks = DC.root.querySelectorAll('[data-keep]');
    for (var j = 0; j < ks.length; j++) { var k = keep[ks[j].getAttribute('data-keep')]; if (k) { ks[j].scrollTop = k[0]; ks[j].scrollLeft = k[1]; } }
    var sb = DC.root.querySelector('.dc-sb');
    if (sb && DC.scrollEnd) { sb.scrollTop = sb.scrollHeight; DC.scrollEnd = false; }
    if (fid) { var el = document.getElementById(fid); if (el) { try { el.focus({ preventScroll: true }); if (s0 != null && el.setSelectionRange) el.setSelectionRange(s0, s1); } catch (e) {} } }
    else if (!hadSheet && DC.sel) { var x = document.getElementById('dc-x'); if (x) try { x.focus({ preventScroll: true }); } catch (e) {} }
    grow(document.getElementById('dc-msg'));
    var imgs = DC.root.querySelectorAll('img.dc-img');
    for (var m = 0; m < imgs.length; m++) imgs[m].addEventListener('error', function (ev) { var f = ev.target.closest('figure'); if (f) { var n = document.createElement('div'); n.className = 'dc-small'; n.textContent = t('pic_missing'); ev.target.parentNode.replaceWith(n); } });
  }
  function grow(el) { if (!el) return; try { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 140) + 'px'; } catch (e) {} }

  // ------------------------------------------------------------------ events
  function act(a, v) {
    if (a === 'ver') { DC.ver = ORIGENS.indexOf(v) >= 0 ? v : ''; sset(VER_KEY, DC.ver); DC.sent = null; draw(); return; }
    if (a === 'pcol') { DC.pcol = COLS.indexOf(v) >= 0 ? v : 'aguarda'; draw(); return; }
    if (a === 'more') { DC.moreFeito = !DC.moreFeito; draw(); return; }
    if (a === 'open') { openCard(v); return; }
    if (a === 'move') { DC.mv = v; draw(); return; }
    if (a === 'mvclose') { DC.mv = null; draw(); return; }
    if (a === 'moveto') { var id = DC.mv; DC.mv = null; draw(); if (id) perform(id, v); return; }
    if (a === 'reorder') {
      var r = find(DC.mv); DC.mv = null; if (!r) { draw(); return; }
      var list = colItems(colOf(r)), i = list.map(function (x) { return x.id; }).indexOf(r.id);
      var before = v === 'up' ? (list[i - 1] && list[i - 1].id) : (list[i + 2] ? list[i + 2].id : null);
      if (v === 'up' && !before) { draw(); return; }
      reorder(r.id, before); return;
    }
    if (a === 'close') { closeCard(); return; }
    if (a === 'refresh') { DC.sent = null; load(!!DC.data, true); return; }
    if (a === 'ping') { ping(); return; }
    if (a === 'newsclose') { DC.news = null; draw(); return; }
    if (a === 'retry') { load(false); return; }
    if (a === 'ext') { ext(v); return; }
    if (a === 'pic') { DC.box = { i: Number(v), real: false }; draw(); return; }
    if (a === 'boxclose') { DC.box = null; draw(); return; }
    if (a === 'boxsize') { if (DC.box) { DC.box.real = !DC.box.real; draw(); } return; }
    if (a === 'send') { sendMsg(); return; }
    if (!DC.det || readOnly()) return;
    if (!DC.draft) DC.draft = fromItem(DC.det);
    if (a === 'choice') { var o = (DC.det.options || [])[Number(v)]; if (o == null) return; DC.draft.choice = DC.draft.choice === o ? null : o; DC.saveErr = null; writeDraft(DC.det.id, DC.draft); draw(); return; }
    if (a === 'decide') { decide(v); return; }
    if (a === 'done') { markDone(DC.det.id); return; }
  }
  function onClick(ev) {
    var el = ev.target.closest('[data-a]'); if (!el || !DC.root.contains(el)) return;
    if (el.disabled) return;
    act(el.getAttribute('data-a'), el.getAttribute('data-v'));
  }
  function onKey(ev) {
    var tg = ev.target;
    if ((ev.key === 'Enter' || ev.key === ' ') && tg && tg.classList && tg.classList.contains('dc-k')) { ev.preventDefault(); openCard(tg.getAttribute('data-id')); return; }
    if (ev.key === 'Enter' && tg && tg.id === 'dc-msg' && (ev.metaKey || ev.ctrlKey)) { ev.preventDefault(); sendMsg(); return; }
    if (ev.key === 'Escape') { if (window.DCTab.back()) ev.preventDefault(); }
  }
  function onInput(ev) {
    var tg = ev.target;
    if (tg.id === 'dc-q') { DC.q = tg.value; draw(); return; }
    if (tg.id === 'dc-msg') {
      DC.msg = tg.value; if (DC.det) sset(MSG_KEY + DC.det.id, DC.msg);
      var n = document.getElementById('dc-msg-n'); if (n) n.textContent = chars(DC.msg) + ' / ' + MAX_MSG;
      var b = DC.root.querySelector('.dc-send'); if (b) b.disabled = DC.sending || !DC.msg.trim();
      grow(tg); return;
    }
    if (tg.id === 'dc-note' && DC.det) {
      if (!DC.draft) DC.draft = fromItem(DC.det);
      DC.draft.note = tg.value; writeDraft(DC.det.id, DC.draft);
      var c = document.getElementById('dc-note-n'); if (c) c.textContent = chars(DC.draft.note) + ' / ' + MAX_NOTE;
      var h = document.getElementById('dc-note-h'); if (h) h.textContent = tg.value.trim() && tg.value.trim() !== String(DC.det.note || '') ? t('unsaved') : '';
    }
  }
  // Drag and drop on the computer (HTML5). The drop place decides: another column = perform(), same column = reorder().
  function colEl(ev) { return ev.target && ev.target.closest ? ev.target.closest('.dc-col') : null; }
  function clearDrop() {
    if (!DC.root) return;
    var els = DC.root.querySelectorAll('.dc-drop,.dc-drop-no,.dc-ins,.dc-ins-end');
    for (var i = 0; i < els.length; i++) els[i].classList.remove('dc-drop', 'dc-drop-no', 'dc-ins', 'dc-ins-end');
  }
  function beforeCard(col, y) {
    var ks = col.querySelectorAll('.dc-k');
    for (var i = 0; i < ks.length; i++) { if (ks[i].getAttribute('data-id') === DC.drag) continue; var b = ks[i].getBoundingClientRect(); if (y < b.top + b.height / 2) return ks[i]; }
    return null;
  }
  function onDragStart(ev) {
    var k = ev.target && ev.target.closest ? ev.target.closest('.dc-k') : null;
    if (!k || mob()) return;
    DC.drag = k.getAttribute('data-id');
    try { ev.dataTransfer.setData('text/plain', DC.drag); ev.dataTransfer.effectAllowed = 'move'; } catch (e) {}
    setTimeout(function () { k.classList.add('dc-dragging'); }, 0);
  }
  function onDragOver(ev) {
    if (!DC.drag) return;
    var c = colEl(ev); if (!c) return;
    ev.preventDefault();
    try { ev.dataTransfer.dropEffect = 'move'; } catch (e) {}
    var r = find(DC.drag); if (!r) return;
    var to = c.getAttribute('data-col'), v = verdict(r, to);
    clearDrop();
    c.classList.add(v.indexOf('no_') === 0 ? 'dc-drop-no' : 'dc-drop');
    if (v === 'same' && to !== 'feito') { var b = beforeCard(c, ev.clientY); if (b) b.classList.add('dc-ins'); else c.classList.add('dc-ins-end'); }
  }
  function onDrop(ev) {
    if (!DC.drag) return;
    var c = colEl(ev); if (!c) return;
    ev.preventDefault();
    var id = DC.drag, to = c.getAttribute('data-col'), b = beforeCard(c, ev.clientY), r = find(id);
    DC.drag = null; clearDrop();
    if (!r) return;
    if (colOf(r) === to) { if (to !== 'feito') reorder(id, b ? b.getAttribute('data-id') : null); return; }
    perform(id, to);
  }
  function onDragEnd() {
    DC.drag = null; clearDrop();
    if (!DC.root) return;
    var d = DC.root.querySelectorAll('.dc-dragging'); for (var i = 0; i < d.length; i++) d[i].classList.remove('dc-dragging');
  }

  // ------------------------------------------------------------------ styles
  // The three session colours (spec §1, QD-9), for Noite (the panel's default) and Dia; tint alpha chosen so the
  // tag text keeps 4.5:1 on its tint over the card in both themes. Everything else uses the panel tokens.
  var COLORS = ':root{--dc-app:#7DBDF2;--dc-ads:#F0A087;--dc-adm:#D9B678;--dc-website:#6FD0B4;--dc-app-t:rgba(125,189,242,.12);--dc-ads-t:rgba(240,160,135,.12);--dc-adm-t:rgba(217,182,120,.12);--dc-website-t:rgba(111,208,180,.12)}'
    + ':root[data-theme="light"]{--dc-app:#1D669F;--dc-ads:#A8482A;--dc-adm:#7A5A26;--dc-website:#1C6B57;--dc-app-t:rgba(29,102,159,.10);--dc-ads-t:rgba(168,72,42,.10);--dc-adm-t:rgba(122,90,38,.12);--dc-website-t:rgba(28,107,87,.10)}';
  var STYLE = '.dc{color:var(--ink)}.dc-o-app{--dc-c:var(--dc-app);--dc-t:var(--dc-app-t)}.dc-o-ads{--dc-c:var(--dc-ads);--dc-t:var(--dc-ads-t)}.dc-o-adm{--dc-c:var(--dc-adm);--dc-t:var(--dc-adm-t)}.dc-o-website{--dc-c:var(--dc-website);--dc-t:var(--dc-website-t)}'
    + '.dc-top{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;margin:2px 0 6px}.dc-h1{font-size:20px;font-weight:750;color:var(--ink);margin:0 4px 0 0;text-transform:none;letter-spacing:-.01em;display:block}'
    + '.dc-wait{display:inline-flex;align-items:center;background:var(--accent);color:var(--accent-ink);font-weight:750;border-radius:999px;padding:4px 12px;font-size:13px;white-space:nowrap}'
    + '.dc-acts{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap}.dc-stamp{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:12px;color:var(--muted)}'
    + '.dc-btn{min-height:36px;font-size:13px;font-weight:700;border-radius:10px;padding:6px 12px}.dc-btn.pri{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}.dc-btn[disabled]{opacity:.5;cursor:default}'
    + '.dc-sent{border:1px solid var(--good);background:var(--surface);border-radius:12px;padding:9px 12px;margin:4px 0 8px;font-size:13.5px}.dc-sent span{color:var(--muted)}'
    + '.dc-new{background:var(--surface);border:1px solid var(--accent);border-radius:12px;padding:10px 12px;margin:4px 0 8px;display:grid;gap:6px}.dc-new-h{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:750}'
    + '.dc-new-i{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;text-align:left;width:100%;background:var(--surface2);border:1px solid var(--line);border-radius:10px;padding:8px 10px;color:var(--ink)}.dc-new-t{font-weight:650;font-size:13.5px}.dc-new-n{flex-basis:100%;font-size:12.5px;color:var(--muted)}'
    + '.dc-row2{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:6px 0 10px}'
    + '.dc-seg{display:inline-flex;align-items:center;gap:2px;background:var(--surface2);border:1px solid var(--line);border-radius:12px;padding:3px;max-width:100%}.dc-sl{font-size:11px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);padding:0 8px 0 6px}'
    + '.dc-seg button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;background:none;border-radius:9px;padding:5px 11px;font-size:12.5px;font-weight:650;white-space:nowrap;color:var(--ink)}'
    + '.dc-seg button i{width:9px;height:9px;border-radius:50%;background:var(--dc-c);flex:none}.dc-seg button b{font-weight:800;min-width:18px;height:18px;border-radius:999px;display:inline-grid;place-items:center;font-size:11px;background:var(--bg);color:var(--ink);padding:0 5px}'
    + '.dc-seg button.on{background:var(--surface);color:var(--ink);box-shadow:0 0 0 1.5px var(--ink);font-weight:750}.dc-seg button.on b{background:var(--accent);color:var(--accent-ink)}'
    + '.dc-q{margin-left:auto;min-width:220px;font:inherit;font-size:13px;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:9px;padding:7px 12px}.dc-q::placeholder{color:var(--muted)}.dc-q:focus{outline:2px solid var(--accent);border-color:var(--accent)}'
    + '.dc-board{display:grid;grid-template-columns:minmax(210px,1.15fr) repeat(3,minmax(190px,1fr)) minmax(180px,.9fr);gap:12px;align-items:start;overflow-x:auto;padding-bottom:12px}'
    + '.dc-col{background:color-mix(in srgb,var(--bg),var(--scrim) 18%);border-radius:14px;padding:10px;display:grid;gap:8px;min-width:0;align-content:start;min-height:140px}'
    + '.dc-col.dc-drop{outline:2px dashed var(--accent);outline-offset:-2px}.dc-col.dc-drop-no{outline:2px dashed var(--muted);outline-offset:-2px}.dc-col.dc-ins-end::after{content:"";height:3px;border-radius:2px;background:var(--accent)}'
    + '.dc-ch{display:flex;align-items:center;gap:8px;padding:2px 4px 4px;font-weight:750;font-size:13.5px;color:var(--ink)}.dc-ch small{color:var(--muted);font-weight:650;font-size:12.5px}.dc-ch em{margin-left:auto;font-style:normal;font-size:11.5px;color:var(--muted);font-weight:500}'
    + '.dc-k{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 12px 10px 15px;display:grid;gap:5px;overflow:hidden;cursor:pointer;text-align:left;color:var(--ink);min-width:0}'
    + '.dc-k::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--dc-c)}.dc-k:hover{border-color:var(--accent)}.dc-k:focus-visible{outline:2px solid var(--accent);outline-offset:1px}.dc-k.dc-dragging{opacity:.45}.dc-k.dc-ins{box-shadow:0 -3px 0 var(--accent)}'
    + '.dc-kh{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);min-width:0}.dc-tag{font-weight:750;font-size:11px;letter-spacing:.03em;color:var(--dc-c);background:var(--dc-t);border-radius:999px;padding:1px 8px;white-space:nowrap}.dc-n{margin-left:auto;font-weight:600;white-space:nowrap}'
    + '.dc-kt{font-weight:650;font-size:13.5px;line-height:1.3;overflow-wrap:anywhere}.dc-kc{color:var(--muted);font-size:12.5px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.dc-kf{display:flex;align-items:center;gap:5px 8px;flex-wrap:wrap;font-size:11.5px;color:var(--muted);min-width:0}.dc-kf:empty{display:none}'
    + '.dc-ans{color:var(--ink);background:var(--surface2);border-radius:7px;padding:2px 7px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    + '.dc-stale{color:var(--bad);font-weight:650}.dc-msg{display:inline-flex;align-items:center;gap:4px}.dc-msg svg{width:13px;height:13px}.dc-msg.new::after{content:"";width:7px;height:7px;border-radius:50%;background:var(--accent);margin-left:2px}'
    + '.dc-ok{color:var(--good);font-weight:650}.dc-yours{font-weight:700;color:var(--ink);border:1px dashed var(--muted);border-radius:999px;padding:0 7px;white-space:nowrap;font-size:11.5px}'
    + '.dc-mv{margin-left:auto;border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:11.5px;font-weight:650;background:var(--surface2);color:var(--ink);line-height:1.5}'
    + '.dc-more{font:inherit;font-size:12.5px;color:var(--muted);text-align:center;padding:6px;background:none;border:0;width:100%;text-decoration:underline;text-underline-offset:2px}.dc-none{font-size:12.5px;color:var(--muted);text-align:center;padding:10px 4px}.dc-none.dc-big{font-size:15px;padding:28px 12px;background:var(--surface);border:1px solid var(--line);border-radius:14px}'
    + '.dc-ptabs{display:flex;gap:6px;overflow-x:auto;padding:4px 0 8px;scrollbar-width:none}.dc-ptabs::-webkit-scrollbar{display:none}'
    + '.dc-ptabs button{flex:none;border:1px solid var(--line);border-radius:999px;padding:8px 13px;font-size:13.5px;font-weight:650;background:var(--surface);color:var(--ink);white-space:nowrap;min-height:40px}.dc-ptabs button.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}.dc-ptabs b{font-weight:800;margin-left:5px}'
    + '.dcm .dc-top{margin-top:8px}.dcm .dc-acts{margin-left:0;width:100%;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}.dcm .dc-stamp{grid-column:1/-1;order:2}.dcm .dc-btn{min-height:46px;font-size:14.5px;line-height:1.2}'
    + '.dcm .dc-seg{display:flex;width:100%;gap:2px}.dcm .dc-seg button{flex:1 1 auto;padding:8px 4px;min-height:40px;font-size:13px;gap:5px}.dcm .dc-row2{margin:8px 0}.dcm .dc-q{margin-left:0;width:100%;min-width:0;min-height:44px;font-size:16px}'
    + '.dc-list{display:grid;gap:8px;margin-bottom:12px}.dcm .dc-k{padding:12px 12px 12px 16px;gap:6px}.dcm .dc-kt{font-size:15.5px}.dcm .dc-kc{font-size:13.5px}.dcm .dc-kf{font-size:12.5px}.dcm .dc-tag{font-size:12px}.dcm .dc-kh{font-size:12.5px}'
    + '.dcm .dc-mv{min-height:36px;padding:4px 16px;font-size:13.5px}'
    + '.dc-scrim{position:fixed;inset:0;background:var(--scrim);z-index:54}.dc-scrim.mv{z-index:56}'
    + '.dc-sheet{position:fixed;top:0;right:0;bottom:0;width:min(560px,100vw);z-index:55;background:var(--surface);border-left:1px solid var(--line);box-shadow:-12px 0 32px var(--scrim);display:flex;flex-direction:column;color:var(--ink)}'
    + '.dcm .dc-sheet{top:calc(var(--sat,0px) + 28px);left:0;width:auto;border-left:0;border-radius:20px 20px 0 0;box-shadow:0 -10px 30px var(--scrim)}'
    + '.dc-grab{display:none}.dcm .dc-grab{display:block;width:38px;height:4px;border-radius:2px;background:var(--line);margin:8px auto 0}'
    + '.dc-sh{padding:14px 18px 12px;display:grid;gap:8px;border-bottom:1px solid var(--line)}.dcm .dc-sh{padding:8px 16px 10px}.dc-sh .dc-n{margin-left:0}'
    + '.dc-colchip{font-size:11.5px;font-weight:650;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:0 8px;white-space:nowrap}'
    + '.dc-x{margin-left:auto;min-height:34px;padding:4px 12px;border-radius:9px;font-size:13px;font-weight:650}.dc-st{font-size:17px;font-weight:700;line-height:1.3;margin:0;color:var(--ink);overflow-wrap:anywhere}.dcm .dc-st{font-size:18px}'
    + '.dc-sb{flex:1;min-height:0;overflow-y:auto;padding:12px 18px 18px;display:grid;gap:12px;align-content:start;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}.dcm .dc-sb{padding:12px 16px 16px}'
    + '.dc-sec{display:grid;gap:6px;margin:0;padding:0}.dc-lbl{font-size:11px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:0}.dc-lbl label{cursor:pointer}'
    + '.dc-small{font-size:12.5px;color:var(--muted)}.dc-err{color:var(--bad);font-weight:700;font-size:13.5px}'
    + '.dc-body{font-size:14.5px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:10px 12px;color:var(--ink)}.dcm .dc-body{font-size:16px}.dc-body.q{font-weight:650;border-color:var(--accent)}.dc-body.said{border-left:4px solid var(--accent2);font-style:italic}.dc-body.rec{border-left:4px solid var(--good)}'
    + '.dc-banner{border:1px solid var(--line);border-radius:12px;padding:9px 12px;font-size:13.5px;color:var(--ink);background:var(--bg)}.dc-banner.good{border-color:var(--good)}.dc-banner.acc{border-color:var(--accent)}.dc-banner.later{border-color:var(--accent2);border-style:dashed}.dcm .dc-banner{font-size:15px}'
    + '.dc-fig{margin:4px 0 0}.dc-fig figcaption{font-size:13.5px;font-weight:650;margin:0 0 6px}.dc-pic{display:block;width:100%;padding:0;border-radius:12px;overflow:hidden;background:var(--surface2)}.dc-pic img{display:block;width:100%;height:auto}'
    + '.dc-links{display:grid;gap:6px}.dc-link{min-height:44px;text-align:left;font-weight:650;border-radius:10px;overflow-wrap:anywhere}'
    + '.dc-opts{display:grid;gap:6px}.dc-opt{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;border:1px solid var(--line);border-radius:12px;padding:10px 12px;font-size:14px;line-height:1.4;background:var(--surface);color:var(--ink);min-height:44px}'
    + '.dc-opt i{flex:none;width:16px;height:16px;border-radius:50%;border:1.6px solid var(--muted);margin-top:2px;box-sizing:border-box}.dc-opt.on{border-color:var(--accent);background:var(--dc-adm-t);color:var(--ink);font-weight:650}.dc-opt.on i{border:5px solid var(--accent)}.dcm .dc-opt{font-size:15.5px;min-height:48px}'
    + '.dc-note{width:100%;min-height:72px;font:inherit;font-size:14px;line-height:1.5;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:9px 12px;resize:vertical}.dcm .dc-note{font-size:16px}.dc-note:focus,.dc-in:focus{outline:2px solid var(--accent);border-color:var(--accent)}'
    + '.dc-hint{display:flex;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--muted)}'
    + '.dc-acts2{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:6px}.dc-acts2 button{min-height:44px;border-radius:10px;font-size:13.5px;font-weight:700;padding:8px 6px;line-height:1.2;background:var(--surface2);color:var(--ink);border-width:1.5px}'
    + '.dc-acts2 .pri{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}.dc-acts2 .bad{border-color:var(--bad)}.dc-acts2 .warn{border-color:var(--warn)}.dc-acts2 .wide{grid-column:1/-1;border-style:dashed;border-color:var(--accent2)}.dc-acts2 .done{border-style:solid;border-color:var(--good)}'
    + '.dc-acts2 button[disabled]{opacity:.5;cursor:default}.dcm .dc-acts2 button{min-height:52px;font-size:15px}'
    + '.dc-thread{display:grid;gap:6px}.dc-bub{max-width:86%;border-radius:12px;padding:7px 10px;font-size:13.5px;line-height:1.4;white-space:pre-wrap;overflow-wrap:anywhere}.dcm .dc-bub{font-size:15px}'
    + '.dc-bub small{display:block;font-size:11px;font-weight:650;margin-bottom:2px;color:var(--muted);white-space:normal}.dc-bub.me{justify-self:end;background:var(--accent);color:var(--accent-ink)}.dc-bub.me small{color:inherit;opacity:.8}'
    + '.dc-bub.ses{justify-self:start;background:var(--surface2);color:var(--ink);border-left:3px solid var(--dc-c)}'
    + '.dc-comp{border-top:1px solid var(--line);padding:10px 14px calc(12px + var(--sab,0px));display:grid;gap:4px;background:var(--surface)}.dc-comp-row{display:flex;gap:8px;align-items:flex-end}'
    + '.dc-in{flex:1;min-width:0;font:inherit;font-size:14px;line-height:1.4;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:18px;padding:9px 14px;resize:none;min-height:40px;max-height:140px}.dcm .dc-in{font-size:16px}'
    + '.dc-send{min-height:40px;border-radius:999px;padding:8px 16px;font-weight:750;background:var(--accent);border-color:var(--accent);color:var(--accent-ink);flex:none}.dc-send[disabled]{opacity:.45;cursor:default}.dcm .dc-send{min-height:44px}'
    + '.dc-mvs{position:fixed;z-index:57;left:50%;top:50%;transform:translate(-50%,-50%);width:min(360px,calc(100vw - 32px));background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:16px;padding:14px;display:grid;gap:8px;box-shadow:0 18px 40px var(--scrim)}'
    + '.dcm .dc-mvs{top:auto;bottom:0;left:0;right:0;transform:none;width:auto;border-radius:20px 20px 0 0;padding:16px 16px calc(18px + var(--sab,0px))}'
    + '.dc-mvs-h{font-weight:750;font-size:14.5px;overflow-wrap:anywhere}.dc-mvs button{min-height:44px;text-align:left;font-weight:650;border-radius:10px}.dc-mvs button small{color:var(--muted);font-weight:500}.dc-mvs .dc-mv-x{text-align:center;background:none}'
    + '.dc-box{position:fixed;inset:0;z-index:58;background:var(--bg);display:flex;flex-direction:column;padding:calc(10px + var(--sat,0px)) 10px calc(10px + var(--sab,0px))}.dc-box-bar{display:flex;gap:8px;flex-wrap:wrap}.dc-box-cap{font-weight:700;font-size:15px;margin:8px 2px}'
    + '.dc-box-img{flex:1;overflow:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--line);border-radius:12px;background:var(--surface2)}.dc-box-img img{display:block;width:100%;height:auto}.dc-box-img.real img{width:auto;max-width:none}'
    + '@media (prefers-reduced-motion:reduce){.dc-k,.dc-btn{transition:none}}';
  function ensureStyle() { if (document.getElementById('dc-style')) return; var s = document.createElement('style'); s.id = 'dc-style'; s.textContent = COLORS + STYLE; document.head.appendChild(s); }

  window.DCTab = {
    mount: function (root) {
      if (!root || !window.DTADM) return;
      ensureStyle();
      DC.root = root;
      if (!root._dcBound) {
        root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('keydown', onKey);
        root.addEventListener('dragstart', onDragStart); root.addEventListener('dragover', onDragOver); root.addEventListener('drop', onDrop); root.addEventListener('dragend', onDragEnd);
        root._dcBound = true;
      }
      draw();
      if (!DC.loading) load(!!DC.data, true);
      if (DC.sel && !DC.det && !DC.detErr) openCard(DC.sel);
    },
    // Called by the page after each successful load: the badge on the tab (cards waiting for him), no UI change.
    prefetch: function () { if (!window.DTADM || DC.loading) return; load(true); },
    pending: pending,
    // Android Back and Escape: picture → Mover sheet → open card → the board.
    back: function () {
      if (!DC.root || !document.body.contains(DC.root)) return false;
      if (DC.box) { DC.box = null; draw(); return true; }
      if (DC.mv) { DC.mv = null; draw(); return true; }
      if (DC.sel) { closeCard(); return true; }
      return false;
    },
    _state: DC, _t: t, _colOf: colOf, _counts: counts, _colItems: colItems, _feito: feitoSplit, _verdict: verdict, _moves: moves, _perform: perform,
    _reorder: reorder, _reorderPos: reorderPos, _board: board, _card: card, _sheet: sheet, _moveSheet: moveSheet, _detail: sheetBody, _safeUrl: safeUrl,
    _readOnly: readOnly, _news: news, _pingOrigem: pingOrigem, _ping: ping, _approveLabel: approveLabel, _decide: decide, _send: sendMsg, _open: openCard, _click: act,
  };
  var early = document.getElementById('dc-root'); if (early && !early.innerHTML) window.DCTab.mount(early);
})();
