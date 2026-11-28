/* ─────────────────────────────────────────────
   SummaryPage.jsx — Patient reviews & confirms
   the generated one-page summary (auth-aware)
   ───────────────────────────────────────────── */

import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { t } from '../utils/languages';
import { generateSummary, buildReport } from '../utils/summaryGenerator';

const QUESTION_KEYS = ['problem', 'symptoms', 'medicines', 'duration'];

export default function SummaryPage() {
  const {
    language, setScreen, currentUser,
    patientInfo, responses, audioUrls,
    addReport, resetPatientFlow,
  } = useApp();

  const labels = t(language);

  /* Use currentUser info if patient is logged in */
  const effectiveInfo = useMemo(() => ({
    name: patientInfo.name || currentUser?.name || '',
    phone: patientInfo.phone || currentUser?.phone || '',
  }), [patientInfo, currentUser]);

  const summary = useMemo(
    () => generateSummary(effectiveInfo, responses, language),
    [effectiveInfo, responses, language]
  );

  const handleConfirm = () => {
    const report = buildReport(effectiveInfo, responses, audioUrls, language);
    /* Attach patient ID for auth-based filtering */
    report.patientId = currentUser?.id || null;
    report.status = 'pending';
    addReport(report);
    setScreen('sent');
  };

  const handleEdit = () => {
    setScreen('patient-flow');
  };

  return (
    <div className="page summary-page">
      <div className="flow-header">
        <button className="back-btn" onClick={handleEdit}>← {labels.edit}</button>
        <span className="step-label">{labels.reviewSummary}</span>
      </div>

      <h2 className="page-heading">{labels.summary}</h2>
      <p className="confirm-msg">{labels.confirmMessage}</p>

      {/* ── Personal details card ── */}
      <div className="summary-card personal-card">
        <h3 className="card-title">👤 {summary.personal.label}</h3>
        {summary.personal.fields.map((f, i) => (
          <div key={i} className="summary-row">
            <span className="row-key">{f.key}:</span>
            <span className="row-value">{f.value}</span>
          </div>
        ))}
      </div>

      {/* ── Medical sections ── */}
      {summary.medical.sections.map((sec, i) => {
        const audioUrl = audioUrls?.[QUESTION_KEYS[i]];
        return (
          <div key={i} className="summary-card medical-card">
            <h3 className="card-title">{sec.icon} {sec.label}</h3>
            <p className="card-body">{sec.value}</p>

            {audioUrl && (
              <div className="audio-player-inline">
                <audio controls src={audioUrl}
                  className="audio-el" />
                <span className="audio-label">{labels.listenAudio}</span>
              </div>
            )}
          </div>
        );
      })}

      <p className="summary-timestamp">🕐 {summary.generatedAt}</p>

      {/* ── Action buttons ── */}
      <div className="summary-actions">
        <button className="edit-btn" onClick={handleEdit}>
          ✏️ {labels.edit}
        </button>
        <button className="confirm-btn" onClick={handleConfirm}>
          ✅ {labels.confirmSend}
        </button>
      </div>
    </div>
  );
}

/* ─── Sent confirmation ─── */
export function SentConfirmation() {
  const { language, setScreen, resetPatientFlow } = useApp();
  const labels = t(language);

  const handleDone = () => {
    resetPatientFlow();
    setScreen('home');
  };

  return (
    <div className="page sent-page">
      <div className="sent-icon">✅</div>
      <h2 className="sent-title">{labels.sentSuccess}</h2>
      <p className="sent-subtitle">
        {language === 'hi'
          ? 'डॉक्टर जल्द ही आपकी रिपोर्ट देखेंगे।'
          : 'The doctor will review your report soon.'}
      </p>

      <button className="next-btn" onClick={handleDone}>
        {labels.backToHome}
      </button>

      <button className="action-card records-card" style={{ marginTop: 16 }}
        onClick={() => { resetPatientFlow(); setScreen('patient-dashboard'); }}>
        <span className="action-icon">📁</span>
        <span className="action-label">
          {language === 'hi' ? 'मेरे रिकॉर्ड देखें' : 'View My Records'}
        </span>
      </button>
    </div>
  );
}
