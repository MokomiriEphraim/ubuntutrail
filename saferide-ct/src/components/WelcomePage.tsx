import React from 'react';
import { ArrowRight, Sun, Moon } from 'lucide-react';
import { UbuntuTrailLogo } from './UbuntuTrailLogo';

interface WelcomePageProps {
  onOpenAuth: (initialTab: 'signin' | 'signup') => void;
  isSignedIn?: boolean;
  onReturnToChat?: () => void;
  onSignOut?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  onOpenAuth,
  isSignedIn = false,
  onReturnToChat,
  onSignOut,
  isDark,
  onToggleTheme,
}) => {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-3 sm:p-6 lg:p-8 bg-[#ede8dc] text-[#0b1f3a] dark:bg-[#050e1c] dark:text-[#f5f1e8]">
      <div className="w-full max-w-6xl rounded-3xl overflow-hidden bg-[#fdfbf7] dark:bg-[#0d2039] border border-[#0b1f3a]/10 dark:border-white/10 shadow-xl">
        {/* Top Scenic Cape Town Banner matching screenshot composition */}
        <div className="relative h-[300px] sm:h-[360px] lg:h-[420px] w-full overflow-hidden">
          <img
            src="/assets/aistudio/image_e17c819b.png"
            alt="Aerial view of Cape Town showing Table Mountain, Lion's Head, Green Point, and the Atlantic coastline"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center"
          />

          {/* Soft fade only at the bottom edge into the card surface so the photo stays bright and vivid */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#fdfbf7] via-[#fdfbf7]/65 to-transparent dark:from-[#0d2039] dark:via-[#0d2039]/65"
          />

          {/* Theme toggle in top-right corner */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="absolute top-4 right-4 z-20 min-h-[40px] px-3.5 rounded-xl bg-[#0b1f3a]/80 backdrop-blur-sm border border-white/25 text-xs font-medium text-white inline-flex items-center gap-1.5 hover:bg-[#0b1f3a] transition-colors cursor-pointer"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-[#f2b632]" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>

          {/* Centered Brand Logo & Highly Visible Chatbot Name */}
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center px-4 text-center pb-6">
            <UbuntuTrailLogo size="xl" className="shadow-lg" />
            <h1 className="mt-3 font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white drop-shadow-[0_3px_14px_rgba(7,19,36,0.92)]">
              UbuntuTrail
            </h1>
          </div>
        </div>

        {/* Lower Warm-Sand Card Body */}
        <main className="px-6 sm:px-12 pt-1 pb-10 sm:pb-12 text-center">
          {/* Required black text line */}
          <p className="text-sm sm:text-base font-semibold text-black dark:text-[#f5f1e8]">
            UbuntuTrail · Visitor Protection &amp; Accountability
          </p>

          {/* Cute font platform title */}
          <h2 className="font-cute mt-4 text-2xl sm:text-3xl lg:text-[2.1rem] font-bold leading-snug tracking-tight text-[#0b1f3a] dark:text-white max-w-3xl mx-auto text-balance">
            Cape Town Tourist Safety, Awareness &amp; Closed-Loop Incident Response Platform
          </h2>

          <p className="mt-3 text-sm sm:text-base text-[#0b1f3a]/75 dark:text-[#f5f1e8]/75 max-w-xl mx-auto leading-relaxed">
            Stay aware of local risks, report robbery or theft in your own language, upload incident photos, and follow transparent case updates to resolution.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3.5">
            {isSignedIn && onReturnToChat ? (
              <>
                <button
                  type="button"
                  onClick={onReturnToChat}
                  className="min-h-[48px] px-7 py-3 rounded-full bg-[#f2b632] text-[#0b1f3a] font-semibold text-base inline-flex items-center gap-2 hover:bg-[#f5c451] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Return to UbuntuTrail Chat</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                {onSignOut && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="min-h-[48px] px-7 py-3 rounded-full border border-[#0b1f3a]/30 dark:border-white/30 text-[#0b1f3a] dark:text-white font-semibold text-base hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Sign out
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signin')}
                  className="min-h-[48px] px-7 py-3 rounded-full bg-[#f2b632] text-[#0b1f3a] font-semibold text-base inline-flex items-center gap-2 hover:bg-[#f5c451] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenAuth('signin')}
                  className="min-h-[48px] px-7 py-3 rounded-full border border-[#0b1f3a]/35 dark:border-white/35 text-[#0b1f3a] dark:text-white font-semibold text-base hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
