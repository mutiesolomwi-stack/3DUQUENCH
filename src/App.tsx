import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from './lib/theme';
import { EduquenchProvider, useEduquench } from './store/useEduquenchStore';
import { LandingPage } from './components/LandingPage';
import { AuthPage } from './components/AuthPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import { CertificateVerifyPage } from './components/views/CertificateVerifyPage';
import {
  AuthWireframe,
  LandingWireframe,
  WorkspaceWireframe,
} from './components/WireframeSkeletons';
import { PwaPrompts } from './components/PwaPrompts';

type RouteView = 'landing' | 'auth' | 'workspace' | 'verify';

const EduquenchRouter: React.FC = () => {
  const { session } = useEduquench();
  const [view, setView] = useState<RouteView>(() => (session ? 'workspace' : 'landing'));
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [certCode, setCertCode] = useState<string>('EQ-2027-K9M2');
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), 260);
    return () => window.clearTimeout(timer);
  }, []);

  if (booting) {
    if (view === 'auth') return <AuthWireframe />;
    if (view === 'workspace') return <WorkspaceWireframe />;
    return <LandingWireframe />;
  }

  return (
    <>
      {view === 'landing' && (
        <LandingPage
          onGoToAuth={(mode = 'signin') => {
            setAuthMode(mode);
            setView('auth');
            window.scrollTo({ top: 0 });
          }}
          onOpenCertVerify={() => {
            setCertCode('EQ-2027-K9M2');
            setView('verify');
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {view === 'auth' && (
        <AuthPage
          initialMode={authMode}
          onBack={() => setView('landing')}
          onSuccess={() => {
            setView('workspace');
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {view === 'workspace' && (
        <WorkspaceShell
          onGoLanding={() => {
            setView('landing');
            window.scrollTo({ top: 0 });
          }}
          onOpenCertVerify={(code) => {
            if (code) setCertCode(code);
            setView('verify');
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      {view === 'verify' && (
        <CertificateVerifyPage
          initialCode={certCode}
          onBack={() => setView(session ? 'workspace' : 'landing')}
        />
      )}

      <PwaPrompts />
    </>
  );
};

export default function App() {
  return (
    <ThemeProvider>
      <EduquenchProvider>
        <MotionConfig reducedMotion="user">
          <EduquenchRouter />
        </MotionConfig>
      </EduquenchProvider>
    </ThemeProvider>
  );
}
