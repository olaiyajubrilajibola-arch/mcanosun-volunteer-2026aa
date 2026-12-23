import { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Clock, Copy, Download, Shield } from 'lucide-react';
import type { CandidateMeResponse } from '../types/api.ts';
import { downloadRegistrationSlipPdf } from '../lib/pdfSlip.ts';

interface InstructionsPageProps {
  candidate: CandidateMeResponse;
  token: string;
  onStartAssessment: () => void;
  onViewResult: () => void;
}

export function InstructionsPage({
  candidate,
  token,
  onStartAssessment,
  onViewResult,
}: InstructionsPageProps) {
  const { applicant, assessment, durationMinutes } = candidate;
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const isSubmitted = Boolean(assessment?.submittedAt);
  const isInProgress = Boolean(assessment && !assessment.submittedAt);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(applicant.volunteerNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleStart = async () => {
    if (isSubmitted) {
      onViewResult();
      return;
    }
    setStarting(true);
    setError('');
    try {
      const res = await fetch('/api/candidate/assessment/start', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      const rawText = await res.text();
      let data: { error?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { error?: string }) : {};
      } catch {
        // Non-JSON error response
      }
      if (!res.ok) {
        setError(data.error || 'Could not start the assessment. Please try again.');
        return;
      }
      onStartAssessment();
    } catch {
      setError('Network error while connecting to the server. Please check your signal and tap Start again.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pb-20 pt-8 sm:px-6">
      {/* Permanent Volunteer Number Banner */}
      <div className="rounded-2xl border border-[#D7E0D9] bg-white p-6">
        <p className="text-xs font-semibold text-[#0D6E3F]">Registration Confirmed</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-[#43574C]">Permanent Volunteer Number</p>
            <p className="mt-1 font-mono text-2xl font-semibold tracking-tight text-[#0C2217] tabular-nums sm:text-3xl">
              {applicant.volunteerNumber}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#C6D2C9] bg-[#FAFBF9] px-4 text-sm font-medium text-[#0C2217] hover:bg-[#EEF5F0]"
            >
              {copied ? <CheckCircle2 className="h-4 w-4 text-[#0D6E3F]" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? 'Copied' : 'Copy Number'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadRegistrationSlipPdf(candidate)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#C6D2C9] bg-white px-4 text-sm font-medium text-[#0C2217] hover:bg-[#EEF5F0]"
            >
              <Download className="h-4 w-4" />
              <span>Download Slip</span>
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-[#43574C]">
          Please save this number. Together with your WhatsApp number ({applicant.whatsapp}), it lets you resume or view your results anytime.
        </p>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#E3EAE4] pt-4 text-sm text-[#43574C]">
          <span>
            Applicant: <strong className="text-[#0C2217]">{applicant.fullName}</strong>
          </span>
          <span>
            Assessment Post:{' '}
            <strong className="text-[#0C2217]">{applicant.firstChoicePost?.name ?? '—'}</strong>
          </span>
          <span>
            Zone: <strong className="text-[#0C2217]">Zone {applicant.zoneCode}</strong> ({applicant.lga})
          </span>
        </div>
      </div>

      {/* Instructions Card */}
      <div className="mt-6 rounded-2xl border border-[#D7E0D9] bg-white p-6 sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-[#0C2217] sm:text-3xl">
          Assessment Instructions
        </h1>
        <p className="mt-2 text-sm text-[#43574C]">
          Read these rules carefully before starting. Once you click Start, your {durationMinutes}-minute server timer begins immediately.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Deen', detail: '5 MCQs', marks: '25 marks' },
            { label: 'Work Ethics', detail: '5 Scenarios', marks: '20 marks' },
            { label: 'Role', detail: '5 MCQs', marks: '25 marks' },
            { label: 'Written', detail: '80–200 words', marks: '30 marks' },
            { label: 'Experience', detail: '3 Short Qs', marks: 'Not scored' },
          ].map((b) => (
            <div
              key={b.label}
              className="rounded-xl border border-[#E3EAE4] bg-[#FAFBF9] p-3"
            >
              <p className="text-xs font-semibold text-[#0C2217]">{b.label}</p>
              <p className="mt-1 text-xs text-[#43574C]">{b.detail}</p>
              <p className="mt-1 font-mono text-xs font-semibold text-[#0D6E3F] tabular-nums">
                {b.marks}
              </p>
            </div>
          ))}
        </div>

        <ul className="mt-6 space-y-3 text-sm leading-relaxed text-[#0C2217]">
          <li className="flex items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#0D6E3F]" />
            <span>
              <strong>One attempt, {durationMinutes} minutes:</strong> Time is controlled strictly by the server and continues if you close your browser. Saved answers submit automatically when time ends.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#0D6E3F]" />
            <span>
              <strong>Weak-network protection:</strong> Every selection saves on your phone first and syncs to the server as soon as signal returns. Your exact shuffled question order is preserved if you reconnect.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B8860B]" />
            <span>
              <strong>Stay on this tab:</strong> Switching tabs or leaving the browser is noted for reviewer transparency, though it will not automatically disqualify you.
            </span>
          </li>
        </ul>

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#D97706]/30 bg-[#FBF6E8] p-4 text-sm text-[#78350F]"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-8">
          {isSubmitted ? (
            <button
              type="button"
              onClick={onViewResult}
              className="inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-6 text-base font-semibold text-white hover:bg-[#09522E]"
            >
              <span>View My Result &amp; Registration Slip</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={starting}
              onClick={handleStart}
              className="inline-flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-6 text-base font-semibold text-white transition-colors hover:bg-[#09522E] disabled:opacity-60"
            >
              <span>
                {starting
                  ? 'Preparing Your Assessment...'
                  : isInProgress
                    ? 'Resume Assessment Now'
                    : 'Start Assessment'}
              </span>
              {!starting && <ArrowRight className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
