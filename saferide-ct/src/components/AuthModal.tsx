import React, { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { CountryCode, SupportedLanguage, UserRole } from '../types/safety';
import { COUNTRIES } from '../data/capeTownSafetyData';
import { LANGUAGE_OPTIONS } from '../data/i18n';
import { UbuntuTrailLogo } from './UbuntuTrailLogo';

interface AuthModalProps {
  isOpen: boolean;
  initialTab: 'signin' | 'signup';
  onClose: () => void;
  onSignIn: (email: string, password: string) => Promise<string | null>;
  onSignUp: (payload: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    country: CountryCode;
    language: SupportedLanguage;
  }) => Promise<string | null>;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialTab,
  onClose,
  onSignIn,
  onSignUp,
}) => {
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>(initialTab);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sign in state
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  // Sign up state
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Visitor');
  const [country, setCountry] = useState<CountryCode | ''>('');
  const [language, setLanguage] = useState<SupportedLanguage>('en');

  React.useEffect(() => {
    setActiveTab(initialTab);
    setError(null);
    setIsSubmitting(false);
    if (!isOpen) {
      setSignInPassword('');
      setSignUpPassword('');
    }
  }, [initialTab, isOpen]);

  if (!isOpen) return null;

  const handleCountryChange = (value: string) => {
    const code = value as CountryCode | '';
    setCountry(code);
    if (code) {
      const matched = COUNTRIES.find((c) => c.code === code);
      if (matched) {
        setLanguage(matched.defaultLanguage);
      }
    }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!signInEmail.trim() || !signInPassword) {
      setError('Please enter both your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const err = await onSignIn(signInEmail.trim(), signInPassword);
      if (err) {
        setError(err);
      } else {
        setSignInPassword('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!fullName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!signUpEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signUpEmail.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (signUpPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (!country) {
      setError('Please select where you are from so we can tailor language and consulate support.');
      return;
    }

    setIsSubmitting(true);
    try {
      const err = await onSignUp({
        fullName: fullName.trim(),
        email: signUpEmail.trim(),
        password: signUpPassword,
        role,
        country,
        language,
      });
      if (err) {
        setError(err);
      } else {
        setSignUpPassword('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#071324]/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#fdfbf7] dark:bg-[#0d2039] text-[#0b1f3a] dark:text-[#f5f1e8] border border-[#0b1f3a]/15 dark:border-white/15 shadow-2xl my-auto">
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div className="flex items-start gap-3">
              <UbuntuTrailLogo size="md" className="mt-0.5" />
              <div>
                <p className="text-xs font-medium text-[#8a610a] dark:text-[#f2b632] mb-0.5">
                  UbuntuTrail Access
                </p>
                <h2 id="auth-modal-title" className="font-display text-2xl sm:text-3xl font-semibold">
                  {activeTab === 'signin' ? 'Sign in to continue' : 'Create your account'}
                </h2>
                <p className="text-xs sm:text-sm text-[#0b1f3a]/70 dark:text-[#f5f1e8]/70 mt-1">
                  Sign in or create an account to open UbuntuTrail&apos;s multilingual safety chatbot.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-[#0b1f3a]/20 dark:border-white/20 text-sm font-medium inline-flex items-center justify-center hover:bg-[#0b1f3a]/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close authentication window"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0b1f3a]/8 dark:bg-white/10 mb-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signin'}
              onClick={() => {
                setActiveTab('signin');
                setError(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'signin'
                  ? 'bg-[#fdfbf7] dark:bg-[#071324] text-[#0b1f3a] dark:text-[#f5f1e8] shadow-sm'
                  : 'text-[#0b1f3a]/70 dark:text-[#f5f1e8]/70 hover:text-[#0b1f3a] dark:hover:text-white'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signup'}
              onClick={() => {
                setActiveTab('signup');
                setError(null);
              }}
              className={`min-h-[42px] rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'signup'
                  ? 'bg-[#fdfbf7] dark:bg-[#071324] text-[#0b1f3a] dark:text-[#f5f1e8] shadow-sm'
                  : 'text-[#0b1f3a]/70 dark:text-[#f5f1e8]/70 hover:text-[#0b1f3a] dark:hover:text-white'
              }`}
            >
              Sign up
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-xl bg-[#b91c1c]/10 dark:bg-[#b91c1c]/25 border border-[#b91c1c]/30 text-[#991b1b] dark:text-[#fecaca] text-sm flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {activeTab === 'signin' ? (
            <form onSubmit={handleSignInSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="signin-email" className="block text-sm font-medium mb-1.5">
                  Email
                </label>
                <input
                  id="signin-email"
                  type="email"
                  autoComplete="email"
                  value={signInEmail}
                  onChange={(e) => setSignInEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                />
              </div>

              <div>
                <label htmlFor="signin-password" className="block text-sm font-medium mb-1.5">
                  Password
                </label>
                <input
                  id="signin-password"
                  type="password"
                  autoComplete="current-password"
                  value={signInPassword}
                  onChange={(e) => setSignInPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] mt-2 rounded-xl bg-[#f2b632] text-[#0b1f3a] font-semibold text-base hover:bg-[#f5c451] transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'Signing in...' : 'Sign in'}
              </button>

              <p className="text-center text-xs text-[#0b1f3a]/65 dark:text-[#f5f1e8]/65 pt-1">
                New to UbuntuTrail?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('signup');
                    setError(null);
                  }}
                  className="font-semibold text-[#0b1f3a] dark:text-[#f2b632] underline underline-offset-2 cursor-pointer"
                >
                  Create an account
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleSignUpSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="signup-name" className="block text-sm font-medium mb-1.5">
                  Full name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Alex Morgan"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                />
              </div>

              <div>
                <label htmlFor="signup-email" className="block text-sm font-medium mb-1.5">
                  Email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  value={signUpEmail}
                  onChange={(e) => setSignUpEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                />
              </div>

              <div>
                <label htmlFor="signup-password" className="block text-sm font-medium mb-1.5">
                  Password (6 characters or more)
                </label>
                <input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  value={signUpPassword}
                  onChange={(e) => setSignUpPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="signup-role" className="block text-sm font-medium mb-1.5">
                    Role
                  </label>
                  <select
                    id="signup-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                  >
                    <option value="Visitor">Visitor</option>
                    <option value="Hotel partner">Hotel partner</option>
                    <option value="CCID officer">CCID officer</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="signup-country" className="block text-sm font-medium mb-1.5">
                    Where are you from?
                  </label>
                  <select
                    id="signup-country"
                    value={country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                  >
                    <option value="">Select your country</option>
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="signup-language" className="block text-sm font-medium mb-1.5">
                  Preferred chatbot language
                </label>
                <select
                  id="signup-language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#f3eee4] dark:bg-[#071324] border border-[#0b1f3a]/15 dark:border-white/15 text-sm focus:outline-2 focus:outline-[#f2b632]"
                >
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.nativeLabel} ({lang.label})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] mt-2 rounded-xl bg-[#f2b632] text-[#0b1f3a] font-semibold text-base hover:bg-[#f5c451] transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'Creating account...' : 'Create account'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
