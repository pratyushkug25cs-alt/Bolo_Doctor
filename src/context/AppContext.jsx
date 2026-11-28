/* ─────────────────────────────────────────────
   AppContext.jsx — Global state with auth +
   localStorage persistence for Bolo Doctor
   ───────────────────────────────────────────── */

import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

const AppContext = createContext(null);

/* ── LocalStorage helpers ── */
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/* ── Demo seed users ── */
const SEED_USERS = {
  'patient-demo': {
    id: 'patient-demo', name: 'राहुल शर्मा', nameEn: 'Rahul Sharma',
    phone: '9876543210', role: 'patient', password: '1234', language: 'hi',
  },
  'patient-demo-2': {
    id: 'patient-demo-2', name: 'Priya Patel', nameEn: 'Priya Patel',
    phone: '9876543220', role: 'patient', password: '1234', language: 'en',
  },
  'doctor-demo': {
    id: 'doctor-demo', name: 'Dr. Anita Verma', nameEn: 'Dr. Anita Verma',
    phone: '9876543211', role: 'doctor', password: '1234',
    specialization: 'General Medicine',
  },
  'doctor-demo-2': {
    id: 'doctor-demo-2', name: 'Dr. Rajesh Kumar', nameEn: 'Dr. Rajesh Kumar',
    phone: '9876543222', role: 'doctor', password: '1234',
    specialization: 'Pediatrics',
  },
};

export function AppProvider({ children }) {
  /* ── Auth ── */
  const [users, setUsers] = useState(() => {
    const stored = loadJSON('bolo_users', {});
    return { ...SEED_USERS, ...stored };
  });
  const [currentUser, setCurrentUser] = useState(() => {
    const uid = localStorage.getItem('bolo_current_user');
    if (!uid) return null;
    const allUsers = { ...SEED_USERS, ...loadJSON('bolo_users', {}) };
    return allUsers[uid] || null;
  });

  /* ── Language ── */
  const [language, setLanguage] = useState(() =>
    currentUser?.language || null
  );

  /* ── Current screen ── */
  const [screen, setScreen] = useState(() =>
    currentUser ? 'home' : 'login'
  );

  /* ── Patient info (for current recording flow) ── */
  const [patientInfo, setPatientInfo] = useState({ name: '', phone: '' });

  /* ── Patient responses (text transcripts) ── */
  const [responses, setResponses] = useState({
    problem: '', symptoms: '', medicines: '', duration: '',
  });

  /* ── Audio blobs per question (session-only, can't persist blobs) ── */
  const [audioUrls, setAudioUrls] = useState({});

  /* ── Reports (persisted in localStorage) ── */
  const [reports, setReports] = useState(() => loadJSON('bolo_reports', []));

  /* ── Currently viewed report (doctor side) ── */
  const [activeReport, setActiveReport] = useState(null);

  /* ── Persist to localStorage on change ── */
  useEffect(() => { saveJSON('bolo_users', users); }, [users]);
  useEffect(() => { saveJSON('bolo_reports', reports); }, [reports]);

  /* ══════════════ AUTH FUNCTIONS ══════════════ */

  const register = useCallback((name, phone, password, role, lang) => {
    const id = `${role}-${Date.now()}`;
    const newUser = { id, name, nameEn: name, phone, password, role, language: lang || 'en' };
    if (role === 'doctor') newUser.specialization = 'General';
    setUsers(prev => {
      const updated = { ...prev, [id]: newUser };
      saveJSON('bolo_users', updated);
      return updated;
    });
    setCurrentUser(newUser);
    localStorage.setItem('bolo_current_user', id);
    setLanguage(lang || 'en');
    setScreen('home');
    return { success: true };
  }, []);

  const login = useCallback((phone, password, role) => {
    const user = Object.values(users).find(
      u => u.phone === phone && u.password === password && u.role === role
    );
    if (!user) return { success: false, error: 'Invalid credentials' };
    setCurrentUser(user);
    localStorage.setItem('bolo_current_user', user.id);
    if (user.language) setLanguage(user.language);
    setScreen('home');
    return { success: true };
  }, [users]);

  const logout = useCallback(() => {
    setCurrentUser(null);
    localStorage.removeItem('bolo_current_user');
    setScreen('login');
    resetPatientFlow();
  }, []);

  /* ══════════════ DATA FUNCTIONS ══════════════ */

  const updateResponse = useCallback((key, value) => {
    setResponses(prev => ({ ...prev, [key]: value }));
  }, []);

  const saveAudioUrl = useCallback((key, url) => {
    setAudioUrls(prev => ({ ...prev, [key]: url }));
  }, []);

  const addReport = useCallback((report) => {
    setReports(prev => {
      const updated = [report, ...prev];
      saveJSON('bolo_reports', updated);
      return updated;
    });
  }, []);

  const updateReportStatus = useCallback((reportId, status) => {
    setReports(prev => {
      const updated = prev.map(r =>
        r.id === reportId ? { ...r, status } : r
      );
      saveJSON('bolo_reports', updated);
      return updated;
    });
  }, []);

  const updateReportNote = useCallback((reportId, note) => {
    setReports(prev => {
      const updated = prev.map(r =>
        r.id === reportId
          ? { ...r, doctorNote: note, status: 'prescribed' }
          : r
      );
      saveJSON('bolo_reports', updated);
      return updated;
    });
  }, []);

  const resetPatientFlow = useCallback(() => {
    setPatientInfo({ name: '', phone: '' });
    setResponses({ problem: '', symptoms: '', medicines: '', duration: '' });
    setAudioUrls({});
  }, []);

  /* ── Filtered getters ── */
  const getPatientReports = useCallback((patientId) => {
    return reports.filter(r => r.patientId === patientId);
  }, [reports]);

  const getPendingReports = useCallback(() => {
    return reports.filter(r => r.status === 'pending');
  }, [reports]);

  const getReviewedReports = useCallback(() => {
    return reports.filter(r => r.status === 'reviewed' || r.status === 'prescribed');
  }, [reports]);

  return (
    <AppContext.Provider
      value={{
        /* Auth */
        currentUser, users,
        login, register, logout,
        /* Navigation */
        language, setLanguage,
        screen, setScreen,
        /* Patient flow */
        patientInfo, setPatientInfo,
        responses, updateResponse,
        audioUrls, saveAudioUrl,
        /* Reports */
        reports, addReport,
        activeReport, setActiveReport,
        updateReportNote, updateReportStatus,
        resetPatientFlow,
        /* Getters */
        getPatientReports, getPendingReports, getReviewedReports,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
