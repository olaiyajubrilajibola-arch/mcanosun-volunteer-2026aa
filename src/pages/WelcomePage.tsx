import { ArrowRight, CheckCircle2, Clock, FileText, ShieldCheck } from 'lucide-react';
import type { PublicConfigResponse } from '../types/api.ts';
import { DEPARTMENT_NAMES, ZONES } from '../shared/constants.ts';
import type { AppView } from '../components/PortalHeader.tsx';

interface WelcomePageProps {
  config: PublicConfigResponse | null;
  loading: boolean;
  onNavigate: (view: AppView) => void;
}

const HERO_CONFERENCE_SRC = '/src/assets/images/hero_mcan_conference_nysc_1797930804844.jpg';

export function WelcomePage({ config, loading, onNavigate }: WelcomePageProps) {
  const settings = config?.settings;
  const closingFormatted = settings?.closingDate
    ? new Date(settings.closingDate).toLocaleDateString('en-NG', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : 'To be announced';

  const isOpen = settings ? settings.isRegistrationOpen : true;
  const durationMin = settings?.assessmentDurationMinutes ?? 20;

  return (
    <div className="bg-[#FAFBF9]">
      {/* Hero Split */}
      <section className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 lg:pb-16 lg:pt-12">
        <div className="grid items-stretch gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-sm font-medium text-[#0D6E3F]">
              Muslim Corpers&apos; Association of Nigeria · Osun State Chapter
            </p>
            <h1 className="font-display mt-3 text-[clamp(2.1rem,4.5vw,3.4rem)] font-semibold leading-[1.12] tracking-tight text-[#0C2217]">
              Serve with purpose during your service year
            </h1>
            <p className="mt-4 max-w-[54ch] text-base leading-relaxed text-[#43574C] sm:text-lg">
              {settings?.welcomeNote ||
                'Apply to serve across ICT, Da’wah, Camp Coordination, and Welfare across all 30 LGAs and 5 Zones of Osun State.'}
            </p>

            {/* Primary CTAs — Large touch-friendly targets */}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                disabled={!isOpen && !loading}
                onClick={() => onNavigate('apply')}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[#0D6E3F] px-7 text-base font-semibold text-white transition-colors hover:bg-[#09522E] disabled:cursor-not-allowed disabled:bg-[#8A9A91]"
              >
                <span>{isOpen ? 'Start Volunteer Application' : 'Registration Closed'}</span>
                {isOpen && <ArrowRight className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('resume')}
                className="inline-flex min-h-[52px] items-center justify-center rounded-xl border border-[#C6D2C9] bg-white px-6 text-base font-semibold text-[#0C2217] transition-colors hover:border-[#0D6E3F] hover:bg-[#EEF5F0]"
              >
                Resume or View Result
              </button>
            </div>

            {/* Quiet unboxed metadata line */}
            <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#43574C]">
              <span>{isOpen ? 'Applications open' : 'Applications closed'}</span>
              <span aria-hidden="true">·</span>
              <span>Closes {closingFormatted}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{durationMin}-minute assessment</span>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-[#D7E0D9] bg-[#EEF5F0] lg:col-span-6">
            <img
              src={HERO_CONFERENCE_SRC}
              alt="MCAN Osun corps members in NYSC-approved khaki uniform inside a conference hall, with brothers seated on the left side and sisters in modest white hijabs seated on the right side separated by a wide center aisle"
              referrerPolicy="no-referrer"
              className="aspect-[16/10] w-full object-cover lg:aspect-auto lg:h-full"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>
        </div>

        {/* Full-width 4-Column Key Info Strip below hero split */}
        <div className="mt-10 grid grid-cols-2 divide-y divide-[#D7E0D9] overflow-hidden rounded-2xl border border-[#D7E0D9] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="p-5">
            <p className="text-xs font-medium text-[#43574C]">Closing Date</p>
            <p className="mt-1.5 text-sm font-semibold text-[#0C2217] tabular-nums sm:text-base">
              {settings?.closingDate
                ? new Date(settings.closingDate).toLocaleDateString('en-NG', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : '—'}
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-[#43574C]">Assessment Length</p>
            <p className="mt-1.5 text-sm font-semibold text-[#0C2217] tabular-nums sm:text-base">
              {durationMin} mins · 1 attempt
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-[#43574C]">Coverage</p>
            <p className="mt-1.5 text-sm font-semibold text-[#0C2217] tabular-nums sm:text-base">
              5 Zones · 30 LGAs
            </p>
          </div>
          <div className="p-5">
            <p className="text-xs font-medium text-[#43574C]">Total Score</p>
            <p className="mt-1.5 text-sm font-semibold text-[#0C2217] tabular-nums sm:text-base">
              70 obj. + 30 written
            </p>
          </div>
        </div>
      </section>

      {/* Process & Requirements */}
      <section className="border-t border-[#D7E0D9] bg-white py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl font-semibold text-[#0C2217] sm:text-3xl">
                Built for corps members on any network
              </h2>
              <p className="mt-3 text-base leading-relaxed text-[#43574C]">
                Every step saves automatically on your device as you move forward. If your mobile data drops, reconnect and resume seamlessly with your permanent Volunteer Number and WhatsApp number.
              </p>

              <ul className="mt-6 space-y-4 text-sm text-[#0C2217]">
                <li className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0D6E3F]" />
                  <span>
                    <strong className="font-semibold">Unique Identity:</strong> Valid Nigerian WhatsApp number (+234) and NYSC state code (e.g., OS/26A/1234).
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#0D6E3F]" />
                  <span>
                    <strong className="font-semibold">Server-Controlled Timer:</strong> {durationMin} minutes once you click Start. Saved answers submit automatically when time ends.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#0D6E3F]" />
                  <span>
                    <strong className="font-semibold">Instant Slip &amp; Score:</strong> Receive your objective score out of 70 and download a PDF registration slip right away.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0D6E3F]" />
                  <span>
                    <strong className="font-semibold">Data Protection:</strong> Applicant data is kept strictly confidential under the Nigeria Data Protection Act.
                  </span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7">
              <h3 className="text-sm font-semibold text-[#43574C]">How the journey works</h3>
              <ol className="mt-4 divide-y divide-[#E3EAE4] border-y border-[#E3EAE4]">
                {[
                  {
                    step: '01',
                    title: 'Personal Details & LGA',
                    desc: 'Enter your contact info, NYSC state code, institution, skills, and availability. Your Osun Zone (A–E) fills automatically.',
                  },
                  {
                    step: '02',
                    title: 'Choose First & Optional Second Post',
                    desc: 'Select across ICT, Da’wah, Camp Coordination, or Welfare. Your first choice determines your assessment.',
                  },
                  {
                    step: '03',
                    title: 'Receive Your Volunteer Number',
                    desc: 'On submission, receive a permanent sequence number such as MCAN-OS-26-ICT-0001 to resume or check your results anytime.',
                  },
                  {
                    step: '04',
                    title: 'Complete the 20-Minute Assessment',
                    desc: '5 Deen (25 marks), 5 Work Ethics (20 marks), 5 Role Knowledge (25 marks), 1 Written Scenario (30 marks), and 3 Experience prompts.',
                  },
                  {
                    step: '05',
                    title: 'Results, Review & Registration Slip',
                    desc: 'View your score out of 70 immediately and download your official PDF slip. Reviewers score written work out of 30 using a 4-part rubric.',
                  },
                ].map((item) => (
                  <li key={item.step} className="flex gap-5 py-5">
                    <span className="font-mono text-sm font-semibold text-[#B8860B] tabular-nums">
                      {item.step}
                    </span>
                    <div>
                      <p className="text-base font-semibold text-[#0C2217]">{item.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-[#43574C]">{item.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Departments & Zones Reference */}
      <section className="border-t border-[#D7E0D9] bg-[#FAFBF9] py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl font-semibold text-[#0C2217]">
                Departments &amp; Posts
              </h2>
              <div className="mt-5 divide-y divide-[#E3EAE4] border-y border-[#E3EAE4]">
                {Object.entries(DEPARTMENT_NAMES).map(([code, name]) => {
                  const deptPosts = (config?.posts ?? []).filter((p) => p.department === code);
                  return (
                    <div key={code} className="py-4">
                      <p className="text-sm font-semibold text-[#0C2217]">
                        {name}
                        <span className="ml-2 font-mono text-xs font-normal text-[#43574C]">
                          {code}
                        </span>
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#43574C]">
                        {deptPosts.length > 0
                          ? deptPosts.map((p) => p.name).join(' · ')
                          : 'Volunteer leadership and committee roles'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7">
              <h2 className="font-display text-2xl font-semibold text-[#0C2217]">
                Osun State Zones (Districts)
              </h2>
              <p className="mt-1 text-sm text-[#43574C]">
                All 30 Local Government Areas mapped automatically when you select your PPA LGA.
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {ZONES.map((zone) => (
                  <div
                    key={zone.code}
                    className="rounded-xl border border-[#D7E0D9] bg-white p-4"
                  >
                    <p className="text-sm font-semibold text-[#0D6E3F]">
                      {zone.name}
                      <span className="ml-2 text-xs font-normal text-[#43574C] tabular-nums">
                        {zone.lgas.length} LGAs
                      </span>
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#43574C]">
                      {zone.lgas.join(', ')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
