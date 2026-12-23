import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Clock, CloudOff, Loader2, RefreshCw, Send } from 'lucide-react';
import type { AssessmentSessionResponse } from '../types/api.ts';
import { countWords } from '../shared/constants.ts';

type SectionKey = 'deen' | 'ethics' | 'role' | 'written' | 'experience';

interface AssessmentPageProps {
  token: string;
  volunteerNumber: string;
  onFinished: () => void;
}

const SECTION_META: Array<{ key: SectionKey; label: string; short: string }> = [
  { key: 'deen', label: 'Deen (25 marks)', short: 'Deen' },
  { key: 'ethics', label: 'Work Ethics (20 marks)', short: 'Ethics' },
  { key: 'role', label: 'Role Knowledge (25 marks)', short: 'Role' },
  { key: 'written', label: 'Problem Solving (30 marks)', short: 'Written' },
  { key: 'experience', label: 'Experience (Unscored)', short: 'Experience' },
];

export function AssessmentPage({ token, volunteerNumber, onFinished }: AssessmentPageProps) {
  const localQueueKey = `mcan_assess_answers_${volunteerNumber}`;

  const [session, setSession] = useState<AssessmentSessionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [activeSection, setActiveSection] = useState<SectionKey>('deen');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(20 * 60);
  const [syncState, setSyncState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [submitting, setSubmitting] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [tabNotice, setTabNotice] = useState(false);

  const serverOffsetMsRef = useRef<number>(0);
  const expiresAtMsRef = useRef<number>(0);
  const pendingPatchRef = useRef<Record<string, number | string>>({});
  const flushTimerRef = useRef<number | null>(null);
  const autoSubmittedRef = useRef<boolean>(false);
  const onFinishedRef = useRef(onFinished);
  const answersRef = useRef(answers);

  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const persistLocalAnswers = useCallback(
    (next: Record<string, number | string>) => {
      try {
        localStorage.setItem(localQueueKey, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
    },
    [localQueueKey],
  );

  const flushAnswersToServer = useCallback(
    async (overrideBatch?: Record<string, number | string>) => {
      const batch = overrideBatch ?? { ...pendingPatchRef.current };
      if (Object.keys(batch).length === 0) return true;

      setSyncState('saving');
      try {
        const res = await fetch('/api/candidate/assessment/answers', {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ answers: batch }),
        });

        if (res.status === 409) {
          const data = await res.json().catch(() => ({}));
          if (data.submitted) {
            try {
              localStorage.removeItem(localQueueKey);
            } catch {
              // Ignore
            }
            onFinishedRef.current();
            return true;
          }
        }

        if (!res.ok) {
          setSyncState('offline');
          return false;
        }

        // Remove flushed entries that haven't been overwritten since
        for (const [k, v] of Object.entries(batch)) {
          if (pendingPatchRef.current[k] === v) {
            delete pendingPatchRef.current[k];
          }
        }
        setSyncState(Object.keys(pendingPatchRef.current).length > 0 ? 'saving' : 'saved');
        return true;
      } catch {
        setSyncState('offline');
        return false;
      }
    },
    [localQueueKey, token],
  );

  const submitAssessment = useCallback(
    async (auto: boolean) => {
      if (autoSubmittedRef.current && auto) return;
      if (auto) autoSubmittedRef.current = true;
      setSubmitting(true);
      try {
        const res = await fetch('/api/candidate/assessment/submit', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            autoSubmitted: auto,
            answers: answersRef.current,
          }),
        });
        if (!res.ok) {
          setSubmitting(false);
          setSyncState('offline');
          return;
        }
        try {
          localStorage.removeItem(localQueueKey);
        } catch {
          // Ignore
        }
        onFinishedRef.current();
      } catch {
        setSubmitting(false);
        setSyncState('offline');
      }
    },
    [localQueueKey, token],
  );

  // Initial load
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/candidate/assessment/session', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const rawText = await res.text();
        let data = {} as AssessmentSessionResponse & { error?: string };
        try {
          data = rawText ? (JSON.parse(rawText) as AssessmentSessionResponse & { error?: string }) : data;
        } catch {
          // Non-JSON response fallback
        }
        if (!active) return;

        if (!res.ok) {
          setLoadError(data.error || 'Could not load assessment questions. Please tap Retry.');
          setLoading(false);
          return;
        }

        if (data.submitted) {
          onFinishedRef.current();
          return;
        }

        const serverNowMs = new Date(data.serverNow).getTime();
        serverOffsetMsRef.current = serverNowMs - Date.now();
        expiresAtMsRef.current = new Date(data.expiresAt!).getTime();

        // Merge any offline local answers saved on this phone
        let localDraft: Record<string, number | string> = {};
        try {
          const raw = localStorage.getItem(localQueueKey);
          if (raw) localDraft = JSON.parse(raw);
        } catch {
          // Ignore
        }

        const merged = { ...(data.savedAnswers ?? {}), ...localDraft };
        setAnswers(merged);
        answersRef.current = merged;
        setSession(data);
        setLoading(false);

        // If local draft had extra unsynced answers, push them right away
        if (Object.keys(localDraft).length > 0) {
          pendingPatchRef.current = { ...localDraft };
          flushAnswersToServer(localDraft);
        }
      } catch {
        if (!active) return;
        setLoadError('Network connection unavailable. Please check your signal and retry.');
        setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [flushAnswersToServer, localQueueKey, token]);

  // Server-synchronized countdown timer
  useEffect(() => {
    if (!session || session.submitted) return;

    const tick = () => {
      const approxServerNow = Date.now() + serverOffsetMsRef.current;
      const secs = Math.max(0, Math.floor((expiresAtMsRef.current - approxServerNow) / 1000));
      setRemainingSeconds(secs);
      if (secs === 0 && !autoSubmittedRef.current) {
        submitAssessment(true);
      }
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [session, submitAssessment]);

  // Auto-sync when device comes back online
  useEffect(() => {
    const onOnline = () => {
      flushAnswersToServer({ ...answers });
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [answers, flushAnswersToServer]);

  // Track tab switching silently for review (never disqualifies)
  useEffect(() => {
    if (!session || session.submitted) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setTabNotice(true);
        fetch('/api/candidate/assessment/tab-switch', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [session, token]);

  const setAnswer = (questionId: number, value: number | string) => {
    const key = String(questionId);
    setAnswers((prev) => {
      const next = { ...prev, [key]: value };
      persistLocalAnswers(next);
      return next;
    });
    pendingPatchRef.current[key] = value;
    setSyncState('saving');

    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
    }
    flushTimerRef.current = window.setTimeout(() => {
      flushAnswersToServer();
    }, typeof value === 'number' ? 120 : 650);
  };

  const formattedTime = useMemo(() => {
    const m = Math.floor(remainingSeconds / 60);
    const s = remainingSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [remainingSeconds]);

  const answeredCounts = useMemo(() => {
    const sections = session?.sections;
    if (!sections) return { total: 0, done: 0, bySection: {} as Record<SectionKey, { done: number; total: number }> };
    const isAnswered = (id: number) => {
      const val = answers[String(id)];
      if (typeof val === 'number') return true;
      return typeof val === 'string' && val.trim().length > 0;
    };
    const bySection: Record<SectionKey, { done: number; total: number }> = {
      deen: { total: sections.deen.length, done: sections.deen.filter((q) => isAnswered(q.id)).length },
      ethics: { total: sections.ethics.length, done: sections.ethics.filter((q) => isAnswered(q.id)).length },
      role: { total: sections.role.length, done: sections.role.filter((q) => isAnswered(q.id)).length },
      written: { total: sections.written ? 1 : 0, done: sections.written && isAnswered(sections.written.id) ? 1 : 0 },
      experience: { total: sections.experience.length, done: sections.experience.filter((q) => isAnswered(q.id)).length },
    };
    const total = Object.values(bySection).reduce((a, b) => a + b.total, 0);
    const done = Object.values(bySection).reduce((a, b) => a + b.done, 0);
    return { total, done, bySection };
  }, [answers, session]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#0D6E3F]" />
        <p className="mt-3 text-base font-medium text-[#0C2217]">Loading your assessment...</p>
      </div>
    );
  }

  if (loadError || !session?.sections) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-[#DC2626]" />
        <p className="mt-3 text-base font-semibold text-[#0C2217]">{loadError || 'Unable to load assessment.'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0D6E3F] px-6 text-sm font-semibold text-white"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const timerTone =
    remainingSeconds <= 60
      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
      : remainingSeconds <= 300
        ? 'border-[#D97706] bg-[#FBF6E8] text-[#92400E]'
        : 'border-[#D7E0D9] bg-white text-[#0C2217]';

  const sectionIndex = SECTION_META.findIndex((s) => s.key === activeSection);
  const { sections } = session;
  const writtenWordCount =
    sections.written && typeof answers[String(sections.written.id)] === 'string'
      ? countWords(String(answers[String(sections.written.id)]))
      : 0;

  return (
    <div className="pb-24">
      {/* Compact sticky timer & sync bar (keeps aggregate sticky <= 15% mobile height) */}
      <div className="sticky top-14 z-30 border-b border-[#D7E0D9] bg-[#FAFBF9]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 font-mono text-sm font-semibold tabular-nums ${timerTone}`}>
            <Clock className="h-4 w-4" />
            <span>{formattedTime}</span>
          </div>

          <div className="flex items-center gap-3 text-xs font-medium">
            <span className="hidden text-[#43574C] tabular-nums sm:inline">
              {answeredCounts.done} / {answeredCounts.total} answered
            </span>
            {syncState === 'saved' && (
              <span className="inline-flex items-center gap-1 text-[#0D6E3F]">
                <Check className="h-3.5 w-3.5" />
                Saved
              </span>
            )}
            {syncState === 'saving' && (
              <span className="inline-flex items-center gap-1 text-[#43574C]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving
              </span>
            )}
            {syncState === 'offline' && (
              <button
                type="button"
                onClick={() => flushAnswersToServer({ ...answers })}
                className="inline-flex items-center gap-1 text-[#92400E] underline"
              >
                <CloudOff className="h-3.5 w-3.5" />
                Offline — tap to sync
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
        {tabNotice && (
          <div className="mb-4 rounded-xl border border-[#D97706]/30 bg-[#FBF6E8] px-4 py-2.5 text-xs text-[#78350F]">
            Leaving this tab was noted for reviewer transparency. You are not disqualified — please continue calmly.
          </div>
        )}

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="Assessment sections"
          className="mb-6 flex gap-1.5 overflow-x-auto pb-1"
        >
          {SECTION_META.map((sec) => {
            const count = answeredCounts.bySection[sec.key];
            const active = activeSection === sec.key;
            return (
              <button
                key={sec.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveSection(sec.key);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#0D6E3F] bg-[#0D6E3F] text-white'
                    : 'border-[#D7E0D9] bg-white text-[#43574C] hover:border-[#0D6E3F] hover:text-[#0C2217]'
                }`}
              >
                <span>{sec.short}</span>
                <span className={`font-mono text-xs tabular-nums ${active ? 'text-white/85' : 'text-[#43574C]'}`}>
                  {count.done}/{count.total}
                </span>
              </button>
            );
          })}
        </div>

        {/* Section Heading */}
        <h1 className="font-display text-2xl font-semibold text-[#0C2217]">
          {SECTION_META[sectionIndex].label}
        </h1>

        {/* MCQ Sections */}
        {(activeSection === 'deen' || activeSection === 'ethics' || activeSection === 'role') && (
          <div className="mt-5 space-y-5">
            {sections[activeSection].map((q, idx) => {
              const selectedOrigIdx = answers[String(q.id)];
              return (
                <fieldset
                  key={q.id}
                  className="rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-6"
                >
                  <legend className="text-base font-semibold leading-snug text-[#0C2217]">
                    <span className="mr-2 font-mono text-sm text-[#B8860B] tabular-nums">
                      Q{idx + 1}.
                    </span>
                    {q.prompt}
                  </legend>
                  <div className="mt-4 space-y-2.5">
                    {q.options.map((opt) => {
                      const chosen = selectedOrigIdx === opt.originalIndex;
                      return (
                        <button
                          key={opt.originalIndex}
                          type="button"
                          onClick={() => setAnswer(q.id, opt.originalIndex)}
                          className={`flex min-h-[48px] w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm leading-snug transition-colors sm:text-base ${
                            chosen
                              ? 'border-[#0D6E3F] bg-[#EEF5F0] font-medium text-[#0C2217]'
                              : 'border-[#DCE3DD] bg-[#FAFBF9] text-[#2D3E34] hover:border-[#0D6E3F] hover:bg-white'
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              chosen ? 'border-[#0D6E3F] bg-[#0D6E3F]' : 'border-[#9FB0A5] bg-white'
                            }`}
                          >
                            {chosen && <span className="h-2 w-2 rounded-full bg-white" />}
                          </span>
                          <span>{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}

        {/* Written Problem Solving */}
        {activeSection === 'written' && sections.written && (
          <div className="mt-5 rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-6">
            <p className="text-base font-semibold leading-relaxed text-[#0C2217] sm:text-lg">
              {sections.written.prompt}
            </p>
            <p className="mt-2 text-sm text-[#43574C]">
              Write between <strong>80 and 200 words</strong>. Graded by reviewers on Understanding (10), Practicality (10), Islamic Conduct (5), and Clarity (5).
            </p>
            <textarea
              rows={8}
              value={typeof answers[String(sections.written.id)] === 'string' ? String(answers[String(sections.written.id)]) : ''}
              onChange={(e) => setAnswer(sections.written!.id, e.target.value)}
              placeholder="Write your clear, practical response here..."
              className="mt-4 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] p-4 text-base leading-relaxed text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between text-xs">
              <span
                className={`font-medium tabular-nums ${
                  writtenWordCount >= 80 && writtenWordCount <= 200
                    ? 'text-[#0D6E3F]'
                    : writtenWordCount > 200
                      ? 'text-[#DC2626]'
                      : 'text-[#43574C]'
                }`}
              >
                {writtenWordCount} words · Target: 80–200 words
              </span>
              <span className="text-[#43574C]">Auto-saves as you type</span>
            </div>
          </div>
        )}

        {/* Experience Short Questions (Unscored) */}
        {activeSection === 'experience' && (
          <div className="mt-5 space-y-5">
            <p className="text-sm text-[#43574C]">
              These 3 short questions are <strong>not scored</strong> automatically. They help department reviewers understand your readiness and motivation.
            </p>
            {sections.experience.map((q, idx) => (
              <div key={q.id} className="rounded-2xl border border-[#D7E0D9] bg-white p-5 sm:p-6">
                <label
                  htmlFor={`exp-${q.id}`}
                  className="block text-base font-semibold leading-snug text-[#0C2217]"
                >
                  <span className="mr-2 font-mono text-sm text-[#B8860B] tabular-nums">
                    E{idx + 1}.
                  </span>
                  {q.prompt}
                </label>
                <textarea
                  id={`exp-${q.id}`}
                  rows={4}
                  value={typeof answers[String(q.id)] === 'string' ? String(answers[String(q.id)]) : ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Write a brief answer..."
                  className="mt-3 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] p-4 text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}

        {/* Section Navigation & Submit */}
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={sectionIndex === 0}
            onClick={() => {
              setActiveSection(SECTION_META[sectionIndex - 1].key);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[#C6D2C9] bg-white px-6 text-sm font-semibold text-[#0C2217] disabled:opacity-40"
          >
            Previous Section
          </button>

          {sectionIndex < SECTION_META.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                setActiveSection(SECTION_META[sectionIndex + 1].key);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0D6E3F] px-7 text-sm font-semibold text-white hover:bg-[#09522E]"
            >
              Next Section: {SECTION_META[sectionIndex + 1].short}
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setShowConfirm(true)}
              className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-[#0C2217] px-7 text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              <span>{submitting ? 'Submitting...' : 'Submit Assessment'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Confirm Submit Modal */}
      {showConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D7E0D9] bg-white p-6 shadow-xl">
            <h2 className="font-display text-xl font-semibold text-[#0C2217]">
              Submit your assessment?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#43574C]">
              You have answered <strong className="text-[#0C2217]">{answeredCounts.done}</strong> of{' '}
              <strong className="text-[#0C2217]">{answeredCounts.total}</strong> questions. Once submitted, you cannot change your answers.
            </p>
            {writtenWordCount > 0 && (writtenWordCount < 80 || writtenWordCount > 200) && (
              <p className="mt-3 rounded-lg bg-[#FBF6E8] p-3 text-xs text-[#78350F]">
                Note: Your written answer is currently {writtenWordCount} words (recommended 80–200 words). You can still go back to adjust it before submitting.
              </p>
            )}
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirm(false)}
                className="flex min-h-[46px] flex-1 items-center justify-center rounded-xl border border-[#C6D2C9] text-sm font-semibold text-[#0C2217]"
              >
                Keep Reviewing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitAssessment(false)}
                className="flex min-h-[46px] flex-1 items-center justify-center rounded-xl bg-[#0D6E3F] text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Yes, Submit Now'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
