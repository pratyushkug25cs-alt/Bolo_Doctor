/* ─────────────────────────────────────────────
   DoctorDashboard.jsx — Doctor reads summaries,
   manages pending/reviewed reports, prescribes
   ───────────────────────────────────────────── */

import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { t, getLanguage } from '../utils/languages';
import { bhasini, speakText, loadVoices } from '../utils/bhasiniApi';

const QUESTION_KEYS = ['problem', 'symptoms', 'medicines', 'duration'];

export default function DoctorDashboard() {
  const {
    language, setScreen, reports, currentUser,
    activeReport, setActiveReport,
    updateReportNote, updateReportStatus,
    cloudEnabled, refreshReports,
  } = useApp();

  const labels = t(language || 'en');
  const [tab, setTab] = useState('pending'); // 'pending' | 'prescribed' | 'all'
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshReports();
    setTimeout(() => setRefreshing(false), 400);
  };

  const filteredReports = useMemo(() => {
    if (tab === 'pending') return reports.filter(r => r.status === 'pending');
    if (tab === 'prescribed') return reports.filter(r => r.status === 'prescribed' || r.status === 'reviewed');
    return reports;
  }, [reports, tab]);

  /* ─── Report detail view ─── */
  if (activeReport) {
    return (
      <ReportDetail
        report={activeReport}
        labels={labels}
        lang={language}
        doctorName={currentUser?.name || 'Doctor'}
        onBack={() => setActiveReport(null)}
        onUpdateNote={(note) => {
          updateReportNote(activeReport.id, note);
          setActiveReport({ ...activeReport, doctorNote: note, status: 'prescribed' });
        }}
        onMarkReviewed={() => {
          updateReportStatus(activeReport.id, 'reviewed');
          setActiveReport({ ...activeReport, status: 'reviewed' });
        }}
      />
    );
  }

  /* ─── Report list ─── */
  return (
    <div className="page doctor-page">
      <div className="flow-header">
        <button className="back-btn" onClick={() => setScreen('home')}>
          ← {labels.home}
        </button>
        {cloudEnabled ? (
          <button className="refresh-btn" onClick={handleRefresh} disabled={refreshing}>
            {refreshing ? '⏳' : '🔄'} {language === 'hi' ? 'रिफ्रेश' : 'Refresh'}
          </button>
        ) : (
          <span className="step-label">{labels.doctorDashboard}</span>
        )}
      </div>

      {!cloudEnabled && (
        <div className="sync-warning-banner">
          ⚠️ {language === 'hi'
            ? 'लोकल मोड: दूसरे फ़ोन की रिपोर्ट देखने के लिए लॉगिन पेज पर Firebase URL जोड़ें।'
            : 'Local mode: Add Firebase DB URL on the Login screen to receive reports from other phones.'}
        </div>
      )}

      <h2 className="page-heading">📋 {labels.patientReports}</h2>

      {/* ── Tabs ── */}
      <div className="dash-tabs">
        <button className={`dash-tab ${tab === 'pending' ? 'active' : ''}`}
          onClick={() => setTab('pending')}>
          🔴 {language === 'hi' ? 'लंबित' : 'Pending'}
          <span className="tab-count">{reports.filter(r => r.status === 'pending').length}</span>
        </button>
        <button className={`dash-tab ${tab === 'prescribed' ? 'active' : ''}`}
          onClick={() => setTab('prescribed')}>
          ✅ {language === 'hi' ? 'पूर्ण' : 'Done'}
          <span className="tab-count">{reports.filter(r => r.status !== 'pending').length}</span>
        </button>
        <button className={`dash-tab ${tab === 'all' ? 'active' : ''}`}
          onClick={() => setTab('all')}>
          📁 {language === 'hi' ? 'सभी' : 'All'}
          <span className="tab-count">{reports.length}</span>
        </button>
      </div>

      {filteredReports.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">{tab === 'pending' ? '✅' : '📭'}</span>
          <p>{tab === 'pending'
            ? (language === 'hi' ? 'कोई लंबित रिपोर्ट नहीं!' : 'No pending reports!')
            : labels.noReports}</p>
        </div>
      ) : (
        <div className="report-list">
          {filteredReports.map((report) => (
            <div key={report.id} className="report-card"
              onClick={() => setActiveReport(report)}>
              <div className="report-card-header">
                <span className="patient-name">👤 {report.patientName}</span>
                <span className={`status-badge ${
                  report.status === 'pending' ? 'badge-pending'
                  : report.status === 'prescribed' ? 'badge-prescribed'
                  : 'badge-reviewed'
                }`}>
                  {report.status === 'pending'
                    ? (language === 'hi' ? 'लंबित' : 'Pending')
                    : report.status === 'prescribed'
                      ? (language === 'hi' ? 'दवाई दी' : 'Prescribed')
                      : (language === 'hi' ? 'समीक्षित' : 'Reviewed')}
                </span>
              </div>
              <div className="report-card-body">
                <span className="report-phone">📞 {report.patientPhone || '—'}</span>
                <span className="report-lang">{report.language?.toUpperCase()}</span>
              </div>
              <p className="report-preview">
                {report.responses?.problem?.slice(0, 80)}
                {(report.responses?.problem?.length || 0) > 80 ? '...' : ''}
              </p>
              <div className="report-card-footer">
                <span className="report-time">
                  🕐 {new Date(report.createdAt).toLocaleString()}
                </span>
                <button className="view-btn">{labels.viewReport} →</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Individual report detail ─── */
function ReportDetail({ report, labels, lang, doctorName, onBack, onUpdateNote, onMarkReviewed }) {
  const [medicineTxt, setMedicineTxt] = useState(report.doctorNote?.medicines || '');
  const [precautionTxt, setPrecautionTxt] = useState(report.doctorNote?.precautions || '');
  const [noteText, setNoteText] = useState(report.doctorNote?.note || '');
  const [noteSent, setNoteSent] = useState(false);
  const [playingIdx, setPlayingIdx] = useState(null);

  const summary = report.summary;

  const handleSpeakSection = async (text, idx) => {
    if (!text || text === '—') return;
    if (playingIdx === idx) {
      window.speechSynthesis?.cancel();
      setPlayingIdx(null);
      return;
    }
    setPlayingIdx(idx);
    const reportLang = report.language || 'hi';
    const speechCode = getLanguage(reportLang).speechCode;
    const ttsUrl = await bhasini.textToSpeech(text, reportLang);
    if (ttsUrl) {
      const audio = new Audio(ttsUrl);
      audio.onended = () => setPlayingIdx(null);
      audio.onerror = () => setPlayingIdx(null);
      audio.play().catch(() => setPlayingIdx(null));
    } else {
      await loadVoices();
      await speakText(text, speechCode);
      setPlayingIdx(null);
    }
  };

  const handleSendNote = () => {
    onUpdateNote({
      medicines: medicineTxt,
      precautions: precautionTxt,
      note: noteText,
      doctorName: doctorName,
      sentAt: new Date().toISOString(),
    });
    setNoteSent(true);
    setTimeout(() => setNoteSent(false), 3000);
  };

  return (
    <div className="page report-detail-page">
      <div className="flow-header">
        <button className="back-btn" onClick={onBack}>← {labels.back}</button>
        <span className={`status-badge ${
          report.status === 'pending' ? 'badge-pending'
          : report.status === 'prescribed' ? 'badge-prescribed' : 'badge-reviewed'
        }`}>
          {report.status === 'pending'
            ? (lang === 'hi' ? 'लंबित' : 'Pending')
            : report.status === 'prescribed'
              ? (lang === 'hi' ? 'दवाई दी' : 'Prescribed')
              : (lang === 'hi' ? 'समीक्षित' : 'Reviewed')}
        </span>
      </div>

      {/* ── Personal info ── */}
      <div className="summary-card personal-card">
        <h3 className="card-title">👤 {summary?.personal?.label || labels.personalDetails}</h3>
        {summary?.personal?.fields?.map((f, i) => (
          <div key={i} className="summary-row">
            <span className="row-key">{f.key}:</span>
            <span className="row-value">{f.value}</span>
          </div>
        ))}
      </div>

      {/* ── Patient's Overall Original Voice Message (if recorded on summary) ── */}
      {report.audioUrls?.summary && (
        <div className="summary-card original-audio-box" style={{ marginBottom: 14 }}>
          <span className="original-audio-label">
            🎙️ {labels.listenOriginalVoice || "Patient's Original Voice"}
          </span>
          <audio controls src={report.audioUrls.summary} className="audio-el" />
        </div>
      )}

      {/* ── Medical summary ── */}
      {summary?.medical?.sections?.map((sec, i) => {
        const audioUrl = report.audioUrls?.[QUESTION_KEYS[i]];
        return (
          <div key={i} className="summary-card medical-card">
            <h3 className="card-title">{sec.icon} {sec.label}</h3>
            <p className="card-body">{sec.value}</p>
            {audioUrl && (
              <div className="original-audio-box">
                <span className="original-audio-label">
                  🎙️ {labels.listenOriginalVoice || "Patient's Original Voice"}
                </span>
                <audio controls src={audioUrl} className="audio-el" />
              </div>
            )}
            {sec.value && sec.value !== '—' && (
              <button
                type="button"
                className="ai-read-btn"
                onClick={() => handleSpeakSection(sec.value, i)}
              >
                {playingIdx === i
                  ? `⏹️ ${labels.stopAudio}`
                  : `🔊 ${labels.listenAiVoice || 'Read Text Aloud (AI)'}`}
              </button>
            )}
          </div>
        );
      })}

      {/* ── Contact patient ── */}
      {report.patientPhone && (
        <a href={`tel:${report.patientPhone}`} className="contact-btn">
          📞 {labels.callPatient}: {report.patientPhone}
        </a>
      )}

      {/* ── Mark as reviewed (if still pending) ── */}
      {report.status === 'pending' && (
        <button className="reviewed-btn" onClick={onMarkReviewed}>
          👁️ {lang === 'hi' ? 'समीक्षित चिन्हित करें' : 'Mark as Reviewed'}
        </button>
      )}

      {/* ── Doctor note / prescription form ── */}
      <div className="summary-card note-card">
        <h3 className="card-title">
          📝 {lang === 'hi' ? 'प्रिस्क्रिप्शन भेजें' : 'Send Prescription'}
        </h3>

        <label className="form-label">💊 {labels.medicines}</label>
        <textarea className="form-textarea" placeholder={labels.medicines}
          value={medicineTxt} onChange={(e) => setMedicineTxt(e.target.value)} rows={3} />

        <label className="form-label">⚠️ {labels.precautions}</label>
        <textarea className="form-textarea" placeholder={labels.precautions}
          value={precautionTxt} onChange={(e) => setPrecautionTxt(e.target.value)} rows={3} />

        <label className="form-label">📝 {labels.writeNote}</label>
        <textarea className="form-textarea" placeholder={labels.writeNote}
          value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={3} />

        <button className="confirm-btn" onClick={handleSendNote}
          disabled={!medicineTxt.trim() && !precautionTxt.trim() && !noteText.trim()}>
          📨 {lang === 'hi' ? 'मरीज़ को भेजें' : 'Send to Patient'}
        </button>

        {noteSent && <p className="note-sent-msg">✅ {labels.noteSent}</p>}
      </div>
    </div>
  );
}
