/* ─────────────────────────────────────────────
   summaryGenerator.js — Builds a structured
   one-page summary from the patient's voice data
   ───────────────────────────────────────────── */

import { t } from './languages';

/**
 * Generate a structured patient summary.
 * Separates personal details from medical information.
 *
 * @param {{ name: string, phone: string }} info
 * @param {{ problem: string, symptoms: string, medicines: string, duration: string }} responses
 * @param {string} langCode
 * @returns {{ personal: object, medical: object, generatedAt: string, langCode: string }}
 */
export function generateSummary(info, responses, langCode) {
  const labels = t(langCode);
  const now = new Date();

  return {
    personal: {
      label: labels.personalDetails,
      fields: [
        { key: labels.name, value: info.name || '—' },
        { key: labels.phone, value: info.phone || '—' },
        { key: labels.language, value: langCode.toUpperCase() },
      ],
    },
    medical: {
      sections: [
        {
          label: labels.problemLabel,
          value: responses.problem || '—',
          icon: '🩺',
        },
        {
          label: labels.symptomsLabel,
          value: responses.symptoms || '—',
          icon: '🤒',
        },
        {
          label: labels.medicinesLabel,
          value: responses.medicines || '—',
          icon: '💊',
        },
        {
          label: labels.durationLabel,
          value: responses.duration || '—',
          icon: '⏱️',
        },
      ],
    },
    generatedAt: now.toLocaleString(),
    langCode,
  };
}

/**
 * Build a mock report object to store in the "doctor" queue.
 */
export function buildReport(patientInfo, responses, audioUrls, langCode) {
  return {
    id: `RPT-${Date.now()}`,
    patientName: patientInfo.name || 'Unknown',
    patientPhone: patientInfo.phone || '',
    language: langCode,
    createdAt: new Date().toISOString(),
    summary: generateSummary(patientInfo, responses, langCode),
    audioUrls: audioUrls || {},
    responses,
    doctorNote: null,
  };
}
