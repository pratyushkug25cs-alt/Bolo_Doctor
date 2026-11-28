/* ─────────────────────────────────────────────
   App.jsx — Root component & screen router
   with auth gating
   ───────────────────────────────────────────── */

import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import LoginPage from './pages/LoginPage';
import HomePage from './pages/HomePage';
import PatientFlow from './pages/PatientFlow';
import PatientDashboard from './pages/PatientDashboard';
import SummaryPage, { SentConfirmation } from './pages/SummaryPage';
import DoctorDashboard from './pages/DoctorDashboard';

function ScreenRouter() {
  const { screen, currentUser } = useApp();

  /* Not logged in → show login */
  if (!currentUser) return <LoginPage />;

  switch (screen) {
    case 'login':
      return <LoginPage />;
    case 'home':
      return <HomePage />;
    case 'patient-info':
    case 'patient-flow':
      return <PatientFlow />;
    case 'summary':
      return <SummaryPage />;
    case 'sent':
      return <SentConfirmation />;
    case 'patient-dashboard':
      return <PatientDashboard />;
    case 'doctor':
    case 'doctor-report':
      return <DoctorDashboard />;
    default:
      return <HomePage />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <div className="app-shell">
        <ScreenRouter />
      </div>
    </AppProvider>
  );
}
