export interface AcceptanceTemplateContext {
  name: string;
  volunteerNumber: string;
  postCode: string;
  postName: string;
  location: string;
  whatsappGroup?: string | null;
  portalUrl?: string | null;
}

export const DEFAULT_ACCEPTANCE_SUBJECT =
  'MCAN Osun Appointment: {post} ({volunteerNumber})';

/**
 * Tailored acceptance message templates keyed by post code.
 * Admins can customize any position's template in Admin -> Acceptance;
 * these serve as the intelligent automated defaults for each role.
 */
export const POSITION_ACCEPTANCE_TEMPLATES: Record<string, string> = {
  SMM: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Social Media Manager ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will help amplify MCAN Osun programmes, maintain clear and verified Islamic communication across our social channels, and coordinate timely announcements with the Content team.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  WEB: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Web Developer ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will maintain and improve MCAN Osun's web platforms, registration forms, and digital tools so corps members across the state enjoy fast, reliable access.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  BUL: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Bulletin Editor ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will coordinate contributors, edit submissions for accuracy and Islamic etiquette, and deliver timely editions of the MCAN Osun bulletin.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  CWR: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Content Writer ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will craft inspiring, clear, and well-researched articles, captions, event write-ups, and reminders that engage Muslim corps members across Osun State.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  GRD: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Graphics Designer ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will design clean, readable, and dignified flyers, carousels, and visual assets that reflect MCAN Osun's identity and Islamic values.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  PHO: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Photographer ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will document MCAN Osun programmes and community milestones respectfully, strictly honoring participant modesty and consent guidelines at all times.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  VID: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Videographer and Video Editor ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will capture, back up, and edit crisp, dignified recaps and educational videos for MCAN Osun while honoring Islamic modesty and participant consent.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  PAR: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as Partnership Officer ({location}).

Volunteer Number: {volunteerNumber}

As part of the ICT Department, you will build trusted relationships with partners, sponsors, and stakeholders, maintaining transparent proposals and strong follow-up for chapter initiatives.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  DAW: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as a Da'wah Committee Volunteer ({location}).

Volunteer Number: {volunteerNumber}

You will support beneficial Islamic education, reminders, outreach, and welcoming circles for Muslim corps members across Osun State with sincerity, sound knowledge, and gentle manners.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  CMP: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as a Camp Coordination Volunteer ({location}).

Volunteer Number: {volunteerNumber}

You will help coordinate orientation camp mosque activities, new corps member onboarding, and respectful liaison with camp officials within NYSC regulations.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,

  WLF: `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as a Welfare Committee Volunteer ({location}).

Volunteer Number: {volunteerNumber}

You will assist with compassionate, confidential, and accountable welfare support for Muslim corps members—ensuring every member in need is treated with dignity and fairness.

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`,
};

export const FALLBACK_ACCEPTANCE_TEMPLATE = `Assalamu alaikum wa rahmatullahi wa barakatuh {name},

Congratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to appoint you as {post} ({location}).

Volunteer Number: {volunteerNumber}

Next steps:
1. View your appointment details and confirm acceptance in your portal: {portalUrl}
2. Join the onboarding WhatsApp group: {whatsappGroup}

JazakumuLlahu khayran for offering to serve. May Allah accept it from you and bless your service year.

Warm regards,
MCAN Osun State Chapter`;

export function getDefaultAcceptanceTemplate(postCode: string): string {
  return POSITION_ACCEPTANCE_TEMPLATES[postCode] ?? FALLBACK_ACCEPTANCE_TEMPLATE;
}

export function buildPortalResumeUrl(origin: string, volunteerNumber: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/?resume=${encodeURIComponent(volunteerNumber)}`;
}

export function formatAcceptanceText(
  template: string,
  ctx: AcceptanceTemplateContext,
): string {
  return template
    .replaceAll('{name}', ctx.name)
    .replaceAll('{volunteerNumber}', ctx.volunteerNumber)
    .replaceAll('{post}', ctx.postName)
    .replaceAll('{location}', ctx.location)
    .replaceAll(
      '{whatsappGroup}',
      ctx.whatsappGroup?.trim() || '(link will be shared shortly)',
    )
    .replaceAll(
      '{portalUrl}',
      ctx.portalUrl?.trim() || '(open the MCAN Osun portal and click Resume)',
    );
}
