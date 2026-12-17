/* DoseTrace site — client-side i18n (EN/ES/PT-BR/FR/DE/IT) */
(function () {
  'use strict';

  var LANGS = [
    { code: 'en', label: 'English',    html: 'en'    },
    { code: 'es', label: 'Español',    html: 'es'    },
    { code: 'pt', label: 'Português',  html: 'pt-BR' },
    { code: 'fr', label: 'Français',   html: 'fr'    },
    { code: 'de', label: 'Deutsch',    html: 'de'    },
    { code: 'it', label: 'Italiano',   html: 'it'    }
  ];

  var DICT = {
    en: {
      nav_account: 'My account',
      nav_features: 'Features', nav_screens: 'Screens', nav_privacy: 'Privacy', nav_pricing: 'Pricing', nav_faq: 'FAQ', nav_cta: 'Get the app',
      hero_eyebrow: 'iPhone &amp; Android',
      hero_h1: 'Track every protocol with <span class="grad">clarity</span>. Keep your data private.',
      hero_lead: 'DoseTrace is a private journal for medications, injectables, and supplements. Log doses and insulin, record your glucose and blood pressure, see the units on the syringe for the dose you entered, track vials, and journal your bloodwork — synced securely to your private account.',
      hero_tagline: 'A journal, not a manual — never interprets or advises.',
      hero_note: 'Free to use · No ads · Your data is never sold',
      dl_free: 'Free', dl_noads: 'No ads', dl_private: 'Your data is never sold', dl_code_label: 'Your referral code', dl_copy: 'Copy code', dl_copied: 'Copied', dl_code_help: 'After installing, paste this code in the app.', dl_qr_title: 'On a computer?', dl_qr_text: 'Point your phone camera at this code to open this page on the phone.',
      dl_code_auto: 'Code copied. When the app opens, tap Paste.', dl_title: 'Download DoseTrace', dl_more: 'See what the app does', dl_home: 'Home',
      sb_get_small: 'Download on the', sb_play_small: 'Get it on',
      trust_private: 'Private by default', trust_offline: 'Encrypted sync', trust_noads: 'No ads, never sold', trust_langs: '6 languages', trust_notmed: 'Not a medical service',
      feat_eyebrow: 'What it does', feat_h2: "Everything your protocol needs — nothing it doesn't.",
      feat_sub: 'Built for people running medication, injectable, and supplement routines who want an honest record and clear numbers.',
      f1_t: 'Dose &amp; protocol tracking', f1_d: 'Log every dose, set your schedule, and keep a clean history. Optional reminders for your schedule.',
      f2_t: 'Vials &amp; syringe units', f2_d: 'Track vial supply and reconstitution. You enter the dose. The app shows the units on the syringe.',
      f3_t: 'Bloodwork journal + AI scan', f3_d: 'Snap or upload a lab report and DoseTrace pulls your numbers into your journal — in any language. Premium adds a chart for each marker over time. It organizes; it never interprets.', f3_tag: '3 free scans a month',
      f4_t: 'Energy &amp; protein estimate', f4_d: 'Estimate your daily calories and protein from your own stats, then run a reality check against real results.',
      f5_t: 'Estimated amount in the body (Premium)', f5_d: 'See how your logged doses stack up over time from published half-lives. A math estimate — never a measurement.',
      f6_t: 'Private by default', f6_d: 'Your data syncs securely to your private account so it is backed up and comes back on a new phone. No ads. Your health data is never sold and never shared with advertisers.',
      f7_t: 'Measurements diary', f7_d: 'Record blood glucose, blood pressure and pulse, or any other measure with the name and unit you choose, exactly as you type it. Tie a measurement to a medicine if you like. The diary only keeps what you type: it does not interpret your measurements.', f8_t: 'Insulin, in units', f8_d: 'Log each insulin application as the units you type and, if you like, a glucose reading and a note. The app does not calculate a dose, and insulin stays out of “Estimated amount in the body”.', f9_t: 'Home-screen widget', f9_d: 'See your next dose, today’s doses or your vial on the home screen and the lock screen. The compound name stays hidden unless you choose to show it. The widget sends nothing off your phone.',
      screens_eyebrow: 'A closer look', screens_h2: 'Calm, clear, and quick to read.', screens_sub: 'Swipe through the app.',
      cap0: 'Estimated amount in the body (Premium)', cap1: 'Every dose today, at a glance', cap2: 'Your syringe, in units and ml', cap3: 'Your real numbers (Premium)', cap4: 'Every lab result on one chart (Premium)', cap5: 'Log meals in your own words — free for 7 days from first use, then Premium', cap6: 'Check your reminders are on', cap7: 'Your measurements, day by day', cap8: 'Your next dose on the home screen',
      priv_eyebrow: 'Privacy', priv_h2: 'Your data stays yours.',
      priv_lead: 'Your data syncs, encrypted, to your private account, so it is backed up and comes back when you sign in on a new phone. The app also works offline.',
      priv_c1: '<b>Synced to your private account</b> — encrypted in transit and at rest.',
      priv_c2: '<b>Works offline</b> — what you log syncs when you reconnect.',
      priv_c3: '<b>No ads, ever</b> — we never sell your health data or share it with advertisers.',
      priv_c4: '<b>Delete everything anytime</b>, right from the app.',
      priv_stat: 'Never<span> sold or shared</span>',
      priv_ads: 'Ads', priv_sold: 'Data sold', priv_langs: 'Languages',
      priv_readfull: 'Read the full <a href="/privacy-policy" style="color:var(--accent);text-decoration:underline;text-underline-offset:2px;">Privacy Policy</a>.',
      honest_badge: 'Honest by design', honest_h2: 'A journal, not a manual — and not a medical service.',
      honest_p: 'DoseTrace never gives advice, never diagnoses, and never tells you what to take. You record what you choose; it organizes it and shows the numbers. For any medical question, talk to a qualified professional. Its estimates use published, peer-reviewed formulas.',
      pricing_eyebrow: 'Pricing', pricing_h2: 'Free to start. Premium when you want more.', pricing_sub: 'The essentials are free forever. Premium unlocks the power features — with a free trial.',
      free_name: 'Free', free_sub: 'Everything you need to track a protocol.',
      free_1: 'Units on the syringe', free_2: '1 active protocol', free_3: 'Dose log &amp; vial tracker', free_4: 'Reminders', free_5: 'Lab &amp; vaccine journals', free_6: 'Energy &amp; protein estimate', free_7: '3 free AI scans a month', free_8: 'Cloud backup &amp; sync', free_9: 'Measurements diary',
      prem_pill: 'Free trial', prem_name: 'Premium', prem_sub: 'For serious, long-running protocols.',
      prem_1: 'Everything in Free', prem_2: 'Unlimited protocols', prem_3: 'More AI scans of labs, vaccines &amp; vials — photo or PDF, any language', prem_4: 'Labs &amp; vaccines PDF to keep or share (CSV export is free)', prem_5: 'Reality-check &amp; progress tracking', prem_7: 'Priority support', prem_8: 'Estimated amount in the body',
      prem_note: 'Monthly, annual, or one-time lifetime. Cancel anytime.',
      faq_eyebrow: 'Questions', faq_h2: 'Frequently asked',
      q1_q: 'Is DoseTrace free?', q1_a: 'Yes. Dose tracking, reminders, 1 active protocol, units on the syringe, the energy &amp; protein estimate, lab &amp; vaccine journals, a measurements diary, cloud sync, and 3 AI scans a month are all free. Premium unlocks unlimited protocols, more AI scans, the labs &amp; vaccines PDF, and progress tracking — with a free trial.',
      q2_q: 'Is my data private?', q2_a: 'Your data syncs, encrypted in transit and at rest, to your private account, and the app works offline. There are no ads, and your health data is never sold or shared with advertisers. You can delete everything from the app at any time.',
      q3_q: 'Does it give medical advice?', q3_a: 'No. DoseTrace is a journal, not a manual. It organizes what you enter and shows the numbers — it never interprets results, diagnoses, or recommends what to take. For any medical question, consult a qualified professional.',
      q4_q: 'What can I track?', q4_a: 'Medications, injectables, and supplements: doses, schedules, vials and supply, bloodwork and labs over time, vaccines, a measurements diary (insulin, blood glucose, blood pressure, and other measures you name), plus energy/protein estimates and “Estimated amount in the body” from your logged doses (Premium).',
      q5_q: 'How does the AI lab scan work?', q5_a: "Upload or photograph a lab report — in any language — and DoseTrace extracts the values into your journal; Premium adds a chart for each marker over time. It reads the numbers off the page; it doesn't interpret them. The free plan includes 3 scans a month; Premium includes more.",
      q6_q: 'Which platforms and languages?', q6_a: 'iPhone and Android, in 6 languages: English, Spanish, Portuguese, French, German, and Italian.',
      cta_h2: 'Start tracking — privately.', cta_p: 'Free on iPhone and Android. Your protocols, labs, and body in one honest journal.',
      f_tagline: 'Track today, a healthier tomorrow', f_blurb: 'A private journal for your protocols, labs, and body. Built by Outcom.',
      f_product: 'Product', f_getapp: 'Get the app', f_company: 'Company', f_privacypolicy: 'Privacy Policy', f_affiliates: 'Affiliate program', f_affiliates_href: '/affiliates',
      f_bottom1: '© <span id="year">2026</span> DoseTrace — a product of Outcom. All rights reserved.',
      f_bottom2: 'Not a medical service. For any medical question, consult a qualified professional.'
    },

    es: {
      nav_account: 'Mi cuenta',
      nav_features: 'Funciones', nav_screens: 'Pantallas', nav_privacy: 'Privacidad', nav_pricing: 'Precios', nav_faq: 'Preguntas', nav_cta: 'Descargar la app',
      hero_eyebrow: 'iPhone y Android',
      hero_h1: 'Controla cada protocolo con <span class="grad">claridad</span>. Mantén tus datos privados.',
      hero_lead: 'DoseTrace es un diario privado para medicamentos, inyectables y suplementos. Registra dosis e insulina, anota tu glucosa y tu presión arterial, ve las unidades en la jeringa para la dosis que indicaste, controla viales y registra tus análisis — sincronizado de forma segura con tu cuenta privada.',
      hero_tagline: 'Un diario, no un manual: nunca interpreta ni aconseja.',
      hero_note: 'Gratis · Sin anuncios · Tus datos nunca se venden',
      dl_free: 'Gratis', dl_noads: 'Sin anuncios', dl_private: 'Tus datos nunca se venden', dl_code_label: 'Tu código de referido', dl_copy: 'Copiar código', dl_copied: 'Copiado', dl_code_help: 'Después de instalar, pega este código en la app.', dl_qr_title: '¿En el ordenador?', dl_qr_text: 'Apunta la cámara del móvil a este código para abrir esta página en el teléfono.',
      dl_code_auto: 'Código copiado. Al abrir la app, toca Pegar.', dl_title: 'Descarga DoseTrace', dl_more: 'Conoce la app', dl_home: 'Inicio',
      sb_get_small: 'Descárgala en el', sb_play_small: 'Disponible en',
      trust_private: 'Privado por defecto', trust_offline: 'Sincronización cifrada', trust_noads: 'Sin anuncios, nunca se vende', trust_langs: '6 idiomas', trust_notmed: 'No es un servicio médico',
      feat_eyebrow: 'Qué hace', feat_h2: 'Todo lo que tu protocolo necesita — nada de más.',
      feat_sub: 'Creada para quienes siguen rutinas de medicamentos, inyectables y suplementos y quieren un registro honesto y cifras claras.',
      f1_t: 'Registro de dosis y protocolos', f1_d: 'Registra cada dosis, define tu calendario y mantén un historial claro. Recordatorios opcionales para tu calendario.',
      f2_t: 'Viales y unidades de jeringa', f2_d: 'Controla el suministro y la reconstitución de viales. Indicas la dosis. La app muestra las unidades en la jeringa.',
      f3_t: 'Diario de análisis + escaneo con IA', f3_d: 'Fotografía o sube un análisis y DoseTrace pasa tus valores a tu diario — en cualquier idioma. Premium añade un gráfico de cada marcador en el tiempo. Los organiza; nunca los interpreta.', f3_tag: '3 escaneos gratis al mes',
      f4_t: 'Estimación de energía y proteína', f4_d: 'Estima tus calorías y proteína diarias a partir de tus datos y compáralas con tus cifras reales.',
      f5_t: 'Cantidad estimada en el cuerpo (Premium)', f5_d: 'Observa cómo se acumulan tus dosis con el tiempo según vidas medias publicadas. Una estimación matemática — nunca una medición.',
      f6_t: 'Privado por defecto', f6_d: 'Tus datos se sincronizan de forma segura con tu cuenta privada para tener copia de seguridad que vuelve en un teléfono nuevo. Sin anuncios. Tus datos de salud nunca se venden ni se comparten con anunciantes.',
      f7_t: 'Diario de mediciones', f7_d: 'Registra glucosa, presión arterial y pulso, u otra medida con el nombre y la unidad que elijas, tal como la escribas. Si quieres, une una medición a un medicamento. El diario solo guarda lo que escribes: no interpreta tus mediciones.', f8_t: 'Insulina, en unidades', f8_d: 'Registra cada aplicación de insulina con las unidades que escribas y, si quieres, una glucosa y una nota. La app no calcula dosis, y la insulina queda fuera de «Cantidad estimada en el cuerpo».', f9_t: 'Widget en la pantalla de inicio', f9_d: 'Mira tu próxima dosis, las dosis de hoy o tu vial en la pantalla de inicio y en la de bloqueo. El nombre del compuesto queda oculto, salvo que elijas mostrarlo. El widget no envía nada fuera de tu teléfono.',
      screens_eyebrow: 'Una mirada de cerca', screens_h2: 'Tranquila, clara y fácil de leer.', screens_sub: 'Desliza por la app.',
      cap0: 'Cantidad estimada en el cuerpo (Premium)', cap1: 'Las dosis del día de un vistazo', cap2: 'Tu jeringa, en unidades y ml', cap3: 'Tus cifras reales (Premium)', cap4: 'Todos tus análisis en un gráfico (Premium)', cap5: 'Registra comidas con tus palabras — gratis 7 días desde el primer uso, luego Premium', cap6: 'Comprueba que tus recordatorios estén activos', cap7: 'Tus mediciones, día a día', cap8: 'Tu próxima dosis en la pantalla de inicio',
      priv_eyebrow: 'Privacidad', priv_h2: 'Tus datos siguen siendo tuyos.',
      priv_lead: 'Tus datos se sincronizan, cifrados, con tu cuenta privada — para tener copia de seguridad que vuelve cuando inicias sesión en un teléfono nuevo. La app también funciona sin conexión.',
      priv_c1: '<b>Sincronizado con tu cuenta privada</b> — cifrado en tránsito y en reposo.',
      priv_c2: '<b>Funciona sin conexión</b> — lo que registras se sincroniza al reconectar.',
      priv_c3: '<b>Nunca hay anuncios</b> — jamás vendemos tus datos de salud ni los compartimos con anunciantes.',
      priv_c4: '<b>Borra todo cuando quieras</b>, desde la propia app.',
      priv_stat: 'Nunca<span> vendidos ni compartidos</span>',
      priv_ads: 'Anuncios', priv_sold: 'Datos vendidos', priv_langs: 'Idiomas',
      priv_readfull: 'Lee la <a href="/privacy-policy" style="color:var(--accent);text-decoration:underline;text-underline-offset:2px;">Política de Privacidad</a> completa.',
      honest_badge: 'Honesta por diseño', honest_h2: 'Un diario, no un manual — ni un servicio médico.',
      honest_p: 'DoseTrace nunca da consejos, nunca diagnostica y nunca te dice qué tomar. Tú registras lo que eliges; ella lo organiza y muestra las cifras. Para cualquier duda médica, habla con un profesional cualificado. Sus estimaciones usan fórmulas publicadas y revisadas por pares.',
      pricing_eyebrow: 'Precios', pricing_h2: 'Gratis para empezar. Premium cuando quieras más.', pricing_sub: 'Lo esencial es gratis para siempre. Premium desbloquea las funciones avanzadas — con prueba gratuita.',
      free_name: 'Gratis', free_sub: 'Todo lo necesario para seguir un protocolo.',
      free_1: 'Unidades en la jeringa', free_2: '1 protocolo activo', free_3: 'Registro de dosis y viales', free_4: 'Recordatorios', free_5: 'Diarios de análisis y vacunas', free_6: 'Estimación de energía y proteína', free_7: '3 escaneos con IA gratis al mes', free_8: 'Copia y sincronización en la nube', free_9: 'Diario de mediciones',
      prem_pill: 'Prueba gratis', prem_name: 'Premium', prem_sub: 'Para protocolos serios y prolongados.',
      prem_1: 'Todo lo de Gratis', prem_2: 'Protocolos ilimitados', prem_3: 'Más escaneos con IA de análisis, vacunas y viales — foto o PDF, cualquier idioma', prem_4: 'PDF de análisis y vacunas para guardar o compartir (la exportación CSV es gratis)', prem_5: 'Tus cifras reales y seguimiento del progreso', prem_7: 'Soporte prioritario', prem_8: 'Cantidad estimada en el cuerpo',
      prem_note: 'Mensual, anual o pago único de por vida. Cancela cuando quieras.',
      faq_eyebrow: 'Preguntas', faq_h2: 'Preguntas frecuentes',
      q1_q: '¿DoseTrace es gratis?', q1_a: 'Sí. El registro de dosis, los recordatorios, 1 protocolo activo, las unidades en la jeringa, la estimación de energía y proteína, los diarios de análisis y vacunas, el diario de mediciones, la sincronización en la nube y 3 escaneos con IA al mes son gratis. Premium desbloquea protocolos ilimitados, más escaneos, el PDF de análisis y vacunas y seguimiento del progreso — con prueba gratuita.',
      q2_q: '¿Mis datos son privados?', q2_a: 'Tus datos se sincronizan, cifrados en tránsito y en reposo, con tu cuenta privada, y la app funciona sin conexión. No hay anuncios y tus datos de salud nunca se venden ni se comparten con anunciantes. Puedes borrarlo todo desde la app cuando quieras.',
      q3_q: '¿Da consejos médicos?', q3_a: 'No. DoseTrace es un diario, no un manual. Organiza lo que introduces y muestra las cifras — nunca interpreta resultados, diagnostica ni recomienda qué tomar. Para cualquier duda médica, consulta a un profesional cualificado.',
      q4_q: '¿Qué puedo registrar?', q4_a: 'Medicamentos, inyectables y suplementos: dosis, calendarios, viales y suministro, análisis de sangre a lo largo del tiempo, vacunas, un diario de mediciones (insulina, glucosa, presión arterial y otras medidas que nombras tú), además de estimaciones de energía/proteína y «Cantidad estimada en el cuerpo» a partir de tus dosis (Premium).',
      q5_q: '¿Cómo funciona el escaneo con IA?', q5_a: 'Sube o fotografía un análisis — en cualquier idioma — y DoseTrace extrae los valores a tu diario; Premium añade un gráfico de cada marcador en el tiempo. Lee los números de la página; no los interpreta. El plan gratis incluye 3 escaneos al mes; Premium incluye más.',
      q6_q: '¿Qué plataformas e idiomas?', q6_a: 'iPhone y Android, en 6 idiomas: inglés, español, portugués, francés, alemán e italiano.',
      cta_h2: 'Empieza a registrar — en privado.', cta_p: 'Gratis en iPhone y Android. Tus protocolos, análisis y cuerpo en un diario honesto.',
      f_tagline: 'Registra hoy, un mañana más saludable', f_blurb: 'Un diario privado para tus protocolos, análisis y cuerpo. Creada por Outcom.',
      f_product: 'Producto', f_getapp: 'Descargar la app', f_company: 'Empresa', f_privacypolicy: 'Política de Privacidad', f_affiliates: 'Programa de afiliados', f_affiliates_href: '/affiliates',
      f_bottom1: '© <span id="year">2026</span> DoseTrace — un producto de Outcom. Todos los derechos reservados.',
      f_bottom2: 'No es un servicio médico. Para cualquier duda médica, consulta a un profesional cualificado.'
    },

    pt: {
      nav_account: 'Minha conta',
      nav_features: 'Recursos', nav_screens: 'Telas', nav_privacy: 'Privacidade', nav_pricing: 'Preços', nav_faq: 'Perguntas', nav_cta: 'Baixar o app',
      hero_eyebrow: 'iPhone e Android',
      hero_h1: 'Acompanhe cada protocolo com <span class="grad">clareza</span>. Mantenha seus dados privados.',
      hero_lead: 'DoseTrace é um diário privado para medicamentos, injetáveis e suplementos. Registre doses e insulina, anote sua glicemia e sua pressão arterial, veja as unidades na seringa para a dose que você digitou, controle frascos e acompanhe seus exames — sincronizado com segurança com a sua conta privada.',
      hero_tagline: 'Um diário, não um manual: nunca interpreta nem aconselha.',
      hero_note: 'Grátis · Sem anúncios · Seus dados nunca são vendidos',
      dl_free: 'Grátis', dl_noads: 'Sem anúncios', dl_private: 'Seus dados nunca são vendidos', dl_code_label: 'Seu código de indicação', dl_copy: 'Copiar código', dl_copied: 'Copiado', dl_code_help: 'Depois de instalar, cole este código no app.', dl_qr_title: 'No computador?', dl_qr_text: 'Aponte a câmera do celular para este código e a página abre no celular.',
      dl_code_auto: 'Código copiado. Ao abrir o app, toque em Colar.', dl_title: 'Baixe o DoseTrace', dl_more: 'Conhecer o aplicativo', dl_home: 'Início',
      sb_get_small: 'Baixar na', sb_play_small: 'Disponível no',
      trust_private: 'Privado por padrão', trust_offline: 'Sincronização cifrada', trust_noads: 'Sem anúncios, nunca vendido', trust_langs: '6 idiomas', trust_notmed: 'Não é um serviço médico',
      feat_eyebrow: 'O que ele faz', feat_h2: 'Tudo o que seu protocolo precisa — nada além.',
      feat_sub: 'Feito para quem segue rotinas de medicamentos, injetáveis e suplementos e quer um registro honesto e números claros.',
      f1_t: 'Registro de doses e protocolos', f1_d: 'Registre cada dose, defina seu cronograma e mantenha um histórico limpo. Lembretes opcionais para o seu cronograma.',
      f2_t: 'Frascos e unidades na seringa', f2_d: 'Controle o estoque e a reconstituição dos frascos. Você digita a dose. O app mostra as unidades na seringa.',
      f3_t: 'Diário de exames + leitura com IA', f3_d: 'Fotografe ou envie um exame e o DoseTrace passa seus números para o seu diário — em qualquer idioma. O Premium acrescenta um gráfico de cada marcador ao longo do tempo. Ele organiza; nunca interpreta.', f3_tag: '3 leituras grátis por mês',
      f4_t: 'Estimativa de energia e proteína', f4_d: 'Estime suas calorias e proteína diárias a partir dos seus dados e compare com seus números reais.',
      f5_t: 'Quantidade estimada no corpo (Premium)', f5_d: 'Veja como suas doses se acumulam ao longo do tempo com base em meias-vidas publicadas. Uma estimativa matemática — nunca uma medição.',
      f6_t: 'Privado por padrão', f6_d: 'Seus dados são sincronizados com segurança para sua conta privada, com cópia de segurança que volta em um aparelho novo. Sem anúncios. Seus dados de saúde nunca são vendidos nem compartilhados com anunciantes.',
      f7_t: 'Diário de medições', f7_d: 'Registre glicemia, pressão arterial e pulso, ou qualquer outra medida com o nome e a unidade que você escolher, exatamente como digitar. Se quiser, ligue uma medição a um medicamento. O diário apenas guarda o que você digita: não interpreta suas medições.', f8_t: 'Insulina, em unidades', f8_d: 'Registre cada aplicação de insulina com as unidades que você digitar e, se quiser, uma glicemia e uma anotação. O app não calcula dose, e a insulina fica fora de “Quantidade estimada no corpo”.', f9_t: 'Widget na tela inicial', f9_d: 'Veja sua próxima dose, as doses de hoje ou seu frasco na tela inicial e na tela de bloqueio. O nome do composto fica escondido, a menos que você escolha mostrá-lo. O widget não envia nada para fora do seu celular.',
      screens_eyebrow: 'De perto', screens_h2: 'Calmo, claro e rápido de ler.', screens_sub: 'Deslize pelo app.',
      cap0: 'Quantidade estimada no corpo (Premium)', cap1: 'As doses do dia num relance', cap2: 'Sua seringa, em unidades e ml', cap3: 'Seus números reais (Premium)', cap4: 'Todos os exames num só gráfico (Premium)', cap5: 'Registre refeições com suas palavras — grátis por 7 dias a partir do primeiro uso, depois Premium', cap6: 'Verifique se seus lembretes estão ligados', cap7: 'Suas medições, dia a dia', cap8: 'Sua próxima dose na tela inicial',
      priv_eyebrow: 'Privacidade', priv_h2: 'Seus dados continuam seus.',
      priv_lead: 'Seus dados são sincronizados, criptografados, com sua conta privada — com cópia de segurança que volta quando você entra em um aparelho novo. O app também funciona sem internet.',
      priv_c1: '<b>Sincronizado com sua conta privada</b> — criptografado no envio e no armazenamento.',
      priv_c2: '<b>Funciona sem internet</b> — o que você registra sincroniza quando a conexão volta.',
      priv_c3: '<b>Nunca há anúncios</b> — jamais vendemos seus dados de saúde nem os compartilhamos com anunciantes.',
      priv_c4: '<b>Apague tudo quando quiser</b>, direto no app.',
      priv_stat: 'Nunca<span> vendidos ou compartilhados</span>',
      priv_ads: 'Anúncios', priv_sold: 'Dados vendidos', priv_langs: 'Idiomas',
      priv_readfull: 'Leia a <a href="/privacy-policy" style="color:var(--accent);text-decoration:underline;text-underline-offset:2px;">Política de Privacidade</a> completa.',
      honest_badge: 'Honesto por princípio', honest_h2: 'Um diário, não um manual — nem um serviço médico.',
      honest_p: 'O DoseTrace nunca dá conselhos, nunca diagnostica e nunca diz o que você deve tomar. Você registra o que escolhe; ele organiza e mostra os números. Para qualquer dúvida médica, fale com um profissional qualificado. Suas estimativas usam fórmulas publicadas e revisadas por pares.',
      pricing_eyebrow: 'Preços', pricing_h2: 'Grátis para começar. Premium quando quiser mais.', pricing_sub: 'O essencial é grátis para sempre. O Premium libera os recursos avançados — com teste grátis.',
      free_name: 'Grátis', free_sub: 'Tudo o que você precisa para acompanhar um protocolo.',
      free_1: 'Unidades na seringa', free_2: '1 protocolo ativo', free_3: 'Registro de doses e frascos', free_4: 'Lembretes', free_5: 'Diários de exames e vacinas', free_6: 'Estimativa de energia e proteína', free_7: '3 leituras com IA grátis por mês', free_8: 'Backup e sincronização na nuvem', free_9: 'Diário de medições',
      prem_pill: 'Teste grátis', prem_name: 'Premium', prem_sub: 'Para protocolos sérios e de longo prazo.',
      prem_1: 'Tudo do Grátis', prem_2: 'Protocolos ilimitados', prem_3: 'Mais leituras com IA de exames, vacinas e frascos — foto ou PDF, qualquer idioma', prem_4: 'PDF de exames e vacinas para guardar ou compartilhar (a exportação CSV é grátis)', prem_5: 'Seus números reais e acompanhamento do progresso', prem_7: 'Suporte prioritário', prem_8: 'Quantidade estimada no corpo',
      prem_note: 'Mensal, anual ou vitalício em pagamento único. Cancele quando quiser.',
      faq_eyebrow: 'Perguntas', faq_h2: 'Perguntas frequentes',
      q1_q: 'O DoseTrace é grátis?', q1_a: 'Sim. Registro de doses, lembretes, 1 protocolo ativo, unidades na seringa, estimativa de energia e proteína, diários de exames e vacinas, o diário de medições, sincronização na nuvem e 3 leituras com IA por mês são grátis. O Premium libera protocolos ilimitados, mais leituras, o PDF de exames e vacinas e acompanhamento — com teste grátis.',
      q2_q: 'Meus dados são privados?', q2_a: 'Seus dados são sincronizados, criptografados no envio e no armazenamento, com sua conta privada, e o app funciona sem internet. Não há anúncios e seus dados de saúde nunca são vendidos nem compartilhados com anunciantes. Você pode apagar tudo pelo app quando quiser.',
      q3_q: 'Ele dá conselhos médicos?', q3_a: 'Não. O DoseTrace é um diário, não um manual. Ele organiza o que você insere e mostra os números — nunca interpreta resultados, diagnostica ou recomenda o que tomar. Para qualquer dúvida médica, consulte um profissional qualificado.',
      q4_q: 'O que posso acompanhar?', q4_a: 'Medicamentos, injetáveis e suplementos: doses, cronogramas, frascos e estoque, exames ao longo do tempo, vacinas, um diário de medições (insulina, glicemia, pressão arterial e outras medidas que você nomeia), além de estimativas de energia/proteína e “Quantidade estimada no corpo” a partir das suas doses (Premium).',
      q5_q: 'Como funciona a leitura com IA?', q5_a: 'Envie ou fotografe um exame — em qualquer idioma — e o DoseTrace extrai os valores para o seu diário; o Premium acrescenta um gráfico de cada marcador ao longo do tempo. Ele lê os números da página; não os interpreta. O plano grátis inclui 3 leituras por mês; o Premium inclui mais.',
      q6_q: 'Quais plataformas e idiomas?', q6_a: 'iPhone e Android, em 6 idiomas: inglês, espanhol, português, francês, alemão e italiano.',
      cta_h2: 'Comece a registrar — com privacidade.', cta_p: 'Grátis no iPhone e Android. Seus protocolos, exames e corpo em um diário honesto.',
      f_tagline: 'Registre hoje, um amanhã mais saudável', f_blurb: 'Um diário privado para seus protocolos, exames e corpo. Feito pela Outcom.',
      f_product: 'Produto', f_getapp: 'Baixar o app', f_company: 'Empresa', f_privacypolicy: 'Política de Privacidade', f_affiliates: 'Programa de divulgadores', f_affiliates_href: '/divulgadores',
      f_bottom1: '© <span id="year">2026</span> DoseTrace — um produto da Outcom. Todos os direitos reservados.',
      f_bottom2: 'Não é um serviço médico. Para qualquer dúvida médica, consulte um profissional qualificado.'
    },

    fr: {
      nav_account: 'Mon compte',
      nav_features: 'Fonctions', nav_screens: 'Écrans', nav_privacy: 'Confidentialité', nav_pricing: 'Tarifs', nav_faq: 'FAQ', nav_cta: "Obtenir l'app",
      hero_eyebrow: 'iPhone et Android',
      hero_h1: 'Suivez chaque protocole avec <span class="grad">clarté</span>. Gardez vos données privées.',
      hero_lead: 'DoseTrace est un journal privé pour les médicaments, les injectables et les compléments. Enregistrez les doses et l’insuline, notez votre glycémie et votre tension artérielle, voyez les unités sur la seringue pour la dose saisie, suivez les flacons et consignez vos analyses — synchronisé en toute sécurité avec votre compte privé.',
      hero_tagline: "Un journal, pas un manuel : jamais d’interprétation ni de conseil.",
      hero_note: 'Gratuit · Sans publicité · Vos données ne sont jamais vendues',
      dl_free: 'Gratuit', dl_noads: 'Sans publicité', dl_private: 'Vos données ne sont jamais vendues', dl_code_label: 'Votre code de parrainage', dl_copy: 'Copier le code', dl_copied: 'Copié', dl_code_help: 'Après l’installation, collez ce code dans l’app.', dl_qr_title: 'Sur ordinateur ?', dl_qr_text: 'Visez ce code avec l’appareil photo du téléphone pour ouvrir cette page sur le téléphone.',
      dl_code_auto: 'Code copié. À l’ouverture de l’app, touchez Coller.', dl_title: 'Téléchargez DoseTrace', dl_more: 'Découvrir l’app', dl_home: 'Accueil',
      sb_get_small: 'Télécharger dans', sb_play_small: 'Disponible sur',
      trust_private: 'Privé par défaut', trust_offline: 'Synchro chiffrée', trust_noads: 'Sans pub, jamais vendu', trust_langs: '6 langues', trust_notmed: "Pas un service médical",
      feat_eyebrow: 'Ce qu’elle fait', feat_h2: "Tout ce dont votre protocole a besoin — rien de superflu.",
      feat_sub: 'Conçue pour celles et ceux qui suivent des routines de médicaments, d’injectables et de compléments et veulent un suivi honnête et des chiffres clairs.',
      f1_t: 'Suivi des doses et protocoles', f1_d: "Enregistrez chaque dose, définissez votre calendrier et gardez un historique clair. Des rappels optionnels pour votre calendrier.",
      f2_t: 'Flacons et unités de seringue', f2_d: "Suivez le stock et la reconstitution des flacons. Vous saisissez la dose. L’app affiche les unités sur la seringue.",
      f3_t: 'Journal d’analyses + scan IA', f3_d: 'Photographiez ou importez une analyse et DoseTrace reporte vos valeurs dans votre journal — dans n’importe quelle langue. Premium ajoute un graphique par marqueur dans le temps. Il organise ; il n’interprète jamais.', f3_tag: '3 scans offerts/mois',
      f4_t: 'Estimation d’énergie et de protéines', f4_d: 'Estimez vos calories et protéines quotidiennes à partir de vos données, puis comparez-les à vos vrais chiffres.',
      f5_t: 'Quantité estimée dans le corps (Premium)', f5_d: "Voyez comment vos doses s’accumulent dans le temps selon des demi-vies publiées. Une estimation mathématique — jamais une mesure.",
      f6_t: 'Privé par défaut', f6_d: "Vos données sont synchronisées en toute sécurité vers votre compte privé, avec une sauvegarde qui revient sur un nouveau téléphone. Sans pub. Vos données de santé ne sont jamais vendues ni partagées avec des annonceurs.",
      f7_t: 'Journal de mesures', f7_d: 'Notez votre glycémie, votre tension artérielle et votre pouls, ou toute autre mesure avec le nom et l’unité de votre choix, exactement comme vous la saisissez. Si vous le souhaitez, associez une mesure à un médicament. Le journal garde seulement ce que vous saisissez : il n’interprète pas vos mesures.', f8_t: 'Insuline, en unités', f8_d: 'Enregistrez chaque injection d’insuline avec les unités que vous saisissez et, si vous le souhaitez, une glycémie et une note. L’appli ne calcule aucune dose, et l’insuline reste en dehors de « Quantité estimée dans le corps ».', f9_t: 'Widget sur l’écran d’accueil', f9_d: 'Voyez votre prochaine dose, les doses du jour ou votre flacon sur l’écran d’accueil et l’écran verrouillé. Le nom du composé reste masqué, sauf si vous choisissez de l’afficher. Le widget n’envoie rien hors de votre téléphone.',
      screens_eyebrow: 'De plus près', screens_h2: 'Calme, clair et rapide à lire.', screens_sub: "Faites défiler l’app.",
      cap0: 'Quantité estimée dans le corps (Premium)', cap1: "Les doses du jour en un coup d'œil", cap2: 'Votre seringue, en unités et ml', cap3: 'Vos vrais chiffres (Premium)', cap4: 'Toutes vos analyses sur un graphique (Premium)', cap5: 'Notez vos repas avec vos mots — gratuit 7 jours dès la première utilisation, puis Premium', cap6: 'Vérifiez que vos rappels sont actifs', cap7: 'Vos mesures, jour après jour', cap8: 'Votre prochaine dose sur l’écran d’accueil',
      priv_eyebrow: 'Confidentialité', priv_h2: 'Vos données restent les vôtres.',
      priv_lead: 'Vos données sont synchronisées, chiffrées, avec votre compte privé — pour être sauvegardées et revenir quand vous vous connectez sur un nouveau téléphone. L’app fonctionne aussi hors ligne.',
      priv_c1: '<b>Synchronisé avec votre compte privé</b> — chiffré en transit et au repos.',
      priv_c2: '<b>Fonctionne hors ligne</b> — ce que vous notez se synchronise au retour du réseau.',
      priv_c3: '<b>Jamais de publicité</b> — nous ne vendons jamais vos données de santé et ne les partageons pas avec des annonceurs.',
      priv_c4: '<b>Supprimez tout quand vous voulez</b>, depuis l’app.',
      priv_stat: 'Jamais<span> vendues ni partagées</span>',
      priv_ads: 'Publicités', priv_sold: 'Données vendues', priv_langs: 'Langues',
      priv_readfull: 'Lisez la <a href="/privacy-policy" style="color:var(--accent);text-decoration:underline;text-underline-offset:2px;">Politique de confidentialité</a> complète.',
      honest_badge: 'Honnête par conception', honest_h2: 'Un journal, pas un manuel — ni un service médical.',
      honest_p: "DoseTrace ne donne jamais de conseils, ne diagnostique jamais et ne vous dit jamais quoi prendre. Vous notez ce que vous choisissez ; il l’organise et affiche les chiffres. Pour toute question médicale, parlez à un professionnel qualifié. Ses estimations reposent sur des formules publiées et évaluées par des pairs.",
      pricing_eyebrow: 'Tarifs', pricing_h2: 'Gratuit pour commencer. Premium quand vous en voulez plus.', pricing_sub: "L’essentiel est gratuit pour toujours. Premium débloque les fonctions avancées — avec un essai gratuit.",
      free_name: 'Gratuit', free_sub: 'Tout le nécessaire pour suivre un protocole.',
      free_1: 'Unités sur la seringue', free_2: '1 protocole actif', free_3: 'Journal des doses et flacons', free_4: 'Rappels', free_5: 'Journaux d’analyses et de vaccins', free_6: 'Estimation d’énergie et protéines', free_7: '3 scans IA offerts par mois', free_8: 'Sauvegarde et synchro cloud', free_9: 'Journal de mesures',
      prem_pill: 'Essai gratuit', prem_name: 'Premium', prem_sub: 'Pour des protocoles sérieux et durables.',
      prem_1: 'Tout le Gratuit', prem_2: 'Protocoles illimités', prem_3: 'Plus de scans IA d’analyses, vaccins et flacons — photo ou PDF, toute langue', prem_4: 'PDF des analyses et vaccins à garder ou partager (l’export CSV est gratuit)', prem_5: 'Vos vrais chiffres et suivi des progrès', prem_7: 'Support prioritaire', prem_8: 'Quantité estimée dans le corps',
      prem_note: 'Mensuel, annuel ou à vie en un paiement. Annulable à tout moment.',
      faq_eyebrow: 'Questions', faq_h2: 'Questions fréquentes',
      q1_q: 'DoseTrace est-il gratuit ?', q1_a: 'Oui. Le suivi des doses, les rappels, 1 protocole actif, les unités sur la seringue, l’estimation d’énergie et protéines, les journaux d’analyses et vaccins, le journal de mesures, la synchro cloud et 3 scans IA par mois sont gratuits. Premium débloque protocoles illimités, plus de scans, le PDF des analyses et vaccins et suivi des progrès — avec essai gratuit.',
      q2_q: 'Mes données sont-elles privées ?', q2_a: 'Vos données sont synchronisées, chiffrées en transit et au repos, avec votre compte privé, et l’app fonctionne hors ligne. Aucune pub, et vos données de santé ne sont jamais vendues ni partagées avec des annonceurs. Vous pouvez tout supprimer depuis l’app à tout moment.',
      q3_q: 'Donne-t-il des conseils médicaux ?', q3_a: "Non. DoseTrace est un journal, pas un manuel. Il organise ce que vous saisissez et affiche les chiffres — il n’interprète jamais les résultats, ne diagnostique pas et ne recommande pas quoi prendre. Pour toute question médicale, consultez un professionnel qualifié.",
      q4_q: 'Que puis-je suivre ?', q4_a: 'Médicaments, injectables et compléments : doses, calendriers, flacons et stock, analyses dans le temps, vaccins, un journal de mesures (insuline, glycémie, tension artérielle et autres mesures que vous nommez), plus des estimations d’énergie/protéines et « Quantité estimée dans le corps » à partir de vos doses (Premium).',
      q5_q: 'Comment fonctionne le scan IA ?', q5_a: 'Importez ou photographiez une analyse — dans n’importe quelle langue — et DoseTrace extrait les valeurs dans votre journal ; Premium ajoute un graphique par marqueur dans le temps. Il lit les chiffres de la page ; il ne les interprète pas. L’offre gratuite inclut 3 scans par mois ; Premium en inclut davantage.',
      q6_q: 'Quelles plateformes et langues ?', q6_a: 'iPhone et Android, en 6 langues : anglais, espagnol, portugais, français, allemand et italien.',
      cta_h2: 'Commencez à suivre — en privé.', cta_p: 'Gratuit sur iPhone et Android. Vos protocoles, analyses et corps dans un journal honnête.',
      f_tagline: "Suivez aujourd’hui, un demain plus sain", f_blurb: 'Un journal privé pour vos protocoles, analyses et votre corps. Créé par Outcom.',
      f_product: 'Produit', f_getapp: "Obtenir l'app", f_company: 'Entreprise', f_privacypolicy: 'Politique de confidentialité', f_affiliates: 'Programme d’affiliation', f_affiliates_href: '/affiliates',
      f_bottom1: '© <span id="year">2026</span> DoseTrace — un produit d’Outcom. Tous droits réservés.',
      f_bottom2: 'Pas un service médical. Pour toute question médicale, consultez un professionnel qualifié.'
    },

    de: {
      nav_account: 'Mein Konto',
      nav_features: 'Funktionen', nav_screens: 'Ansichten', nav_privacy: 'Datenschutz', nav_pricing: 'Preise', nav_faq: 'FAQ', nav_cta: 'App holen',
      hero_eyebrow: 'iPhone &amp; Android',
      hero_h1: 'Verfolge jedes Protokoll mit <span class="grad">Klarheit</span>. Behalte deine Daten privat.',
      hero_lead: 'DoseTrace ist ein privates Tagebuch für Medikamente, Injektionen und Nahrungsergänzung. Erfasse Dosen und Insulin, notiere Blutzucker und Blutdruck, sieh die Einheiten auf der Spritze für die eingegebene Dosis, verfolge Vials und halte deine Blutwerte fest — sicher mit deinem privaten Konto synchronisiert.',
      hero_tagline: 'Ein Tagebuch, kein Handbuch — nie Deutung, nie Rat.',
      hero_note: 'Kostenlos · Keine Werbung · Deine Daten werden nie verkauft',
      dl_free: 'Kostenlos', dl_noads: 'Keine Werbung', dl_private: 'Deine Daten werden nie verkauft', dl_code_label: 'Dein Empfehlungscode', dl_copy: 'Code kopieren', dl_copied: 'Kopiert', dl_code_help: 'Nach der Installation diesen Code in der App einfügen.', dl_qr_title: 'Am Computer?', dl_qr_text: 'Richte die Handykamera auf diesen Code, um diese Seite auf dem Handy zu öffnen.',
      dl_code_auto: 'Code kopiert. Tippe beim Öffnen der App auf Einsetzen.', dl_title: 'DoseTrace herunterladen', dl_more: 'Die App kennenlernen', dl_home: 'Start',
      sb_get_small: 'Laden im', sb_play_small: 'Jetzt bei',
      trust_private: 'Privat von Haus aus', trust_offline: 'Verschlüsselte Sync', trust_noads: 'Keine Werbung, nie verkauft', trust_langs: '6 Sprachen', trust_notmed: 'Kein medizinischer Dienst',
      feat_eyebrow: 'Was sie kann', feat_h2: 'Alles, was dein Protokoll braucht — nichts, was es nicht braucht.',
      feat_sub: 'Für alle, die Routinen mit Medikamenten, Injektionen und Supplements führen und eine ehrliche Aufzeichnung sowie klare Zahlen wollen.',
      f1_t: 'Dosen- &amp; Protokoll-Tracking', f1_d: 'Erfasse jede Dosis, lege deinen Zeitplan fest und behalte eine saubere Historie. Optionale Erinnerungen für deinen Zeitplan.',
      f2_t: 'Vials &amp; Spritzen-Einheiten', f2_d: 'Verfolge Vial-Vorrat und Rekonstitution. Du gibst die Dosis ein. Die App zeigt die Einheiten auf der Spritze.',
      f3_t: 'Blutbild-Journal + KI-Scan', f3_d: 'Fotografiere oder lade einen Laborbericht hoch, und DoseTrace übernimmt deine Werte in dein Journal — in jeder Sprache. Premium ergänzt ein Diagramm pro Marker über die Zeit. Es ordnet; es interpretiert nie.', f3_tag: '3 Scans/Monat gratis',
      f4_t: 'Energie- &amp; Protein-Schätzung', f4_d: 'Schätze deine täglichen Kalorien und dein Protein aus deinen eigenen Werten und vergleiche sie mit deinen echten Zahlen.',
      f5_t: 'Geschätzte Menge im Körper (Premium)', f5_d: 'Sieh anhand publizierter Halbwertszeiten, wie sich deine Dosen über die Zeit summieren. Eine Schätzung aus Formeln — nie eine Messung.',
      f6_t: 'Privat von Haus aus', f6_d: 'Deine Daten werden sicher mit deinem privaten Konto synchronisiert und gesichert, auch für ein neues Handy. Keine Werbung. Deine Gesundheitsdaten werden nie verkauft und nie an Werbetreibende weitergegeben.',
      f7_t: 'Messwerte-Tagebuch', f7_d: 'Halte Blutzucker, Blutdruck und Puls fest, oder jeden anderen Messwert mit Namen und Einheit deiner Wahl, genau so, wie du ihn eingibst. Auf Wunsch verknüpfst du eine Messung mit einem Medikament. Das Tagebuch speichert nur, was du eingibst: Es deutet deine Messwerte nicht.', f8_t: 'Insulin, in Einheiten', f8_d: 'Erfasse jede Insulingabe mit den Einheiten, die du eingibst, und auf Wunsch mit Blutzucker und Notiz. Die App berechnet keine Dosis, und Insulin bleibt aus „Geschätzte Menge im Körper“ heraus.', f9_t: 'Widget auf dem Startbildschirm', f9_d: 'Sieh deine nächste Dosis, die heutigen Dosen oder dein Vial auf dem Startbildschirm und dem Sperrbildschirm. Der Name des Wirkstoffs bleibt verborgen, solange du ihn nicht einblendest. Das Widget sendet nichts von deinem Handy.',
      screens_eyebrow: 'Aus der Nähe', screens_h2: 'Ruhig, klar und schnell erfassbar.', screens_sub: 'Wisch dich durch die App.',
      cap0: 'Geschätzte Menge im Körper (Premium)', cap1: 'Alle Dosen des Tages auf einen Blick', cap2: 'Deine Spritze, in Einheiten und ml', cap3: 'Deine echten Zahlen (Premium)', cap4: 'Alle Laborwerte in einem Diagramm (Premium)', cap5: 'Mahlzeiten in deinen Worten — 7 Tage ab der ersten Nutzung gratis, dann Premium', cap6: 'Prüfe, ob deine Erinnerungen aktiv sind', cap7: 'Deine Messwerte, Tag für Tag', cap8: 'Deine nächste Dosis auf dem Startbildschirm',
      priv_eyebrow: 'Datenschutz', priv_h2: 'Deine Daten bleiben deine.',
      priv_lead: 'Deine Daten werden verschlüsselt mit deinem privaten Konto synchronisiert, sodass sie gesichert sind und zurückkommen, wenn du dich auf einem neuen Handy anmeldest. Die App funktioniert auch offline.',
      priv_c1: '<b>Mit deinem privaten Konto synchronisiert</b> — verschlüsselt bei Übertragung und Speicherung.',
      priv_c2: '<b>Funktioniert offline</b> — Einträge werden synchronisiert, sobald du wieder online bist.',
      priv_c3: '<b>Niemals Werbung</b> — wir verkaufen deine Gesundheitsdaten nie und geben sie nie an Werbetreibende weiter.',
      priv_c4: '<b>Lösche jederzeit alles</b>, direkt in der App.',
      priv_stat: 'Nie<span> verkauft oder geteilt</span>',
      priv_ads: 'Werbung', priv_sold: 'Verkaufte Daten', priv_langs: 'Sprachen',
      priv_readfull: 'Lies die vollständige <a href="/privacy-policy" style="color:var(--accent);text-decoration:underline;text-underline-offset:2px;">Datenschutzerklärung</a>.',
      honest_badge: 'Ehrlich konzipiert', honest_h2: 'Ein Tagebuch, kein Handbuch — und kein medizinischer Dienst.',
      honest_p: 'DoseTrace gibt nie Ratschläge, stellt nie Diagnosen und sagt dir nie, was du nehmen sollst. Du erfasst, was du wählst; es ordnet es und zeigt die Zahlen. Für jede medizinische Frage sprich mit einer qualifizierten Fachperson. Die Schätzungen beruhen auf publizierten, peer-reviewten Formeln.',
      pricing_eyebrow: 'Preise', pricing_h2: 'Kostenlos starten. Premium, wenn du mehr willst.', pricing_sub: 'Das Wesentliche ist für immer kostenlos. Premium schaltet die Power-Funktionen frei — mit kostenloser Testphase.',
      free_name: 'Kostenlos', free_sub: 'Alles, um ein Protokoll zu führen.',
      free_1: 'Einheiten auf der Spritze', free_2: '1 aktives Protokoll', free_3: 'Dosen-Log &amp; Vial-Tracker', free_4: 'Erinnerungen', free_5: 'Labor- &amp; Impf-Journale', free_6: 'Energie- &amp; Protein-Schätzung', free_7: '3 kostenlose KI-Scans pro Monat', free_8: 'Cloud-Backup &amp; Sync', free_9: 'Messwerte-Tagebuch',
      prem_pill: 'Gratis testen', prem_name: 'Premium', prem_sub: 'Für ernsthafte, langfristige Protokolle.',
      prem_1: 'Alles aus Kostenlos', prem_2: 'Unbegrenzte Protokolle', prem_3: 'Mehr KI-Scans von Labor, Impfungen &amp; Vials — Foto oder PDF, jede Sprache', prem_4: 'PDF von Labor &amp; Impfungen zum Aufbewahren oder Teilen (CSV-Export ist kostenlos)', prem_5: 'Deine echten Zahlen &amp; Fortschritt', prem_7: 'Priorisierter Support', prem_8: 'Geschätzte Menge im Körper',
      prem_note: 'Monatlich, jährlich oder einmalig auf Lebenszeit. Jederzeit kündbar.',
      faq_eyebrow: 'Fragen', faq_h2: 'Häufige Fragen',
      q1_q: 'Ist DoseTrace kostenlos?', q1_a: 'Ja. Dosen-Tracking, Erinnerungen, 1 aktives Protokoll, Einheiten auf der Spritze, die Energie- &amp; Protein-Schätzung, Labor- &amp; Impf-Journale, das Messwerte-Tagebuch, Cloud-Sync und 3 KI-Scans pro Monat sind kostenlos. Premium schaltet unbegrenzte Protokolle, mehr Scans, das PDF von Labor &amp; Impfungen und Fortschritt frei — mit kostenloser Testphase.',
      q2_q: 'Sind meine Daten privat?', q2_a: 'Deine Daten werden, verschlüsselt bei Übertragung und Speicherung, mit deinem privaten Konto synchronisiert, und die App funktioniert offline. Es gibt keine Werbung, und deine Gesundheitsdaten werden nie verkauft oder an Werbetreibende weitergegeben. Du kannst jederzeit alles in der App löschen.',
      q3_q: 'Gibt es medizinische Ratschläge?', q3_a: 'Nein. DoseTrace ist ein Tagebuch, kein Handbuch. Es ordnet, was du eingibst, und zeigt die Zahlen — es interpretiert nie Ergebnisse, diagnostiziert nicht und empfiehlt nicht, was du nehmen sollst. Für jede medizinische Frage wende dich an eine qualifizierte Fachperson.',
      q4_q: 'Was kann ich erfassen?', q4_a: 'Medikamente, Injektionen und Supplements: Dosen, Zeitpläne, Vials und Vorrat, Blutwerte über die Zeit, Impfungen, ein Messwerte-Tagebuch (Insulin, Blutzucker, Blutdruck und weitere Messwerte, die du selbst benennst), dazu Energie-/Protein-Schätzungen und „Geschätzte Menge im Körper“ aus deinen Dosen (Premium).',
      q5_q: 'Wie funktioniert der KI-Scan?', q5_a: 'Lade einen Laborbericht hoch oder fotografiere ihn — in jeder Sprache — und DoseTrace übernimmt die Werte in dein Journal; Premium ergänzt ein Diagramm pro Marker über die Zeit. Es liest die Zahlen von der Seite; es interpretiert sie nicht. Kostenlos sind 3 Scans pro Monat; Premium enthält mehr.',
      q6_q: 'Welche Plattformen und Sprachen?', q6_a: 'iPhone und Android, in 6 Sprachen: Englisch, Spanisch, Portugiesisch, Französisch, Deutsch und Italienisch.',
      cta_h2: 'Fang an zu tracken — privat.', cta_p: 'Kostenlos auf iPhone und Android. Deine Protokolle, Laborwerte und dein Körper in einem ehrlichen Journal.',
      f_tagline: 'Heute erfassen, ein gesünderes Morgen', f_blurb: 'Ein privates Tagebuch für deine Protokolle, Laborwerte und deinen Körper. Von Outcom.',
      f_product: 'Produkt', f_getapp: 'App holen', f_company: 'Unternehmen', f_privacypolicy: 'Datenschutzerklärung', f_affiliates: 'Affiliate-Programm', f_affiliates_href: '/affiliates',
      f_bottom1: '© <span id="year">2026</span> DoseTrace — ein Produkt von Outcom. Alle Rechte vorbehalten.',
      f_bottom2: 'Kein medizinischer Dienst. Für jede medizinische Frage wende dich an eine qualifizierte Fachperson.'
    },

    it: {
      nav_account: 'Il mio account',
      nav_features: 'Funzioni', nav_screens: 'Schermate', nav_privacy: 'Privacy', nav_pricing: 'Prezzi', nav_faq: 'FAQ', nav_cta: "Scarica l'app",
      hero_eyebrow: 'iPhone e Android',
      hero_h1: 'Monitora ogni protocollo con <span class="grad">chiarezza</span>. Mantieni i tuoi dati privati.',
      hero_lead: 'DoseTrace è un diario privato per farmaci, iniettabili e integratori. Registra le dosi e l’insulina, segna glicemia e pressione arteriosa, vedi le unità sulla siringa per la dose inserita, monitora i flaconi e annota le analisi — sincronizzato in sicurezza con il tuo account privato.',
      hero_tagline: 'Un diario, non un manuale: non interpreta né consiglia mai.',
      hero_note: 'Gratis · Nessuna pubblicità · I tuoi dati non si vendono mai',
      dl_free: 'Gratis', dl_noads: 'Nessuna pubblicità', dl_private: 'I tuoi dati non si vendono mai', dl_code_label: 'Il tuo codice invito', dl_copy: 'Copia codice', dl_copied: 'Copiato', dl_code_help: 'Dopo l’installazione, incolla questo codice nell’app.', dl_qr_title: 'Dal computer?', dl_qr_text: 'Inquadra questo codice con la fotocamera del telefono per aprire questa pagina sul telefono.',
      dl_code_auto: 'Codice copiato. All’apertura dell’app, tocca Incolla.', dl_title: 'Scarica DoseTrace', dl_more: 'Scopri l’app', dl_home: 'Home',
      sb_get_small: 'Scarica su', sb_play_small: 'Disponibile su',
      trust_private: 'Privato di default', trust_offline: 'Sincronizzazione cifrata', trust_noads: 'Niente pubblicità, mai venduti', trust_langs: '6 lingue', trust_notmed: 'Non è un servizio medico',
      feat_eyebrow: 'Cosa fa', feat_h2: 'Tutto ciò che serve al tuo protocollo — niente di superfluo.',
      feat_sub: 'Creata per chi segue routine di farmaci, iniettabili e integratori e vuole un registro onesto e numeri chiari.',
      f1_t: 'Registro dosi e protocolli', f1_d: 'Registra ogni dose, imposta il calendario e mantieni uno storico pulito. Promemoria opzionali per il tuo calendario.',
      f2_t: 'Flaconi e unità della siringa', f2_d: 'Monitora scorta e ricostituzione dei flaconi. Inserisci la dose. L’app mostra le unità sulla siringa.',
      f3_t: 'Diario analisi + scansione IA', f3_d: 'Fotografa o carica un referto e DoseTrace riporta i tuoi valori nel tuo diario — in qualsiasi lingua. Premium aggiunge un grafico per ogni marcatore nel tempo. Li organizza; non li interpreta mai.', f3_tag: '3 scansioni gratis al mese',
      f4_t: 'Stima di energia e proteine', f4_d: 'Stima le calorie e le proteine giornaliere dai tuoi dati, poi confrontale con i tuoi numeri reali.',
      f5_t: 'Quantità stimata nel corpo (Premium)', f5_d: 'Guarda come le tue dosi si accumulano nel tempo secondo emivite pubblicate. Una stima matematica — mai una misura.',
      f6_t: 'Privato di default', f6_d: 'I tuoi dati si sincronizzano in sicurezza con il tuo account privato, con un backup che torna su un telefono nuovo. Nessuna pubblicità. I tuoi dati sanitari non si vendono mai né si condividono con inserzionisti.',
      f7_t: 'Diario delle misurazioni', f7_d: 'Registra glicemia, pressione arteriosa e polso, o qualsiasi altra misurazione con il nome e l’unità che scegli, esattamente come la scrivi. Se vuoi, collega una misurazione a un farmaco. Il diario conserva solo ciò che scrivi: non interpreta le tue misurazioni.', f8_t: 'Insulina, in unità', f8_d: 'Registra ogni somministrazione di insulina con le unità che scrivi e, se vuoi, una glicemia e una nota. L’app non calcola dosi, e l’insulina resta fuori da «Quantità stimata nel corpo».', f9_t: 'Widget nella schermata Home', f9_d: 'Vedi la prossima dose, le dosi di oggi o il flacone nella schermata Home e nel blocco schermo. Il nome del composto resta nascosto, a meno che tu scelga di mostrarlo. Il widget non invia nulla fuori dal tuo telefono.',
      screens_eyebrow: 'Più da vicino', screens_h2: 'Calmo, chiaro e veloce da leggere.', screens_sub: "Scorri l'app.",
      cap0: 'Quantità stimata nel corpo (Premium)', cap1: "Le dosi del giorno a colpo d'occhio", cap2: 'La tua siringa, in unità e ml', cap3: 'I tuoi numeri reali (Premium)', cap4: 'Tutti gli esami in un grafico (Premium)', cap5: 'Registra i pasti con parole tue — gratis per 7 giorni dal primo uso, poi Premium', cap6: 'Verifica che i promemoria siano attivi', cap7: 'Le tue misurazioni, giorno per giorno', cap8: 'La prossima dose nella schermata Home',
      priv_eyebrow: 'Privacy', priv_h2: 'I tuoi dati restano tuoi.',
      priv_lead: 'I tuoi dati si sincronizzano, cifrati, con il tuo account privato — per avere un backup che torna quando accedi da un telefono nuovo. L’app funziona anche offline.',
      priv_c1: '<b>Sincronizzato con il tuo account privato</b> — cifrato in transito e a riposo.',
      priv_c2: '<b>Funziona offline</b> — ciò che registri si sincronizza quando torni online.',
      priv_c3: '<b>Mai pubblicità</b> — non vendiamo mai i tuoi dati sanitari né li condividiamo con inserzionisti.',
      priv_c4: '<b>Cancella tutto quando vuoi</b>, direttamente dall’app.',
      priv_stat: 'Mai<span> venduti o condivisi</span>',
      priv_ads: 'Pubblicità', priv_sold: 'Dati venduti', priv_langs: 'Lingue',
      priv_readfull: 'Leggi l’<a href="/privacy-policy" style="color:var(--accent);text-decoration:underline;text-underline-offset:2px;">Informativa sulla privacy</a> completa.',
      honest_badge: 'Onesta per scelta', honest_h2: 'Un diario, non un manuale — né un servizio medico.',
      honest_p: 'DoseTrace non dà mai consigli, non diagnostica mai e non ti dice mai cosa assumere. Tu registri ciò che scegli; l’app lo organizza e mostra i numeri. Per qualsiasi domanda medica, parla con un professionista qualificato. Le sue stime usano formule pubblicate e sottoposte a revisione paritaria.',
      pricing_eyebrow: 'Prezzi', pricing_h2: 'Gratis per iniziare. Premium quando vuoi di più.', pricing_sub: 'L’essenziale è gratis per sempre. Premium sblocca le funzioni avanzate — con prova gratuita.',
      free_name: 'Gratis', free_sub: 'Tutto il necessario per seguire un protocollo.',
      free_1: 'Unità sulla siringa', free_2: '1 protocollo attivo', free_3: 'Registro dosi e flaconi', free_4: 'Promemoria', free_5: 'Diari di analisi e vaccini', free_6: 'Stima di energia e proteine', free_7: '3 scansioni con IA gratis al mese', free_8: 'Backup e sincronizzazione cloud', free_9: 'Diario delle misurazioni',
      prem_pill: 'Prova gratis', prem_name: 'Premium', prem_sub: 'Per protocolli seri e a lungo termine.',
      prem_1: 'Tutto di Gratis', prem_2: 'Protocolli illimitati', prem_3: 'Più scansioni con IA di analisi, vaccini e flaconi — foto o PDF, qualsiasi lingua', prem_4: 'PDF di analisi e vaccini da conservare o condividere (l’esportazione CSV è gratis)', prem_5: 'I tuoi numeri reali e monitoraggio dei progressi', prem_7: 'Supporto prioritario', prem_8: 'Quantità stimata nel corpo',
      prem_note: 'Mensile, annuale o una tantum a vita. Disdici quando vuoi.',
      faq_eyebrow: 'Domande', faq_h2: 'Domande frequenti',
      q1_q: 'DoseTrace è gratis?', q1_a: 'Sì. Registro dosi, promemoria, 1 protocollo attivo, le unità sulla siringa, la stima di energia e proteine, i diari di analisi e vaccini, il diario delle misurazioni, la sincronizzazione cloud e 3 scansioni con IA al mese sono gratis. Premium sblocca protocolli illimitati, più scansioni, il PDF di analisi e vaccini e monitoraggio — con prova gratuita.',
      q2_q: 'I miei dati sono privati?', q2_a: 'I tuoi dati si sincronizzano, cifrati in transito e a riposo, con il tuo account privato, e l’app funziona offline. Nessuna pubblicità e i tuoi dati sanitari non si vendono mai né si condividono con inserzionisti. Puoi cancellare tutto dall’app quando vuoi.',
      q3_q: 'Dà consigli medici?', q3_a: 'No. DoseTrace è un diario, non un manuale. Organizza ciò che inserisci e mostra i numeri — non interpreta mai i risultati, non diagnostica e non raccomanda cosa assumere. Per qualsiasi domanda medica, consulta un professionista qualificato.',
      q4_q: 'Cosa posso monitorare?', q4_a: 'Farmaci, iniettabili e integratori: dosi, calendari, flaconi e scorta, analisi nel tempo, vaccini, un diario delle misurazioni (insulina, glicemia, pressione arteriosa e altre misure a cui dai un nome), oltre a stime di energia/proteine e «Quantità stimata nel corpo» dalle tue dosi (Premium).',
      q5_q: 'Come funziona la scansione con IA?', q5_a: 'Carica o fotografa un referto — in qualsiasi lingua — e DoseTrace estrae i valori nel tuo diario; Premium aggiunge un grafico per ogni marcatore nel tempo. Legge i numeri dalla pagina; non li interpreta. Il piano gratis include 3 scansioni al mese; Premium ne include di più.',
      q6_q: 'Quali piattaforme e lingue?', q6_a: 'iPhone e Android, in 6 lingue: inglese, spagnolo, portoghese, francese, tedesco e italiano.',
      cta_h2: 'Inizia a monitorare — in privato.', cta_p: 'Gratis su iPhone e Android. I tuoi protocolli, le analisi e il corpo in un diario onesto.',
      f_tagline: 'Registra oggi, un domani più sano', f_blurb: 'Un diario privato per i tuoi protocolli, le analisi e il corpo. Creato da Outcom.',
      f_product: 'Prodotto', f_getapp: "Scarica l'app", f_company: 'Azienda', f_privacypolicy: 'Informativa sulla privacy', f_affiliates: 'Programma di affiliazione', f_affiliates_href: '/affiliates',
      f_bottom1: '© <span id="year">2026</span> DoseTrace — un prodotto di Outcom. Tutti i diritti riservati.',
      f_bottom2: 'Non è un servizio medico. Per qualsiasi domanda medica, consulta un professionista qualificato.'
    }
  };

  if (typeof window !== 'undefined') window.DT_I18N = DICT;

  function pick(code) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return LANGS[i];
    return LANGS[0];
  }
  function detect() {
    try { var q = new URLSearchParams(location.search).get('lang'); if (q && DICT[q]) return q; } catch (e) {}
    var base = null;
    try { var s = localStorage.getItem('dt-lang'); if (s && DICT[s]) base = s; } catch (e) {}
    if (!base) { var n = (navigator.language || 'en').slice(0, 2).toLowerCase(); base = DICT[n] ? n : 'en'; }
    /* The address decides when the page has one per language: /pt, /es, /fr, /de, /it (static pages made by
       scripts/site-langs.cjs) and the partner page (/divulgadores Portuguese, /affiliates English) carry
       data-page-lang="<code>"; "intl" keeps the visitor's language unless it is Portuguese. */
    var page = document.documentElement.getAttribute && document.documentElement.getAttribute('data-page-lang');
    if (page && DICT[page]) return page;
    if (page === 'intl' && base === 'pt') return 'en';
    return base;
  }

  function apply(code) {
    var d = DICT[code] || DICT.en, meta = pick(code);
    document.documentElement.lang = meta.html;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (d[k] != null) el.innerHTML = d[k];
    });
    document.querySelectorAll('[data-i18n-href]').forEach(function (el) {
      var k = el.getAttribute('data-i18n-href');
      if (d[k] != null) el.setAttribute('href', d[k]);
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      var k = el.getAttribute('data-i18n-aria');
      if (d[k] != null) el.setAttribute('aria-label', d[k]);
    });
    // Year (its span is re-created by the innerHTML swap above)
    var y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
    // Switcher label + active state
    var codeEl = document.querySelector('.lang-code'); if (codeEl) codeEl.textContent = code.toUpperCase();
    document.querySelectorAll('.lang-menu [data-lang]').forEach(function (b) {
      b.setAttribute('aria-current', b.getAttribute('data-lang') === code ? 'true' : 'false');
    });
    try { localStorage.setItem('dt-lang', code); } catch (e) {}
  }

  /* The page's own address in another language, from its hreflang links (path only, so a preview stays on its
     host); null when the page has no address per language and the language changes in place. */
  function langPath(code) {
    var want = pick(code).html, links = document.querySelectorAll('link[rel="alternate"][hreflang]');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('hreflang') === want) return links[i].getAttribute('href').replace(/^https?:\/\/[^\/]+/, '') || '/';
    }
    return null;
  }

  function initSwitcher() {
    var wrap = document.getElementById('lang'); if (!wrap) return;
    var btn = wrap.querySelector('.lang-btn'), menu = wrap.querySelector('.lang-menu');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !menu.hasAttribute('hidden');
      if (open) { menu.setAttribute('hidden', ''); btn.setAttribute('aria-expanded', 'false'); }
      else { menu.removeAttribute('hidden'); btn.setAttribute('aria-expanded', 'true'); }
    });
    menu.querySelectorAll('[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () {
        var code = b.getAttribute('data-lang'), to = langPath(code);
        if (to && to !== location.pathname) {
          try { localStorage.setItem('dt-lang', code); } catch (e) {}
          location.href = to + (location.search || '') + (location.hash || '');
          return;
        }
        apply(code);
        menu.setAttribute('hidden', ''); btn.setAttribute('aria-expanded', 'false');
      });
    });
    document.addEventListener('click', function (e) {
      if (!wrap.contains(e.target)) { menu.setAttribute('hidden', ''); btn.setAttribute('aria-expanded', 'false'); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { menu.setAttribute('hidden', ''); btn.setAttribute('aria-expanded', 'false'); } });
  }

  function boot() { initSwitcher(); apply(detect()); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
