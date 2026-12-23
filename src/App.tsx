import React, { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from './lib/theme';
import { EduquenchProvider, useEduquench } from './store/useEduquenchStore';
import { LandingPage } from './components/LandingPage';
import { AuthPage } from './components/AuthPage';
import { WorkspaceShell } from './components/WorkspaceShell';
import { CertificateVerifyPage } from './components/views/CertificateVerifyPage';
import { InviteLandingPage } from './components/InviteLandingPage';
import {
  AuthWireframe,
  LandingWireframe,
  WorkspaceWireframe,
} from './components/WireframeSkeletons';
import { PwaPrompts } from './components/PwaPrompts';

type RouteView = 'landing' | 'auth' | 'workspace' | 'verify' | 'invite';

function extractInviteToken(pathname: string): string | null {
  const match = pathname.match(/^\/invite\/([^/?#]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

const EduquenchRouter: React.FC = () => {
  const { session } = useEduquench();
  const initialInvite =
    typeof window !== 'undefined' ? extractInviteToken(window.location.pathname) : null;
  const [view, setView] = useState<RouteView>(() =>
    initialInvite ? 'invite' : session ? 'workspace' : 'landing'
  );
  const [inviteToken, setInviteToken] = useState<string>(initialInvite || '');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [certCode, setCertCode] = useState<string>('EQ-2027-K9M2');
  const [booting, setBooting] = useState(!initialInvite);

  useEffect(() => {
    if (!booting) return;
    const timer = window.setTimeout(() => setBooting(false), 260);
    return () => window.clearTimeout(timer);
  }, [booting]);

  useEffect(() => {
    const onPopState = () => {
      const token = extractInviteToken(window.location.pathname);
      if (token) {
        setInviteToken(token);
        setView('invite');
      } else {
        setView(session ? 'workspace' : 'landing');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [session]);

  const openInvite = (token: string) => {
    setInviteToken(token);
    setView('invite');
    try {
      window.history.pushState({}, '', `/invite/${encodeURIComponent(token)}`);
    } catch {
      // Ignore history API restrictions in sandboxed previews
    }
    window.scrollTo({ top: 0 });
  };

  const leaveInvite = () => {
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // Ignore
    }
    setView(session ? 'workspace' : 'landing');
    window.scrollTo({ top: 0 });
  };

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
          onOpenInvitePreview={openInvite}
        />
      )}

      {view === 'verify' && (
        <CertificateVerifyPage
          initialCode={certCode}
          onBack={() => setView(session ? 'workspace' : 'landing')}
        />
      )}

      {view === 'invite' && (
        <InviteLandingPage token={inviteToken} onBack={leaveInvite} />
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
