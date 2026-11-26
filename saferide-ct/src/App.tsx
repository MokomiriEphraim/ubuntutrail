import { useEffect, useState } from 'react';
import {
  CountryCode,
  IncidentCase,
  IncidentCategory,
  SupportedLanguage,
  UserAccount,
  UserRole,
} from './types/safety';
import { COUNTRIES, INITIAL_CASES } from './data/capeTownSafetyData';
import { WelcomePage } from './components/WelcomePage';
import { AuthModal } from './components/AuthModal';
import { SafetyChatWorkspace } from './components/SafetyChatWorkspace';

export default function App() {
  const [isDark, setIsDark] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authToken, setAuthToken] = useState<string>('');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [showWelcome, setShowWelcome] = useState(false);

  const [cases, setCases] = useState<IncidentCase[]>(INITIAL_CASES);
  const [nextCaseNum, setNextCaseNum] = useState(204);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  const handleOpenAuth = (tab: 'signin' | 'signup') => {
    setAuthTab(tab);
    setAuthModalOpen(true);
  };

  const handleSignIn = async (
    email: string,
    password: string
  ): Promise<string | null> => {
    try {
      const response = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        return data.error || 'Unable to sign in. Please check your details.';
      }
      setAuthToken(data.token);
      setCurrentUser(data.user);
      setShowWelcome(false);
      setAuthModalOpen(false);
      return null;
    } catch {
      return 'Unable to reach the authentication server. Please try again.';
    }
  };

  const handleSignUp = async (payload: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    country: CountryCode;
    language: SupportedLanguage;
  }): Promise<string | null> => {
    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        return data.error || 'Unable to create your account.';
      }
      setAuthToken(data.token);
      setCurrentUser(data.user);
      setShowWelcome(false);
      setAuthModalOpen(false);
      return null;
    } catch {
      return 'Unable to reach the authentication server. Please try again.';
    }
  };

  const handleSignOut = () => {
    setCurrentUser(null);
    setAuthToken('');
    setShowWelcome(false);
  };

  const handleUpdateLanguage = (language: SupportedLanguage) => {
    if (!currentUser) return;
    setCurrentUser({ ...currentUser, language });
    if (authToken) {
      fetch('/api/auth/language', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ language }),
      }).catch(() => {});
    }
  };

  const handleCreateCase = (payload: {
    category: IncidentCategory;
    location: string;
    summary: string;
    stolenItems: string;
    urgency: string;
  }): IncidentCase => {
    const id = `CT-${nextCaseNum}`;
    setNextCaseNum((n) => n + 1);
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    const countryLabel =
      COUNTRIES.find((c) => c.code === currentUser?.country)?.label ?? 'International';

    const newCase: IncidentCase = {
      id,
      category: payload.category,
      location: payload.location,
      summary: payload.summary,
      stolenItems: payload.stolenItems,
      urgency: payload.urgency,
      stage: 'Logged',
      createdAt: `Today, ${nowTime}`,
      updatedAt: `Today, ${nowTime}`,
      reporterName: currentUser?.firstName ?? 'Visitor',
      reporterCountry: countryLabel,
      timeline: [
        {
          id: `${id}-t1`,
          stage: 'Logged',
          note: `Incident logged in UbuntuTrail (${payload.category}).`,
          timestamp: nowTime,
          actor: currentUser?.firstName ?? 'Visitor',
        },
      ],
    };

    setCases((prev) => [newCase, ...prev]);
    return newCase;
  };

  const handleActivateCaution = (caseId: string) => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId || c.stage !== 'Logged') return c;
        return {
          ...c,
          stage: 'Caution Active',
          updatedAt: `Today, ${nowTime}`,
          timeline: [
            ...c.timeline,
            {
              id: `${c.id}-t2-${Date.now()}`,
              stage: 'Caution Active',
              note: `Corridor safety caution activated near ${c.location}.`,
              timestamp: nowTime,
              actor: 'UbuntuTrail Safety Ops',
            },
          ],
        };
      })
    );
  };

  const handleCorroborateCase = (
    caseId: string,
    badgeId: string,
    gpsSummary: string,
    note: string
  ) => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          stage: 'Officer-Corroborated',
          updatedAt: `Today, ${nowTime}`,
          docket: {
            docketRef: `DCK-${caseId.replace('CT-', '')}-CCID`,
            badgeId,
            corroboratedAt: `Today, ${nowTime}`,
            gpsSummary,
            category: c.category,
            note,
            simulationNotice:
              'Docket prepared (simulated) — no automatic police or CCID dispatch claimed.',
          },
          timeline: [
            ...c.timeline,
            {
              id: `${c.id}-t3-${Date.now()}`,
              stage: 'Officer-Corroborated',
              note: `Corroborated with badge ${badgeId}; docket prepared (simulated).`,
              timestamp: nowTime,
              actor: `CCID Officer (${badgeId})`,
            },
          ],
        };
      })
    );
  };

  const handleAttachCas = (caseId: string, casNumber: string) => {
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setCases((prev) =>
      prev.map((c) => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          sapsCasNumber: casNumber,
          updatedAt: `Today, ${nowTime}`,
          timeline: [
            ...c.timeline,
            {
              id: `${c.id}-cas-${Date.now()}`,
              stage: c.stage,
              note: `SAPS CAS reference attached: ${casNumber}`,
              timestamp: nowTime,
              actor: currentUser?.firstName ?? 'Visitor',
            },
          ],
        };
      })
    );
  };

  if (!currentUser || !authToken || showWelcome) {
    return (
      <>
        <WelcomePage
          onOpenAuth={handleOpenAuth}
          isSignedIn={Boolean(currentUser && authToken)}
          onReturnToChat={() => setShowWelcome(false)}
          onSignOut={handleSignOut}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
        />
        <AuthModal
          isOpen={authModalOpen}
          initialTab={authTab}
          onClose={() => setAuthModalOpen(false)}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
        />
      </>
    );
  }

  const userCountryInfo =
    COUNTRIES.find((c) => c.code === currentUser.country) ?? COUNTRIES[0];

  return (
    <SafetyChatWorkspace
      user={currentUser}
      authToken={authToken}
      countryInfo={userCountryInfo}
      cases={cases}
      onCreateCase={handleCreateCase}
      onActivateCaution={handleActivateCaution}
      onCorroborateCase={handleCorroborateCase}
      onAttachCas={handleAttachCas}
      onUpdateLanguage={handleUpdateLanguage}
      onBackToWelcome={() => setShowWelcome(true)}
      onSignOut={handleSignOut}
      isDark={isDark}
      onToggleTheme={() => setIsDark((d) => !d)}
    />
  );
}
