import { useEffect, useState } from 'react';
import { AlertCircle, Check, Download, Plus } from 'lucide-react';
import { adminAuthFetch } from '../../lib/firebase.ts';
import { DEPARTMENT_NAMES, ROLE_LABELS, ZONES, type AdminRole } from '../../shared/constants.ts';

interface SettingsRow {
  closingDate: string;
  isRegistrationOpen: boolean;
  welcomeNote: string;
  assessmentDurationMinutes: number;
}

interface PostRow {
  id: number;
  code: string;
  name: string;
  department: string;
  isOpen: boolean;
  applicationLimit: number | null;
}

interface TeamMember {
  id: number;
  email: string;
  fullName: string;
  role: AdminRole;
  department: string | null;
  zoneCode: string | null;
  isActive: boolean;
}

interface AuditRow {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export function AdminSettingsTab() {
  const [settings, setSettings] = useState<SettingsRow | null>(null);
  const [posts, setPosts] = useState<PostRow[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('department_reviewer');
  const [newDept, setNewDept] = useState('ICT');
  const [newZone, setNewZone] = useState('A');

  const loadAll = async () => {
    setError('');
    try {
      const [sRes, tRes, aRes] = await Promise.all([
        adminAuthFetch('/api/admin/settings'),
        adminAuthFetch('/api/admin/team'),
        adminAuthFetch('/api/admin/audit-logs'),
      ]);
      const [sJson, tJson, aJson] = await Promise.all([sRes.json(), tRes.json(), aRes.json()]);
      if (sRes.ok) {
        setSettings({
          ...sJson.settings,
          closingDate: new Date(sJson.settings.closingDate).toISOString().slice(0, 16),
        });
        setPosts(sJson.posts);
      }
      if (tRes.ok) setTeam(tJson.members);
      if (aRes.ok) setLogs(aJson.logs);
    } catch {
      setError('Unable to load system settings.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setError('');
    setFeedback('');
    try {
      const res = await adminAuthFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          closingDate: new Date(settings.closingDate).toISOString(),
          isRegistrationOpen: settings.isRegistrationOpen,
          welcomeNote: settings.welcomeNote,
          assessmentDurationMinutes: Number(settings.assessmentDurationMinutes),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not save settings.');
        return;
      }
      setFeedback('Portal settings saved.');
      loadAll();
    } catch {
      setError('Network error saving settings.');
    } finally {
      setSaving(false);
    }
  };

  const updatePost = async (p: PostRow, isOpen: boolean, limitRaw: string) => {
    setError('');
    const applicationLimit = limitRaw.trim() === '' ? null : Math.max(1, Number(limitRaw) || 1);
    try {
      const res = await adminAuthFetch(`/api/admin/posts/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isOpen, applicationLimit }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not update post.');
        return;
      }
      setPosts((prev) => prev.map((row) => (row.id === p.id ? json.post : row)));
      setFeedback(`Updated ${p.name}.`);
    } catch {
      setError('Network error updating post.');
    }
  };

  const handleAddMember = async () => {
    setError('');
    setFeedback('');
    try {
      const res = await adminAuthFetch('/api/admin/team', {
        method: 'POST',
        body: JSON.stringify({
          email: newEmail.trim(),
          fullName: newName.trim(),
          role: newRole,
          department: newRole === 'department_reviewer' ? newDept : null,
          zoneCode: newRole === 'zone_coordinator' ? newZone : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not add team member.');
        return;
      }
      setNewEmail('');
      setNewName('');
      setFeedback('Admin account saved.');
      loadAll();
    } catch {
      setError('Network error saving admin account.');
    }
  };

  const toggleMember = async (m: TeamMember) => {
    setError('');
    try {
      const res = await adminAuthFetch(`/api/admin/team/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !m.isActive }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not update account.');
        return;
      }
      setTeam((prev) => prev.map((row) => (row.id === m.id ? json.member : row)));
    } catch {
      setError('Network error updating account.');
    }
  };

  const downloadBackup = async () => {
    try {
      const res = await adminAuthFetch('/api/admin/export/backup');
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mcan-osun-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not download backup.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0C2217]">
            Settings, Post Limits, Team &amp; Audit
          </h2>
          <p className="text-sm text-[#43574C]">
            Super Admin controls for closing date, post capacity, reviewers, backups, and activity logs.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadBackup}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#C6D2C9] bg-white px-4 text-sm font-semibold text-[#0C2217] hover:bg-[#EEF5F0]"
        >
          <Download className="h-4 w-4" />
          <span>Download JSON Backup</span>
        </button>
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

      {/* Closing Date & Registration Controls */}
      {settings && (
        <section className="space-y-4 rounded-xl border border-[#D7E0D9] bg-white p-5">
          <h3 className="text-base font-semibold text-[#0C2217]">Portal Window</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-[#0C2217]">Closing Date &amp; Time</span>
              <input
                type="datetime-local"
                value={settings.closingDate}
                onChange={(e) => setSettings({ ...settings, closingDate: e.target.value })}
                className="mt-1 h-11 w-full rounded-lg border border-[#C6D2C9] px-3"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-[#0C2217]">Assessment Timer (minutes)</span>
              <input
                type="number"
                min={5}
                max={120}
                value={settings.assessmentDurationMinutes}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    assessmentDurationMinutes: Number(e.target.value) || 20,
                  })
                }
                className="mt-1 h-11 w-full rounded-lg border border-[#C6D2C9] px-3 font-mono tabular-nums"
              />
            </label>
          </div>
          <label className="block text-sm">
            <span className="font-medium text-[#0C2217]">Welcome Page Note</span>
            <textarea
              rows={2}
              value={settings.welcomeNote}
              onChange={(e) => setSettings({ ...settings, welcomeNote: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#C6D2C9] p-3"
            />
          </label>
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#0C2217]">
            <input
              type="checkbox"
              checked={settings.isRegistrationOpen}
              onChange={(e) =>
                setSettings({ ...settings, isRegistrationOpen: e.target.checked })
              }
              className="h-4 w-4 accent-[#0D6E3F]"
            />
            <span>Allow new volunteer registrations</span>
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={saveSettings}
            className="min-h-[42px] rounded-lg bg-[#0D6E3F] px-5 text-sm font-semibold text-white hover:bg-[#09522E] disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Window Settings'}
          </button>
        </section>
      )}

      {/* Post Limits & Open/Close */}
      <section className="rounded-xl border border-[#D7E0D9] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0C2217]">Post Limits &amp; Availability</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead className="border-b border-[#D7E0D9] text-xs font-semibold text-[#43574C]">
              <tr>
                <th className="py-2 pr-3">Post</th>
                <th className="py-2 pr-3">Dept</th>
                <th className="py-2 pr-3">Limit (blank = unlimited)</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2EE]">
              {posts.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pr-3 font-medium text-[#0C2217]">{p.name}</td>
                  <td className="py-2.5 pr-3 font-mono text-xs text-[#43574C]">{p.department}</td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      min={1}
                      placeholder="No limit"
                      defaultValue={p.applicationLimit ?? ''}
                      onBlur={(e) => updatePost(p, p.isOpen, e.target.value)}
                      className="h-9 w-28 rounded-lg border border-[#C6D2C9] px-2 font-mono text-xs tabular-nums"
                    />
                  </td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      onClick={() => updatePost(p, !p.isOpen, p.applicationLimit ? String(p.applicationLimit) : '')}
                      className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                        p.isOpen
                          ? 'bg-[#EEF5F0] text-[#0D6E3F]'
                          : 'bg-[#FEF2F2] text-[#991B1B]'
                      }`}
                    >
                      {p.isOpen ? 'Open' : 'Closed'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Team Roles */}
      <section className="space-y-4 rounded-xl border border-[#D7E0D9] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0C2217]">Admin Team &amp; Roles</h3>
        <div className="grid gap-3 sm:grid-cols-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Full name"
            className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
          />
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="Google account email"
            className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as AdminRole)}
            className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
          >
            <option value="department_reviewer">Department Reviewer</option>
            <option value="zone_coordinator">Zone Coordinator</option>
            <option value="super_admin">Super Admin</option>
          </select>
          {newRole === 'department_reviewer' && (
            <select
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
            >
              {Object.entries(DEPARTMENT_NAMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          )}
          {newRole === 'zone_coordinator' && (
            <select
              value={newZone}
              onChange={(e) => setNewZone(e.target.value)}
              className="h-10 rounded-lg border border-[#C6D2C9] px-3 text-sm"
            >
              {ZONES.map((z) => (
                <option key={z.code} value={z.code}>
                  {z.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <button
          type="button"
          onClick={handleAddMember}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0C2217] px-4 text-sm font-semibold text-white"
        >
          <Plus className="h-4 w-4" />
          <span>Add / Update Admin</span>
        </button>

        <div className="divide-y divide-[#EEF2EE] border-t border-[#E3EAE4] pt-2">
          {team.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div>
                <p className="font-semibold text-[#0C2217]">{m.fullName}</p>
                <p className="text-xs text-[#43574C]">
                  {m.email} · {ROLE_LABELS[m.role]}
                  {m.department ? ` (${m.department})` : ''}
                  {m.zoneCode ? ` (Zone ${m.zoneCode})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => toggleMember(m)}
                className="min-h-[34px] rounded-lg border border-[#C6D2C9] px-3 text-xs font-medium text-[#0C2217]"
              >
                {m.isActive ? 'Deactivate' : 'Reactivate'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Audit Logs */}
      <section className="rounded-xl border border-[#D7E0D9] bg-white p-5">
        <h3 className="text-base font-semibold text-[#0C2217]">Audit Log</h3>
        <div className="mt-3 max-h-96 divide-y divide-[#EEF2EE] overflow-y-auto text-xs">
          {logs.length === 0 ? (
            <p className="py-3 text-[#43574C]">No admin actions recorded yet.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <p className="text-[#0C2217]">
                  <span className="font-mono font-semibold">{l.action}</span> · {l.actorEmail} ({l.entityType}
                  {l.entityId ? ` #${l.entityId}` : ''})
                </p>
                <span className="font-mono text-[#43574C] tabular-nums">
                  {new Date(l.createdAt).toLocaleString('en-NG')}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
