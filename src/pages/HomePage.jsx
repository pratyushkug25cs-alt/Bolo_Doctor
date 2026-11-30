/* ─────────────────────────────────────────────
   HomePage.jsx — Role-aware home with user info
   ───────────────────────────────────────────── */

import React, { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, t } from '../utils/languages';
import { bhasini, loadVoices } from '../utils/bhasiniApi';

export default function HomePage() {
  const {
    language, setLanguage, setScreen,
    currentUser, logout, cloudEnabled,
  } = useApp();

  const labels = t(language || 'hi');
  const isDoctor = currentUser?.role === 'doctor';

  useEffect(() => { loadVoices(); }, []);

  const handleStart = () => {
    if (!language) setLanguage('hi');
    setScreen('patient-info', { step: 0 });
  };

  return (
    <div className="page home-page">
      {/* ── User bar ── */}
      <div className="user-bar">
        <div className="user-info">
          <span className="user-avatar">{isDoctor ? '👨‍⚕️' : '🧑'}</span>
          <div>
            <span className="user-name">{currentUser?.name}</span>
            <span className="user-role">
              {isDoctor
                ? (language === 'hi' ? 'डॉक्टर' : 'Doctor')
                : (language === 'hi' ? 'मरीज़' : 'Patient')}
            </span>
          </div>
        </div>
        <button className="logout-btn" onClick={logout}>
          {language === 'hi' ? 'लॉगआउट' : 'Logout'}
        </button>
      </div>

      {/* ── Branding ── */}
      <div className="home-header">
        <div className="logo-icon">🩺</div>
        <h1 className="app-title">Bolo Doctor</h1>
        <p className="app-subtitle">बोलो डॉक्टर</p>
        <p className="tagline">{labels.tagline}</p>
      </div>

      {/* ── Disclaimer ── */}
      <div className="disclaimer-banner">
        <span className="disclaimer-icon">ℹ️</span>
        <span>{labels.disclaimer}</span>
      </div>

      {isDoctor ? (
        /* ══════ DOCTOR HOME ══════ */
        <>
          {/* Language selector for doctor */}
          <div className="section-label">{labels.selectLanguage}</div>
          <div className="language-grid">
            {LANGUAGES.map((lang) => (
              <button key={lang.code}
                className={`lang-btn ${language === lang.code ? 'active' : ''}`}
                onClick={() => setLanguage(lang.code)}>
                <span className="lang-native">{lang.name}</span>
                <span className="lang-en">{lang.nameEn}</span>
              </button>
            ))}
          </div>

          <div className="home-actions">
            <button className="action-card doctor-card"
              onClick={() => setScreen('doctor')}>
              <span className="action-icon">📋</span>
              <span className="action-label">
                {labels.patientReports}
              </span>
              <span className="action-desc">
                {language === 'hi'
                  ? 'लंबित और पूर्ण रिपोर्ट देखें, प्रिस्क्रिप्शन भेजें'
                  : 'See pending & completed reports, send prescriptions'}
              </span>
            </button>
          </div>
        </>
      ) : (
        /* ══════ PATIENT HOME ══════ */
        <>
          {/* Language selector */}
          <div className="section-label">{labels.selectLanguage}</div>
          <div className="language-grid">
            {LANGUAGES.map((lang) => (
              <button key={lang.code}
                className={`lang-btn ${language === lang.code ? 'active' : ''}`}
                onClick={() => setLanguage(lang.code)}>
                <span className="lang-native">{lang.name}</span>
                <span className="lang-en">{lang.nameEn}</span>
              </button>
            ))}
          </div>

          {/* Big mic CTA */}
          <button className="hero-mic-btn" onClick={handleStart}>
            <span className="mic-icon-large">🎙️</span>
            <span className="mic-label">{labels.tapToSpeak}</span>
          </button>

          {/* Speech & sync status */}
          <div className="bhasini-status">
            {bhasini.isConfigured
              ? '✅ Bhasini API connected'
              : bhasini.geminiApiKey
                ? '✅ Gemini 1-Tap STT ready'
                : '🔄 Browser Speech API'}
            {' · '}
            {cloudEnabled
              ? `☁️ ${labels.cloudSynced || 'Cloud Sync Active'}`
              : `💾 ${labels.localOnlyMode || 'Local Mode'}`}
          </div>

          {/* My Records */}
          <button className="action-card records-card"
            onClick={() => setScreen('patient-dashboard')}>
            <span className="action-icon">📁</span>
            <span className="action-label">
              {language === 'hi' ? 'मेरे रिकॉर्ड और प्रिस्क्रिप्शन' : 'My Records & Prescriptions'}
            </span>
          </button>
        </>
      )}
    </div>
  );
}
