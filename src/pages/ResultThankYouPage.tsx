import { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Home, MessageCircle } from 'lucide-react';
import type { CandidateMeResponse } from '../types/api.ts';
import { QURAN_VERSES, STATUS_LABELS, THANK_YOU_BLESSING } from '../shared/constants.ts';
import { downloadRegistrationSlipPdf } from '../lib/pdfSlip.ts';

interface ResultThankYouPageProps {
  candidate: CandidateMeResponse;
  token?: string | null;
  onRefresh?: () => void;
  onGoHome: () => void;
}

function getSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://') ? trimmed : null;
}

export function ResultThankYouPage({
  candidate,
  token,
  onRefresh,
  onGoHome,
}: ResultThankYouPageProps) {
  const { applicant, assessment } = candidate;
  const scores = assessment?.scores;
  const acceptance = applicant.acceptance ?? null;
  const safeGroupLink = getSafeHttpUrl(acceptance?.whatsappGroupLink);

  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [localConfirmedAt, setLocalConfirmedAt] = useState<string | null>(null);

  const confirmedAt = localConfirmedAt ?? acceptance?.confirmedAt ?? null;

  const handleConfirmAcceptance = async () => {
    if (!token) return;
    setConfirming(true);
    setConfirmError('');
    try {
      const res = await fetch('/api/candidate/acceptance/confirm', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setConfirmError(data.error || 'Could not confirm acceptance right now.');
        return;
      }
      setLocalConfirmedAt(data.confirmedAt);
      if (onRefresh) onRefresh();
    } catch {
      setConfirmError('Network error. Please check your connection and try again.');
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
      {/* Official Acceptance Letter (shown when appointed / published by admin) */}
      {acceptance && (
        <section className="mb-6 rounded-2xl border-2 border-[#0D6E3F] bg-white p-6 shadow-xs sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3EAE4] pb-4">
            <div>
              <p className="text-xs font-semibold text-[#0D6E3F]">
                Official Appointment &amp; Acceptance Notice
              </p>
              <h2 className="font-display mt-1 text-xl font-semibold text-[#0C2217] sm:text-2xl">
                {acceptance.subject}
              </h2>
            </div>
            {confirmedAt ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EEF5F0] px-3 py-1.5 text-xs font-semibold text-[#0D6E3F]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Accepted &amp; Confirmed</span>
              </span>
            ) : (
              <span className="inline-flex items-center rounded-lg bg-[#FBF6E8] px-3 py-1.5 text-xs font-semibold text-[#8A6508]">
                Awaiting Your Confirmation
              </span>
            )}
          </div>

          <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[#0C2217] sm:text-base">
            {acceptance.message}
          </p>

          {confirmError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-sm text-[#991B1B]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{confirmError}</span>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {!confirmedAt && token && (
              <button
                type="button"
                disabled={confirming}
                onClick={handleConfirmAcceptance}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#09522E] disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{confirming ? 'Confirming...' : 'Confirm My Acceptance'}</span>
              </button>
            )}

            {safeGroupLink && (
              <a
                href={safeGroupLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#0D6E3F] bg-[#EEF5F0] px-5 text-sm font-semibold text-[#0D6E3F] hover:bg-[#E1EEE5]"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Join Onboarding WhatsApp Group</span>
              </a>
            )}
          </div>

          {confirmedAt && (
            <p className="mt-3 text-xs text-[#43574C]">
              Confirmed on{' '}
              {new Date(confirmedAt).toLocaleString('en-NG', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
              .
            </p>
          )}
        </section>
      )}

      {/* Thank You Blessing Card */}
      <div className="rounded-2xl border border-[#DAC68A] bg-[#FBF6E8] p-6 text-center sm:p-10">
        <p className="text-xs font-semibold text-[#8A6508]">Submission Received</p>
        <h1 className="font-display mt-3 text-2xl font-semibold leading-snug text-[#0C2217] sm:text-3xl">
          {THANK_YOU_BLESSING}
        </h1>
        <p className="mt-4 font-mono text-base font-semibold text-[#0D6E3F] tabular-nums">
          {applicant.volunteerNumber}
        </p>
        <p className="mt-1 text-sm text-[#43574C]">
          {applicant.fullName} · {applicant.firstChoicePost?.name ?? '—'} ·{' '}
          {STATUS_LABELS[applicant.status] ?? applicant.status}
        </p>
      </div>

      {/* Results Breakdown */}
      <div className="mt-6 rounded-2xl border border-[#D7E0D9] bg-white p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#E3EAE4] pb-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#0C2217]">
              Your Assessment Score
            </h2>
            <p className="mt-1 text-sm text-[#43574C]">
              {scores?.totalScore !== null && scores?.totalScore !== undefined
                ? 'Your written answer has been reviewed and added to your final score.'
                : 'Your objective questions were scored automatically. Your written answer is pending review.'}
            </p>
          </div>

          <div className="text-left sm:text-right">
            <p className="text-xs font-medium text-[#43574C]">
              {scores?.totalScore !== null && scores?.totalScore !== undefined
                ? 'Final Score'
                : 'Objective Score'}
            </p>
            <p className="font-mono text-3xl font-semibold text-[#0D6E3F] tabular-nums">
              {scores?.totalScore !== null && scores?.totalScore !== undefined
                ? `${scores.totalScore}/100`
                : `${scores?.objectiveTotal ?? 0}/70`}
            </p>
          </div>
        </div>

        {scores && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E3EAE4] bg-[#FAFBF9] p-4">
              <p className="text-xs text-[#43574C]">Deen</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#0C2217] tabular-nums">
                {scores.deenScore}/25
              </p>
            </div>
            <div className="rounded-xl border border-[#E3EAE4] bg-[#FAFBF9] p-4">
              <p className="text-xs text-[#43574C]">Work Ethics</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#0C2217] tabular-nums">
                {scores.ethicsScore}/20
              </p>
            </div>
            <div className="rounded-xl border border-[#E3EAE4] bg-[#FAFBF9] p-4">
              <p className="text-xs text-[#43574C]">Role Knowledge</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#0C2217] tabular-nums">
                {scores.roleScore}/25
              </p>
            </div>
            <div className="rounded-xl border border-[#E3EAE4] bg-[#FAFBF9] p-4">
              <p className="text-xs text-[#43574C]">Written Answer</p>
              <p className="mt-1 font-mono text-lg font-semibold text-[#0C2217] tabular-nums">
                {scores.writtenScore !== null ? `${scores.writtenScore}/30` : 'Pending review'}
              </p>
            </div>
          </div>
        )}

        {/* Written Rubric Breakdown (after admin grading) */}
        {scores?.rubric && (
          <div className="mt-5 rounded-xl border border-[#E3EAE4] bg-[#EEF5F0] p-4">
            <p className="text-xs font-semibold text-[#0D6E3F]">Written Evaluation Rubric</p>
            <div className="mt-2.5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-[#43574C]">Understanding</p>
                <p className="font-mono font-semibold text-[#0C2217] tabular-nums">
                  {scores.rubric.understanding}/10
                </p>
              </div>
              <div>
                <p className="text-xs text-[#43574C]">Practicality</p>
                <p className="font-mono font-semibold text-[#0C2217] tabular-nums">
                  {scores.rubric.practicality}/10
                </p>
              </div>
              <div>
                <p className="text-xs text-[#43574C]">Islamic Conduct</p>
                <p className="font-mono font-semibold text-[#0C2217] tabular-nums">
                  {scores.rubric.conduct}/5
                </p>
              </div>
              <div>
                <p className="text-xs text-[#43574C]">Clarity</p>
                <p className="font-mono font-semibold text-[#0C2217] tabular-nums">
                  {scores.rubric.clarity}/5
                </p>
              </div>
            </div>
          </div>
        )}

        <p className="mt-5 text-sm text-[#43574C]">
          Please note: your score guides the selection committee and does not guarantee appointment. You will be contacted on WhatsApp ({applicant.whatsapp}) for next steps.
        </p>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => downloadRegistrationSlipPdf(candidate)}
            className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-6 text-base font-semibold text-white transition-colors hover:bg-[#09522E]"
          >
            <Download className="h-4 w-4" />
            <span>Download PDF Registration Slip</span>
          </button>
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#C6D2C9] bg-white px-6 text-base font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
          >
            <Home className="h-4 w-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>

      {/* Exact Sahih International Qur'an Verses */}
      <div className="mt-6 space-y-4 rounded-2xl border border-[#D7E0D9] bg-white p-6 sm:p-8">
        {QURAN_VERSES.map((verse) => (
          <blockquote key={verse.reference} className="text-center">
            <p className="font-display text-lg leading-relaxed text-[#0C2217]">
              &ldquo;{verse.text}&rdquo;
            </p>
            <footer className="mt-1 font-mono text-xs text-[#43574C]">({verse.reference})</footer>
          </blockquote>
        ))}
      </div>
    </div>
  );
}
