import { useEffect, useState } from 'react';
import { AlertCircle, Check, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { adminAuthFetch } from '../../lib/firebase.ts';
import { DEPARTMENT_NAMES, INITIAL_POSTS, type AdminRole } from '../../shared/constants.ts';

interface QuestionRow {
  id: number;
  category: string;
  postCode: string | null;
  department: string | null;
  prompt: string;
  options: string[] | null;
  correctIndex: number | null;
  sourceCitation: string | null;
  isApproved: boolean;
  approvedBy: string | null;
}

interface AdminQuestionBankTabProps {
  adminRole: AdminRole;
  onChanged: () => void;
}

export function AdminQuestionBankTab({ adminRole, onChanged }: AdminQuestionBankTabProps) {
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [categoryFilter, setCategoryFilter] = useState('');
  const [approvedFilter, setApprovedFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newCategory, setNewCategory] = useState<'deen' | 'ethics' | 'role' | 'written' | 'experience'>('deen');
  const [newDepartment, setNewDepartment] = useState('ICT');
  const [newPostCode, setNewPostCode] = useState('SMM');
  const [newPrompt, setNewPrompt] = useState('');
  const [newOptions, setNewOptions] = useState(['', '', '', '']);
  const [newCorrectIndex, setNewCorrectIndex] = useState(0);
  const [newSource, setNewSource] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const isSuper = adminRole === 'super_admin';

  const loadQuestions = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (categoryFilter) qs.set('category', categoryFilter);
      if (approvedFilter) qs.set('approved', approvedFilter);
      const res = await adminAuthFetch(`/api/admin/questions?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not load questions.');
        return;
      }
      setQuestions(json.questions);
    } catch {
      setError('Network error loading question bank.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuestions();
  }, [categoryFilter, approvedFilter]);

  const toggleApprove = async (q: QuestionRow) => {
    setError('');
    setFeedback('');
    try {
      const res = await adminAuthFetch(`/api/admin/questions/${q.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isApproved: !q.isApproved }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not update approval.');
        return;
      }
      setQuestions((prev) => prev.map((row) => (row.id === q.id ? json.question : row)));
      onChanged();
    } catch {
      setError('Network error updating question.');
    }
  };

  const handleApproveAll = async () => {
    setError('');
    setFeedback('');
    try {
      const res = await adminAuthFetch('/api/admin/questions/approve-all', {
        method: 'POST',
        body: JSON.stringify({ category: categoryFilter || undefined }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not approve draft questions.');
        return;
      }
      setFeedback(`Approved ${json.approvedCount} drafted questions. They are now live for assessments.`);
      await loadQuestions();
      onChanged();
    } catch {
      setError('Network error approving questions.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await adminAuthFetch(`/api/admin/questions/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setQuestions((prev) => prev.filter((q) => q.id !== id));
        onChanged();
      }
    } catch {
      setError('Could not delete question.');
    }
  };

  const handleCreate = async () => {
    setSavingNew(true);
    setError('');
    setFeedback('');
    const isMcq = newCategory === 'deen' || newCategory === 'ethics' || newCategory === 'role';
    try {
      const res = await adminAuthFetch('/api/admin/questions', {
        method: 'POST',
        body: JSON.stringify({
          category: newCategory,
          department: newCategory === 'role' || newCategory === 'written' ? newDepartment : null,
          postCode: newCategory === 'written' ? newPostCode : null,
          prompt: newPrompt.trim(),
          options: isMcq ? newOptions.map((o) => o.trim()).filter(Boolean) : null,
          correctIndex: isMcq ? newCorrectIndex : null,
          sourceCitation: newSource.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not create question.');
        return;
      }
      setNewPrompt('');
      setNewSource('');
      setNewOptions(['', '', '', '']);
      setShowCreate(false);
      setFeedback('Draft question added. Review and click Approve before it goes live.');
      await loadQuestions();
      onChanged();
    } catch {
      setError('Network error adding question.');
    } finally {
      setSavingNew(false);
    }
  };

  const draftCount = questions.filter((q) => !q.isApproved).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2217]">Question Bank</h2>
          <p className="text-sm text-[#43574C]">
            No question goes live until approved. All Deen questions cite authentic sources.
          </p>
        </div>

        {isSuper && (
          <div className="flex flex-wrap gap-2">
            {draftCount > 0 && (
              <button
                type="button"
                onClick={handleApproveAll}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0D6E3F] px-4 text-sm font-semibold text-white hover:bg-[#09522E]"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Approve {draftCount} Drafts{categoryFilter ? ` (${categoryFilter})` : ''}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCreate((s) => !s)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#C6D2C9] bg-white px-4 text-sm font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Question</span>
            </button>
          </div>
        )}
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

      {/* Create Form */}
      {showCreate && isSuper && (
        <div className="space-y-4 rounded-xl border border-[#D7E0D9] bg-white p-5">
          <h3 className="text-sm font-semibold text-[#0C2217]">New Draft Question</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as typeof newCategory)}
              className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
            >
              <option value="deen">Deen (MCQ)</option>
              <option value="ethics">Work Ethics (MCQ)</option>
              <option value="role">Role Knowledge (MCQ)</option>
              <option value="written">Written Scenario</option>
              <option value="experience">Experience (Short)</option>
            </select>
            {(newCategory === 'role' || newCategory === 'written') && (
              <select
                value={newDepartment}
                onChange={(e) => setNewDepartment(e.target.value)}
                className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
              >
                {Object.entries(DEPARTMENT_NAMES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            )}
            {newCategory === 'written' && (
              <select
                value={newPostCode}
                onChange={(e) => setNewPostCode(e.target.value)}
                className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
              >
                {INITIAL_POSTS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <textarea
            rows={2}
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            placeholder="Enter question text..."
            className="w-full rounded-lg border border-[#C6D2C9] p-3 text-sm"
          />

          {(newCategory === 'deen' || newCategory === 'ethics' || newCategory === 'role') && (
            <div className="space-y-2">
              {newOptions.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correctIdx"
                    checked={newCorrectIndex === idx}
                    onChange={() => setNewCorrectIndex(idx)}
                    className="h-4 w-4 accent-[#0D6E3F]"
                  />
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...newOptions];
                      next[idx] = e.target.value;
                      setNewOptions(next);
                    }}
                    placeholder={`Option ${idx + 1}${newCorrectIndex === idx ? ' (Correct)' : ''}`}
                    className="h-10 flex-1 rounded-lg border border-[#C6D2C9] px-3 text-sm"
                  />
                </div>
              ))}
            </div>
          )}

          <input
            type="text"
            value={newSource}
            onChange={(e) => setNewSource(e.target.value)}
            placeholder={
              newCategory === 'deen'
                ? 'Source citation required (e.g. Sahih al-Bukhari 8; Qur’an 49:6)'
                : 'Optional source citation'
            }
            className="h-10 w-full rounded-lg border border-[#C6D2C9] px-3 text-sm"
          />

          <div className="flex gap-2">
            <button
              type="button"
              disabled={savingNew}
              onClick={handleCreate}
              className="min-h-[40px] rounded-lg bg-[#0D6E3F] px-5 text-sm font-semibold text-white"
            >
              {savingNew ? 'Saving...' : 'Save Draft'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-[40px] rounded-lg border border-[#C6D2C9] px-4 text-sm font-medium text-[#0C2217]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#C6D2C9] bg-white px-3 text-sm"
        >
          <option value="">All Categories</option>
          <option value="deen">Deen</option>
          <option value="ethics">Work Ethics</option>
          <option value="role">Role Knowledge</option>
          <option value="written">Written Scenarios</option>
          <option value="experience">Experience Prompts</option>
        </select>

        <select
          value={approvedFilter}
          onChange={(e) => setApprovedFilter(e.target.value)}
          className="h-10 rounded-lg border border-[#C6D2C9] bg-white px-3 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="false">Draft (Pending approval)</option>
          <option value="true">Approved (Live)</option>
        </select>
        <span className="self-center text-xs text-[#43574C] tabular-nums">
          {questions.length} questions shown
        </span>
      </div>

      {/* Questions List */}
      <div className="divide-y divide-[#E3EAE4] rounded-xl border border-[#D7E0D9] bg-white">
        {loading ? (
          <p className="p-5 text-sm text-[#43574C]">Loading questions...</p>
        ) : questions.length === 0 ? (
          <p className="p-5 text-sm text-[#43574C]">No questions match the current filter.</p>
        ) : (
          questions.map((q) => (
            <div key={q.id} className="space-y-2 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#43574C]">
                  <span className="font-semibold capitalize text-[#0C2217]">{q.category}</span>
                  {q.department && <> · {q.department}</>}
                  {q.postCode && <> · {q.postCode}</>}
                  {' · '}
                  <span className={q.isApproved ? 'font-semibold text-[#0D6E3F]' : 'font-semibold text-[#92400E]'}>
                    {q.isApproved ? 'Approved' : 'Draft — awaiting approval'}
                  </span>
                </p>

                {isSuper && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleApprove(q)}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                        q.isApproved
                          ? 'border border-[#C6D2C9] bg-white text-[#43574C] hover:bg-[#FAFBF9]'
                          : 'bg-[#0D6E3F] text-white hover:bg-[#09522E]'
                      }`}
                    >
                      {q.isApproved ? 'Move to Draft' : 'Approve'}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete question"
                      onClick={() => handleDelete(q.id)}
                      className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-[#E3EAE4] text-[#991B1B] hover:bg-[#FEF2F2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <p className="text-sm font-medium leading-relaxed text-[#0C2217]">{q.prompt}</p>

              {q.options && (
                <ul className="grid gap-1 text-xs text-[#43574C] sm:grid-cols-2">
                  {q.options.map((opt, idx) => (
                    <li
                      key={idx}
                      className={idx === q.correctIndex ? 'font-semibold text-[#0D6E3F]' : ''}
                    >
                      {String.fromCharCode(65 + idx)}. {opt}
                      {idx === q.correctIndex ? ' (Correct)' : ''}
                    </li>
                  ))}
                </ul>
              )}

              {q.sourceCitation && (
                <p className="font-mono text-xs text-[#43574C]">Source: {q.sourceCitation}</p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
