import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AppProvider, useApp } from '@/store/AppContext';
import { AppShell } from '@/components/layout/AppShell';
import { AuthPage } from '@/pages/AuthPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { HomePage } from '@/pages/HomePage';
import { MotivateMeModal } from '@/components/modals/MotivateMeModal';
import { ProcrastinationRescueModal } from '@/components/modals/ProcrastinationRescueModal';
import { EveningReflectionModal, MorningRoutineModal } from '@/components/modals/MorningEveningModal';
import { initNativeAndroidShell } from '@/lib/nativeAndroid';
import { getPublicLegalRoute, PublicLegalPage, type LegalRouteKind } from '@/pages/LegalPages';

const MissionsPage = lazy(() => import('@/pages/MissionsPage').then((m) => ({ default: m.MissionsPage })));
const AiInsightsPage = lazy(() => import('@/pages/AiInsightsPage').then((m) => ({ default: m.AiInsightsPage })));
const ProgressPage = lazy(() => import('@/pages/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const MotivationPage = lazy(() => import('@/pages/MotivationPage').then((m) => ({ default: m.MotivationPage })));
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));

function PageLoader() {
  return (
    <div className="py-16 text-center text-xs text-zinc-400">
      Loading your sanctuary...
    </div>
  );
}

function AppContent() {
  const { isLoading, userId, workspace, activeTab, setActiveTab, passwordRecoveryMode } = useApp();
  const [motivateOpen, setMotivateOpen] = useState(false);
  const [rescueOpen, setRescueOpen] = useState(false);
  const [morningOpen, setMorningOpen] = useState(false);
  const [eveningOpen, setEveningOpen] = useState(false);
  const [legalRoute, setLegalRoute] = useState<LegalRouteKind | null>(() =>
    typeof window !== 'undefined' ? getPublicLegalRoute(window.location.pathname) : null
  );

  useEffect(() => {
    const onPop = () => setLegalRoute(getPublicLegalRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Native Android back button, StatusBar, SplashScreen & deep links
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void initNativeAndroidShell(
      () => {
        if (motivateOpen) { setMotivateOpen(false); return true; }
        if (rescueOpen) { setRescueOpen(false); return true; }
        if (morningOpen) { setMorningOpen(false); return true; }
        if (eveningOpen) { setEveningOpen(false); return true; }
        if (activeTab !== 'home') { setActiveTab('home'); return true; }
        return false;
      },
      (url) => {
        if (url.includes('/privacy')) { window.history.pushState({}, '', '/privacy'); setLegalRoute('privacy'); }
        else if (url.includes('/terms')) { window.history.pushState({}, '', '/terms'); setLegalRoute('terms'); }
        else if (url.includes('/delete-account')) { window.history.pushState({}, '', '/delete-account'); setLegalRoute('delete-account'); }
        else if (url.includes('/ai')) setActiveTab('ai');
        else if (url.includes('/missions')) setActiveTab('missions');
        else if (url.includes('/motivation')) setActiveTab('motivation');
        else if (url.includes('/progress')) setActiveTab('progress');
        else if (url.includes('/profile')) setActiveTab('profile');
      }
    ).then((fn) => {
      cleanup = fn;
    });
    return () => { cleanup?.(); };
  }, [activeTab, setActiveTab, motivateOpen, rescueOpen, morningOpen, eveningOpen]);

  if (legalRoute) {
    return <PublicLegalPage kind={legalRoute} />;
  }

  if (isLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[#09090b] text-zinc-300">
        <div className="text-center space-y-2">
          <div className="h-10 w-10 mx-auto rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
          <div className="text-xs tracking-wider uppercase text-zinc-400">Loading DUO — Rise Together</div>
        </div>
      </div>
    );
  }

  if (passwordRecoveryMode || !userId || !workspace) {
    return <AuthPage />;
  }

  if (!workspace.profile.onboardingCompleted) {
    return <OnboardingPage />;
  }

  return (
    <>
      <AppShell
        onOpenMotivateMe={() => setMotivateOpen(true)}
        onOpenRescue={() => setRescueOpen(true)}
      >
        <Suspense fallback={<PageLoader />}>
          {activeTab === 'home' && (
            <HomePage
              onOpenMotivateMe={() => setMotivateOpen(true)}
              onOpenRescue={() => setRescueOpen(true)}
              onOpenMorning={() => setMorningOpen(true)}
              onOpenEvening={() => setEveningOpen(true)}
            />
          )}
          {activeTab === 'missions' && <MissionsPage />}
          {activeTab === 'ai' && <AiInsightsPage />}
          {activeTab === 'progress' && <ProgressPage />}
          {activeTab === 'motivation' && (
            <MotivationPage
              onOpenMotivateMe={() => setMotivateOpen(true)}
              onOpenRescue={() => setRescueOpen(true)}
            />
          )}
          {activeTab === 'profile' && <ProfilePage />}
        </Suspense>
      </AppShell>

      <MotivateMeModal open={motivateOpen} onClose={() => setMotivateOpen(false)} />
      <ProcrastinationRescueModal open={rescueOpen} onClose={() => setRescueOpen(false)} />
      <MorningRoutineModal open={morningOpen} onClose={() => setMorningOpen(false)} />
      <EveningReflectionModal open={eveningOpen} onClose={() => setEveningOpen(false)} />
    </>
  );
}

export function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

export default App;
