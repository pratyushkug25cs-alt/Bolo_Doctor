/* ─────────────────────────────────────────────
   PatientDashboard.jsx — Patient views their
   submitted reports & doctor prescriptions
   ───────────────────────────────────────────── */

import React from 'react';
import { useApp } from '../context/AppContext';
import { t } from '../utils/languages';

export default function PatientDashboard() {
  const {
    language, currentUser, setScreen, goBack,
    patientReport: viewingReport, setPatientReport: setViewingReport,
    getPatientReports,
  } = useApp();

  const labels = t(language || 'hi');
  const myReports = getPatientReports(currentUser?.id);

  if (viewingReport) {
    return (
      <PrescriptionView
        report={viewingReport}
        labels={labels}
        onBack={() => { if (!goBack()) setViewingReport(null); }}
      />
    );
  }

  return (
    <div className="page patient-dash-page">
      <div className="flow-header">
        <button className="back-btn" onClick={() => goBack('home')}>
          ← {labels.home}
        </button>
        <span className="step-label">
          {language === 'hi' ? 'मेरे रिकॉर्ड' : 'My Records'}
        </span>
      </div>

      <h2 className="page-heading">
        📋 {language === 'hi' ? 'मेरी रिपोर्ट' : 'My Reports'}
      </h2>

      {myReports.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon">📭</span>
          <p>{language === 'hi'
            ? 'अभी कोई रिपोर्ट नहीं। नई रिपोर्ट बनाने के लिए होम जाएं।'
            : 'No reports yet. Go home to create a new report.'}</p>
          <button className="next-btn" style={{ marginTop: 20, maxWidth: 280 }}
            onClick={() => setScreen('home')}>
            {language === 'hi' ? 'नई रिपोर्ट बनाएं' : 'Create New Report'} →
          </button>
        </div>
      ) : (
        <div className="report-list">
          {myReports.map((report) => (
            <div key={report.id} className="report-card"
              onClick={() => setViewingReport(report)}>
              <div className="report-card-header">
                <span className="report-time">
                  🕐 {new Date(report.createdAt).toLocaleDateString()}
                </span>
                <StatusBadge status={report.status} lang={language} />
              </div>
              <p className="report-preview">
                {report.responses?.problem?.slice(0, 100)}
                {(report.responses?.problem?.length || 0) > 100 ? '...' : ''}
              </p>
              {report.doctorNote && (
                <div className="has-prescription-tag">
                  💊 {language === 'hi' ? 'प्रिस्क्रिप्शन उपलब्ध' : 'Prescription available'}
                </div>
              )}
              <button className="view-btn">
                {language === 'hi' ? 'विवरण देखें' : 'View Details'} →
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Status badge component ── */
function StatusBadge({ status, lang }) {
  const config = {
    pending: {
      label: lang === 'hi' ? 'लंबित' : 'Pending',
      className: 'badge-pending',
    },
    reviewed: {
      label: lang === 'hi' ? 'समीक्षित' : 'Reviewed',
      className: 'badge-reviewed',
    },
    prescribed: {
      label: lang === 'hi' ? 'दवाई दी गई' : 'Prescribed',
      className: 'badge-prescribed',
    },
  };
  const c = config[status] || config.pending;

  return <span className={`status-badge ${c.className}`}>{c.label}</span>;
}

/* ── Prescription detail view ── */
function PrescriptionView({ report, labels, onBack }) {
  const summary = report.summary;
  const note = report.doctorNote;
  const lang = report.language || 'en';

  return (
    <div className="page prescription-page">
      <div className="flow-header">
        <button className="back-btn" onClick={onBack}>← {labels.back}</button>
        <StatusBadge status={report.status} lang={lang} />
      </div>

      <h2 className="page-heading">
        📄 {lang === 'hi' ? 'रिपोर्ट विवरण' : 'Report Details'}
      </h2>
      <p className="summary-timestamp">
        🕐 {new Date(report.createdAt).toLocaleString()}
      </p>

      {/* ── Medical summary ── */}
      {summary?.medical?.sections?.map((sec, i) => (
        <div key={i} className="summary-card medical-card">
          <h3 className="card-title">{sec.icon} {sec.label}</h3>
          <p className="card-body">{sec.value}</p>
        </div>
      ))}

      {/* ── Doctor's Prescription ── */}
      {note ? (
        <div className="summary-card prescription-card">
          <h3 className="card-title">
            👨‍⚕️ {lang === 'hi' ? 'डॉक्टर की सलाह' : "Doctor's Prescription"}
          </h3>

          {note.doctorName && (
            <p className="rx-doctor-name">
              {lang === 'hi' ? 'डॉक्टर:' : 'Doctor:'} <strong>{note.doctorName}</strong>
            </p>
          )}

          {note.medicines && (
            <div className="rx-section">
              <span className="rx-label">💊 {labels.medicines}:</span>
              <p className="rx-value">{note.medicines}</p>
            </div>
          )}

          {note.precautions && (
            <div className="rx-section">
              <span className="rx-label">⚠️ {labels.precautions}:</span>
              <p className="rx-value">{note.precautions}</p>
            </div>
          )}

          {note.note && (
            <div className="rx-section">
              <span className="rx-label">📝 {lang === 'hi' ? 'नोट' : 'Note'}:</span>
              <p className="rx-value">{note.note}</p>
            </div>
          )}

          <p className="rx-timestamp">
            {lang === 'hi' ? 'भेजा गया:' : 'Sent:'}{' '}
            {new Date(note.sentAt).toLocaleString()}
          </p>
        </div>
      ) : (
        <div className="summary-card waiting-card">
          <p className="waiting-text">
            ⏳ {lang === 'hi'
              ? 'डॉक्टर अभी तक कोई प्रिस्क्रिप्शन नहीं भेजा है। कृपया प्रतीक्षा करें।'
              : 'Doctor has not sent a prescription yet. Please wait.'}
          </p>
        </div>
      )}
    </div>
  );
}
