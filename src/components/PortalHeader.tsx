import { useState } from 'react';
import { Menu, X } from 'lucide-react';

export type AppView =
  | 'welcome'
  | 'apply'
  | 'resume'
  | 'instructions'
  | 'assessment'
  | 'result'
  | 'admin';

interface PortalHeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  hasCandidateSession: boolean;
}

const EMBLEM_SRC = '/src/assets/images/mcan_emblem_mark_1797853915771.jpg';

export function PortalHeader({ currentView, onNavigate, hasCandidateSession }: PortalHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const navItems: Array<{ label: string; view: AppView }> = [
    { label: 'Home', view: 'welcome' },
    { label: 'Apply', view: 'apply' },
    { label: hasCandidateSession ? 'My Portal' : 'Resume', view: hasCandidateSession ? 'instructions' : 'resume' },
    { label: 'Admin', view: 'admin' },
  ];

  const handleNav = (view: AppView) => {
    setMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-[#D7E0D9] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Brand Title + Emblem */}
        <button
          type="button"
          onClick={() => handleNav('welcome')}
          className="flex shrink-0 items-center gap-2.5 text-left whitespace-nowrap focus-visible:rounded-md"
        >
          <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[#D7E0D9] bg-white">
            <img
              src={EMBLEM_SRC}
              alt="MCAN Osun emblem"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight text-[#0C2217] whitespace-nowrap">
            MCAN Osun
          </span>
        </button>

        {/* Zone 2: Clean single-line text links */}
        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
          {navItems.map((item) => {
            const active =
              currentView === item.view ||
              (item.view === 'instructions' && (currentView === 'assessment' || currentView === 'result'));
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNav(item.view)}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 text-sm font-medium transition-colors ${
                  active
                    ? 'border-[#0D6E3F] text-[#0C2217]'
                    : 'border-transparent text-[#43574C] hover:text-[#0C2217]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => handleNav('apply')}
            className="hidden h-9 items-center justify-center rounded-lg bg-[#0D6E3F] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#09522E] whitespace-nowrap shrink-0 sm:inline-flex"
          >
            Start Application
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#0C2217] hover:bg-[#EEF5F0] md:hidden"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {menuOpen && (
        <div className="border-b border-[#D7E0D9] bg-white px-4 pb-4 pt-2 shadow-sm md:hidden">
          <nav className="flex flex-col divide-y divide-[#EEF2EE]">
            {navItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNav(item.view)}
                className="flex min-h-[48px] items-center justify-between text-left text-base font-medium text-[#0C2217]"
              >
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
          <button
            type="button"
            onClick={() => handleNav('apply')}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center rounded-lg bg-[#0D6E3F] px-4 text-base font-semibold text-white"
          >
            Start Application
          </button>
        </div>
      )}
    </header>
  );
}
