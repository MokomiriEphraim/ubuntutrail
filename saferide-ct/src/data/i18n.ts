import { SupportedLanguage } from '../types/safety';

export interface LanguageOption {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'zh', label: 'Mandarin', nativeLabel: '中文' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands' },
  { code: 'af', label: 'Afrikaans', nativeLabel: 'Afrikaans' },
];

export interface UIStrings {
  greeting: (firstName: string, countryLabel: string) => string;
  subtitle: string;
  inputPlaceholder: string;
  send: string;
  thinking: string;
  quickReplies: {
    reportRobbery: string;
    afterIncident: string;
    feelUnsafe: string;
    caseUpdate: string;
    cardOrImpersonation: string;
  };
  quickPrompts: {
    reportRobbery: string;
    afterIncident: string;
    feelUnsafe: string;
    caseUpdate: string;
    cardOrImpersonation: string;
  };
  goldenRulesTitle: string;
  goldenRules: [string, string, string];
  afterReportTitle: string;
  afterReportSteps: [string, string, string, string];
  trackerTitle: string;
  safePointsTitle: string;
  officerDeskTitle: string;
  excuseCallLabel: string;
  deterrentLabel: string;
  findNearestSafePoint: string;
}

export const UI_TRANSLATIONS: Record<SupportedLanguage, UIStrings> = {
  en: {
    greeting: (firstName, countryLabel) =>
      `Hello ${firstName}. You are signed in from ${countryLabel}. If you have experienced robbery, theft, burglary, or feel unsafe anywhere in Cape Town, tell me what happened—I will log your case, guide your next steps, and keep your case updated.`,
    subtitle: 'Multilingual incident reporting, post-theft recovery & safe-point guidance',
    inputPlaceholder: 'Describe what happened (e.g., phone snatched on Long St, passport stolen, or ask for a case update)...',
    send: 'Send',
    thinking: 'Reviewing safety protocol...',
    quickReplies: {
      reportRobbery: 'Report robbery or theft',
      afterIncident: 'After reporting: next steps',
      feelUnsafe: 'I feel unsafe',
      caseUpdate: 'Case update',
      cardOrImpersonation: 'Card machine / fake official',
    },
    quickPrompts: {
      reportRobbery: 'I need to report a robbery or theft incident in Cape Town.',
      afterIncident: 'What should I do right after a theft or robbery is reported for insurance, banking, and my passport?',
      feelUnsafe: 'I feel unsafe right now. Where is the nearest patrolled safe point and what should I do?',
      caseUpdate: 'Can you give me the latest update on my open cases?',
      cardOrImpersonation: 'Someone is pushing a handheld card machine or claiming to be a security official.',
    },
    goldenRulesTitle: 'Three Golden Street & Ride Rules',
    goldenRules: [
      'Keep phones, cameras, and passports concealed on streets; step inside a lit shop before checking maps.',
      'Stay in patrolled CCID zones, official CTIA pickup bays, or hotel lobbies when waiting.',
      'Never tap a physical card machine in an app ride or hand ID to unverified officials.',
    ],
    afterReportTitle: 'After an incident is reported',
    afterReportSteps: [
      'Freeze cards & remote-lock stolen devices immediately.',
      'Log your UbuntuTrail Case ID so nearby visitors receive a caution.',
      'Obtain a SAPS CAS reference number at the nearest station for travel insurance.',
      'Contact your home Consulate in Cape Town if your passport was taken.',
    ],
    trackerTitle: 'Post-Incident Case Tracker',
    safePointsTitle: 'Verified Safe Points & Immediate Tools',
    officerDeskTitle: 'CCID Officer Corroboration',
    excuseCallLabel: 'Play Excuse Call',
    deterrentLabel: 'Show Deterrent Notice',
    findNearestSafePoint: 'Find Nearest Safe Point (GPS)',
  },
  de: {
    greeting: (firstName, countryLabel) =>
      `Hallo ${firstName}. Sie sind aus ${countryLabel} angemeldet. Bei Raub, Diebstahl, Einbruch oder wenn Sie sich in Kapstadt unsicher fühlen, schildern Sie mir kurz die Situation—ich erfasse Ihren Fall und begleite die nächsten Schritte.`,
    subtitle: 'Mehrsprachige Vorfallmeldung, Nachsorge nach Diebstahl & sichere Anlaufstellen',
    inputPlaceholder: 'Beschreiben Sie den Vorfall (z. B. Handyraub in der Long St, Reisepass gestohlen oder Fall-Update)...',
    send: 'Senden',
    thinking: 'Sicherheitsprotokoll wird geprüft...',
    quickReplies: {
      reportRobbery: 'Raub oder Diebstahl melden',
      afterIncident: 'Schritte nach der Meldung',
      feelUnsafe: 'Ich fühle mich unsicher',
      caseUpdate: 'Fall-Update',
      cardOrImpersonation: 'Kartenleser / falscher Beamter',
    },
    quickPrompts: {
      reportRobbery: 'Ich möchte einen Raub oder Diebstahl in Kapstadt melden.',
      afterIncident: 'Was muss ich direkt nach einer Diebstahl- oder Raubmeldung für Versicherung, Bank und Reisepass tun?',
      feelUnsafe: 'Ich fühle mich gerade unsicher. Wo ist der nächste bewachte Safe Point?',
      caseUpdate: 'Gibt es ein aktuelles Update zu meinen offenen Fällen?',
      cardOrImpersonation: 'Jemand hält mir ein Kartenlesegerät hin oder gibt sich als Sicherheitsbeamter aus.',
    },
    goldenRulesTitle: 'Drei goldene Sicherheitsregeln',
    goldenRules: [
      'Handys, Kameras und Reisepässe auf der Straße verdeckt tragen; für Kartenansicht ein Geschäft betreten.',
      'In bewachten CCID-Zonen, offiziellen CTIA-Bereichen oder Hotellobbys warten.',
      'Niemals ein mobiles Kartenlesegerät im App-Taxi nutzen oder Ausweise an Unbekannte übergeben.',
    ],
    afterReportTitle: 'Nach der Meldung eines Vorfalls',
    afterReportSteps: [
      'Bankkarten sofort sperren und gestohlene Geräte per Fernzugriff sichern.',
      'UbuntuTrail-Fallnummer erfassen, damit andere Besucher gewarnt werden.',
      'Für die Versicherung eine SAPS-CAS-Nummer bei der nächsten Polizeiwache holen.',
      'Bei Passverlust umgehend Ihr Konsulat in Kapstadt kontaktieren.',
    ],
    trackerTitle: 'Fallverfolgung nach Vorfall',
    safePointsTitle: 'Sichere Anlaufstellen & Soforthilfe',
    officerDeskTitle: 'CCID-Beamtenbestätigung',
    excuseCallLabel: 'Ausrede-Anruf abspielen',
    deterrentLabel: 'Warnhinweis anzeigen',
    findNearestSafePoint: 'Nächsten Safe Point finden (GPS)',
  },
  fr: {
    greeting: (firstName, countryLabel) =>
      `Bonjour ${firstName}. Vous êtes connecté depuis ${countryLabel}. En cas de vol, agression, cambriolage ou sentiment d'insécurité au Cap, expliquez-moi ce qui s'est passé—j'enregistre votre dossier et vous guide étape par étape.`,
    subtitle: 'Signalement multilingue, suivi post-incident et points de sécurité',
    inputPlaceholder: 'Décrivez l’incident (ex. téléphone arraché sur Long St, passeport volé, suivi de dossier)...',
    send: 'Envoyer',
    thinking: 'Vérification du protocole...',
    quickReplies: {
      reportRobbery: 'Signaler un vol ou agression',
      afterIncident: 'Étapes après signalement',
      feelUnsafe: 'Je ne me sens pas en sécurité',
      caseUpdate: 'Suivi de dossier',
      cardOrImpersonation: 'Terminal carte / faux agent',
    },
    quickPrompts: {
      reportRobbery: 'Je dois signaler un vol ou une agression au Cap.',
      afterIncident: 'Que faire juste après avoir signalé un vol pour l’assurance, la banque et mon passeport ?',
      feelUnsafe: 'Je ne me sens pas en sécurité. Où se trouve le point sûr patrouillé le plus proche ?',
      caseUpdate: 'Pouvez-vous me donner le statut actuel de mes dossiers ?',
      cardOrImpersonation: 'Quelqu’un insiste avec un terminal de paiement ou se fait passer pour un agent de sécurité.',
    },
    goldenRulesTitle: 'Trois règles d’or de sécurité',
    goldenRules: [
      'Gardez téléphone, appareil photo et passeport rangés dans la rue ; entrez dans un commerce pour consulter votre itinéraire.',
      'Attendez dans les zones patrouillées CCID, les baies officielles CTIA ou un hall d’hôtel.',
      'Ne payez jamais sur un terminal portable en VTC et ne remettez jamais vos papiers à un inconnu.',
    ],
    afterReportTitle: 'Après le signalement d’un incident',
    afterReportSteps: [
      'Bloquez immédiatement vos cartes bancaires et verrouillez les appareils volés à distance.',
      'Enregistrez votre référence UbuntuTrail pour activer la vigilance locale.',
      'Obtenez un numéro CAS auprès du poste de police SAPS le plus proche pour votre assurance.',
      'Contactez votre Consulat au Cap en cas de vol de passeport.',
    ],
    trackerTitle: 'Suivi de dossier post-incident',
    safePointsTitle: 'Points sûrs vérifiés & outils immédiats',
    officerDeskTitle: 'Validation agent CCID',
    excuseCallLabel: 'Lancer un faux appel d’excuse',
    deterrentLabel: 'Afficher l’avis dissuasif',
    findNearestSafePoint: 'Point sûr le plus proche (GPS)',
  },
  es: {
    greeting: (firstName, countryLabel) =>
      `Hola ${firstName}. Has iniciado sesión desde ${countryLabel}. Si sufriste un robo, hurto o te sientes inseguro en Ciudad del Cabo, cuéntame qué ocurrió—registraré tu caso y te guiaré en cada paso posterior.`,
    subtitle: 'Reporte multilingüe de incidentes, seguimiento y puntos seguros',
    inputPlaceholder: 'Describe lo ocurrido (ej. robo de móvil en Long St, pasaporte robado o estado de caso)...',
    send: 'Enviar',
    thinking: 'Consultando protocolo de seguridad...',
    quickReplies: {
      reportRobbery: 'Reportar robo o hurto',
      afterIncident: 'Pasos tras reportar',
      feelUnsafe: 'Me siento inseguro',
      caseUpdate: 'Estado del caso',
      cardOrImpersonation: 'Datáfono / falso oficial',
    },
    quickPrompts: {
      reportRobbery: 'Necesito reportar un robo o hurto en Ciudad del Cabo.',
      afterIncident: '¿Qué debo hacer después de reportar un robo para el seguro, el banco y mi pasaporte?',
      feelUnsafe: 'Me siento inseguro ahora mismo. ¿Dónde está el punto seguro patrullado más cercano?',
      caseUpdate: '¿Hay alguna actualización sobre mis casos abiertos?',
      cardOrImpersonation: 'Alguien intenta cobrar con un datáfono portátil o dice ser personal de seguridad.',
    },
    goldenRulesTitle: 'Tres reglas de oro en la calle',
    goldenRules: [
      'Mantén teléfonos, cámaras y pasaportes guardados en la vía pública; entra en un local iluminado para ver el mapa.',
      'Espera en zonas patrulladas por CCID, bahías oficiales del aeropuerto CTIA o recepciones de hotel.',
      'Nunca pagues en datáfonos físicos dentro de viajes por app ni entregues documentos a desconocidos.',
    ],
    afterReportTitle: 'Después de reportar un incidente',
    afterReportSteps: [
      'Bloquea tus tarjetas y protege a distancia los dispositivos robados.',
      'Guarda tu código UbuntuTrail para activar alertas preventivas en la zona.',
      'Solicita un número CAS en la comisaría SAPS más cercana para tu seguro.',
      'Contacta a tu Consulado en Ciudad del Cabo si robaron tu pasaporte.',
    ],
    trackerTitle: 'Seguimiento post-incidente',
    safePointsTitle: 'Puntos seguros y herramientas',
    officerDeskTitle: 'Corroboración oficial CCID',
    excuseCallLabel: 'Llamada de excusa',
    deterrentLabel: 'Mostrar aviso disuasorio',
    findNearestSafePoint: 'Punto seguro más cercano (GPS)',
  },
  zh: {
    greeting: (firstName, countryLabel) =>
      `您好 ${firstName}，您已从 ${countryLabel} 登录。如果您在开普敦遭遇抢劫、盗窃、入室盗窃或感到不安全，请告诉我发生了什么——我将为您登记案件、指导后续处理并持续更新进度。`,
    subtitle: '多语言事件报告、案后追踪与安全点指引',
    inputPlaceholder: '描述发生的情况（例如：Long St 手机被抢、护照被盗或查询案件进展）...',
    send: '发送',
    thinking: '正在核查安全指引...',
    quickReplies: {
      reportRobbery: '报告抢劫或盗窃',
      afterIncident: '报案后的后续步骤',
      feelUnsafe: '我感到不安全',
      caseUpdate: '查询案件进展',
      cardOrImpersonation: '刷卡机 / 冒充安保',
    },
    quickPrompts: {
      reportRobbery: '我需要在开普敦报告一起抢劫或盗窃事件。',
      afterIncident: '报告盗窃或抢劫后，我在银行卡冻结、保险理赔和护照补办方面该怎么做？',
      feelUnsafe: '我现在感到不安全，最近的巡逻安全点在哪里？',
      caseUpdate: '请告诉我我已提交案件的最新进展。',
      cardOrImpersonation: '有人强推手持刷卡机或冒充安保人员。',
    },
    goldenRulesTitle: '三条黄金街头与出行准则',
    goldenRules: [
      '在街上请收好手机、相机和护照；需要查地图时请走入光线充足的商店或酒店。',
      '候车时请停留在 CCID 巡逻区、机场官方上车点或酒店大堂内。',
      '切勿在网约车内使用手持刷卡机，也不要将证件交给未核实身份的人员。',
    ],
    afterReportTitle: '事件报告后的处理步骤',
    afterReportSteps: [
      '立即冻结银行卡并远程锁定被盗手机。',
      '记录 UbuntuTrail 案件编号，向周边游客发出风险提示。',
      '前往最近的 SAPS 警局获取 CAS 报案号用于旅游保险理赔。',
      '如护照被盗，请立即联系本国驻开普敦领事馆。',
    ],
    trackerTitle: '案后四阶段进度追踪',
    safePointsTitle: '已核实安全点与应急工具',
    officerDeskTitle: 'CCID 巡逻员核实台',
    excuseCallLabel: '播放脱身来电',
    deterrentLabel: '显示警示屏幕',
    findNearestSafePoint: '查找最近安全点 (GPS)',
  },
  pt: {
    greeting: (firstName, countryLabel) =>
      `Olá ${firstName}. Iniciou sessão a partir de ${countryLabel}. Se sofreu um roubo, furto ou se sente inseguro na Cidade do Cabo, conte-me o que aconteceu—vou registar o caso, orientar os próximos passos e manter o acompanhamento atualizado.`,
    subtitle: 'Registo multilingue de incidentes, acompanhamento e pontos seguros',
    inputPlaceholder: 'Descreva o incidente (ex.: telemóvel roubado na Long St, passaporte furtado ou atualização)...',
    send: 'Enviar',
    thinking: 'A verificar protocolo de segurança...',
    quickReplies: {
      reportRobbery: 'Reportar roubo ou furto',
      afterIncident: 'Passos após o registo',
      feelUnsafe: 'Sinto-me inseguro',
      caseUpdate: 'Atualização do caso',
      cardOrImpersonation: 'Terminal de cartão / falso agente',
    },
    quickPrompts: {
      reportRobbery: 'Preciso de reportar um roubo ou furto na Cidade do Cabo.',
      afterIncident: 'O que devo fazer logo após reportar um roubo para seguro, banco e passaporte?',
      feelUnsafe: 'Sinto-me inseguro agora. Onde fica o ponto seguro patrulhado mais próximo?',
      caseUpdate: 'Qual é o estado atual dos meus casos em aberto?',
      cardOrImpersonation: 'Alguém está a insistir num terminal de cartão ou a fazer-se passar por segurança.',
    },
    goldenRulesTitle: 'Três regras de ouro de segurança',
    goldenRules: [
      'Mantenha telemóveis, câmaras e passaportes guardados na rua; entre numa loja iluminada para ver o mapa.',
      'Aguarde em zonas patrulhadas pela CCID, baias oficiais do aeroporto CTIA ou receções de hotel.',
      'Nunca pague num terminal físico em viagens por aplicação nem entregue documentos a desconhecidos.',
    ],
    afterReportTitle: 'Após registar um incidente',
    afterReportSteps: [
      'Bloqueie cartões bancários e ative o bloqueio remoto nos dispositivos roubados.',
      'Guarde a referência UbuntuTrail para alertar outros visitantes na zona.',
      'Obtenha um número CAS na esquadra SAPS mais próxima para efeitos de seguro.',
      'Contacte o seu Consulado na Cidade do Cabo se o passaporte tiver sido roubado.',
    ],
    trackerTitle: 'Acompanhamento pós-incidente',
    safePointsTitle: 'Pontos seguros e ferramentas',
    officerDeskTitle: 'Corroboração de agente CCID',
    excuseCallLabel: 'Simular chamada de desculpa',
    deterrentLabel: 'Mostrar aviso dissuasor',
    findNearestSafePoint: 'Ponto seguro mais próximo (GPS)',
  },
  nl: {
    greeting: (firstName, countryLabel) =>
      `Hallo ${firstName}. U bent aangemeld vanuit ${countryLabel}. Als u te maken heeft met beroving, diefstal, inbraak of u zich onveilig voelt in Kaapstad, vertel wat er is gebeurd—ik leg uw melding vast en begeleid elke vervolgstap.`,
    subtitle: 'Meertalige melding, nazorg na diefstal & veilige locaties',
    inputPlaceholder: 'Beschrijf wat er is gebeurd (bijv. telefoon gestolen op Long St, paspoort weg of case-update)...',
    send: 'Versturen',
    thinking: 'Veiligheidsprotocol controleren...',
    quickReplies: {
      reportRobbery: 'Beroving of diefstal melden',
      afterIncident: 'Stappen na melding',
      feelUnsafe: 'Ik voel me onveilig',
      caseUpdate: 'Case-update',
      cardOrImpersonation: 'Pinautomaat / nep-beveiliger',
    },
    quickPrompts: {
      reportRobbery: 'Ik wil een beroving of diefstal in Kaapstad melden.',
      afterIncident: 'Wat moet ik direct na een melding doen voor verzekering, bank en mijn paspoort?',
      feelUnsafe: 'Ik voel me nu onveilig. Waar is het dichtstbijzijnde bewaakte veiligheidspunt?',
      caseUpdate: 'Wat is de huidige status van mijn openstaande meldingen?',
      cardOrImpersonation: 'Iemand dringt een mobiel pinapparaat op of doet zich voor als beveiliger.',
    },
    goldenRulesTitle: 'Drie gouden veiligheidsregels',
    goldenRules: [
      'Houd telefoons, camera’s en paspoorten op straat opgeborgen; stap een verlichte winkel binnen voor navigatie.',
      'Wacht in bewaakte CCID-zones, officiële CTIA-ophaallocaties of hotellobby’s.',
      'Gebruik nooit een fysiek pinapparaat in een app-taxi en geef nooit uw paspoort aan onbekenden.',
    ],
    afterReportTitle: 'Na het melden van een incident',
    afterReportSteps: [
      'Blokkeer bankpassen direct en vergrendel gestolen apparaten op afstand.',
      'Bewaar uw UbuntuTrail-zaaknummer zodat reizigers in de buurt gewaarschuwd worden.',
      'Vraag een SAPS CAS-nummer aan bij het dichtstbijzijnde politiebureau voor uw verzekering.',
      'Neem bij diefstal van uw paspoort direct contact op met uw Consulaat in Kaapstad.',
    ],
    trackerTitle: 'Voortgang na incident',
    safePointsTitle: 'Veilige punten & directe hulp',
    officerDeskTitle: 'CCID-agent bevestiging',
    excuseCallLabel: 'Excuus-telefoontje afspelen',
    deterrentLabel: 'Waarschuwing tonen',
    findNearestSafePoint: 'Dichtstbijzijnde veilig punt (GPS)',
  },
  af: {
    greeting: (firstName, countryLabel) =>
      `Hallo ${firstName}. Jy is aangemeld vanaf ${countryLabel}. As jy ’n roof, diefstal, inbraak ervaar het of onveilig voel in Kaapstad, vertel my wat gebeur het—ek teken jou saak aan en help met elke volgende stap.`,
    subtitle: 'Meertalige voorval-aanmelding, opvolg & veilige punte',
    inputPlaceholder: 'Beskryf wat gebeur het (bv. foon gegryp in Longstraat, paspoort gesteel, of saak-opdatering)...',
    send: 'Stuur',
    thinking: 'Gaan veiligheidsprotokol na...',
    quickReplies: {
      reportRobbery: 'Meld roof of diefstal',
      afterIncident: 'Stappe ná aanmelding',
      feelUnsafe: 'Ek voel onveilig',
      caseUpdate: 'Saak-opdatering',
      cardOrImpersonation: 'Kaartmasjien / valse beampte',
    },
    quickPrompts: {
      reportRobbery: 'Ek wil ’n roof of diefstal in Kaapstad aanmeld.',
      afterIncident: 'Wat moet ek doen direk ná ’n diefstal of roof aangemeld is vir versekering, bank en paspoort?',
      feelUnsafe: 'Ek voel nou onveilig. Waar is die naaste gepatrolleerde veilige punt?',
      caseUpdate: 'Kan jy my die nuutste opdatering oor my oop sake gee?',
      cardOrImpersonation: 'Iemand druk ’n handkaartmasjien aan of gee voor om ’n veiligheidsbeampte te wees.',
    },
    goldenRulesTitle: 'Drie goue straat- en ritrëels',
    goldenRules: [
      'Hou fone, kameras en paspoorte buite sig op straat; stap in ’n goed beligte winkel in om kaarte te kyk.',
      'Wag in CCID-patrolliesones, amptelike CTIA-optelpunte of hotel-ontvangslokale.',
      'Moet nooit op ’n kaartmasjien in ’n toepassing-rit tik of dokumente aan onbekendes oorhandig nie.',
    ],
    afterReportTitle: 'Nadat ’n voorval aangemeld is',
    afterReportSteps: [
      'Vries bankkaarte dadelik en sluit gesteelde toestelle op afstand.',
      'Teken jou UbuntuTrail-saaknommer aan sodat nabygeleë besoekers gewaarsku word.',
      'Kry ’n SAPS CAS-verwysingsnommer by die naaste polisiestasie vir versekering.',
      'Kontak jou Konsulaat in Kaapstad dadelik as jou paspoort geneem is.',
    ],
    trackerTitle: 'Na-voorval saakopsporing',
    safePointsTitle: 'Geverifieerde veilige punte',
    officerDeskTitle: 'CCID-beampte bevestiging',
    excuseCallLabel: 'Speel verskoningsoproep',
    deterrentLabel: 'Wys afskrikkennisgewing',
    findNearestSafePoint: 'Vind naaste veilige punt (GPS)',
  },
};
