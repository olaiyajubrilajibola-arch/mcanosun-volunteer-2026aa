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
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('/api/public/config', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as PublicConfigResponse;
          if (Array.isArray(data?.posts)) {
            setConfig(data);
            setConfigError(false);
            setConfigLoading(false);
            return;
          }
        }
      } catch {
        // Retry once on brief network blips
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
    setConfigError(true);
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
