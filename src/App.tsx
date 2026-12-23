import { useCallback, useEffect, useState } from 'react';
import { PortalHeader, type AppView } from './components/PortalHeader.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { RegistrationWizard } from './pages/RegistrationWizard.tsx';
import { ResumePage } from './pages/ResumePage.tsx';
import { InstructionsPage } from './pages/InstructionsPage.tsx';
import { AssessmentPage } from './pages/AssessmentPage.tsx';
import { ResultThankYouPage } from './pages/ResultThankYouPage.tsx';
import { AdminDashboard } from './pages/AdminDashboard.tsx';
import type { CandidateMeResponse, PublicConfigResponse } from './types/api.ts';

export default function App() {
  const [view, setView] = useState<AppView>('welcome');
  const [config, setConfig] = useState<PublicConfigResponse | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState(false);
  const [configErrorDetail, setConfigErrorDetail] = useState<string>('');

  // Candidate HMAC session token kept strictly in React memory (never persisted in localStorage/sessionStorage)
  const [candidateToken, setCandidateToken] = useState<string | null>(null);
  const [candidateData, setCandidateData] = useState<CandidateMeResponse | null>(null);
  const [prefillVolunteerNumber, setPrefillVolunteerNumber] = useState('');

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const resumeParam = params.get('resume')?.trim().toUpperCase();
      if (resumeParam) {
        setPrefillVolunteerNumber(resumeParam);
        setView('resume');
      }
    } catch {
      // Ignore malformed URLs gracefully
    }
  }, []);

  const loadConfig = useCallback(async () => {
    setConfigLoading(true);
    setConfigError(false);
    setConfigErrorDetail('');
    let lastError = 'Network error while reaching the server.';

    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch('/api/public/config', {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        window.clearTimeout(timeoutId);

        const contentType = res.headers.get('content-type') || '';
        const rawText = await res.text();
        let parsed: (PublicConfigResponse & { error?: string }) | null = null;
        if (rawText && contentType.includes('application/json')) {
          try {
            parsed = JSON.parse(rawText) as PublicConfigResponse & { error?: string };
          } catch {
            parsed = null;
          }
        }

        if (res.ok && parsed && Array.isArray(parsed.posts)) {
          setConfig(parsed);
          setConfigError(false);
          setConfigErrorDetail('');
          setConfigLoading(false);
          return;
        }

        if (!res.ok) {
          let errMsg = '';
          const rawErr = parsed?.error as unknown;
          if (typeof rawErr === 'string') {
            errMsg = rawErr;
          } else if (rawErr && typeof rawErr === 'object') {
            const errObj = rawErr as { message?: unknown; status?: unknown; code?: unknown };
            if (typeof errObj.message === 'string' && errObj.message.trim()) {
              errMsg = errObj.message.trim();
            } else {
              errMsg = JSON.stringify(rawErr);
            }
          } else if (rawText && !contentType.includes('text/html')) {
            errMsg = rawText.slice(0, 140).trim();
          }
          const targetHost = (() => {
            try {
              const u = new URL(res.url || '/api/public/config', window.location.origin);
              return `${u.host}${u.pathname}`;
            } catch {
              return '/api/public/config';
            }
          })();
          lastError = errMsg
            ? `HTTP ${res.status} (${targetHost}): ${errMsg}`
            : `HTTP ${res.status} (${targetHost})`;
        } else if (!contentType.includes('application/json')) {
          lastError = 'Server returned a web page instead of post data. Please open the app directly and sign in if prompted.';
        } else {
          lastError = 'Received incomplete post data from server.';
        }
      } catch (err) {
        window.clearTimeout(timeoutId);
        if (err instanceof DOMException && err.name === 'AbortError') {
          lastError = 'Request timed out while waking the database.';
        } else if (err instanceof Error && err.message) {
          lastError = err.message;
        } else {
          lastError = 'Network error while reaching the server.';
        }
      }

      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, attempt === 0 ? 800 : 1600));
      }
    }

    console.error('Failed to load /api/public/config:', lastError);
    setConfigError(true);
    setConfigErrorDetail(lastError);
    setConfigLoading(false);
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const loadCandidate = useCallback(async (token: string, targetView?: AppView) => {
    try {
      const res = await fetch('/api/candidate/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setCandidateToken(null);
        setCandidateData(null);
        setView('resume');
        return;
      }
      const data = (await res.json()) as CandidateMeResponse;
      setCandidateData(data);
      if (targetView) {
        setView(targetView);
      } else if (data.assessment?.submittedAt) {
        setView('result');
      } else {
        setView('instructions');
      }
    } catch {
      // Stay put cleanly
    }
  }, []);

  const handleCandidateAuth = (token: string) => {
    setCandidateToken(token);
    loadCandidate(token);
  };

  const handleNavigate = (next: AppView) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAssessmentFinished = useCallback(() => {
    if (candidateToken) {
      loadCandidate(candidateToken, 'result');
    }
  }, [candidateToken, loadCandidate]);

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFBF9] text-[#0C2217]">
      <PortalHeader
        currentView={view}
        onNavigate={handleNavigate}
        hasCandidateSession={Boolean(candidateToken && candidateData)}
      />

      <main className="flex-1">
        {view === 'welcome' && (
          <WelcomePage config={config} loading={configLoading} onNavigate={handleNavigate} />
        )}

        {view === 'apply' && (
          <RegistrationWizard
            config={config}
            configLoading={configLoading}
            configError={configError}
            configErrorDetail={configErrorDetail}
            onRetryConfig={loadConfig}
            onRegistered={(token) => handleCandidateAuth(token)}
            onGoResume={() => handleNavigate('resume')}
          />
        )}

        {view === 'resume' && (
          <ResumePage
            initialVolunteerNumber={prefillVolunteerNumber}
            onSuccess={(token) => handleCandidateAuth(token)}
            onStartNew={() => handleNavigate('apply')}
          />
        )}

        {view === 'instructions' && candidateData && candidateToken && (
          <InstructionsPage
            candidate={candidateData}
            token={candidateToken}
            onStartAssessment={() => handleNavigate('assessment')}
            onViewResult={() => handleNavigate('result')}
          />
        )}

        {view === 'instructions' && (!candidateData || !candidateToken) && (
          <ResumePage
            initialVolunteerNumber={prefillVolunteerNumber}
            onSuccess={(token) => handleCandidateAuth(token)}
            onStartNew={() => handleNavigate('apply')}
          />
        )}

        {view === 'assessment' && candidateToken && candidateData && (
          <AssessmentPage
            token={candidateToken}
            volunteerNumber={candidateData.applicant.volunteerNumber}
            onFinished={handleAssessmentFinished}
          />
        )}

        {view === 'result' && candidateData && (
          <ResultThankYouPage
            candidate={candidateData}
            token={candidateToken}
            onRefresh={() => {
              if (candidateToken) loadCandidate(candidateToken, 'result');
            }}
            onGoHome={() => handleNavigate('welcome')}
          />
        )}

        {view === 'admin' && <AdminDashboard posts={config?.posts ?? []} />}
      </main>

      <footer className="border-t border-[#D7E0D9] bg-white py-6 text-center text-xs text-[#43574C]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <p>
            © {new Date().getFullYear()} Muslim Corpers&apos; Association of Nigeria (MCAN), Osun State Chapter
          </p>
          <p>Data protected under the Nigeria Data Protection Act</p>
        </div>
      </footer>
    </div>
  );
}
