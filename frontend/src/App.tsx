import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DemoProvider } from './context/DemoContext';
import { LanguageProvider } from './context/LanguageContext';
import { Layout } from './components/Layout';
import { OutboxSyncManager } from './components/OutboxSyncManager';
import { HomePage } from './pages/HomePage';
import { LiveTrackingPage } from './pages/LiveTrackingPage';
import { FishingZonesPage } from './pages/FishingZonesPage';
import { WeatherAlertsPage } from './pages/WeatherAlertsPage';
import { SafeRoutePage } from './pages/SafeRoutePage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import { EmergencySosPage } from './pages/EmergencySosPage';
import { ShoreDashboardPage } from './pages/ShoreDashboardPage';
import { TripTimerPage } from './pages/TripTimerPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { WhatsAppBotPWA } from './pages/WhatsAppBotPWA';

const RequireSetup: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { loading, isAuthenticated, setupCompleted } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white font-bold">
        Loading Matsya Coastal Safety...
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (!setupCompleted) {
    return <Navigate to="/setup" replace />;
  }
  return <Layout>{children}</Layout>;
};

const RequireCoastGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user?.role !== 'coast_guard') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const RequireFisherman: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user?.role === 'coast_guard') {
    return <Navigate to="/shore-monitor" replace />;
  }
  return <>{children}</>;
};

const RequireAuthForSetup: React.FC = () => {
  const { user, loading, isAuthenticated, setupCompleted } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (setupCompleted) {
    return <Navigate to={user?.role === 'coast_guard' ? '/shore-monitor' : '/'} replace />;
  }
  return <OnboardingPage />;
};

const RedirectIfReady: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated, setupCompleted } = useAuth();
  if (isAuthenticated && setupCompleted) {
    return <Navigate to={user?.role === 'coast_guard' ? '/shore-monitor' : '/'} replace />;
  }
  if (isAuthenticated && !setupCompleted) {
    return <Navigate to="/setup" replace />;
  }
  return <>{children}</>;
};

const RoleDefaultHome: React.FC = () => {
  const { user } = useAuth();
  if (user?.role === 'coast_guard') {
    return <Navigate to="/shore-monitor" replace />;
  }
  return <HomePage />;
};

export const App: React.FC = () => {
  return (
    <LanguageProvider>
      <AuthProvider>
        <OutboxSyncManager />
        <DemoProvider>
          <BrowserRouter>
            <Routes>
              <Route
                path="/login"
                element={
                  <RedirectIfReady>
                    <LoginPage />
                  </RedirectIfReady>
                }
              />
              <Route
                path="/signup"
                element={
                  <RedirectIfReady>
                    <SignupPage />
                  </RedirectIfReady>
                }
              />
              <Route path="/setup" element={<RequireAuthForSetup />} />
              {/* Public: the in-app bot works for guests and installs as its own app. */}
              <Route path="/whatsapp" element={<WhatsAppBotPWA />} />

              <Route
                path="/"
                element={
                  <RequireSetup>
                    <RoleDefaultHome />
                  </RequireSetup>
                }
              />
              <Route
                path="/live-tracking"
                element={
                  <RequireSetup>
                    <LiveTrackingPage />
                  </RequireSetup>
                }
              />
              <Route
                path="/fishing-zones"
                element={
                  <RequireSetup>
                    <RequireFisherman>
                      <FishingZonesPage />
                    </RequireFisherman>
                  </RequireSetup>
                }
              />
              <Route
                path="/sea-weather"
                element={
                  <RequireSetup>
                    <WeatherAlertsPage />
                  </RequireSetup>
                }
              />
              <Route
                path="/safe-route"
                element={
                  <RequireSetup>
                    <SafeRoutePage />
                  </RequireSetup>
                }
              />
              <Route
                path="/voice-guide"
                element={
                  <RequireSetup>
                    <VoiceAssistantPage />
                  </RequireSetup>
                }
              />
              <Route
                path="/emergency-sos"
                element={
                  <RequireSetup>
                    <EmergencySosPage />
                  </RequireSetup>
                }
              />
              <Route
                path="/trip-timer"
                element={
                  <RequireSetup>
                    <TripTimerPage />
                  </RequireSetup>
                }
              />
              <Route
                path="/shore-monitor"
                element={
                  <RequireSetup>
                    <RequireCoastGuard>
                      <ShoreDashboardPage />
                    </RequireCoastGuard>
                  </RequireSetup>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </DemoProvider>
      </AuthProvider>
    </LanguageProvider>
  );
};

export default App;
