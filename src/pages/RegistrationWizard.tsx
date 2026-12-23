import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Save } from 'lucide-react';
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

interface DraftFormState {
  step: 1 | 2 | 3;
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
  const [form, setForm] = useState<DraftFormState>(() => {
    try {
      const saved = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DraftFormState>;
        const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
        return {
          ...DEFAULT_DRAFT,
          ...parsed,
          step: parsed.step === 2 || parsed.step === 3 ? parsed.step : 1,
          fullName: str(parsed.fullName),
          gender: parsed.gender === 'male' || parsed.gender === 'female' ? parsed.gender : '',
          whatsapp: str(parsed.whatsapp),
          nyscCode: str(parsed.nyscCode, 'OS/26'),
          lga: str(parsed.lga),
          institution: str(parsed.institution),
          courseOfStudy: str(parsed.courseOfStudy),
          weeklyAvailability: str(parsed.weeklyAvailability),
          email: str(parsed.email),
          previousExperience: str(parsed.previousExperience),
          portfolioUrl: str(parsed.portfolioUrl),
          ndpaConsent: Boolean(parsed.ndpaConsent),
          firstChoiceZone: str(parsed.firstChoiceZone),
          firstChoiceLga: str(parsed.firstChoiceLga),
          secondChoiceZone: str(parsed.secondChoiceZone),
          secondChoiceLga: str(parsed.secondChoiceLga),
          areasOfInterest: Array.isArray(parsed.areasOfInterest)
            ? parsed.areasOfInterest.filter((i): i is string => typeof i === 'string')
            : [],
          skills: Array.isArray(parsed.skills)
            ? parsed.skills.filter((i): i is string => typeof i === 'string')
            : [],
          firstChoicePostId:
            typeof parsed.firstChoicePostId === 'number' && Number.isInteger(parsed.firstChoicePostId)
              ? parsed.firstChoicePostId
              : null,
          secondChoicePostId:
            typeof parsed.secondChoicePostId === 'number' && Number.isInteger(parsed.secondChoicePostId)
              ? parsed.secondChoicePostId
              : null,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_DRAFT;
  });

  const [savedNotice, setSavedNotice] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const formStartedAtRef = useRef<number>(Date.now());

  // Autosave every change locally for weak networks
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(form));
      setSavedNotice('Draft saved on device');
    } catch {
      // Storage full or unavailable
    }
  }, [form]);

  const zoneCode = useMemo(() => getZoneForLga(form.lga), [form.lga]);
  const normalizedPhonePreview = useMemo(
    () => (form.whatsapp.trim() ? normalizeNigerianPhone(form.whatsapp) : null),
    [form.whatsapp],
  );

  const posts = useMemo(() => config?.posts ?? [], [config?.posts]);
  const eligiblePosts = useMemo(() => {
    return posts.filter((p) => {
      if (p.genderRestriction === 'male' && form.gender === 'female') return false;
      if (p.genderRestriction === 'female' && form.gender === 'male') return false;
      return true;
    });
  }, [posts, form.gender]);

  const autoRetriedPostsRef = useRef(false);
  useEffect(() => {
    if (form.step === 2 && !configLoading && posts.length === 0 && onRetryConfig && !autoRetriedPostsRef.current) {
      autoRetriedPostsRef.current = true;
      onRetryConfig();
    }
  }, [form.step, configLoading, posts.length, onRetryConfig]);

  // Clear stale, removed, duplicate, or gender-incompatible post selections saved in localStorage
  useEffect(() => {
    if (!config || posts.length === 0) return;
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
        const incompatible =
          !p1 || (p1.genderRestriction !== 'any' && prev.gender && p1.genderRestriction !== prev.gender);
        if (incompatible) {
          nextFirstId = null;
          nextFirstZone = '';
          nextFirstLga = '';
          changed = true;
        }
      }

      if (nextSecondId !== null) {
        const p2 = posts.find((p) => p.id === nextSecondId);
        const incompatible =
          !p2 ||
          (p2.genderRestriction !== 'any' && prev.gender && p2.genderRestriction !== prev.gender) ||
          (nextFirstId !== null && nextSecondId === nextFirstId && !p2.requiresZone && !p2.requiresLga);
        if (incompatible) {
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
  }, [config, posts, form.gender]);

  const firstPost = posts.find((p) => p.id === form.firstChoicePostId) ?? null;
  const secondPost = posts.find((p) => p.id === form.secondChoicePostId) ?? null;

  const updateField = <K extends keyof DraftFormState>(key: K, value: DraftFormState[K]) => {
    setError('');
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleMulti = (key: 'areasOfInterest' | 'skills', item: string) => {
    setError('');
    setForm((prev) => {
      const list = prev[key];
      const next = list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
      return { ...prev, [key]: next };
    });
  };

  const validateStep1 = (): string | null => {
    if (form.fullName.trim().length < 3) return 'Please enter your full name.';
    if (form.gender !== 'male' && form.gender !== 'female') return 'Please select Brother (Male) or Sister (Female).';
    if (!normalizeNigerianPhone(form.whatsapp)) {
      return 'Enter a valid Nigerian WhatsApp number (e.g., 08031234567 or +2348031234567).';
    }
    const code = normalizeNyscCode(form.nyscCode);
    if (!NYSC_CODE_REGEX.test(code)) {
      return 'NYSC state code must match OS/26A/1234 (batch A, B, or C).';
    }
    if (!form.lga || !ALL_LGAS.includes(form.lga)) return 'Please select your LGA of primary assignment.';
    if (form.institution.trim().length < 2) return 'Please enter your institution attended.';
    if (form.courseOfStudy.trim().length < 2) return 'Please enter your course of study.';
    if (form.areasOfInterest.length === 0) return 'Please select at least one area of interest.';
    if (form.skills.length === 0) return 'Please select at least one skill.';
    if (!form.weeklyAvailability) return 'Please choose your weekly availability.';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      return 'Please enter a valid optional email address or leave it blank.';
    }
    if (form.portfolioUrl.trim() && !isValidHttpUrl(form.portfolioUrl.trim())) {
      return 'Portfolio link must start with https:// or http://';
    }
    if (!form.ndpaConsent) {
      return 'Please tick the Nigeria Data Protection Act consent box to continue.';
    }
    return null;
  };

  const validateStep2 = (): string | null => {
    if (!firstPost) return 'Please select your first choice volunteer post.';
    if (!firstPost.available) return `${firstPost.name} is currently closed or at capacity.`;
    if (firstPost.genderRestriction === 'male' && form.gender !== 'male') {
      return `${firstPost.name} is for brothers only.`;
    }
    if (firstPost.genderRestriction === 'female' && form.gender !== 'female') {
      return `${firstPost.name} is for sisters only.`;
    }
    if (firstPost.requiresZone && !form.firstChoiceZone) {
      return `Select a Zone (A–E) for ${firstPost.name}.`;
    }
    if (firstPost.requiresLga && !form.firstChoiceLga) {
      return `Select an LGA for ${firstPost.name}.`;
    }
    if (secondPost) {
      if (!secondPost.available) return `${secondPost.name} is currently unavailable.`;
      if (secondPost.genderRestriction === 'male' && form.gender !== 'male') {
        return `${secondPost.name} is for brothers only.`;
      }
      if (secondPost.genderRestriction === 'female' && form.gender !== 'female') {
        return `${secondPost.name} is for sisters only.`;
      }
      if (
        secondPost.id === firstPost.id &&
        form.secondChoiceZone === form.firstChoiceZone &&
        form.secondChoiceLga === form.firstChoiceLga
      ) {
        return 'Your second choice must be different from your first choice.';
      }
      if (secondPost.requiresZone && !form.secondChoiceZone) {
        return `Select a Zone (A–E) for your second choice (${secondPost.name}).`;
      }
      if (secondPost.requiresLga && !form.secondChoiceLga) {
        return `Select an LGA for your second choice (${secondPost.name}).`;
      }
    }
    return null;
  };

  const goNext = () => {
    if (form.step === 1) {
      const err = validateStep1();
      if (err) {
        setError(err);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      // Clear gender-incompatible post selections if gender changed
      setForm((prev) => {
        const next = { ...prev, step: 2 as const };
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
      const err = validateStep2();
      if (err) {
        setError(err);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      updateField('step', 3);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSubmit = async () => {
    const err1 = validateStep1();
    if (err1) {
      setError(err1);
      updateField('step', 1);
      return;
    }
    const err2 = validateStep2();
    if (err2) {
      setError(err2);
      updateField('step', 2);
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/public/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
      let payload: { error?: string; token?: string; applicant?: { volunteerNumber: string } } = {};
      try {
        payload = rawText ? (JSON.parse(rawText) as typeof payload) : {};
      } catch {
        payload = {};
      }
      if (!response.ok || !payload.token || !payload.applicant?.volunteerNumber) {
        setError(payload.error || 'Could not submit registration. Please review your details.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      onRegistered(payload.token, payload.applicant.volunteerNumber);
    } catch {
      setError('Network error while submitting. Your draft is safely saved on this device — please tap submit again once reconnected.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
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
          className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0D6E3F] px-6 text-base font-semibold text-white"
        >
          Resume or Check Result
        </button>
      </div>
    );
  }

  const progressPct = form.step === 1 ? 33 : form.step === 2 ? 66 : 100;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
      {/* Header & Progress Bar */}
      <div className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-[#0D6E3F]">
            Step {form.step} of 3 ·{' '}
            {form.step === 1 ? 'Personal Details' : form.step === 2 ? 'Choose Volunteer Post' : 'Review & Submit'}
          </p>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#43574C]">
              <Save className="h-3.5 w-3.5" />
              {savedNotice}
            </span>
          )}
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#E3EAE4]">
          <div
            className="h-full rounded-full bg-[#0D6E3F] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <h1 className="font-display mt-5 text-2xl font-semibold text-[#0C2217] sm:text-3xl">
          {form.step === 1 && 'Personal Details'}
          {form.step === 2 && 'Choose Your Volunteer Post'}
          {form.step === 3 && 'Review Before Submitting'}
        </h1>
        <p className="mt-1.5 text-sm text-[#43574C]">
          {form.step === 1 && 'All details auto-save locally on your phone. Fields marked * are required.'}
          {form.step === 2 && 'Your first choice determines the assessment questions you receive.'}
          {form.step === 3 && 'Verify everything carefully. On submit, you receive your permanent Volunteer Number.'}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-medium">{error}</p>
            {error.includes('already registered') && (
              <button
                type="button"
                onClick={onGoResume}
                className="mt-2 text-sm font-semibold underline"
              >
                Go to Resume / Check Result
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hidden honeypot for spam bots */}
      <input
        type="text"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={honeypot}
        onChange={(e) => setHoneypot(e.target.value)}
        className="hidden"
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
                value={form.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
                placeholder="e.g. Aisha Abdullahi Bello"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <span className="block text-sm font-semibold text-[#0C2217]">Gender *</span>
              <div className="mt-2 grid grid-cols-2 gap-3">
                {[
                  { value: 'male', label: 'Brother (Male)' },
                  { value: 'female', label: 'Sister (Female)' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateField('gender', opt.value as 'male' | 'female')}
                    className={`flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-semibold transition-colors ${
                      form.gender === opt.value
                        ? 'border-[#0D6E3F] bg-[#EEF5F0] text-[#0D6E3F]'
                        : 'border-[#C6D2C9] bg-white text-[#43574C] hover:border-[#0D6E3F]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="whatsapp" className="block text-sm font-semibold text-[#0C2217]">
                WhatsApp Number *
              </label>
              <input
                id="whatsapp"
                type="tel"
                inputMode="tel"
                value={form.whatsapp}
                onChange={(e) => updateField('whatsapp', e.target.value)}
                placeholder="0803 123 4567"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 font-mono text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#43574C]">
                {normalizedPhonePreview ? (
                  <>
                    Saved as <span className="font-mono font-medium text-[#0D6E3F]">{normalizedPhonePreview}</span>
                  </>
                ) : (
                  'Nigerian number saved as +234 (unique)'
                )}
              </p>
            </div>

            <div>
              <label htmlFor="nyscCode" className="block text-sm font-semibold text-[#0C2217]">
                NYSC State Code *
              </label>
              <input
                id="nyscCode"
                type="text"
                autoCapitalize="characters"
                value={form.nyscCode}
                onChange={(e) => updateField('nyscCode', e.target.value.toUpperCase())}
                placeholder="OS/26A/1234"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 font-mono text-base uppercase text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#43574C]">Format: OS/26A/1234 (batch A, B, or C)</p>
            </div>

            <div>
              <label htmlFor="lga" className="block text-sm font-semibold text-[#0C2217]">
                LGA of Primary Assignment *
              </label>
              <select
                id="lga"
                value={form.lga}
                onChange={(e) => updateField('lga', e.target.value)}
                className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              >
                <option value="">Select LGA (30 Osun LGAs)</option>
                {ZONES.map((z) => (
                  <optgroup key={z.code} label={`${z.name}`}>
                    {z.lgas.map((lga) => (
                      <option key={lga} value={lga}>
                        {lga}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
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
                value={form.institution}
                onChange={(e) => updateField('institution', e.target.value)}
                placeholder="e.g. Obafemi Awolowo University"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="courseOfStudy" className="block text-sm font-semibold text-[#0C2217]">
                Course of Study *
              </label>
              <input
                id="courseOfStudy"
                type="text"
                value={form.courseOfStudy}
                onChange={(e) => updateField('courseOfStudy', e.target.value)}
                placeholder="e.g. Computer Science"
                className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Areas of interest */}
          <div>
            <span className="block text-sm font-semibold text-[#0C2217]">
              Areas of Interest * <span className="font-normal text-[#43574C]">(select all that apply)</span>
            </span>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {AREAS_OF_INTEREST_OPTIONS.map((item) => {
                const selected = form.areasOfInterest.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleMulti('areasOfInterest', item)}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'border-[#0D6E3F] bg-[#EEF5F0] font-medium text-[#0C2217]'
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
          </div>

          {/* Skills */}
          <div>
            <span className="block text-sm font-semibold text-[#0C2217]">
              Skills * <span className="font-normal text-[#43574C]">(select all that apply)</span>
            </span>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SKILLS_OPTIONS.map((item) => {
                const selected = form.skills.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleMulti('skills', item)}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'border-[#0D6E3F] bg-[#EEF5F0] font-medium text-[#0C2217]'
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
          </div>

          <div>
            <label htmlFor="availability" className="block text-sm font-semibold text-[#0C2217]">
              Weekly Availability *
            </label>
            <select
              id="availability"
              value={form.weeklyAvailability}
              onChange={(e) => updateField('weeklyAvailability', e.target.value)}
              className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
            >
              <option value="">Choose weekly time you can commit</option>
              {WEEKLY_AVAILABILITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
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
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="name@example.com"
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="portfolioUrl" className="block text-sm font-medium text-[#0C2217]">
                  Portfolio / LinkedIn / Drive Link
                </label>
                <input
                  id="portfolioUrl"
                  type="url"
                  value={form.portfolioUrl}
                  onChange={(e) => updateField('portfolioUrl', e.target.value)}
                  placeholder="https://..."
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="previousExperience" className="block text-sm font-medium text-[#0C2217]">
                  Previous Volunteer Experience
                </label>
                <textarea
                  id="previousExperience"
                  rows={3}
                  value={form.previousExperience}
                  onChange={(e) => updateField('previousExperience', e.target.value)}
                  placeholder="Briefly mention any MSSN, campus, or community volunteering experience."
                  className="mt-1.5 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] p-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* NDPA Consent */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#D7E0D9] bg-[#FAFBF9] p-4">
            <input
              type="checkbox"
              checked={form.ndpaConsent}
              onChange={(e) => updateField('ndpaConsent', e.target.checked)}
              className="mt-1 h-5 w-5 shrink-0 accent-[#0D6E3F]"
            />
            <span className="text-sm leading-relaxed text-[#0C2217]">
              <strong>Consent under the Nigeria Data Protection Act (NDPA) *</strong> — I consent to MCAN Osun State Chapter securely collecting and processing my registration details and assessment responses strictly for volunteer selection, coordination, and official communication.
            </span>
          </label>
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
                setError('');
              }}
            />

            {firstPost?.requiresZone && (
              <div className="mt-4">
                <label htmlFor="firstZone" className="block text-sm font-semibold text-[#0C2217]">
                  Select District Zone for {firstPost.name} *
                </label>
                <select
                  id="firstZone"
                  value={form.firstChoiceZone}
                  onChange={(e) => updateField('firstChoiceZone', e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
                >
                  <option value="">Choose Zone A–E</option>
                  {ZONES.map((z) => (
                    <option key={z.code} value={z.code}>
                      {z.name} ({z.lgas.length} LGAs)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {firstPost?.requiresLga && (
              <div className="mt-4">
                <label htmlFor="firstLga" className="block text-sm font-semibold text-[#0C2217]">
                  Select LGA for {firstPost.name} *
                </label>
                <select
                  id="firstLga"
                  value={form.firstChoiceLga}
                  onChange={(e) => updateField('firstChoiceLga', e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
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
                setError('');
              }}
            />

            {secondPost?.requiresZone && (
              <div className="mt-4">
                <label htmlFor="secondZone" className="block text-sm font-medium text-[#0C2217]">
                  Select Zone for {secondPost.name} *
                </label>
                <select
                  id="secondZone"
                  value={form.secondChoiceZone}
                  onChange={(e) => updateField('secondChoiceZone', e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217]"
                >
                  <option value="">Choose Zone A–E</option>
                  {ZONES.map((z) => (
                    <option key={z.code} value={z.code}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {secondPost?.requiresLga && (
              <div className="mt-4">
                <label htmlFor="secondLga" className="block text-sm font-medium text-[#0C2217]">
                  Select LGA for {secondPost.name} *
                </label>
                <select
                  id="secondLga"
                  value={form.secondChoiceLga}
                  onChange={(e) => updateField('secondChoiceLga', e.target.value)}
                  className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-base text-[#0C2217]"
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
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#D7E0D9] bg-[#FBF6E8] p-4 text-sm text-[#43574C]">
            <strong className="font-semibold text-[#0C2217]">Note on eligibility:</strong>{' '}
            All available volunteer roles are open to both brothers and sisters. Your first choice determines your assessment.
          </div>
        </div>
      )}

      {/* STEP 3: REVIEW & SUBMIT */}
      {form.step === 3 && (
        <div className="space-y-6 rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-8">
          <div className="divide-y divide-[#E3EAE4] text-sm">
            {[
              ['Full Name', form.fullName],
              ['Gender', form.gender === 'male' ? 'Brother (Male)' : 'Sister (Female)'],
              ['WhatsApp Number', normalizeNigerianPhone(form.whatsapp) || form.whatsapp],
              ['NYSC State Code', normalizeNyscCode(form.nyscCode)],
              ['PPA LGA / Zone', `${form.lga} · Zone ${zoneCode ?? '—'}`],
              ['Institution', form.institution],
              ['Course of Study', form.courseOfStudy],
              ['Areas of Interest', form.areasOfInterest.join(', ')],
              ['Skills', form.skills.join(', ')],
              ['Weekly Availability', form.weeklyAvailability],
              ['Email (optional)', form.email || '—'],
              ['Portfolio (optional)', form.portfolioUrl || '—'],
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
                <dd className="font-semibold text-[#0C2217] sm:col-span-2">{val}</dd>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#D7E0D9] bg-[#EEF5F0] p-4 text-sm text-[#0C2217]">
            Confirming below generates your permanent Volunteer Number (e.g.,{' '}
            <span className="font-mono font-semibold">MCAN-OS-26-ICT-0001</span>) and opens your assessment instructions. You do not need to rush into the test immediately — you can resume anytime with your Volunteer Number and WhatsApp number.
          </div>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        {form.step > 1 ? (
          <button
            type="button"
            disabled={submitting}
            onClick={() => updateField('step', (form.step - 1) as 1 | 2 | 3)}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl border border-[#C6D2C9] bg-white px-6 text-base font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
        ) : (
          <div />
        )}

        {form.step < 3 ? (
          <button
            type="button"
            onClick={goNext}
            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-8 text-base font-semibold text-white transition-colors hover:bg-[#09522E]"
          >
            <span>Continue</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-8 text-base font-semibold text-white transition-colors hover:bg-[#09522E] disabled:opacity-60"
          >
            <span>{submitting ? 'Submitting Registration...' : 'Submit & Get Volunteer Number'}</span>
            {!submitting && <Check className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}
