import { useEffect, useState } from 'react';
import { AlertCircle, Check, Copy, ExternalLink, Mail, MessageCircle, RotateCcw, X } from 'lucide-react';
import { adminAuthFetch } from '../../lib/firebase.ts';
import {
  ADMIN_STATUS_OPTIONS,
  DEPARTMENT_NAMES,
  formatWhatsAppLink,
  STATUS_LABELS,
  type AdminRole,
  type ApplicationStatus,
} from '../../shared/constants.ts';

interface ApplicantDetailData {
  applicant: {
    id: number;
    volunteerNumber: string;
    fullName: string;
    gender: 'male' | 'female';
    whatsapp: string;
    nyscCode: string;
    lga: string;
    zoneCode: string;
    institution: string;
    courseOfStudy: string;
    areasOfInterest: string[];
    skills: string[];
    weeklyAvailability: string;
    email: string | null;
    previousExperience: string | null;
    portfolioUrl: string | null;
    status: ApplicationStatus;
    reviewerNotes: string | null;
    firstChoiceZone: string | null;
    firstChoiceLga: string | null;
    firstChoicePost: { name: string; department: string } | null;
    secondChoicePost: { name: string; department: string } | null;
  };
  activeAssessment: {
    id: number;
    attemptNumber: number;
    startedAt: string;
    submittedAt: string | null;
    autoSubmitted: boolean;
    tabSwitchCount: number;
    tabSwitchEvents: Array<{ at: string }>;
    deenScore: number;
    ethicsScore: number;
    roleScore: number;
    objectiveTotal: number;
    rubricUnderstanding: number | null;
    rubricPracticality: number | null;
    rubricConduct: number | null;
    rubricClarity: number | null;
    writtenScore: number | null;
    totalScore: number | null;
    gradedBy: string | null;
  } | null;
  attemptHistory: Array<{
    id: number;
    attemptNumber: number;
    isActive: boolean;
    startedAt: string;
    submittedAt: string | null;
    objectiveTotal: number;
    writtenScore: number | null;
    totalScore: number | null;
    resetReason: string | null;
    resetBy: string | null;
  }>;
  writtenQuestion: { id: number; prompt: string; answer: string } | null;
  experienceQA: Array<{ prompt: string; answer: string }>;
}

interface AdminApplicantDrawerProps {
  applicantId: number;
  adminRole: AdminRole;
  onClose: () => void;
  onUpdated: () => void;
}

export function AdminApplicantDrawer({
  applicantId,
  adminRole,
  onClose,
  onUpdated,
}: AdminApplicantDrawerProps) {
  const [data, setData] = useState<ApplicantDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [status, setStatus] = useState<ApplicationStatus>('submitted');
  const [notes, setNotes] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const [understanding, setUnderstanding] = useState(0);
  const [practicality, setPracticality] = useState(0);
  const [conduct, setConduct] = useState(0);
  const [clarity, setClarity] = useState(0);
  const [savingGrade, setSavingGrade] = useState(false);

  const [resetReason, setResetReason] = useState('');
  const [resetting, setResetting] = useState(false);

  const [acceptEmail, setAcceptEmail] = useState('');
  const [acceptBody, setAcceptBody] = useState('');
  const [acceptCopied, setAcceptCopied] = useState(false);
  const [acceptSaving, setAcceptSaving] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminAuthFetch(`/api/admin/applicants/${applicantId}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load applicant record.');
        return;
      }
      setData(json);
      setStatus(json.applicant.status);
      setNotes(json.applicant.reviewerNotes ?? '');
      setAcceptEmail(json.applicant.email ?? '');
      const loc = json.applicant.firstChoiceLga
        ? `${json.applicant.firstChoiceLga} (Zone ${json.applicant.zoneCode})`
        : json.applicant.firstChoiceZone
          ? `Zone ${json.applicant.firstChoiceZone}`
          : `${json.applicant.lga} (Zone ${json.applicant.zoneCode})`;
      setAcceptBody(
        `Assalamu alaikum wa rahmatullahi wa barakatuh ${json.applicant.fullName},\n\nCongratulations! On behalf of the Muslim Corpers' Association of Nigeria (MCAN), Osun State Chapter, we are pleased to inform you that you have been accepted to serve as ${json.applicant.firstChoicePost?.name ?? 'a volunteer'} (${loc}).\n\nVolunteer Number: ${json.applicant.volunteerNumber}\n\nPlease reply to confirm your acceptance within 48 hours.\n\nJazakumuLlahu khayran for offering to serve. May Allah accept it from you.`,
      );
      if (json.activeAssessment) {
        setUnderstanding(json.activeAssessment.rubricUnderstanding ?? 0);
        setPracticality(json.activeAssessment.rubricPracticality ?? 0);
        setConduct(json.activeAssessment.rubricConduct ?? 0);
        setClarity(json.activeAssessment.rubricClarity ?? 0);
      }
    } catch {
      setError('Network error loading applicant details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [applicantId]);

  const handleSaveStatus = async () => {
    setSavingStatus(true);
    setFeedback('');
    setError('');
    try {
      const res = await adminAuthFetch(`/api/admin/applicants/${applicantId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, reviewerNotes: notes }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to update status.');
        return;
      }
      setFeedback('Status and reviewer notes saved.');
      await loadDetail();
      onUpdated();
    } catch {
      setError('Network error saving status.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleSaveGrade = async () => {
    setSavingGrade(true);
    setFeedback('');
    setError('');
    try {
      const res = await adminAuthFetch(`/api/admin/applicants/${applicantId}/grade`, {
        method: 'POST',
        body: JSON.stringify({ understanding, practicality, conduct, clarity }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to save rubric score.');
        return;
      }
      setFeedback(`Written score saved (${json.assessment.writtenScore}/30). Total: ${json.assessment.totalScore}/100.`);
      await loadDetail();
      onUpdated();
    } catch {
      setError('Network error saving grade.');
    } finally {
      setSavingGrade(false);
    }
  };

  const handleResetAttempt = async () => {
    if (resetReason.trim().length < 5) {
      setError('Enter a clear reason (at least 5 characters) before resetting the attempt.');
      return;
    }
    setResetting(true);
    setFeedback('');
    setError('');
    try {
      const res = await adminAuthFetch(`/api/admin/applicants/${applicantId}/reset-attempt`, {
        method: 'POST',
        body: JSON.stringify({ reason: resetReason.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to reset attempt.');
        return;
      }
      setResetReason('');
      setFeedback('Assessment attempt reset. The candidate can now retake using their Volunteer Number and WhatsApp number.');
      await loadDetail();
      onUpdated();
    } catch {
      setError('Network error resetting attempt.');
    } finally {
      setResetting(false);
    }
  };

  const rubricSum = understanding + practicality + conduct + clarity;
  const safePortfolioHref =
    data?.applicant.portfolioUrl &&
    (data.applicant.portfolioUrl.startsWith('https://') ||
      data.applicant.portfolioUrl.startsWith('http://'))
      ? data.applicant.portfolioUrl
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
    >
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#D7E0D9] px-5 py-4">
          <div>
            <p className="font-mono text-xs font-semibold text-[#0D6E3F]">
              {data?.applicant.volunteerNumber ?? 'Loading...'}
            </p>
            <h2 className="font-display text-xl font-semibold text-[#0C2217]">
              {data?.applicant.fullName ?? 'Applicant Review'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#43574C] hover:bg-[#EEF5F0]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {feedback && (
            <div className="flex items-start gap-2 rounded-xl border border-[#0D6E3F]/30 bg-[#EEF5F0] p-3 text-sm text-[#0C2217]">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#0D6E3F]" />
              <span>{feedback}</span>
            </div>
          )}

          {loading ? (
            <p className="text-sm text-[#43574C]">Loading record...</p>
          ) : (
            data && (
              <>
                {/* Quick Actions */}
                <div className="flex flex-wrap gap-3">
                  <a
                    href={formatWhatsAppLink(
                      data.applicant.whatsapp,
                      `Assalamu alaikum ${data.applicant.fullName}, regarding your MCAN Osun volunteer application (${data.applicant.volunteerNumber}):`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0D6E3F] px-4 text-sm font-semibold text-white hover:bg-[#09522E]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Open WhatsApp Chat</span>
                  </a>
                  {safePortfolioHref && (
                    <a
                      href={safePortfolioHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#C6D2C9] px-4 text-sm font-medium text-[#0C2217] hover:bg-[#EEF5F0]"
                    >
                      <ExternalLink className="h-4 w-4" />
                      <span>Portfolio Link</span>
                    </a>
                  )}
                </div>

                {/* Send Acceptance (Email & WhatsApp) */}
                <section className="space-y-3 rounded-xl border border-[#DAC68A] bg-[#FBF6E8]/70 p-4">
                  <h3 className="text-sm font-semibold text-[#0C2217]">
                    Send Acceptance (Email &amp; WhatsApp)
                  </h3>
                  <input
                    type="email"
                    value={acceptEmail}
                    onChange={(e) => setAcceptEmail(e.target.value)}
                    placeholder="Applicant email address (optional if sending on WhatsApp)"
                    className="h-10 w-full rounded-lg border border-[#C6D2C9] bg-white px-3 text-sm"
                  />
                  <textarea
                    rows={5}
                    value={acceptBody}
                    onChange={(e) => setAcceptBody(e.target.value)}
                    className="w-full rounded-lg border border-[#C6D2C9] bg-white p-3 text-xs leading-relaxed text-[#0C2217]"
                  />
                  <div className="flex flex-wrap gap-2">
                    {acceptEmail.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(acceptEmail.trim()) ? (
                      <a
                        href={`mailto:${encodeURIComponent(acceptEmail.trim())}?subject=${encodeURIComponent(`MCAN Osun Volunteer Appointment — ${data.applicant.volunteerNumber}`)}&body=${encodeURIComponent(acceptBody)}`}
                        onClick={async () => {
                          await adminAuthFetch(`/api/admin/applicants/${applicantId}/record-acceptance`, {
                            method: 'POST',
                            body: JSON.stringify({
                              channel: 'email',
                              markAppointed: false,
                              publishToPortal: true,
                              recipientEmail: acceptEmail.trim(),
                              subject: `MCAN Osun Volunteer Appointment — ${data.applicant.volunteerNumber}`,
                              message: acceptBody,
                            }),
                          }).catch(() => {});
                        }}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C6D2C9] bg-white px-3.5 text-xs font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        <span>Send Mail</span>
                      </a>
                    ) : (
                      <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E3EAE4] bg-white/70 px-3 text-xs text-[#6B7C73]">
                        <Mail className="h-3.5 w-3.5" />
                        <span>Enter email to send mail</span>
                      </span>
                    )}

                    <a
                      href={formatWhatsAppLink(data.applicant.whatsapp, acceptBody)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={async () => {
                        await adminAuthFetch(`/api/admin/applicants/${applicantId}/record-acceptance`, {
                          method: 'POST',
                          body: JSON.stringify({
                            channel: 'whatsapp',
                            markAppointed: false,
                            publishToPortal: true,
                            subject: `MCAN Osun Volunteer Appointment — ${data.applicant.volunteerNumber}`,
                            message: acceptBody,
                          }),
                        }).catch(() => {});
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0D6E3F] px-3.5 text-xs font-semibold text-white hover:bg-[#09522E]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Send WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(acceptBody);
                          setAcceptCopied(true);
                          setTimeout(() => setAcceptCopied(false), 2000);
                        } catch {
                          // Ignore clipboard failure
                        }
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C6D2C9] bg-white px-3 text-xs font-semibold text-[#0C2217]"
                    >
                      {acceptCopied ? <Check className="h-3.5 w-3.5 text-[#0D6E3F]" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{acceptCopied ? 'Copied' : 'Copy'}</span>
                    </button>

                    {data.applicant.status !== 'appointed' && (
                      <button
                        type="button"
                        disabled={acceptSaving}
                        onClick={async () => {
                          setAcceptSaving(true);
                          try {
                            const res = await adminAuthFetch(
                              `/api/admin/applicants/${applicantId}/record-acceptance`,
                              {
                                method: 'POST',
                                body: JSON.stringify({
                                  channel: acceptEmail.trim() ? 'both' : 'whatsapp',
                                  markAppointed: true,
                                  publishToPortal: true,
                                  recipientEmail: acceptEmail.trim(),
                                  subject: `MCAN Osun Volunteer Appointment — ${data.applicant.volunteerNumber}`,
                                  message: acceptBody,
                                }),
                              },
                            );
                            if (res.ok) {
                              setFeedback('Marked as Appointed and acceptance published to portal.');
                              await loadDetail();
                              onUpdated();
                            }
                          } finally {
                            setAcceptSaving(false);
                          }
                        }}
                        className="inline-flex min-h-[40px] items-center rounded-lg bg-[#0C2217] px-3.5 text-xs font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
                      >
                        {acceptSaving ? 'Saving...' : 'Mark Appointed & Log'}
                      </button>
                    )}
                  </div>
                </section>

                {/* Applicant Profile */}
                <section className="rounded-xl border border-[#D7E0D9] bg-[#FAFBF9] p-4">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <div>
                      <dt className="text-xs text-[#43574C]">NYSC Code</dt>
                      <dd className="font-mono font-semibold text-[#0C2217]">{data.applicant.nyscCode}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">WhatsApp</dt>
                      <dd className="font-mono font-medium text-[#0C2217]">{data.applicant.whatsapp}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">PPA LGA / Zone</dt>
                      <dd className="font-medium text-[#0C2217]">
                        {data.applicant.lga} · Zone {data.applicant.zoneCode}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">Gender</dt>
                      <dd className="font-medium text-[#0C2217]">
                        {data.applicant.gender === 'male' ? 'Brother (Male)' : 'Sister (Female)'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">First Choice</dt>
                      <dd className="font-semibold text-[#0C2217]">
                        {data.applicant.firstChoicePost?.name ?? '—'}
                        {data.applicant.firstChoiceZone ? ` (Zone ${data.applicant.firstChoiceZone})` : ''}
                        {data.applicant.firstChoiceLga ? ` (${data.applicant.firstChoiceLga})` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">Second Choice</dt>
                      <dd className="font-medium text-[#0C2217]">
                        {data.applicant.secondChoicePost?.name ?? 'None'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">Institution &amp; Course</dt>
                      <dd className="font-medium text-[#0C2217]">
                        {data.applicant.institution} — {data.applicant.courseOfStudy}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#43574C]">Weekly Availability</dt>
                      <dd className="font-medium text-[#0C2217]">{data.applicant.weeklyAvailability}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-[#43574C]">Skills</dt>
                      <dd className="font-medium text-[#0C2217]">{data.applicant.skills.join(', ')}</dd>
                    </div>
                    {data.applicant.previousExperience && (
                      <div className="col-span-2">
                        <dt className="text-xs text-[#43574C]">Previous Volunteer Experience</dt>
                        <dd className="text-[#0C2217]">{data.applicant.previousExperience}</dd>
                      </div>
                    )}
                  </dl>
                </section>

                {/* Status & Reviewer Notes */}
                <section className="space-y-3 border-t border-[#E3EAE4] pt-5">
                  <h3 className="text-sm font-semibold text-[#0C2217]">Selection Status</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
                      className="h-11 rounded-lg border border-[#C6D2C9] bg-white px-3 text-sm font-medium text-[#0C2217]"
                    >
                      {data.applicant.status === 'draft' && (
                        <option value="draft">In progress (draft)</option>
                      )}
                      {ADMIN_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={savingStatus || status === 'draft'}
                      onClick={handleSaveStatus}
                      className="h-11 rounded-lg bg-[#0C2217] px-4 text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-50"
                    >
                      {savingStatus ? 'Saving...' : 'Update Status & Notes'}
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Private committee reviewer notes..."
                    className="w-full rounded-lg border border-[#C6D2C9] bg-[#FAFBF9] p-3 text-sm text-[#0C2217]"
                  />
                </section>

                {/* Assessment Score & Written Rubric */}
                {data.activeAssessment && (
                  <section className="space-y-4 border-t border-[#E3EAE4] pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#0C2217]">
                        Assessment Attempt #{data.activeAssessment.attemptNumber}
                      </h3>
                      <span className="font-mono text-xs text-[#43574C] tabular-nums">
                        Tab switches flagged: {data.activeAssessment.tabSwitchCount}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                      {[
                        ['Deen', `${data.activeAssessment.deenScore}/25`],
                        ['Ethics', `${data.activeAssessment.ethicsScore}/20`],
                        ['Role', `${data.activeAssessment.roleScore}/25`],
                        [
                          'Written',
                          data.activeAssessment.writtenScore !== null
                            ? `${data.activeAssessment.writtenScore}/30`
                            : 'Pending',
                        ],
                        [
                          'Total',
                          data.activeAssessment.totalScore !== null
                            ? `${data.activeAssessment.totalScore}/100`
                            : `${data.activeAssessment.objectiveTotal}/70`,
                        ],
                      ].map(([label, val]) => (
                        <div key={label} className="rounded-lg border border-[#D7E0D9] bg-[#FAFBF9] p-2.5">
                          <p className="text-[11px] text-[#43574C]">{label}</p>
                          <p className="font-mono text-sm font-semibold text-[#0C2217] tabular-nums">
                            {val}
                          </p>
                        </div>
                      ))}
                    </div>

                    {/* Written Prompt & Answer */}
                    {data.writtenQuestion && (
                      <div className="rounded-xl border border-[#D7E0D9] bg-white p-4">
                        <p className="text-xs font-semibold text-[#0D6E3F]">Written Scenario</p>
                        <p className="mt-1 text-sm font-semibold text-[#0C2217]">
                          {data.writtenQuestion.prompt}
                        </p>
                        <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[#FAFBF9] p-3 text-sm leading-relaxed text-[#0C2217]">
                          {data.writtenQuestion.answer || '(No written response provided)'}
                        </p>

                        {data.activeAssessment.submittedAt && (
                          <div className="mt-4 space-y-3 border-t border-[#E3EAE4] pt-4">
                            <p className="text-xs font-semibold text-[#0C2217]">
                              Grade Written Rubric ({rubricSum} / 30)
                            </p>
                            <div className="grid grid-cols-2 gap-3 text-sm">
                              <label className="block">
                                <span className="text-xs text-[#43574C]">Understanding (0–10)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={10}
                                  value={understanding}
                                  onChange={(e) => setUnderstanding(Math.min(10, Math.max(0, Number(e.target.value) || 0)))}
                                  className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] px-3 font-mono tabular-nums"
                                />
                              </label>
                              <label className="block">
                                <span className="text-xs text-[#43574C]">Practicality (0–10)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={10}
                                  value={practicality}
                                  onChange={(e) => setPracticality(Math.min(10, Math.max(0, Number(e.target.value) || 0)))}
                                  className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] px-3 font-mono tabular-nums"
                                />
                              </label>
                              <label className="block">
                                <span className="text-xs text-[#43574C]">Islamic Conduct (0–5)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  value={conduct}
                                  onChange={(e) => setConduct(Math.min(5, Math.max(0, Number(e.target.value) || 0)))}
                                  className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] px-3 font-mono tabular-nums"
                                />
                              </label>
                              <label className="block">
                                <span className="text-xs text-[#43574C]">Clarity (0–5)</span>
                                <input
                                  type="number"
                                  min={0}
                                  max={5}
                                  value={clarity}
                                  onChange={(e) => setClarity(Math.min(5, Math.max(0, Number(e.target.value) || 0)))}
                                  className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] px-3 font-mono tabular-nums"
                                />
                              </label>
                            </div>
                            <button
                              type="button"
                              disabled={savingGrade}
                              onClick={handleSaveGrade}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#0D6E3F] px-5 text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
                            >
                              {savingGrade ? 'Saving Grade...' : `Save Grade (${rubricSum}/30)`}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Experience Short Answers */}
                    {data.experienceQA.length > 0 && (
                      <div className="space-y-3">
                        <h4 className="text-xs font-semibold text-[#43574C]">
                          Volunteer Experience Responses (Unscored)
                        </h4>
                        {data.experienceQA.map((item, idx) => (
                          <div key={idx} className="rounded-lg border border-[#E3EAE4] bg-[#FAFBF9] p-3 text-sm">
                            <p className="font-medium text-[#0C2217]">{item.prompt}</p>
                            <p className="mt-1.5 text-[#43574C]">{item.answer || '(Left blank)'}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* Reset Attempt (Super Admin & Department Reviewer only) */}
                {adminRole !== 'zone_coordinator' && (
                  <section className="space-y-3 border-t border-[#E3EAE4] pt-5">
                    <h3 className="text-sm font-semibold text-[#991B1B]">Reset Assessment Attempt</h3>
                    <p className="text-xs text-[#43574C]">
                      Allows the applicant to take a fresh attempt while keeping full attempt history and logging your reason.
                    </p>
                    <input
                      type="text"
                      value={resetReason}
                      onChange={(e) => setResetReason(e.target.value)}
                      placeholder="Mandatory reason (e.g. Severe power/network outage verified)"
                      className="h-11 w-full rounded-lg border border-[#C6D2C9] px-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={handleResetAttempt}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#DC2626]/40 bg-[#FEF2F2] px-4 text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>{resetting ? 'Resetting...' : 'Reset Attempt With Reason'}</span>
                    </button>
                  </section>
                )}

                {/* Attempt History */}
                {data.attemptHistory.length > 0 && (
                  <section className="space-y-2 border-t border-[#E3EAE4] pt-5">
                    <h3 className="text-xs font-semibold text-[#43574C]">Attempt History</h3>
                    {data.attemptHistory.map((h) => (
                      <div key={h.id} className="text-xs text-[#43574C]">
                        Attempt #{h.attemptNumber} · {h.isActive ? 'Active' : 'Reset'} · Objective{' '}
                        <span className="font-mono tabular-nums">{h.objectiveTotal}/70</span>
                        {h.resetReason ? ` · Reason: ${h.resetReason} (by ${h.resetBy})` : ''}
                      </div>
                    ))}
                  </section>
                )}
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
}
