/* ─────────────────────────────────────────────
   DoctorDashboard.jsx — Doctor reads summaries,
   manages pending/reviewed reports, prescribes
   ───────────────────────────────────────────── */

import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { t, getLanguage } from '../utils/languages';
import { bhasini, speakText, loadVoices } from '../utils/bhasiniApi';

const QUESTION_KEYS = ['problem', 'symptoms', 'medicines', 'duration'];

function isDeletableReport(report) {
  return report?.status === 'reviewed' || report?.status === 'prescribed';
}

export default function DoctorDashboard() {
  const {
    language, setScreen, goBack, reports, currentUser,
    activeReport, setActiveReport,
    updateReportNote, updateReportStatus, deleteReports,
    cloudEnabled, refreshReports,
  } = useApp();

  const labels = t(language || 'en');
  const [tab, setTab] = useState('pending'); // 'pending' | 'prescribed' | 'all'
  const [refreshing, setRefreshing] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState('');

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshReports();
    setTimeout(() => setRefreshing(false), 400);
  };

  const filteredReports = useMemo(() => {
    if (tab === 'pending') return reports.filter(r => r.status === 'pending');
    if (tab === 'prescribed') return reports.filter(isDeletableReport);
    return reports;
  }, [reports, tab]);

  const deletableInTab = useMemo(
    () => filteredReports.filter(isDeletableReport),
    [filteredReports]
  );

  const validSelectedIds = useMemo(() => {
    const allowed = new Set(deletableInTab.map(r => r.id));
    return selectedIds.filter(id => allowed.has(id));
  }, [selectedIds, deletableInTab]);

  const allDeletableSelected =
    deletableInTab.length > 0 && validSelectedIds.length === deletableInTab.length;

  const resetSelection = () => {
    setSelectMode(false);
    setSelectedIds([]);
    setConfirmDelete(false);
  };

  const handleSwitchTab = (nextTab) => {
    setTab(nextTab);
    resetSelection();
    setDeleteNotice('');
  };

  const toggleSelectReport = (reportId) => {
    setConfirmDelete(false);
    setSelectedIds(prev =>
      prev.includes(reportId)
        ? prev.filter(id => id !== reportId)
        : [...prev, reportId]
    );
  };

  const handleToggleSelectAll = () => {
    setConfirmDelete(false);
    if (allDeletableSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(deletableInTab.map(r => r.id));
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (!validSelectedIds.length || deleting) return;
    setDeleting(true);
    const removedCount = await deleteReports(validSelectedIds);
    setDeleting(false);
    resetSelection();
    if (removedCount > 0) {
      setDeleteNotice(
        language === 'hi'
          ? `✅ ${removedCount} रिपोर्ट हटा दी गई।`
          : `✅ Deleted ${removedCount} report${removedCount > 1 ? 's' : ''}.`
      );
      setTimeout(() => setDeleteNotice(''), 3500);
    }
  };

  /* ─── Report detail view ─── */
  if (activeReport) {
    return (
      <ReportDetail
        report={activeReport}
        labels={labels}
        lang={language}
        doctorName={currentUser?.name || 'Doctor'}
        onBack={() => { if (!goBack()) setActiveReport(null); }}
        onUpdateNote={(note) => {
          updateReportNote(activeReport.id, note);
          setActiveReport({ ...activeReport, doctorNote: note, status: 'prescribed' });
        }}
        onMarkReviewed={() => {
          updateReportStatus(activeReport.id, 'reviewed');
          setActiveReport({ ...activeReport, status: 'reviewed' });
        }}
        onDeleteReport={async () => {
          const removed = await deleteReports([activeReport.id]);
          if (removed > 0) {
            goBack();
            setDeleteNotice(
              language === 'hi'
                ? '✅ रिपोर्ट हटा दी गई।'
                : '✅ Report deleted.'
            );
            setTimeout(() => setDeleteNotice(''), 3500);
          }
        }}
      />
    );
  }

  /* ─── Report list ─── */
  return (
    <div className="page doctor-page">
      <div className="flow-header">
        <button className="back-btn" onClick={() => goBack('home')}>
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
          onClick={() => handleSwitchTab('pending')}>
          🔴 {language === 'hi' ? 'लंबित' : 'Pending'}
          <span className="tab-count">{reports.filter(r => r.status === 'pending').length}</span>
        </button>
        <button className={`dash-tab ${tab === 'prescribed' ? 'active' : ''}`}
          onClick={() => handleSwitchTab('prescribed')}>
          ✅ {language === 'hi' ? 'पूर्ण' : 'Done'}
          <span className="tab-count">{reports.filter(isDeletableReport).length}</span>
        </button>
        <button className={`dash-tab ${tab === 'all' ? 'active' : ''}`}
          onClick={() => handleSwitchTab('all')}>
          📁 {language === 'hi' ? 'सभी' : 'All'}
          <span className="tab-count">{reports.length}</span>
        </button>
      </div>

      {/* ── Bulk delete toolbar for reviewed & prescribed files ── */}
      {deletableInTab.length > 0 && (
        <div className="select-toolbar">
          {!selectMode ? (
            <div className="select-toolbar-row">
              <span className="select-toolbar-info">
                {language === 'hi'
                  ? `हटाने योग्य (समीक्षित/दवाई दी): ${deletableInTab.length}`
                  : `Reviewed / Prescribed: ${deletableInTab.length}`}
              </span>
              <button
                type="button"
                className="select-mode-btn"
                onClick={() => {
                  setDeleteNotice('');
                  setSelectMode(true);
                }}
              >
                🗑️ {language === 'hi' ? 'चुनकर हटाएं' : 'Select & Delete'}
              </button>
            </div>
          ) : (
            <div className="select-toolbar-stack">
              <div className="select-toolbar-row">
                <span className="select-toolbar-info">
                  {language === 'hi'
                    ? `${validSelectedIds.length} चुनी गईं`
                    : `${validSelectedIds.length} selected`}
                </span>
                <div className="select-toolbar-actions">
                  <button
                    type="button"
                    className="select-all-btn"
                    onClick={handleToggleSelectAll}
                    disabled={deleting}
                  >
                    {allDeletableSelected
                      ? (language === 'hi' ? 'सब हटाएं' : 'Clear All')
                      : (language === 'hi' ? 'सभी पूर्ण चुनें' : 'Select All')}
                  </button>
                  <button
                    type="button"
                    className="select-cancel-btn"
                    onClick={resetSelection}
                    disabled={deleting}
                  >
                    {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    className="delete-selected-btn"
                    onClick={() => setConfirmDelete(true)}
                    disabled={!validSelectedIds.length || deleting}
                  >
                    🗑️ {language === 'hi' ? `हटाएं (${validSelectedIds.length})` : `Delete (${validSelectedIds.length})`}
                  </button>
                </div>
              </div>

              {confirmDelete && validSelectedIds.length > 0 && (
                <div className="delete-confirm-bar">
                  <p className="delete-confirm-text">
                    {language === 'hi'
                      ? `क्या आप चुनी गई ${validSelectedIds.length} समीक्षित/प्रिस्क्राइब्ड रिपोर्ट स्थायी रूप से हटाना चाहते हैं?`
                      : `Permanently delete ${validSelectedIds.length} selected reviewed/prescribed file(s)?`}
                  </p>
                  <div className="delete-confirm-btns">
                    <button
                      type="button"
                      className="confirm-delete-btn"
                      onClick={handleConfirmBulkDelete}
                      disabled={deleting}
                    >
                      {deleting
                        ? (language === 'hi' ? 'हटा रहे हैं...' : 'Deleting...')
                        : (language === 'hi' ? 'हाँ, हटाएं' : 'Confirm Delete')}
                    </button>
                    <button
                      type="button"
                      className="cancel-delete-btn"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                    >
                      {language === 'hi' ? 'नहीं' : 'Keep'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {deleteNotice && <p className="delete-notice-msg">{deleteNotice}</p>}

      {filteredReports.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">{tab === 'pending' ? '✅' : '📭'}</span>
          <p>{tab === 'pending'
            ? (language === 'hi' ? 'कोई लंबित रिपोर्ट नहीं!' : 'No pending reports!')
            : labels.noReports}</p>
        </div>
      ) : (
        <div className="report-list">
          {filteredReports.map((report) => {
            const canDelete = isDeletableReport(report);
            const isSelected = selectMode && canDelete && validSelectedIds.includes(report.id);

            return (
              <div
                key={report.id}
                className={`report-card${
                  selectMode
                    ? (canDelete ? ' selectable' : ' locked')
                    : ''
                }${isSelected ? ' selected' : ''}`}
                onClick={() => {
                  if (selectMode) {
                    if (canDelete) toggleSelectReport(report.id);
                    return;
                  }
                  setActiveReport(report);
                }}
              >
                <div className="report-card-header">
                  <div className="report-card-title-wrap">
                    {selectMode && canDelete && (
                      <input
                        type="checkbox"
                        className="select-checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectReport(report.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select report for ${report.patientName}`}
                      />
                    )}
                    <span className="patient-name">👤 {report.patientName}</span>
                  </div>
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
                  {selectMode ? (
                    <span className={`select-hint ${canDelete ? '' : 'locked'}`}>
                      {canDelete
                        ? (isSelected
                            ? (language === 'hi' ? '✓ चुना गया' : '✓ Selected')
                            : (language === 'hi' ? 'चुनने के लिए दबाएं' : 'Tap to select'))
                        : (language === 'hi' ? '🔒 लंबित — नहीं हटा सकते' : '🔒 Pending — protected')}
                    </span>
                  ) : (
                    <button className="view-btn">{labels.viewReport} →</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ─── Individual report detail ─── */
function ReportDetail({ report, labels, lang, doctorName, onBack, onUpdateNote, onMarkReviewed, onDeleteReport }) {
  const [medicineTxt, setMedicineTxt] = useState(report.doctorNote?.medicines || '');
  const [precautionTxt, setPrecautionTxt] = useState(report.doctorNote?.precautions || '');
  const [noteText, setNoteText] = useState(report.doctorNote?.note || '');
  const [noteSent, setNoteSent] = useState(false);
  const [playingIdx, setPlayingIdx] = useState(null);
  const [confirmSingleDelete, setConfirmSingleDelete] = useState(false);
  const [deletingSingle, setDeletingSingle] = useState(false);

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

      {/* ── Delete reviewed / prescribed report ── */}
      {isDeletableReport(report) && onDeleteReport && (
        <div className="detail-delete-wrap">
          {!confirmSingleDelete ? (
            <button
              type="button"
              className="detail-delete-btn"
              onClick={() => setConfirmSingleDelete(true)}
            >
              🗑️ {lang === 'hi' ? 'यह रिपोर्ट हटाएं' : 'Delete This Report'}
            </button>
          ) : (
            <div className="delete-confirm-bar">
              <p className="delete-confirm-text">
                {lang === 'hi'
                  ? 'क्या आप इस समीक्षित/प्रिस्क्राइब्ड रिपोर्ट को स्थायी रूप से हटाना चाहते हैं?'
                  : 'Permanently delete this reviewed/prescribed file?'}
              </p>
              <div className="delete-confirm-btns">
                <button
                  type="button"
                  className="confirm-delete-btn"
                  disabled={deletingSingle}
                  onClick={async () => {
                    setDeletingSingle(true);
                    await onDeleteReport();
                    setDeletingSingle(false);
                  }}
                >
                  {deletingSingle
                    ? (lang === 'hi' ? 'हटा रहे हैं...' : 'Deleting...')
                    : (lang === 'hi' ? 'हाँ, हटाएं' : 'Confirm Delete')}
                </button>
                <button
                  type="button"
                  className="cancel-delete-btn"
                  disabled={deletingSingle}
                  onClick={() => setConfirmSingleDelete(false)}
                >
                  {lang === 'hi' ? 'नहीं' : 'Keep'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
