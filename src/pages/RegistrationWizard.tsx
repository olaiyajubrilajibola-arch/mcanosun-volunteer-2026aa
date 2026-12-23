import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Save,
} from 'lucide-react';
import type { PublicConfigResponse } from '../types/api.ts';
import { PostDropdown } from '../components/PostDropdown.tsx';
import {
  ALL_LGAS,
  AREAS_OF_INTEREST_OPTIONS,
  getZoneForLga,
  isValidHttpUrl,
  normalizeNigerianPhone,
  normalizeNyscCode,
  NYSC_CODE_REGEX,
  SKILLS_OPTIONS,
  WEEKLY_AVAILABILITY_OPTIONS,
  ZONES,
} from '../shared/constants.ts';

const DRAFT_STORAGE_KEY = 'mcan_osun_reg_draft_v1';
const SUBMIT_TIMEOUT_MS = 25000;
const AUTOSAVE_DEBOUNCE_MS = 250;

const FIELD_LIMITS = {
  fullName: 120,
  whatsapp: 25,
  nyscCode: 20,
  institution: 160,
  courseOfStudy: 140,
  email: 254,
  portfolioUrl: 300,
  previousExperience: 1500,
} as const;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUPLICATE_ERROR_REGEX = /already\s+(registered|exists)/i;

type WizardStep = 1 | 2 | 3;

interface DraftFormState {
  step: WizardStep;
  fullName: string;
  gender: 'male' | 'female' | '';
  whatsapp: string;
  nyscCode: string;
  lga: string;
  institution: string;
  courseOfStudy: string;
  areasOfInterest: string[];
  skills: string[];
  weeklyAvailability: string;
  email: string;
  previousExperience: string;
  portfolioUrl: string;
  ndpaConsent: boolean;
  firstChoicePostId: number | null;
  firstChoiceZone: string;
  firstChoiceLga: string;
  secondChoicePostId: number | null;
  secondChoiceZone: string;
  secondChoiceLga: string;
}

type FieldErrorKey =
  | 'fullName'
  | 'gender'
  | 'whatsapp'
  | 'nyscCode'
  | 'lga'
  | 'institution'
  | 'courseOfStudy'
  | 'areasOfInterest'
  | 'skills'
  | 'weeklyAvailability'
  | 'email'
  | 'previousExperience'
  | 'portfolioUrl'
  | 'ndpaConsent'
  | 'firstChoicePostId'
  | 'firstChoiceZone'
  | 'firstChoiceLga'
  | 'secondChoicePostId'
  | 'secondChoiceZone'
  | 'secondChoiceLga';

type FieldErrors = Partial<Record<FieldErrorKey, string>>;

const STEP1_FIELDS: ReadonlySet<FieldErrorKey> = new Set([
  'fullName',
  'gender',
  'whatsapp',
  'nyscCode',
  'lga',
  'institution',
  'courseOfStudy',
  'areasOfInterest',
  'skills',
  'weeklyAvailability',
  'email',
  'previousExperience',
  'portfolioUrl',
  'ndpaConsent',
]);

const DEFAULT_DRAFT: DraftFormState = {
  step: 1,
  fullName: '',
  gender: '',
  whatsapp: '',
  nyscCode: 'OS/26',
  lga: '',
  institution: '',
  courseOfStudy: '',
  areasOfInterest: [],
  skills: [],
  weeklyAvailability: '',
  email: '',
  previousExperience: '',
  portfolioUrl: '',
  ndpaConsent: false,
  firstChoicePostId: null,
  firstChoiceZone: '',
  firstChoiceLga: '',
  secondChoicePostId: null,
  secondChoiceZone: '',
  secondChoiceLga: '',
};

const STEP_META: Record<WizardStep, { label: string; title: string; subtitle: string; progress: number }> = {
  1: {
    label: 'Personal Details',
    title: 'Personal Details',
    subtitle: 'All details auto-save locally on your phone. Fields marked * are required.',
    progress: 33,
  },
  2: {
    label: 'Choose Volunteer Post',
    title: 'Choose Your Volunteer Post',
    subtitle: 'Your first choice determines the assessment questions you receive.',
    progress: 66,
  },
  3: {
    label: 'Review & Submit',
    title: 'Review Before Submitting',
    subtitle: 'Verify everything carefully. On submit, you receive your permanent Volunteer Number.',
    progress: 100,
  },
};

function sanitizeStringArray(value: unknown, allowed?: readonly string[]): string[] {
  if (!Array.isArray(value)) return [];
  const allowedSet = allowed ? new Set(allowed) : null;
  return Array.from(
    new Set(
      value.filter(
        (item): item is string =>
          typeof item === 'string' && (!allowedSet || allowedSet.has(item)),
      ),
    ),
  );
}

function loadSavedDraft(): { draft: DraftFormState; hasStoredDraft: boolean } {
  try {
    const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!saved) return { draft: DEFAULT_DRAFT, hasStoredDraft: false };

    const parsed = JSON.parse(saved) as Partial<DraftFormState> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { draft: DEFAULT_DRAFT, hasStoredDraft: false };
    }

    const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
    const lga = str(parsed.lga);
    const availability = str(parsed.weeklyAvailability);

    return {
      hasStoredDraft: true,
      draft: {
        ...DEFAULT_DRAFT,
        step: parsed.step === 2 || parsed.step === 3 ? parsed.step : 1,
        fullName: str(parsed.fullName).slice(0, FIELD_LIMITS.fullName),
        gender: parsed.gender === 'male' || parsed.gender === 'female' ? parsed.gender : '',
        whatsapp: str(parsed.whatsapp).slice(0, FIELD_LIMITS.whatsapp),
        nyscCode: str(parsed.nyscCode, 'OS/26').slice(0, FIELD_LIMITS.nyscCode).toUpperCase(),
        lga: ALL_LGAS.includes(lga) ? lga : '',
        institution: str(parsed.institution).slice(0, FIELD_LIMITS.institution),
        courseOfStudy: str(parsed.courseOfStudy).slice(0, FIELD_LIMITS.courseOfStudy),
        areasOfInterest: sanitizeStringArray(parsed.areasOfInterest, AREAS_OF_INTEREST_OPTIONS),
        skills: sanitizeStringArray(parsed.skills, SKILLS_OPTIONS),
        weeklyAvailability: WEEKLY_AVAILABILITY_OPTIONS.includes(
          availability as (typeof WEEKLY_AVAILABILITY_OPTIONS)[number],
        )
          ? availability
          : '',
        email: str(parsed.email).slice(0, FIELD_LIMITS.email),
        previousExperience: str(parsed.previousExperience).slice(0, FIELD_LIMITS.previousExperience),
        portfolioUrl: str(parsed.portfolioUrl).slice(0, FIELD_LIMITS.portfolioUrl),
        ndpaConsent: Boolean(parsed.ndpaConsent),
        firstChoicePostId:
          typeof parsed.firstChoicePostId === 'number' && Number.isInteger(parsed.firstChoicePostId)
            ? parsed.firstChoicePostId
            : null,
        firstChoiceZone: str(parsed.firstChoiceZone),
        firstChoiceLga: str(parsed.firstChoiceLga),
        secondChoicePostId:
          typeof parsed.secondChoicePostId === 'number' && Number.isInteger(parsed.secondChoicePostId)
            ? parsed.secondChoicePostId
            : null,
        secondChoiceZone: str(parsed.secondChoiceZone),
        secondChoiceLga: str(parsed.secondChoiceLga),
      },
    };
  } catch {
    return { draft: DEFAULT_DRAFT, hasStoredDraft: false };
  }
}

function isDraftEmpty(form: DraftFormState): boolean {
  return (
    form.step === 1 &&
    !form.fullName.trim() &&
    !form.gender &&
    !form.whatsapp.trim() &&
    (form.nyscCode === '' || form.nyscCode === 'OS/26') &&
    !form.lga &&
    !form.institution.trim() &&
    !form.courseOfStudy.trim() &&
    form.areasOfInterest.length === 0 &&
    form.skills.length === 0 &&
    !form.weeklyAvailability &&
    !form.email.trim() &&
    !form.previousExperience.trim() &&
    !form.portfolioUrl.trim() &&
    !form.ndpaConsent &&
    form.firstChoicePostId === null &&
    form.secondChoicePostId === null
  );
}

function formatNyscInput(raw: string): string {
  return raw.toUpperCase().replace(/\s+/g, '').slice(0, FIELD_LIMITS.nyscCode);
}

function scrollToField(fieldId: string): void {
  window.requestAnimationFrame(() => {
    const el = document.getElementById(fieldId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (typeof (el as HTMLElement).focus === 'function') {
        (el as HTMLElement).focus({ preventScroll: true });
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

const FIELD_DOM_IDS: Record<FieldErrorKey, string> = {
  fullName: 'fullName',
  gender: 'gender-group',
  whatsapp: 'whatsapp',
  nyscCode: 'nyscCode',
  lga: 'lga',
  institution: 'institution',
  courseOfStudy: 'courseOfStudy',
  areasOfInterest: 'areasOfInterest-group',
  skills: 'skills-group',
  weeklyAvailability: 'availability',
  email: 'email',
  previousExperience: 'previousExperience',
  portfolioUrl: 'portfolioUrl',
  ndpaConsent: 'ndpaConsent',
  firstChoicePostId: 'firstChoice',
  firstChoiceZone: 'firstZone',
  firstChoiceLga: 'firstLga',
  secondChoicePostId: 'secondChoice',
  secondChoiceZone: 'secondZone',
  secondChoiceLga: 'secondLga',
};

function isFieldErrorKey(value: string): value is FieldErrorKey {
  return Object.prototype.hasOwnProperty.call(FIELD_DOM_IDS, value);
}

interface RegistrationWizardProps {
  config: PublicConfigResponse | null;
  configLoading?: boolean;
  configError?: boolean;
  configErrorDetail?: string;
  onRetryConfig?: () => void;
  onRegistered: (token: string, volunteerNumber: string) => void;
  onGoResume: () => void;
}

export function RegistrationWizard({
  config,
  configLoading = false,
  configError = false,
  configErrorDetail = '',
  onRetryConfig,
  onRegistered,
  onGoResume,
}: RegistrationWizardProps) {
  const initialRef = useRef<{ draft: DraftFormState; hasStoredDraft: boolean } | null>(null);
  if (initialRef.current === null) {
    initialRef.current = loadSavedDraft();
  }

  const [form, setForm] = useState<DraftFormState>(initialRef.current.draft);
  const [savedNotice, setSavedNotice] = useState<string>(
    initialRef.current.hasStoredDraft && !isDraftEmpty(initialRef.current.draft)
      ? 'Restored draft from device'
      : '',
  );
  const [draftNotice, setDraftNotice] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [confirmClearDraft, setConfirmClearDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  const formStartedAtRef = useRef<number>(Date.now());
  const isFirstRenderRef = useRef(true);
  const autoRetriedPostsRef = useRef(false);

  // Debounced autosave — avoids writing empty defaults on initial mount or thrashing storage on every keystroke
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }

    if (isDraftEmpty(form)) {
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setSavedNotice('');
      return;
    }

    setSavedNotice('Saving draft…');
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form));
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setSavedNotice(`Draft saved at ${timeStr}`);
      } catch {
        setSavedNotice('Could not save draft locally');
      }
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [form]);

  const zoneCode = useMemo(() => getZoneForLga(form.lga), [form.lga]);
  const normalizedPhonePreview = useMemo(
    () => (form.whatsapp.trim() ? normalizeNigerianPhone(form.whatsapp) : null),
    [form.whatsapp],
  );
  const normalizedNyscPreview = useMemo(
    () => normalizeNyscCode(form.nyscCode),
    [form.nyscCode],
  );
  const isNyscValid = useMemo(
    () => NYSC_CODE_REGEX.test(normalizedNyscPreview),
    [normalizedNyscPreview],
  );

  const posts = useMemo(() => config?.posts ?? [], [config?.posts]);
  const hasGenderRestrictedPosts = useMemo(
    () => posts.some((p) => p.genderRestriction !== 'any'),
    [posts],
  );
  const eligiblePosts = useMemo(() => {
    return posts.filter((p) => {
      if (p.genderRestriction === 'male' && form.gender === 'female') return false;
      if (p.genderRestriction === 'female' && form.gender === 'male') return false;
      return true;
    });
  }, [posts, form.gender]);

  useEffect(() => {
    if (form.step === 2 && !configLoading && posts.length === 0 && onRetryConfig && !autoRetriedPostsRef.current) {
      autoRetriedPostsRef.current = true;
      onRetryConfig();
    }
  }, [form.step, configLoading, posts.length, onRetryConfig]);

  // Clear stale, removed, closed/full, duplicate, or gender-incompatible post selections saved in localStorage
  useEffect(() => {
    if (!config || posts.length === 0) return;
    const clearedReasons: string[] = [];

    setForm((prev) => {
      let changed = false;
      let nextFirstId = prev.firstChoicePostId;
      let nextFirstZone = prev.firstChoiceZone;
      let nextFirstLga = prev.firstChoiceLga;
      let nextSecondId = prev.secondChoicePostId;
      let nextSecondZone = prev.secondChoiceZone;
      let nextSecondLga = prev.secondChoiceLga;

      if (nextFirstId !== null) {
        const p1 = posts.find((p) => p.id === nextFirstId);
        const genderMismatch = Boolean(
          p1 && p1.genderRestriction !== 'any' && prev.gender && p1.genderRestriction !== prev.gender,
        );
        const unavailable = Boolean(p1 && !p1.available);
        if (!p1 || genderMismatch || unavailable) {
          clearedReasons.push(
            !p1
              ? 'Your previously saved first choice post is no longer available.'
              : genderMismatch
                ? `${p1.name} was cleared because it does not match your selected gender.`
                : `${p1.name} was cleared because it is currently closed or at capacity.`,
          );
          nextFirstId = null;
          nextFirstZone = '';
          nextFirstLga = '';
          changed = true;
        }
      }

      if (nextSecondId !== null) {
        const p2 = posts.find((p) => p.id === nextSecondId);
        const genderMismatch = Boolean(
          p2 && p2.genderRestriction !== 'any' && prev.gender && p2.genderRestriction !== prev.gender,
        );
        const unavailable = Boolean(p2 && !p2.available);
        const duplicate = Boolean(
          p2 && nextFirstId !== null && nextSecondId === nextFirstId && !p2.requiresZone && !p2.requiresLga,
        );
        if (!p2 || genderMismatch || unavailable || duplicate) {
          if (p2 && (genderMismatch || unavailable)) {
            clearedReasons.push(
              genderMismatch
                ? `${p2.name} (2nd choice) was cleared because it does not match your selected gender.`
                : `${p2.name} (2nd choice) was cleared because it is currently closed or at capacity.`,
            );
          }
          nextSecondId = null;
          nextSecondZone = '';
          nextSecondLga = '';
          changed = true;
        }
      }

      if (!changed) return prev;
      return {
        ...prev,
        firstChoicePostId: nextFirstId,
        firstChoiceZone: nextFirstZone,
        firstChoiceLga: nextFirstLga,
        secondChoicePostId: nextSecondId,
        secondChoiceZone: nextSecondZone,
        secondChoiceLga: nextSecondLga,
      };
    });

    if (clearedReasons.length > 0) {
      setDraftNotice(clearedReasons[0]);
    }
  }, [config, posts, form.gender]);

  const firstPost = useMemo(
    () => posts.find((p) => p.id === form.firstChoicePostId) ?? null,
    [posts, form.firstChoicePostId],
  );
  const secondPost = useMemo(
    () => posts.find((p) => p.id === form.secondChoicePostId) ?? null,
    [posts, form.secondChoicePostId],
  );

  const clearFieldError = useCallback((key: FieldErrorKey) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const updateField = <K extends keyof DraftFormState>(key: K, value: DraftFormState[K]) => {
    setError('');
    setDraftNotice('');
    setConfirmClearDraft(false);
    if (key !== 'step' && isFieldErrorKey(key)) {
      clearFieldError(key);
    }
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleMulti = (key: 'areasOfInterest' | 'skills', item: string) => {
    setError('');
    setConfirmClearDraft(false);
    clearFieldError(key);
    setForm((prev) => {
      const list = prev[key];
      const next = list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
      return { ...prev, [key]: next };
    });
  };

  const goToStep = (targetStep: WizardStep, options?: { preserveError?: boolean }) => {
    if (!options?.preserveError) {
      setError('');
    }
    setConfirmClearDraft(false);
    setForm((prev) => ({ ...prev, step: targetStep }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const collectStep1Errors = useCallback((): FieldErrors => {
    const errs: FieldErrors = {};
    const fullName = form.fullName.trim();
    if (fullName.length < 3) errs.fullName = 'Please enter your full name (at least 3 characters).';
    if (form.gender !== 'male' && form.gender !== 'female') {
      errs.gender = 'Please select Brother (Male) or Sister (Female).';
    }
    if (!normalizeNigerianPhone(form.whatsapp)) {
      errs.whatsapp = 'Enter a valid Nigerian WhatsApp number (e.g., 08031234567 or +2348031234567).';
    }
    if (!NYSC_CODE_REGEX.test(normalizeNyscCode(form.nyscCode))) {
      errs.nyscCode = 'NYSC state code must match OS/26A/1234 (batch A, B, or C).';
    }
    if (!form.lga || !ALL_LGAS.includes(form.lga)) {
      errs.lga = 'Please select your LGA of primary assignment.';
    }
    if (form.institution.trim().length < 2) {
      errs.institution = 'Please enter your institution attended.';
    }
    if (form.courseOfStudy.trim().length < 2) {
      errs.courseOfStudy = 'Please enter your course of study.';
    }
    if (form.areasOfInterest.length === 0) {
      errs.areasOfInterest = 'Please select at least one area of interest.';
    }
    if (form.skills.length === 0) {
      errs.skills = 'Please select at least one skill.';
    }
    if (!form.weeklyAvailability) {
      errs.weeklyAvailability = 'Please choose your weekly availability.';
    }
    if (form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) {
      errs.email = 'Please enter a valid email address or leave this field blank.';
    }
    if (form.portfolioUrl.trim() && !isValidHttpUrl(form.portfolioUrl.trim())) {
      errs.portfolioUrl = 'Portfolio link must start with https:// or http://';
    }
    if (form.previousExperience.length > FIELD_LIMITS.previousExperience) {
      errs.previousExperience = `Keep previous experience within ${FIELD_LIMITS.previousExperience} characters.`;
    }
    if (!form.ndpaConsent) {
      errs.ndpaConsent = 'Please tick the Nigeria Data Protection Act consent box to continue.';
    }
    return errs;
  }, [form]);

  const collectStep2Errors = useCallback((): FieldErrors => {
    const errs: FieldErrors = {};
    if (!firstPost) {
      errs.firstChoicePostId = 'Please select your first choice volunteer post.';
    } else {
      if (!firstPost.available) {
        errs.firstChoicePostId = `${firstPost.name} is currently closed or at capacity.`;
      } else if (firstPost.genderRestriction === 'male' && form.gender !== 'male') {
        errs.firstChoicePostId = `${firstPost.name} is for brothers only.`;
      } else if (firstPost.genderRestriction === 'female' && form.gender !== 'female') {
        errs.firstChoicePostId = `${firstPost.name} is for sisters only.`;
      }
      if (firstPost.requiresZone && !form.firstChoiceZone) {
        errs.firstChoiceZone = `Select a Zone (A–E) for ${firstPost.name}.`;
      }
      if (firstPost.requiresLga && !form.firstChoiceLga) {
        errs.firstChoiceLga = `Select an LGA for ${firstPost.name}.`;
      }
    }

    if (secondPost) {
      if (!secondPost.available) {
        errs.secondChoicePostId = `${secondPost.name} is currently unavailable.`;
      } else if (secondPost.genderRestriction === 'male' && form.gender !== 'male') {
        errs.secondChoicePostId = `${secondPost.name} is for brothers only.`;
      } else if (secondPost.genderRestriction === 'female' && form.gender !== 'female') {
        errs.secondChoicePostId = `${secondPost.name} is for sisters only.`;
      } else if (
        firstPost &&
        secondPost.id === firstPost.id &&
        form.secondChoiceZone === form.firstChoiceZone &&
        form.secondChoiceLga === form.firstChoiceLga
      ) {
        errs.secondChoicePostId = 'Your second choice must be different from your first choice.';
      }
      if (secondPost.requiresZone && !form.secondChoiceZone) {
        errs.secondChoiceZone = `Select a Zone (A–E) for your second choice (${secondPost.name}).`;
      }
      if (secondPost.requiresLga && !form.secondChoiceLga) {
        errs.secondChoiceLga = `Select an LGA for your second choice (${secondPost.name}).`;
      }
    }
    return errs;
  }, [firstPost, secondPost, form.gender, form.firstChoiceZone, form.firstChoiceLga, form.secondChoiceZone, form.secondChoiceLga]);

  const showStepErrors = (errs: FieldErrors, step: WizardStep, customSummary?: string): boolean => {
    const entries = Object.entries(errs) as Array<[FieldErrorKey, string]>;
    if (entries.length === 0) return false;
    const [firstKey, firstMsg] = entries[0];
    setFieldErrors(errs);
    setError(
      customSummary ||
        (entries.length === 1
          ? firstMsg
          : `Please fix ${entries.length} highlighted fields to continue.`),
    );
    setForm((prev) => (prev.step === step ? prev : { ...prev, step }));
    scrollToField(FIELD_DOM_IDS[firstKey]);
    return true;
  };

  const goNext = () => {
    if (form.step === 1) {
      const errs = collectStep1Errors();
      if (showStepErrors(errs, 1)) return;
      setError('');
      setFieldErrors({});
      setForm((prev) => {
        const next: DraftFormState = { ...prev, step: 2 };
        const p1 = posts.find((p) => p.id === prev.firstChoicePostId);
        if (p1 && p1.genderRestriction !== 'any' && p1.genderRestriction !== prev.gender) {
          next.firstChoicePostId = null;
          next.firstChoiceZone = '';
          next.firstChoiceLga = '';
        }
        const p2 = posts.find((p) => p.id === prev.secondChoicePostId);
        if (p2 && p2.genderRestriction !== 'any' && p2.genderRestriction !== prev.gender) {
          next.secondChoicePostId = null;
          next.secondChoiceZone = '';
          next.secondChoiceLga = '';
        }
        return next;
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (form.step === 2) {
      const errs = collectStep2Errors();
      if (showStepErrors(errs, 2)) return;
      setError('');
      setFieldErrors({});
      goToStep(3);
    }
  };

  const handleStepIndicatorClick = (target: WizardStep) => {
    if (submitting || target === form.step) return;
    if (target < form.step) {
      goToStep(target);
      return;
    }
    if (form.step === 1 && target >= 2) {
      const errs1 = collectStep1Errors();
      if (showStepErrors(errs1, 1)) return;
      if (target === 2) {
        goToStep(2);
        return;
      }
    }
    if (target === 3) {
      const errs2 = collectStep2Errors();
      if (showStepErrors(errs2, 2)) return;
      goToStep(3);
    }
  };

  const handleClearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setForm(DEFAULT_DRAFT);
    setFieldErrors({});
    setError('');
    setDraftNotice('');
    setSavedNotice('');
    setConfirmClearDraft(false);
    formStartedAtRef.current = Date.now();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async () => {
    if (submitting) return;

    const errs1 = collectStep1Errors();
    if (showStepErrors(errs1, 1)) return;

    const errs2 = collectStep2Errors();
    if (showStepErrors(errs2, 2)) return;

    setSubmitting(true);
    setError('');
    setFieldErrors({});

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);

    try {
      const response = await fetch('/api/public/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          gender: form.gender,
          whatsapp: form.whatsapp.trim(),
          nyscCode: normalizeNyscCode(form.nyscCode),
          lga: form.lga,
          institution: form.institution.trim(),
          courseOfStudy: form.courseOfStudy.trim(),
          areasOfInterest: form.areasOfInterest,
          skills: form.skills,
          weeklyAvailability: form.weeklyAvailability,
          email: form.email.trim(),
          previousExperience: form.previousExperience.trim(),
          portfolioUrl: form.portfolioUrl.trim(),
          ndpaConsent: form.ndpaConsent,
          firstChoicePostId: form.firstChoicePostId,
          firstChoiceZone: firstPost?.requiresZone ? form.firstChoiceZone : null,
          firstChoiceLga: firstPost?.requiresLga ? form.firstChoiceLga : null,
          secondChoicePostId: form.secondChoicePostId || null,
          secondChoiceZone: secondPost?.requiresZone ? form.secondChoiceZone : null,
          secondChoiceLga: secondPost?.requiresLga ? form.secondChoiceLga : null,
          website_url_hp: honeypot,
          formStartedAt: formStartedAtRef.current,
        }),
      });

      const rawText = await response.text();
      let payload: {
        error?: string;
        token?: string;
        issues?: Array<{ path: string; message: string }>;
        applicant?: { volunteerNumber: string };
      } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.token || !payload.applicant?.volunteerNumber) {
        if (Array.isArray(payload.issues) && payload.issues.length > 0) {
          const serverErrors: FieldErrors = {};
          let targetStep: WizardStep = 3;
          for (const issue of payload.issues) {
            if (isFieldErrorKey(issue.path) && !serverErrors[issue.path]) {
              serverErrors[issue.path] = issue.message;
              if (STEP1_FIELDS.has(issue.path)) {
                targetStep = 1;
              } else if (targetStep !== 1) {
                targetStep = 2;
              }
            }
          }
          if (Object.keys(serverErrors).length > 0 && targetStep !== 3) {
            showStepErrors(serverErrors, targetStep, payload.error);
            return;
          }
        }

        const msg = payload.error || 'Could not submit registration. Please review your details and try again.';
        setError(msg);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      onRegistered(payload.token, payload.applicant.volunteerNumber);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError(
          'Request timed out on a slow connection. Your draft is safely saved on this device — please tap submit again once reconnected.',
        );
      } else {
        setError(
          'Network error while submitting. Your draft is safely saved on this device — please tap submit again once reconnected.',
        );
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      window.clearTimeout(timeoutId);
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (form.step < 3) {
      goNext();
    } else {
      void handleSubmit();
    }
  };

  if (config?.settings && !config.settings.isRegistrationOpen) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <h1 className="font-display text-3xl font-semibold text-[#0C2217]">Registration is closed</h1>
        <p className="mt-3 text-base text-[#43574C]">
          The application window for this cycle has closed. If you already registered, you can still view your status or download your slip.
        </p>
        <button
          type="button"
          onClick={onGoResume}
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0D6E3F] px-6 text-base font-semibold text-white transition-colors hover:bg-[#09522E]"
        >
          Resume or Check Result
        </button>
      </div>
    );
  }

  const currentMeta = STEP_META[form.step];
  const hasAnyDraftContent = !isDraftEmpty(form);
  const inputClass = (key: FieldErrorKey, extra = '') =>
    `mt-1.5 h-12 w-full rounded-xl border px-4 text-base text-[#0C2217] transition-colors focus:bg-white focus:outline-none ${
      fieldErrors[key]
        ? 'border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]'
        : 'border-[#C6D2C9] bg-[#FAFBF9] focus:border-[#0D6E3F]'
    } ${extra}`;

  return (
    <form onSubmit={handleFormSubmit} noValidate className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
      {/* Header & Progress Bar */}
      <div className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-[#0D6E3F]">
            Step {form.step} of 3 · {currentMeta.label}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#43574C]">
                <Save className="h-3.5 w-3.5" />
                {savedNotice}
              </span>
            )}
            {hasAnyDraftContent && !confirmClearDraft && (
              <button
                type="button"
                onClick={() => setConfirmClearDraft(true)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#5C7065] hover:text-[#991B1B] hover:underline"
              >
                <RotateCcw className="h-3 w-3" />
                Clear draft
              </button>
            )}
            {confirmClearDraft && (
              <span className="inline-flex items-center gap-2 rounded-lg border border-[#DC2626]/25 bg-[#FEF2F2] px-2.5 py-1 text-xs">
                <span className="text-[#991B1B]">Reset form?</span>
                <button
                  type="button"
                  onClick={handleClearDraft}
                  className="font-semibold text-[#991B1B] underline"
                >
                  Yes, clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearDraft(false)}
                  className="font-medium text-[#43574C] hover:underline"
                >
                  Cancel
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Clickable step rail */}
        <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Registration steps">
          {([1, 2, 3] as WizardStep[]).map((s) => {
            const isActive = form.step === s;
            const isDone = form.step > s;
            return (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => handleStepIndicatorClick(s)}
                  disabled={submitting}
                  className={`flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors sm:px-3 ${
                    isActive
                      ? 'border-[#0D6E3F] bg-[#EEF5F0] text-[#0D6E3F]'
                      : isDone
                        ? 'border-[#C6D2C9] bg-white text-[#0C2217] hover:border-[#0D6E3F]'
                        : 'border-[#E3EAE4] bg-[#FAFBF9] text-[#5C7065] hover:border-[#C6D2C9]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                      isActive
                        ? 'bg-[#0D6E3F] text-white'
                        : isDone
                          ? 'bg-[#0D6E3F]/15 text-[#0D6E3F]'
                          : 'bg-[#E3EAE4] text-[#5C7065]'
                    }`}
                  >
                    {isDone ? <Check className="h-3 w-3" /> : s}
                  </span>
                  <span className="truncate">{STEP_META[s].label}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div
          role="progressbar"
          aria-label="Registration progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={currentMeta.progress}
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E3EAE4]"
        >
          <div
            className="h-full rounded-full bg-[#0D6E3F] transition-all duration-300"
            style={{ width: `${currentMeta.progress}%` }}
          />
        </div>

        <h1 className="font-display mt-5 text-2xl font-semibold text-[#0C2217] sm:text-3xl">
          {currentMeta.title}
        </h1>
        <p className="mt-1.5 text-sm text-[#43574C]">{currentMeta.subtitle}</p>
      </div>

      {draftNotice && (
        <div
          role="status"
          className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-[#E5C97B] bg-[#FBF6E8] p-4 text-sm text-[#6B4E00]"
        >
          <p>{draftNotice}</p>
          <button
            type="button"
            onClick={() => setDraftNotice('')}
            className="shrink-0 text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{error}</p>
            {DUPLICATE_ERROR_REGEX.test(error) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onGoResume}
                  className="text-sm font-semibold underline"
                >
                  Go to Resume / Check Result
                </button>
                {form.step !== 1 && (
                  <button
                    type="button"
                    onClick={() => goToStep(1, { preserveError: true })}
                    className="text-sm font-medium underline"
                  >
                    Edit WhatsApp or NYSC code
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Visually hidden honeypot for spam bots */}
      <input
        type="text"
        name="website_url_hp"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="sr-only"
      />

      {/* STEP 1: PERSONAL DETAILS */}
      {form.step === 1 && (
        <div className="space-y-6 rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="fullName" className="block text-sm font-semibold text-[#0C2217]">
                Full Name *
              </label>
              <input
                id="fullName"
                type="text"
                autoComplete="name"
                maxLength={FIELD_LIMITS.fullName}
                aria-invalid={Boolean(fieldErrors.fullName)}
                aria-describedby={fieldErrors.fullName ? 'fullName-error' : undefined}
                value={form.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                placeholder="e.g. Aisha Abdullahi Bello"
                className={inputClass('fullName')}
              />
              {fieldErrors.fullName && (
                <p id="fullName-error" className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div className="sm:col-span-2">
              <span id="gender-label" className="block text-sm font-semibold text-[#0C2217]">
                Gender *
              </span>
              <div
                id="gender-group"
                role="radiogroup"
                aria-labelledby="gender-label"
                tabIndex={-1}
                className="mt-2 grid grid-cols-2 gap-3 focus:outline-none"
              >
                {[
                  { value: 'male' as const, label: 'Brother (Male)' },
                  { value: 'female' as const, label: 'Sister (Female)' },
                ].map((opt) => {
                  const active = form.gender === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => updateField('gender', opt.value)}
                      className={`flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-semibold transition-colors ${
                        active
                          ? 'border-[#0D6E3F] bg-[#EEF5F0] text-[#0D6E3F]'
                          : fieldErrors.gender
                            ? 'border-[#DC2626] bg-[#FEF2F2]/30 text-[#43574C] hover:border-[#0D6E3F]'
                            : 'border-[#C6D2C9] bg-white text-[#43574C] hover:border-[#0D6E3F]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {fieldErrors.gender && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.gender}</p>
              )}
            </div>

            <div>
              <label htmlFor="whatsapp" className="block text-sm font-semibold text-[#0C2217]">
                WhatsApp Number *
              </label>
              <input
                id="whatsapp"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={FIELD_LIMITS.whatsapp}
                aria-invalid={Boolean(fieldErrors.whatsapp)}
                aria-describedby="whatsapp-hint"
                value={form.whatsapp}
                onChange={(e) => updateField('whatsapp', e.target.value)}
                placeholder="0803 123 4567"
                className={inputClass('whatsapp', 'font-mono')}
              />
              {fieldErrors.whatsapp ? (
                <p id="whatsapp-hint" className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.whatsapp}
                </p>
              ) : (
                <p id="whatsapp-hint" className="mt-1 text-xs text-[#43574C]">
                  {normalizedPhonePreview ? (
                    <span className="inline-flex items-center gap-1 text-[#0D6E3F]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Saved as <span className="font-mono font-medium">{normalizedPhonePreview}</span>
                    </span>
                  ) : (
                    'Nigerian number saved as +234 (unique)'
                  )}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="nyscCode" className="block text-sm font-semibold text-[#0C2217]">
                NYSC State Code *
              </label>
              <input
                id="nyscCode"
                type="text"
                autoCapitalize="characters"
                maxLength={FIELD_LIMITS.nyscCode}
                aria-invalid={Boolean(fieldErrors.nyscCode)}
                aria-describedby="nyscCode-hint"
                value={form.nyscCode}
                onChange={(e) => updateField('nyscCode', formatNyscInput(e.target.value))}
                placeholder="OS/26A/1234"
                className={inputClass('nyscCode', 'font-mono uppercase')}
              />
              {fieldErrors.nyscCode ? (
                <p id="nyscCode-hint" className="mt-1 text-xs font-medium text-[#DC2626]">
                  {fieldErrors.nyscCode}
                </p>
              ) : (
                <p id="nyscCode-hint" className="mt-1 text-xs text-[#43574C]">
                  {isNyscValid ? (
                    <span className="inline-flex items-center gap-1 text-[#0D6E3F]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Valid code: <span className="font-mono font-medium">{normalizedNyscPreview}</span>
                    </span>
                  ) : (
                    'Format: OS/26A/1234 (batch A, B, or C)'
                  )}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="lga" className="block text-sm font-semibold text-[#0C2217]">
                LGA of Primary Assignment *
              </label>
              <select
                id="lga"
                aria-invalid={Boolean(fieldErrors.lga)}
                value={form.lga}
                onChange={(e) => updateField('lga', e.target.value)}
                className={inputClass('lga')}
              >
                <option value="">Select LGA (30 Osun LGAs)</option>
                {ZONES.map((z) => (
                  <optgroup key={z.code} label={z.name}>
                    {z.lgas.map((lga) => (
                      <option key={lga} value={lga}>
                        {lga}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {fieldErrors.lga && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.lga}</p>
              )}
            </div>

            <div>
              <label htmlFor="zoneDisplay" className="block text-sm font-semibold text-[#0C2217]">
                Zone (District — auto-filled)
              </label>
              <input
                id="zoneDisplay"
                type="text"
                readOnly
                value={zoneCode ? `Zone ${zoneCode}` : 'Select an LGA first'}
                className="mt-1.5 h-12 w-full rounded-xl border border-[#E3EAE4] bg-[#F1F5F2] px-4 text-base font-semibold text-[#0D6E3F]"
              />
            </div>

            <div>
              <label htmlFor="institution" className="block text-sm font-semibold text-[#0C2217]">
                Institution Attended *
              </label>
              <input
                id="institution"
                type="text"
                maxLength={FIELD_LIMITS.institution}
                aria-invalid={Boolean(fieldErrors.institution)}
                value={form.institution}
                onChange={(e) => updateField('institution', e.target.value)}
                placeholder="e.g. Obafemi Awolowo University"
                className={inputClass('institution')}
              />
              {fieldErrors.institution && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.institution}</p>
              )}
            </div>

            <div>
              <label htmlFor="courseOfStudy" className="block text-sm font-semibold text-[#0C2217]">
                Course of Study *
              </label>
              <input
                id="courseOfStudy"
                type="text"
                maxLength={FIELD_LIMITS.courseOfStudy}
                aria-invalid={Boolean(fieldErrors.courseOfStudy)}
                value={form.courseOfStudy}
                onChange={(e) => updateField('courseOfStudy', e.target.value)}
                placeholder="e.g. Computer Science"
                className={inputClass('courseOfStudy')}
              />
              {fieldErrors.courseOfStudy && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.courseOfStudy}</p>
              )}
            </div>
          </div>

          {/* Areas of interest */}
          <div id="areasOfInterest-group" tabIndex={-1} className="focus:outline-none">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#0C2217]">
                Areas of Interest *{' '}
                <span className="font-normal text-[#43574C]">(select all that apply)</span>
              </span>
              {form.areasOfInterest.length > 0 && (
                <span className="text-xs font-medium text-[#0D6E3F]">
                  {form.areasOfInterest.length} selected
                </span>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {AREAS_OF_INTEREST_OPTIONS.map((item) => {
                const selected = form.areasOfInterest.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMulti('areasOfInterest', item)}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'border-[#0D6E3F] bg-[#EEF5F0] font-medium text-[#0C2217]'
                        : fieldErrors.areasOfInterest
                          ? 'border-[#DC2626]/60 bg-white text-[#43574C] hover:border-[#0D6E3F]'
                          : 'border-[#DCE3DD] bg-white text-[#43574C] hover:border-[#0D6E3F]'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selected ? 'border-[#0D6E3F] bg-[#0D6E3F] text-white' : 'border-[#9FB0A5]'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                    <span>{item}</span>
                  </button>
                );
              })}
            </div>
            {fieldErrors.areasOfInterest && (
              <p className="mt-1.5 text-xs font-medium text-[#DC2626]">
                {fieldErrors.areasOfInterest}
              </p>
            )}
          </div>

          {/* Skills */}
          <div id="skills-group" tabIndex={-1} className="focus:outline-none">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#0C2217]">
                Skills * <span className="font-normal text-[#43574C]">(select all that apply)</span>
              </span>
              {form.skills.length > 0 && (
                <span className="text-xs font-medium text-[#0D6E3F]">
                  {form.skills.length} selected
                </span>
              )}
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SKILLS_OPTIONS.map((item) => {
                const selected = form.skills.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMulti('skills', item)}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'border-[#0D6E3F] bg-[#EEF5F0] font-medium text-[#0C2217]'
                        : fieldErrors.skills
                          ? 'border-[#DC2626]/60 bg-white text-[#43574C] hover:border-[#0D6E3F]'
                          : 'border-[#DCE3DD] bg-white text-[#43574C] hover:border-[#0D6E3F]'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        selected ? 'border-[#0D6E3F] bg-[#0D6E3F] text-white' : 'border-[#9FB0A5]'
                      }`}
                    >
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                    <span>{item}</span>
                  </button>
                );
              })}
            </div>
            {fieldErrors.skills && (
              <p className="mt-1.5 text-xs font-medium text-[#DC2626]">{fieldErrors.skills}</p>
            )}
          </div>

          <div>
            <label htmlFor="availability" className="block text-sm font-semibold text-[#0C2217]">
              Weekly Availability *
            </label>
            <select
              id="availability"
              aria-invalid={Boolean(fieldErrors.weeklyAvailability)}
              value={form.weeklyAvailability}
              onChange={(e) => updateField('weeklyAvailability', e.target.value)}
              className={inputClass('weeklyAvailability')}
            >
              <option value="">Choose weekly time you can commit</option>
              {WEEKLY_AVAILABILITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {fieldErrors.weeklyAvailability && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.weeklyAvailability}
              </p>
            )}
          </div>

          {/* Optional fields */}
          <div className="border-t border-[#E3EAE4] pt-6">
            <p className="text-sm font-semibold text-[#43574C]">Optional Details</p>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="email" className="block text-sm font-medium text-[#0C2217]">
                  Email Address
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  maxLength={FIELD_LIMITS.email}
                  aria-invalid={Boolean(fieldErrors.email)}
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="name@example.com"
                  className={inputClass('email')}
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.email}</p>
                )}
              </div>
              <div>
                <label htmlFor="portfolioUrl" className="block text-sm font-medium text-[#0C2217]">
                  Portfolio / LinkedIn / Drive Link
                </label>
                <input
                  id="portfolioUrl"
                  type="url"
                  maxLength={FIELD_LIMITS.portfolioUrl}
                  aria-invalid={Boolean(fieldErrors.portfolioUrl)}
                  value={form.portfolioUrl}
                  onChange={(e) => updateField('portfolioUrl', e.target.value)}
                  placeholder="https://..."
                  className={inputClass('portfolioUrl')}
                />
                {fieldErrors.portfolioUrl && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.portfolioUrl}
                  </p>
                )}
              </div>
              <div className="sm:col-span-2">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="previousExperience"
                    className="block text-sm font-medium text-[#0C2217]"
                  >
                    Previous Volunteer Experience
                  </label>
                  <span className="text-xs tabular-nums text-[#5C7065]">
                    {form.previousExperience.length} / {FIELD_LIMITS.previousExperience}
                  </span>
                </div>
                <textarea
                  id="previousExperience"
                  rows={3}
                  maxLength={FIELD_LIMITS.previousExperience}
                  aria-invalid={Boolean(fieldErrors.previousExperience)}
                  value={form.previousExperience}
                  onChange={(e) => updateField('previousExperience', e.target.value)}
                  placeholder="Briefly mention any MSSN, campus, or community volunteering experience."
                  className={`mt-1.5 w-full rounded-xl border p-4 text-base text-[#0C2217] transition-colors focus:bg-white focus:outline-none ${
                    fieldErrors.previousExperience
                      ? 'border-[#DC2626] bg-[#FEF2F2]/40 focus:border-[#DC2626]'
                      : 'border-[#C6D2C9] bg-[#FAFBF9] focus:border-[#0D6E3F]'
                  }`}
                />
                {fieldErrors.previousExperience && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.previousExperience}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* NDPA Consent */}
          <div>
            <label
              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                fieldErrors.ndpaConsent
                  ? 'border-[#DC2626] bg-[#FEF2F2]/40'
                  : 'border-[#D7E0D9] bg-[#FAFBF9]'
              }`}
            >
              <input
                id="ndpaConsent"
                type="checkbox"
                checked={form.ndpaConsent}
                aria-invalid={Boolean(fieldErrors.ndpaConsent)}
                onChange={(e) => updateField('ndpaConsent', e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 accent-[#0D6E3F]"
              />
              <span className="text-sm leading-relaxed text-[#0C2217]">
                <strong>Consent under the Nigeria Data Protection Act (NDPA) *</strong> — I consent
                to MCAN Osun State Chapter securely collecting and processing my registration
                details and assessment responses strictly for volunteer selection, coordination, and
                official communication.
              </span>
            </label>
            {fieldErrors.ndpaConsent && (
              <p className="mt-1.5 text-xs font-medium text-[#DC2626]">
                {fieldErrors.ndpaConsent}
              </p>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: CHOOSE POST */}
      {form.step === 2 && (
        <div className="space-y-6 rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-8">
          <div>
            <PostDropdown
              id="firstChoice"
              label="First Choice Post (Determines Your Assessment) *"
              placeholder="Select your first choice post"
              posts={eligiblePosts}
              value={form.firstChoicePostId}
              loading={configLoading}
              loadError={configError || (!configLoading && !config)}
              loadErrorDetail={configErrorDetail}
              onRetry={onRetryConfig}
              defaultOpen={form.firstChoicePostId === null}
              onChange={(id) => {
                setForm((prev) => {
                  const selected = posts.find((p) => p.id === id) ?? null;
                  const clearDuplicateSecond =
                    id !== null &&
                    prev.secondChoicePostId === id &&
                    !selected?.requiresZone &&
                    !selected?.requiresLga;
                  return {
                    ...prev,
                    firstChoicePostId: id,
                    firstChoiceZone: '',
                    firstChoiceLga: '',
                    secondChoicePostId: clearDuplicateSecond ? null : prev.secondChoicePostId,
                    secondChoiceZone: clearDuplicateSecond ? '' : prev.secondChoiceZone,
                    secondChoiceLga: clearDuplicateSecond ? '' : prev.secondChoiceLga,
                  };
                });
                clearFieldError('firstChoicePostId');
                clearFieldError('firstChoiceZone');
                clearFieldError('firstChoiceLga');
                clearFieldError('secondChoicePostId');
                setError('');
                setDraftNotice('');
              }}
            />
            {fieldErrors.firstChoicePostId && (
              <p className="mt-1.5 text-xs font-medium text-[#DC2626]">
                {fieldErrors.firstChoicePostId}
              </p>
            )}

            {firstPost?.requiresZone && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="firstZone" className="block text-sm font-semibold text-[#0C2217]">
                    Select District Zone for {firstPost.name} *
                  </label>
                  {zoneCode && form.firstChoiceZone !== zoneCode && (
                    <button
                      type="button"
                      onClick={() => updateField('firstChoiceZone', zoneCode)}
                      className="text-xs font-semibold text-[#0D6E3F] hover:underline"
                    >
                      Use my PPA Zone ({zoneCode})
                    </button>
                  )}
                </div>
                <select
                  id="firstZone"
                  aria-invalid={Boolean(fieldErrors.firstChoiceZone)}
                  value={form.firstChoiceZone}
                  onChange={(e) => updateField('firstChoiceZone', e.target.value)}
                  className={inputClass('firstChoiceZone')}
                >
                  <option value="">Choose Zone A–E</option>
                  {ZONES.map((z) => (
                    <option key={z.code} value={z.code}>
                      {z.name} ({z.lgas.length} LGAs)
                    </option>
                  ))}
                </select>
                {fieldErrors.firstChoiceZone && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.firstChoiceZone}
                  </p>
                )}
              </div>
            )}

            {firstPost?.requiresLga && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="firstLga" className="block text-sm font-semibold text-[#0C2217]">
                    Select LGA for {firstPost.name} *
                  </label>
                  {form.lga && form.firstChoiceLga !== form.lga && (
                    <button
                      type="button"
                      onClick={() => updateField('firstChoiceLga', form.lga)}
                      className="text-xs font-semibold text-[#0D6E3F] hover:underline"
                    >
                      Use my PPA LGA ({form.lga})
                    </button>
                  )}
                </div>
                <select
                  id="firstLga"
                  aria-invalid={Boolean(fieldErrors.firstChoiceLga)}
                  value={form.firstChoiceLga}
                  onChange={(e) => updateField('firstChoiceLga', e.target.value)}
                  className={inputClass('firstChoiceLga')}
                >
                  <option value="">Choose one of 30 Osun LGAs</option>
                  {ZONES.map((z) => (
                    <optgroup key={z.code} label={z.name}>
                      {z.lgas.map((lga) => (
                        <option key={lga} value={lga}>
                          {lga}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {fieldErrors.firstChoiceLga && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.firstChoiceLga}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-[#E3EAE4] pt-6">
            <PostDropdown
              id="secondChoice"
              label="Second Choice Post (Optional)"
              placeholder="No second choice"
              posts={eligiblePosts}
              value={form.secondChoicePostId}
              disabledPostId={
                firstPost && !firstPost.requiresZone && !firstPost.requiresLga ? firstPost.id : null
              }
              disabledReason="1st choice"
              allowClear
              clearLabel="No second choice"
              loading={configLoading}
              loadError={configError || (!configLoading && !config)}
              loadErrorDetail={configErrorDetail}
              onRetry={onRetryConfig}
              onChange={(id) => {
                setForm((prev) => ({
                  ...prev,
                  secondChoicePostId: id,
                  secondChoiceZone: '',
                  secondChoiceLga: '',
                }));
                clearFieldError('secondChoicePostId');
                clearFieldError('secondChoiceZone');
                clearFieldError('secondChoiceLga');
                setError('');
                setDraftNotice('');
              }}
            />
            {fieldErrors.secondChoicePostId && (
              <p className="mt-1.5 text-xs font-medium text-[#DC2626]">
                {fieldErrors.secondChoicePostId}
              </p>
            )}

            {secondPost?.requiresZone && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="secondZone" className="block text-sm font-medium text-[#0C2217]">
                    Select Zone for {secondPost.name} *
                  </label>
                  {zoneCode && form.secondChoiceZone !== zoneCode && (
                    <button
                      type="button"
                      onClick={() => updateField('secondChoiceZone', zoneCode)}
                      className="text-xs font-semibold text-[#0D6E3F] hover:underline"
                    >
                      Use my PPA Zone ({zoneCode})
                    </button>
                  )}
                </div>
                <select
                  id="secondZone"
                  aria-invalid={Boolean(fieldErrors.secondChoiceZone)}
                  value={form.secondChoiceZone}
                  onChange={(e) => updateField('secondChoiceZone', e.target.value)}
                  className={inputClass('secondChoiceZone')}
                >
                  <option value="">Choose Zone A–E</option>
                  {ZONES.map((z) => (
                    <option key={z.code} value={z.code}>
                      {z.name}
                    </option>
                  ))}
                </select>
                {fieldErrors.secondChoiceZone && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.secondChoiceZone}
                  </p>
                )}
              </div>
            )}

            {secondPost?.requiresLga && (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="secondLga" className="block text-sm font-medium text-[#0C2217]">
                    Select LGA for {secondPost.name} *
                  </label>
                  {form.lga && form.secondChoiceLga !== form.lga && (
                    <button
                      type="button"
                      onClick={() => updateField('secondChoiceLga', form.lga)}
                      className="text-xs font-semibold text-[#0D6E3F] hover:underline"
                    >
                      Use my PPA LGA ({form.lga})
                    </button>
                  )}
                </div>
                <select
                  id="secondLga"
                  aria-invalid={Boolean(fieldErrors.secondChoiceLga)}
                  value={form.secondChoiceLga}
                  onChange={(e) => updateField('secondChoiceLga', e.target.value)}
                  className={inputClass('secondChoiceLga')}
                >
                  <option value="">Choose one of 30 Osun LGAs</option>
                  {ZONES.map((z) => (
                    <optgroup key={z.code} label={z.name}>
                      {z.lgas.map((lga) => (
                        <option key={lga} value={lga}>
                          {lga}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {fieldErrors.secondChoiceLga && (
                  <p className="mt-1 text-xs font-medium text-[#DC2626]">
                    {fieldErrors.secondChoiceLga}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#D7E0D9] bg-[#FBF6E8] p-4 text-sm text-[#43574C]">
            <strong className="font-semibold text-[#0C2217]">Note on eligibility:</strong>{' '}
            {hasGenderRestrictedPosts
              ? 'Only volunteer posts matching your selected gender are shown above. Your first choice determines your assessment.'
              : 'All available volunteer roles are open to both brothers and sisters. Your first choice determines your assessment.'}
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW & SUBMIT */}
      {form.step === 3 && (
        <div className="space-y-6 rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-8">
          {/* Personal Details Summary */}
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-[#E3EAE4] pb-3">
              <h2 className="text-sm font-semibold text-[#0C2217]">Personal Details</h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => goToStep(1)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6E3F] hover:underline disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            </div>
            <dl className="divide-y divide-[#E3EAE4] text-sm">
              {[
                { label: 'Full Name', value: form.fullName.trim() },
                {
                  label: 'Gender',
                  value: form.gender === 'male' ? 'Brother (Male)' : 'Sister (Female)',
                },
                {
                  label: 'WhatsApp Number',
                  value: normalizeNigerianPhone(form.whatsapp) || form.whatsapp,
                  mono: true,
                },
                {
                  label: 'NYSC State Code',
                  value: normalizeNyscCode(form.nyscCode),
                  mono: true,
                },
                { label: 'PPA LGA / Zone', value: `${form.lga} · Zone ${zoneCode ?? '—'}` },
                { label: 'Institution', value: form.institution.trim() },
                { label: 'Course of Study', value: form.courseOfStudy.trim() },
                { label: 'Areas of Interest', value: form.areasOfInterest.join(', ') },
                { label: 'Skills', value: form.skills.join(', ') },
                { label: 'Weekly Availability', value: form.weeklyAvailability },
                { label: 'Email (optional)', value: form.email.trim() || '—' },
                { label: 'Portfolio (optional)', value: form.portfolioUrl.trim() || '—' },
                {
                  label: 'Previous Experience (optional)',
                  value: form.previousExperience.trim() || '—',
                  multiline: true,
                },
              ].map((row) => (
                <div key={row.label} className="grid gap-1 py-3 sm:grid-cols-3">
                  <dt className="font-medium text-[#43574C]">{row.label}</dt>
                  <dd
                    className={`min-w-0 break-words font-semibold text-[#0C2217] sm:col-span-2 ${
                      row.mono ? 'font-mono' : ''
                    } ${row.multiline ? 'whitespace-pre-line font-normal' : ''}`}
                  >
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* Post Choices Summary */}
          <div>
            <div className="flex items-center justify-between gap-3 border-b border-[#E3EAE4] pb-3">
              <h2 className="text-sm font-semibold text-[#0C2217]">Volunteer Post Choices</h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => goToStep(2)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D6E3F] hover:underline disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            </div>
            <dl className="divide-y divide-[#E3EAE4] text-sm">
              {[
                [
                  'First Choice Post',
                  firstPost
                    ? `${firstPost.name}${form.firstChoiceZone ? ` — Zone ${form.firstChoiceZone}` : ''}${form.firstChoiceLga ? ` — ${form.firstChoiceLga}` : ''}`
                    : '—',
                ],
                [
                  'Second Choice Post',
                  secondPost
                    ? `${secondPost.name}${form.secondChoiceZone ? ` — Zone ${form.secondChoiceZone}` : ''}${form.secondChoiceLga ? ` — ${form.secondChoiceLga}` : ''}`
                    : 'None selected',
                ],
              ].map(([label, val]) => (
                <div key={label} className="grid gap-1 py-3 sm:grid-cols-3">
                  <dt className="font-medium text-[#43574C]">{label}</dt>
                  <dd className="min-w-0 break-words font-semibold text-[#0C2217] sm:col-span-2">
                    {val}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-xl border border-[#D7E0D9] bg-[#EEF5F0] p-4 text-sm text-[#0C2217]">
            Confirming below generates your permanent Volunteer Number (e.g.,{' '}
            <span className="font-mono font-semibold">MCAN-OS-26-ICT-0001</span>) and opens your
            assessment instructions. You do not need to rush into the test immediately — you can
            resume anytime with your Volunteer Number and WhatsApp number.
          </div>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {form.step > 1 ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => goToStep((form.step - 1) as WizardStep)}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[#C6D2C9] bg-white px-6 text-base font-semibold text-[#0C2217] transition-colors hover:bg-[#EEF5F0] disabled:opacity-60"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        ) : (
          <div />
        )}

        {form.step < 3 ? (
          <button
            type="submit"
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-8 text-base font-semibold text-white transition-colors hover:bg-[#09522E]"
          >
            <span>Continue</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-8 text-base font-semibold text-white transition-colors hover:bg-[#09522E] disabled:opacity-60"
          >
            <span>
              {submitting ? 'Submitting Registration...' : 'Submit & Get Volunteer Number'}
            </span>
            {!submitting && <Check className="h-4 w-4" />}
          </button>
        )}
      </div>
    </form>
  );
}
