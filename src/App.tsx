import { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { GlobalMigration } from './components/auth/GlobalMigration';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import AuthPage from './pages/AuthPage';
import { ensureStorageHeadroom } from './lib/storage';

// Run proactive localStorage cleanup before AuthProvider initializes so Supabase Auth never fails to save tokens
ensureStorageHeadroom();

const loadLibrary = () => import('./pages/Library');
const loadChatSofia = () => import('./pages/ChatSofia');
const loadPlanningCenter = () => import('./pages/PlanningCenter');
const loadDashboard = () => import('./pages/Dashboard');
const loadSubjectDetail = () => import('./pages/SubjectDetail');
const loadAnnaleDetail = () => import('./pages/AnnaleDetail');
const loadStatistics = () => import('./pages/StatsPage');
const loadFlashcardsExplorer = () => import('./pages/FlashcardsExplorer');
const loadErrorBookPage = () => import('./pages/ErrorBookPage');
const loadLegalPage = () => import('./pages/LegalPage');

const Library = lazy(loadLibrary);
const ChatSofia = lazy(loadChatSofia);
const PlanningCenter = lazy(loadPlanningCenter);
const Dashboard = lazy(loadDashboard);
const SubjectDetail = lazy(loadSubjectDetail);
const AnnaleDetail = lazy(loadAnnaleDetail);
const Statistics = lazy(loadStatistics);
const FlashcardsExplorer = lazy(loadFlashcardsExplorer);
const ErrorBookPage = lazy(loadErrorBookPage);
const LegalPage = lazy(loadLegalPage);

let routesPreloaded = false;
export function preloadAllRoutes() {
  if (routesPreloaded) return;
  routesPreloaded = true;
  Promise.allSettled([
    loadLibrary(),
    loadSubjectDetail(),
    loadAnnaleDetail(),
    loadChatSofia(),
    loadFlashcardsExplorer(),
    loadStatistics(),
    loadPlanningCenter(),
    loadErrorBookPage(),
    loadDashboard(),
  ]);
}

import { DialogProvider } from './context/DialogContext';
import { useTheme } from './context/ThemeContext';
import { PomodoroProvider } from './context/PomodoroContext';
import { FileSystemProvider } from './hooks/useFileSystem';
import { SpacedRepetitionProvider } from './hooks/useSpacedRepetition';

function AppContent() {
  const { user, profile, loading, isPasswordRecovery } = useAuth();
  const { setTheme } = useTheme();

  // Sync theme from profile only when profile preference changes
  useEffect(() => {
    if (profile?.preferences?.theme) {
      setTheme(profile.preferences.theme);
    }
  }, [profile?.preferences?.theme, setTheme]);

  // Preload all route chunks in background once authenticated so tab transitions take 0ms
  useEffect(() => {
    if (!user || loading) return;
    const idleCb = (window as any).requestIdleCallback || ((cb: () => void) => setTimeout(cb, 150));
    const handle = idleCb(() => preloadAllRoutes());
    return () => {
      if ((window as any).cancelIdleCallback) (window as any).cancelIdleCallback(handle);
    };
  }, [user, loading]);

  // Special public route accessible with or without authentication
  if (window.location.pathname === '/legal') {
    return (
      <ErrorBoundary>
        <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Chargement...</div>}>
          <LegalPage />
        </Suspense>
      </ErrorBoundary>
    );
  }

  // If auth is still checking and user hasn't been established
  if (loading) {
    if (user) {
      // In-app loading once connected: sleek, welcoming dark minimalist screen
      return (
        <div style={{
          height: '100vh',
          width: '100vw',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#0a0a0c',
          position: 'relative',
          overflow: 'hidden',
          fontFamily: 'inherit'
        }}>
          {/* Subtle soft ambient glow centered */}
          <div style={{
            position: 'absolute',
            width: '420px',
            height: '420px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(225, 29, 72, 0.08) 0%, rgba(225, 29, 72, 0.02) 45%, transparent 70%)',
            pointerEvents: 'none',
            filter: 'blur(40px)',
          }} />

          <div style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            padding: '2rem',
            maxWidth: '360px'
          }}>
            {/* Logo container with delicate breathing glow */}
            <div style={{
              position: 'relative',
              width: '64px',
              height: '64px',
              marginBottom: '1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <div style={{
                position: 'absolute',
                inset: '-4px',
                borderRadius: '18px',
                background: 'linear-gradient(135deg, rgba(225, 29, 72, 0.25), rgba(255, 255, 255, 0.05))',
                filter: 'blur(8px)',
                opacity: 0.7,
                animation: 'pulse 2.4s ease-in-out infinite'
              }} />
              <img
                src="/sofia-logo.png"
                alt="Sof.IA"
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '14px',
                  objectFit: 'contain',
                  position: 'relative',
                  zIndex: 2,
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.08)'
                }}
              />
            </div>

            {/* Brand title */}
            <h1 style={{
              fontSize: '1.25rem',
              fontWeight: 600,
              letterSpacing: '-0.02em',
              color: '#f4f4f6',
              margin: '0 0 0.5rem 0'
            }}>
              Sof.IA
            </h1>

            {/* Discreet welcoming message */}
            <p style={{
              fontSize: '0.875rem',
              color: '#8e8e99',
              margin: '0 0 1.75rem 0',
              fontWeight: 400,
              letterSpacing: '-0.01em'
            }}>
              Préparation de votre espace de travail…
            </p>

            {/* Minimalist sleek indeterminate progress bar */}
            <div style={{
              width: '140px',
              height: '3px',
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              borderRadius: '9999px',
              overflow: 'hidden',
              position: 'relative'
            }}>
              <div style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: '45%',
                borderRadius: '9999px',
                background: 'linear-gradient(90deg, transparent, #e11d48, transparent)',
                animation: 'sofiaLoadingBar 1.6s cubic-bezier(0.4, 0, 0.2, 1) infinite'
              }} />
            </div>
          </div>
        </div>
      );
    }

    // Unauthenticated initial load / refresh: show the Landing Page immediately
    // so visitors never see the white/pink loading screen
    return <AuthPage />;
  }

  if (!user || isPasswordRecovery) {
    return <AuthPage />;
  }

  return (
    <Layout>
      <GlobalMigration />
      <ErrorBoundary>
        <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Chargement en cours...</div>}>
          <Routes>
            <Route path="/chat" element={<ChatSofia />} />
            <Route path="/:folderId?" element={<Library />} />
            <Route path="/subject/:id" element={<SubjectDetail />} />
            <Route path="/annale/:id" element={<AnnaleDetail />} />
            <Route path="/planning" element={<PlanningCenter />} />
            <Route path="/statistics" element={<Statistics />} />
            <Route path="/flashcards" element={<FlashcardsExplorer />} />
            <Route path="/errors" element={<ErrorBookPage />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}

function App() {
  return (
    <AuthProvider>
      <FileSystemProvider>
        <SpacedRepetitionProvider>
          <DialogProvider>
            <PomodoroProvider>
              <AppContent />
            </PomodoroProvider>
          </DialogProvider>
        </SpacedRepetitionProvider>
      </FileSystemProvider>
    </AuthProvider>
  );
}

export default App;
