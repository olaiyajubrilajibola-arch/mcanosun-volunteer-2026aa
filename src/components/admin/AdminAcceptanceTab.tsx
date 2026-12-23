import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  MessageCircle,
  RotateCcw,
  Save,
  Send,
} from 'lucide-react';
import { adminAuthFetch } from '../../lib/firebase.ts';
import {
  formatWhatsAppLink,
  STATUS_LABELS,
  type AdminRole,
  type ApplicationStatus,
} from '../../shared/constants.ts';
import {
  buildPortalResumeUrl,
  DEFAULT_ACCEPTANCE_SUBJECT,
  formatAcceptanceText,
  getDefaultAcceptanceTemplate,
} from '../../shared/acceptanceTemplates.ts';

interface AcceptanceCandidate {
  id: number;
  volunteerNumber: string;
  fullName: string;
  email: string | null;
  whatsapp: string;
  lga: string;
  zoneCode: string;
  firstChoicePostCode: string;
  firstChoicePostName: string;
  firstChoiceZone: string | null;
  firstChoiceLga: string | null;
  status: ApplicationStatus;
  acceptanceSentAt: string | null;
  acceptanceChannel: string | null;
  acceptanceConfirmedAt: string | null;
}

interface PostTemplateRow {
  id: number;
  code: string;
  name: string;
  department: string;
  acceptanceTemplate: string | null;
  defaultTemplate: string;
  onboardingWhatsappLink: string;
}

interface AdminAcceptanceTabProps {
  adminRole?: AdminRole;
  onUpdated: () => void;
}

function buildMailtoHref(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function AdminAcceptanceTab({ adminRole, onUpdated }: AdminAcceptanceTabProps) {
  const [candidates, setCandidates] = useState<AcceptanceCandidate[]>([]);
  const [postTemplates, setPostTemplates] = useState<PostTemplateRow[]>([]);
  const [selectedPostCode, setSelectedPostCode] = useState('');
  const [subjectTpl, setSubjectTpl] = useState(DEFAULT_ACCEPTANCE_SUBJECT);
  const [draftBody, setDraftBody] = useState('');
  const [draftGroupLink, setDraftGroupLink] = useState('');

  const [loading, setLoading] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [scopeFilter, setScopeFilter] = useState<'ready' | 'shortlisted' | 'appointed' | 'all'>('ready');
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [loggingId, setLoggingId] = useState<number | null>(null);

  const canEditTemplates = adminRole !== 'zone_coordinator';

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, pRes] = await Promise.all([
        adminAuthFetch('/api/admin/applicants'),
        adminAuthFetch('/api/admin/acceptance/posts'),
      ]);
      const [cJson, pJson] = await Promise.all([cRes.json(), pRes.json()]);
      if (!cRes.ok) {
        setError(cJson.error || 'Unable to load applicants.');
        return;
      }
      setCandidates(cJson.applicants);
      if (pRes.ok && Array.isArray(pJson.posts)) {
        setPostTemplates(pJson.posts);
        setSelectedPostCode((prev) => prev || pJson.posts[0]?.code || '');
      }
    } catch {
      setError('Network error loading acceptance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const selectedPost = useMemo(
    () => postTemplates.find((p) => p.code === selectedPostCode) ?? null,
    [postTemplates, selectedPostCode],
  );

  useEffect(() => {
    if (!selectedPost) return;
    setDraftBody(selectedPost.acceptanceTemplate || selectedPost.defaultTemplate);
    setDraftGroupLink(selectedPost.onboardingWhatsappLink || '');
  }, [selectedPost]);

  const postMap = useMemo(() => {
    const map = new Map<string, PostTemplateRow>();
    for (const p of postTemplates) map.set(p.code, p);
    return map;
  }, [postTemplates]);

  const filtered = useMemo(() => {
    return candidates.filter((c) => {
      if (scopeFilter === 'ready') return c.status === 'shortlisted' || c.status === 'appointed';
      if (scopeFilter === 'appointed') return c.status === 'appointed';
      if (scopeFilter === 'shortlisted') return c.status === 'shortlisted';
      return c.status !== 'draft';
    });
  }, [candidates, scopeFilter]);

  const buildForCandidate = (c: AcceptanceCandidate) => {
    const postRow = postMap.get(c.firstChoicePostCode);
    const locationParts = [`Zone ${c.zoneCode}`];
    if (c.firstChoiceLga) locationParts.push(c.firstChoiceLga);
    else if (c.firstChoiceZone) locationParts.push(`Zone ${c.firstChoiceZone}`);
    else locationParts.push(c.lga);

    const whatsappGroup = postRow?.onboardingWhatsappLink?.trim() || '';
    const portalUrl = buildPortalResumeUrl(window.location.origin, c.volunteerNumber);
    const template =
      postRow?.acceptanceTemplate ||
      postRow?.defaultTemplate ||
      getDefaultAcceptanceTemplate(c.firstChoicePostCode);

    const ctx = {
      name: c.fullName,
      volunteerNumber: c.volunteerNumber,
      postCode: c.firstChoicePostCode,
      postName: c.firstChoicePostName,
      location: locationParts.join(' · '),
      whatsappGroup,
      portalUrl,
    };

    return {
      subject: formatAcceptanceText(subjectTpl, ctx),
      body: formatAcceptanceText(template, ctx),
      whatsappGroup,
      portalUrl,
    };
  };

  const handleSavePostTemplate = async () => {
    if (!selectedPost) return;
    setSavingTemplate(true);
    setError('');
    setFeedback('');
    try {
      const res = await adminAuthFetch(`/api/admin/posts/${selectedPost.id}/acceptance-template`, {
        method: 'PATCH',
        body: JSON.stringify({
          acceptanceTemplate: draftBody.trim() || null,
          onboardingWhatsappLink: draftGroupLink.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not save position template.');
        return;
      }
      setPostTemplates((prev) =>
        prev.map((row) => (row.id === selectedPost.id ? json.post : row)),
      );
      setFeedback(`Saved automated acceptance template for ${selectedPost.name}.`);
    } catch {
      setError('Network error saving template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleResetTemplate = () => {
    if (!selectedPost) return;
    setDraftBody(selectedPost.defaultTemplate);
  };

  const handleCopy = async (c: AcceptanceCandidate, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const handleRecordAndPublish = async (
    c: AcceptanceCandidate,
    channel: 'email' | 'whatsapp' | 'both' | 'portal',
    markAppointed: boolean,
  ) => {
    const built = buildForCandidate(c);
    setLoggingId(c.id);
    setError('');
    setFeedback('');
    try {
      const res = await adminAuthFetch(`/api/admin/applicants/${c.id}/record-acceptance`, {
        method: 'POST',
        body: JSON.stringify({
          channel,
          markAppointed,
          publishToPortal: true,
          recipientEmail: c.email || '',
          subject: built.subject,
          message: built.body,
          whatsappGroupLink: built.whatsappGroup,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not publish acceptance notice.');
        return;
      }
      setFeedback(
        markAppointed
          ? `${c.fullName} appointed and tailored acceptance notice published to their portal.`
          : `Tailored acceptance notice published to ${c.fullName}'s portal and logged.`,
      );
      await loadAll();
      onUpdated();
    } catch {
      setError('Network error publishing acceptance notice.');
    } finally {
      setLoggingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#0C2217]">
          Automated Acceptance Notices
        </h2>
        <p className="text-sm text-[#43574C]">
          Each applicant automatically receives a tailored message matching their exact position, linked straight to their personal portal where they can read and confirm their appointment.
        </p>
      </div>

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

      {/* Position-Specific Automated Template Editor */}
      {postTemplates.length > 0 && (
        <section className="space-y-4 rounded-xl border border-[#D7E0D9] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#0C2217]">
                Template by Position
              </h3>
              <p className="font-mono text-[11px] text-[#43574C]">
                Placeholders: {'{name}'} · {'{volunteerNumber}'} · {'{post}'} · {'{location}'} · {'{portalUrl}'} · {'{whatsappGroup}'}
              </p>
            </div>
            {canEditTemplates && selectedPost && (
              <button
                type="button"
                onClick={handleResetTemplate}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#C6D2C9] px-3 text-xs font-semibold text-[#43574C] hover:text-[#0C2217]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset to Default</span>
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm">
              <span className="font-medium text-[#0C2217]">Select Position</span>
              <select
                value={selectedPostCode}
                onChange={(e) => setSelectedPostCode(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] bg-[#FAFBF9] px-3 text-sm font-medium focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              >
                {postTemplates.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.name} ({p.department})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-medium text-[#0C2217]">Email Subject Template</span>
              <input
                type="text"
                value={subjectTpl}
                onChange={(e) => setSubjectTpl(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] bg-[#FAFBF9] px-3 text-sm focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-[#0C2217]">Position WhatsApp Group Link</span>
              <input
                type="url"
                disabled={!canEditTemplates}
                value={draftGroupLink}
                onChange={(e) => setDraftGroupLink(e.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                className="mt-1 h-10 w-full rounded-lg border border-[#C6D2C9] bg-[#FAFBF9] px-3 text-sm focus:border-[#0D6E3F] focus:bg-white focus:outline-none disabled:opacity-60"
              />
            </label>
          </div>

          <label className="block text-sm">
            <span className="font-medium text-[#0C2217]">
              Automated Message for {selectedPost?.name ?? 'Position'}
            </span>
            <textarea
              rows={7}
              disabled={!canEditTemplates}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#C6D2C9] bg-[#FAFBF9] p-3 text-sm leading-relaxed focus:border-[#0D6E3F] focus:bg-white focus:outline-none disabled:opacity-70"
            />
          </label>

          {canEditTemplates && (
            <button
              type="button"
              disabled={savingTemplate}
              onClick={handleSavePostTemplate}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0D6E3F] px-5 text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{savingTemplate ? 'Saving...' : `Save Template for ${selectedPost?.name ?? 'Position'}`}</span>
            </button>
          )}
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-lg bg-[#EEF5F0] p-1">
          {[
            { key: 'ready', label: 'Shortlisted & Appointed' },
            { key: 'shortlisted', label: 'Shortlisted' },
            { key: 'appointed', label: 'Appointed' },
            { key: 'all', label: 'All Submitted' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setScopeFilter(opt.key as typeof scopeFilter)}
              className={`min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                scopeFilter === opt.key
                  ? 'bg-white text-[#0C2217] shadow-xs'
                  : 'text-[#43574C] hover:text-[#0C2217]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#43574C] tabular-nums">
          {filtered.length} recipient{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Recipients List */}
      <div className="divide-y divide-[#E3EAE4] rounded-xl border border-[#D7E0D9] bg-white">
        {loading ? (
          <p className="p-5 text-sm text-[#43574C]">Loading applicants...</p>
        ) : filtered.length === 0 ? (
          <p className="p-6 text-sm text-[#43574C]">
            No applicants in this filter yet. Mark applicants as <strong>Shortlisted</strong> or <strong>Appointed</strong> under Applicants, or switch to <strong>All Submitted</strong>.
          </p>
        ) : (
          filtered.map((c) => {
            const built = buildForCandidate(c);
            const hasEmail = Boolean(c.email && c.email.trim());

            return (
              <div key={c.id} className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#0C2217]">
                        {c.fullName}{' '}
                        <span className="font-mono text-xs font-medium text-[#0D6E3F]">
                          {c.volunteerNumber}
                        </span>
                      </p>
                      {c.acceptanceConfirmedAt && (
                        <span className="inline-flex items-center gap-1 rounded bg-[#EEF5F0] px-2 py-0.5 text-[11px] font-semibold text-[#0D6E3F]">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>Confirmed</span>
                        </span>
                      )}
                      {!c.acceptanceConfirmedAt && c.acceptanceSentAt && (
                        <span className="rounded bg-[#FBF6E8] px-2 py-0.5 text-[11px] font-semibold text-[#8A6508]">
                          Live in Portal
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[#43574C]">
                      {c.firstChoicePostName} · Zone {c.zoneCode} ({c.lga}) ·{' '}
                      <span className="font-medium text-[#0C2217]">
                        {STATUS_LABELS[c.status] ?? c.status}
                      </span>
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#43574C]">
                      {c.whatsapp} · {hasEmail ? c.email : 'No email provided'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setPreviewId(previewId === c.id ? null : c.id)}
                    className="text-xs font-semibold text-[#0D6E3F] underline"
                  >
                    {previewId === c.id ? 'Hide Preview' : 'Preview Role Message'}
                  </button>
                </div>

                {previewId === c.id && (
                  <div className="rounded-lg border border-[#DCE3DD] bg-[#FAFBF9] p-3 text-xs">
                    <p className="font-semibold text-[#0C2217]">Subject: {built.subject}</p>
                    <p className="mt-1 font-mono text-[11px] text-[#0D6E3F]">
                      Portal link: {built.portalUrl}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap leading-relaxed text-[#43574C]">
                      {built.body}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {hasEmail ? (
                    <a
                      href={buildMailtoHref(c.email!, built.subject, built.body)}
                      onClick={() => handleRecordAndPublish(c, 'email', false)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C6D2C9] bg-white px-3.5 text-xs font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Send Email</span>
                    </a>
                  ) : (
                    <span className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E3EAE4] bg-[#F4F6F4] px-3.5 text-xs text-[#6B7C73]">
                      <Mail className="h-3.5 w-3.5" />
                      <span>No Email on File</span>
                    </span>
                  )}

                  <a
                    href={formatWhatsAppLink(c.whatsapp, built.body)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleRecordAndPublish(c, 'whatsapp', false)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0D6E3F] px-3.5 text-xs font-semibold text-white hover:bg-[#09522E]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Send WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => handleCopy(c, built.body)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C6D2C9] bg-white px-3.5 text-xs font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
                  >
                    {copiedId === c.id ? (
                      <Check className="h-3.5 w-3.5 text-[#0D6E3F]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === c.id ? 'Copied' : 'Copy Text'}</span>
                  </button>

                  {c.status !== 'appointed' ? (
                    <button
                      type="button"
                      disabled={loggingId === c.id}
                      onClick={() => handleRecordAndPublish(c, 'portal', true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0C2217] px-3.5 text-xs font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {loggingId === c.id ? 'Publishing...' : 'Appoint & Publish to Portal'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={loggingId === c.id}
                      onClick={() => handleRecordAndPublish(c, 'portal', false)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#0D6E3F]/40 bg-[#EEF5F0] px-3.5 text-xs font-semibold text-[#0D6E3F] hover:bg-[#E1EEE5] disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>
                        {loggingId === c.id ? 'Updating...' : 'Update Portal Letter'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
