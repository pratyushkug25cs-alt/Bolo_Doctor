/* ─────────────────────────────────────────────
   SummaryPage.jsx — Patient reviews & confirms
   the generated one-page summary (auth-aware)
   ───────────────────────────────────────────── */

import React, { useMemo, useState, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { t } from '../utils/languages';
import { generateSummary, buildReport } from '../utils/summaryGenerator';
import { createAudioSession } from '../utils/audioRecorder';

const QUESTION_KEYS = ['problem', 'symptoms', 'medicines', 'duration'];

export default function SummaryPage() {
  const {
    language, setScreen, goBack, currentUser,
    patientInfo, responses, audioUrls, saveAudioUrl,
    addReport,
  } = useApp();

  const labels = t(language);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [savingVoice, setSavingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recorderRef = useRef(null);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch {}
      }
    };
  }, []);

  const toggleSummaryVoice = async () => {
    setVoiceError('');
    if (isRecordingVoice) {
      setIsRecordingVoice(false);
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        setSavingVoice(true);
        recorderRef.current.stop();
      }
      return;
    }

    window.speechSynthesis?.cancel();
    try {
      const recorder = await createAudioSession({
        onComplete: (dataUrl) => {
          saveAudioUrl('summary', dataUrl);
          setSavingVoice(false);
        },
        onError: () => {
          setVoiceError(language === 'hi'
            ? 'ऑडियो सेव नहीं हो सका। फिर से कोशिश करें।'
            : 'Could not save voice recording. Please try again.');
          setSavingVoice(false);
        },
      });
      recorderRef.current = recorder;
      setIsRecordingVoice(true);
    } catch {
      setVoiceError(language === 'hi'
        ? 'माइक्रोफोन की अनुमति नहीं मिली।'
        : 'Microphone permission denied or unavailable.');
    }
  };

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
    setScreen('sent', { replace: true, resetEpoch: true });
  };

  const handleEdit = () => {
    if (!goBack()) {
      setScreen('patient-flow', { step: 4 });
    }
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

      {/* ── Voice message for doctor (Summary clip) ── */}
      <div className="voice-note-box">
        <button
          type="button"
          className={`voice-note-btn ${isRecordingVoice ? 'recording' : ''}`}
          onClick={toggleSummaryVoice}
          disabled={savingVoice}
        >
          {isRecordingVoice
            ? `⏹️ ${labels.stopVoiceNote || 'Stop voice recording'}`
            : savingVoice
              ? `⏳ ${labels.processing}`
              : audioUrls?.summary
                ? `🎙️ ${labels.reRecordVoice || 'Re-record original voice'}`
                : `🎙️ ${labels.recordOriginalVoice || 'Record original voice for doctor'}`}
        </button>
        {voiceError && <p className="login-error" style={{ marginTop: 8 }}>⚠️ {voiceError}</p>}
        {audioUrls?.summary && !isRecordingVoice && (
          <div className="audio-player-inline" style={{ marginTop: 10, justifyContent: 'center', flexDirection: 'column' }}>
            <span className="voice-saved-tag">✅ {labels.originalVoiceSaved || 'Original voice saved'}</span>
            <audio controls src={audioUrls.summary} className="audio-el" />
          </div>
        )}
      </div>

      <p className="summary-timestamp">🕐 {summary.generatedAt}</p>

      {/* ── Action buttons ── */}
      <div className="summary-actions">
        <button className="edit-btn" onClick={handleEdit}>
          ✏️ {labels.edit}
        </button>
        <button className="confirm-btn" onClick={handleConfirm} disabled={isRecordingVoice || savingVoice}>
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
    setScreen('home', { replace: true, resetEpoch: true });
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
        onClick={() => { resetPatientFlow(); setScreen('patient-dashboard', { replace: true, resetEpoch: true }); }}>
        <span className="action-icon">📁</span>
        <span className="action-label">
          {language === 'hi' ? 'मेरे रिकॉर्ड देखें' : 'View My Records'}
        </span>
      </button>
    </div>
  );
}
