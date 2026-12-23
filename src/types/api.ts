import type { AdminRole, ApplicationStatus, DepartmentCode, ZoneCode, ZoneDefinition } from '../shared/constants.ts';

export interface PublicSettings {
  closingDate: string;
  isRegistrationOpen: boolean;
  isPastClosing: boolean;
  welcomeNote: string;
  assessmentDurationMinutes: number;
}

export interface PublicPost {
  id: number;
  code: string;
  name: string;
  department: DepartmentCode;
  requiresZone: boolean;
  requiresLga: boolean;
  genderRestriction: 'any' | 'male' | 'female';
  applicationLimit: number | null;
  isOpen: boolean;
  sortOrder: number;
  currentCount: number;
  limitReached: boolean;
  available: boolean;
}

export interface PublicConfigResponse {
  settings: PublicSettings | null;
  zones: ZoneDefinition[];
  posts: PublicPost[];
  questionReadiness: {
    deenApproved: number;
    ethicsApproved: number;
    experienceApproved: number;
  };
}

export interface CandidatePostInfo {
  id: number;
  code: string;
  name: string;
  department: DepartmentCode;
  departmentName: string;
  zone: string | null;
  lga: string | null;
}

export interface CandidateScores {
  deenScore: number;
  ethicsScore: number;
  roleScore: number;
  objectiveTotal: number;
  writtenScore: number | null;
  totalScore: number | null;
  rubric: {
    understanding: number | null;
    practicality: number | null;
    conduct: number | null;
    clarity: number | null;
  } | null;
}

export interface CandidateMeResponse {
  serverNow: string;
  durationMinutes: number;
  applicant: {
    id: number;
    volunteerNumber: string;
    fullName: string;
    gender: 'male' | 'female';
    whatsapp: string;
    nyscCode: string;
    lga: string;
    zoneCode: ZoneCode;
    institution: string;
    courseOfStudy: string;
    areasOfInterest: string[];
    skills: string[];
    weeklyAvailability: string;
    email: string | null;
    status: ApplicationStatus;
    createdAt: string;
    submittedAt: string | null;
    firstChoicePost: CandidatePostInfo | null;
    secondChoicePost: CandidatePostInfo | null;
    acceptance?: {
      subject: string;
      message: string;
      whatsappGroupLink: string | null;
      channel: string | null;
      sentAt: string | null;
      confirmedAt: string | null;
    } | null;
  };
  assessment: {
    id: number;
    attemptNumber: number;
    startedAt: string;
    expiresAt: string;
    submittedAt: string | null;
    autoSubmitted: boolean;
    tabSwitchCount: number;
    scores: CandidateScores | null;
    writtenPrompt: string | null;
    writtenAnswer: string | null;
    experienceQA: Array<{ prompt: string; answer: string }>;
  } | null;
}

export interface AssessmentMcqOption {
  originalIndex: number;
  text: string;
}

export interface AssessmentMcqQuestion {
  id: number;
  category: string;
  prompt: string;
  options: AssessmentMcqOption[];
}

export interface AssessmentTextQuestion {
  id: number;
  category: string;
  prompt: string;
}

export interface AssessmentSessionResponse {
  submitted: boolean;
  autoSubmitted?: boolean;
  assessmentId?: number;
  startedAt?: string;
  expiresAt?: string;
  serverNow: string;
  tabSwitchCount?: number;
  savedAnswers?: Record<string, number | string>;
  sections?: {
    deen: AssessmentMcqQuestion[];
    ethics: AssessmentMcqQuestion[];
    role: AssessmentMcqQuestion[];
    written: AssessmentTextQuestion | null;
    experience: AssessmentTextQuestion[];
  };
}

export interface AdminProfileDTO {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  role: AdminRole;
  department: DepartmentCode | null;
  zoneCode: ZoneCode | null;
  isActive: boolean;
}
