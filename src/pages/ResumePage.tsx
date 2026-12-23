import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';

interface ResumePageProps {
  initialVolunteerNumber?: string;
  onSuccess: (token: string, volunteerNumber: string) => void;
  onStartNew: () => void;
}

export function ResumePage({ initialVolunteerNumber = '', onSuccess, onStartNew }: ResumePageProps) {
  const [volunteerNumber, setVolunteerNumber] = useState(initialVolunteerNumber);
  const [whatsapp, setWhatsapp] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialVolunteerNumber) {
      setVolunteerNumber(initialVolunteerNumber);
    }
  }, [initialVolunteerNumber]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/public/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volunteerNumber: volunteerNumber.trim().toUpperCase(),
          whatsapp: whatsapp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not locate your application.');
        return;
      }
      onSuccess(data.token, data.volunteerNumber);
    } catch {
      setError('Network connection lost. Please check your data and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="font-display text-3xl font-semibold text-[#0C2217]">
        Resume or view result
      </h1>
      <p className="mt-2 text-base text-[#43574C]">
        Enter your permanent Volunteer Number and registered Nigerian WhatsApp number to continue an assessment, view your score, or download your PDF slip.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-sm text-[#991B1B]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-5 rounded-2xl border border-[#D7E0D9] bg-white p-6"
      >
        <div>
          <label htmlFor="resumeVnum" className="block text-sm font-semibold text-[#0C2217]">
            Volunteer Number
          </label>
          <input
            id="resumeVnum"
            type="text"
            required
            autoCapitalize="characters"
            value={volunteerNumber}
            onChange={(e) => setVolunteerNumber(e.target.value.toUpperCase())}
            placeholder="MCAN-OS-26-ICT-0001"
            className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 font-mono text-base uppercase text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="resumePhone" className="block text-sm font-semibold text-[#0C2217]">
            WhatsApp Number
          </label>
          <input
            id="resumePhone"
            type="tel"
            required
            inputMode="tel"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="0803 123 4567"
            className="mt-1.5 h-12 w-full rounded-xl border border-[#C6D2C9] bg-[#FAFBF9] px-4 font-mono text-base text-[#0C2217] focus:border-[#0D6E3F] focus:bg-white focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-6 text-base font-semibold text-white transition-colors hover:bg-[#09522E] disabled:opacity-60"
        >
          <span>{loading ? 'Checking Record...' : 'Continue to My Portal'}</span>
          {!loading && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-[#43574C]">
        Haven&apos;t registered yet?{' '}
        <button
          type="button"
          onClick={onStartNew}
          className="font-semibold text-[#0D6E3F] underline"
        >
          Start a new application
        </button>
      </p>
    </div>
  );
}
