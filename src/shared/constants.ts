export type ZoneCode = 'A' | 'B' | 'C' | 'D' | 'E';

export interface ZoneDefinition {
  code: ZoneCode;
  name: string;
  lgas: readonly string[];
}

export const ZONES: readonly ZoneDefinition[] = [
  {
    code: 'A',
    name: 'Zone A',
    lgas: ['Osogbo', 'Olorunda', 'Ede North', 'Ede South', 'Egbedore', 'Orolu', 'Irepodun'],
  },
  {
    code: 'B',
    name: 'Zone B',
    lgas: [
      'Ife Central',
      'Ife East',
      'Ife North',
      'Ife South',
      'Atakunmosa East',
      'Atakunmosa West',
    ],
  },
  {
    code: 'C',
    name: 'Zone C',
    lgas: ['Boripe', 'Boluwaduro', 'Ila', 'Ifedayo', 'Odo-Otin', 'Ifelodun'],
  },
  {
    code: 'D',
    name: 'Zone D',
    lgas: [
      'Ejigbo',
      'Ola-Oluwa',
      'Iwo',
      'Aiyedire',
      'Irewole (Ikire)',
      'Isokan (Apomu)',
      'Aiyedaade (Gbongan)',
    ],
  },
  {
    code: 'E',
    name: 'Zone E',
    lgas: ['Obokun', 'Ilesa West', 'Ilesa East', 'Oriade'],
  },
] as const;

export const ALL_LGAS: readonly string[] = ZONES.flatMap((z) => z.lgas);

export const LGA_TO_ZONE: Record<string, ZoneCode> = ZONES.reduce(
  (acc, zone) => {
    for (const lga of zone.lgas) {
      acc[lga] = zone.code;
    }
    return acc;
  },
  {} as Record<string, ZoneCode>,
);

export function getZoneForLga(lga: string): ZoneCode | null {
  return LGA_TO_ZONE[lga] ?? null;
}

export type DepartmentCode = 'ICT' | 'DAW' | 'CMP' | 'WLF';

export const DEPARTMENT_NAMES: Record<DepartmentCode, string> = {
  ICT: 'ICT Department',
  DAW: "Da'wah Department",
  CMP: 'Camp Coordination',
  WLF: 'Welfare Committee',
};

export interface PostSeed {
  code: string;
  name: string;
  department: DepartmentCode;
  requiresZone: boolean;
  requiresLga: boolean;
  genderRestriction: 'any' | 'male' | 'female';
  sortOrder: number;
}

export const REMOVED_POST_CODES: ReadonlySet<string> = new Set([
  'PRO',
  'DCO',
  'LGR',
  'LGE_MCLO',
  'LGE_AMEERAH',
  'LGE_GENSEC',
  'LGE_PRO',
  'LGE_FINSEC',
  'LGE_WELFARE',
]);

export const INITIAL_POSTS: readonly PostSeed[] = [
  // ICT Department
  { code: 'SMM', name: 'Social Media Manager', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 1 },
  { code: 'WEB', name: 'Web Developer', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 2 },
  { code: 'BUL', name: 'Bulletin Editor', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 3 },
  { code: 'CWR', name: 'Content Writer', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 4 },
  { code: 'GRD', name: 'Graphics Designer', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 5 },
  { code: 'PHO', name: 'Photographer', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 6 },
  { code: 'VID', name: 'Videographer and Video Editor', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 7 },
  { code: 'PAR', name: 'Partnership Officer', department: 'ICT', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 8 },
  // Da'wah Department
  { code: 'DAW', name: "Da'wah Committee Volunteer", department: 'DAW', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 9 },
  // Camp Coordination
  { code: 'CMP', name: 'Camp Coordination Volunteer', department: 'CMP', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 10 },
  // Welfare Committee
  { code: 'WLF', name: 'Welfare Committee Volunteer', department: 'WLF', requiresZone: false, requiresLga: false, genderRestriction: 'any', sortOrder: 11 },
] as const;

export const AREAS_OF_INTEREST_OPTIONS = [
  'Media & Communications',
  'Software & Web Systems',
  'Writing & Editorial',
  'Design & Visual Media',
  'Photography & Video',
  'Partnerships & Sponsorship',
  "Da'wah & Islamic Education",
  'Camp Orientation & Logistics',
  'Welfare & Member Care',
  'Leadership & Administration',
  'Finance & Record Keeping',
  'Community Outreach',
] as const;

export const SKILLS_OPTIONS = [
  'Graphic Design (Canva/Photoshop)',
  'Social Media Management',
  'Web Development',
  'Copywriting & Editing',
  'Photography',
  'Video Editing',
  'Public Speaking',
  'Event Coordination',
  'Accounting / Spreadsheets',
  'Conflict Resolution',
  'Arabic / Qur’an Recitation',
  'Community Mobilization',
  'Graphic/Video Production',
  'Data & Documentation',
] as const;

export const WEEKLY_AVAILABILITY_OPTIONS = [
  '2–4 hours per week',
  '5–8 hours per week',
  '9–12 hours per week',
  '12+ hours per week (flexible)',
] as const;

export type ApplicationStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'shortlisted'
  | 'appointed'
  | 'not_selected';

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  draft: 'In progress',
  submitted: 'Submitted',
  under_review: 'Under review',
  shortlisted: 'Shortlisted',
  appointed: 'Appointed',
  not_selected: 'Not selected',
};

export const ADMIN_STATUS_OPTIONS: readonly ApplicationStatus[] = [
  'submitted',
  'under_review',
  'shortlisted',
  'appointed',
  'not_selected',
] as const;

export type AdminRole = 'super_admin' | 'department_reviewer' | 'zone_coordinator';

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  department_reviewer: 'Department Reviewer',
  zone_coordinator: 'Zone Coordinator',
};

export const ASSESSMENT_DURATION_MINUTES = 20;
export const ASSESSMENT_COUNTS = {
  deen: 5,
  ethics: 5,
  role: 5,
  written: 1,
  experience: 3,
} as const;

export const MAX_SCORES = {
  deen: 25,
  ethics: 20,
  role: 25,
  objective: 70,
  written: 30,
  total: 100,
} as const;

export const RUBRIC_MAX = {
  understanding: 10,
  practicality: 10,
  conduct: 5,
  clarity: 5,
} as const;

export const THANK_YOU_BLESSING =
  'JazakumuLlahu khayran for offering to serve. May Allah accept it from you.';

export const QURAN_VERSES = [
  {
    text: 'O you who have believed, if you support Allah, He will support you and plant firmly your feet.',
    reference: '47:7',
    surah: 'Surah Muhammad',
  },
  {
    text: 'And cooperate in righteousness and piety, but do not cooperate in sin and aggression.',
    reference: '5:2',
    surah: "Surah Al-Ma'idah",
  },
] as const;

export const NYSC_CODE_REGEX = /^OS\/26[ABC]\/\d{4}$/;
export const VOLUNTEER_NUMBER_REGEX = /^MCAN-OS-26-[A-Z]{3}-\d{4,}$/;

/**
 * Normalizes Nigerian phone numbers into strict E.164 format (+234XXXXXXXXXX).
 * Accepts: 08031234567, 8031234567, 2348031234567, +2348031234567 (with spaces/hyphens).
 */
export function normalizeNigerianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  let local = '';
  if (cleaned.startsWith('+234')) {
    local = cleaned.slice(4);
  } else if (cleaned.startsWith('234')) {
    local = cleaned.slice(3);
  } else if (cleaned.startsWith('0')) {
    local = cleaned.slice(1);
  } else if (cleaned.length === 10) {
    local = cleaned;
  } else {
    return null;
  }
  // Nigerian mobile numbers have 10 digits starting with 7, 8, or 9
  if (!/^[789][01]\d{8}$/.test(local)) {
    return null;
  }
  return `+234${local}`;
}

export function normalizeNyscCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function isValidHttpUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatWhatsAppLink(phone: string, prefillText?: string): string {
  const digits = phone.replace(/\D/g, '');
  const base = `https://wa.me/${digits}`;
  if (!prefillText) return base;
  return `${base}?text=${encodeURIComponent(prefillText)}`;
}

export const INITIAL_SUPER_ADMIN_EMAIL = 'olaiyajubrilajibola@gmail.com';
