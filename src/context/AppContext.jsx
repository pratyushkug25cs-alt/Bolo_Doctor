/* ─────────────────────────────────────────────
   AppContext.jsx — Global state with auth,
   localStorage fallback & Firebase RTDB sync
   ───────────────────────────────────────────── */

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import {
  initFirebaseUrlFromQuery,
  getFirebaseUrl,
  setFirebaseUrl,
  fetchCloudUsers,
  pushCloudUser,
  fetchCloudReports,
  pushCloudReport,
  patchCloudReport,
  deleteCloudReports,
  subscribeCloudReports,
} from '../utils/firebaseSync';

const AppContext = createContext(null);

/* ── LocalStorage helpers ── */
function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('localStorage save warning:', err.message);
  }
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
  /* ── Cloud Sync URL ── */
  const [cloudUrl, setCloudUrlState] = useState(() => initFirebaseUrlFromQuery());
  const cloudEnabled = !!cloudUrl;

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

  /* ── Current screen & browser history navigation ── */
  const initialScreen = currentUser ? 'home' : 'login';
  const [screen, setScreenState] = useState(initialScreen);
  const [flowStep, setFlowStepState] = useState(0);

  /* ── Patient info (for current recording flow) ── */
  const [patientInfo, setPatientInfo] = useState({ name: '', phone: '' });

  /* ── Patient responses (text transcripts) ── */
  const [responses, setResponses] = useState({
    problem: '', symptoms: '', medicines: '', duration: '',
  });

  /* ── Persistent base64 audio data URLs per question ── */
  const [audioUrls, setAudioUrls] = useState({});

  /* ── Reports (synced via Firebase + localStorage) ── */
  const [reports, setReports] = useState(() => loadJSON('bolo_reports', []));

  /* ── Currently viewed report (doctor & patient views) ── */
  const [activeReport, setActiveReportState] = useState(null);
  const [patientReport, setPatientReportState] = useState(null);

  const reportsRef = useRef(reports);
  reportsRef.current = reports;
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const historyDepthRef = useRef(0);
  const navEpochRef = useRef(1);
  const navRef = useRef({
    screen: initialScreen,
    flowStep: 0,
    activeReportId: null,
    patientReportId: null,
  });

  const commitNav = useCallback((nextNav, mode = 'push', resetEpoch = false) => {
    const prevNav = navRef.current;
    const changed =
      prevNav.screen !== nextNav.screen ||
      prevNav.flowStep !== nextNav.flowStep ||
      prevNav.activeReportId !== nextNav.activeReportId ||
      prevNav.patientReportId !== nextNav.patientReportId;

    if (resetEpoch) {
      navEpochRef.current += 1;
      historyDepthRef.current = 0;
    }

    navRef.current = nextNav;
    const stateObj = { boloNav: true, epoch: navEpochRef.current, ...nextNav };

    try {
      if (mode === 'replace') {
        window.history.replaceState(stateObj, '');
        if (nextNav.screen === 'home' || nextNav.screen === 'login') {
          historyDepthRef.current = 0;
        }
      } else if (changed) {
        window.history.pushState(stateObj, '');
        historyDepthRef.current += 1;
      }
    } catch {
      /* ignore history restriction errors */
    }
  }, []);

  useEffect(() => {
    const applyRoot = (targetScreen) => {
      const rootNav = { screen: targetScreen, flowStep: 0, activeReportId: null, patientReportId: null };
      navRef.current = rootNav;
      historyDepthRef.current = 0;
      setScreenState(targetScreen);
      setFlowStepState(0);
      setActiveReportState(null);
      setPatientReportState(null);
      try {
        window.history.replaceState({ boloNav: true, epoch: navEpochRef.current, ...rootNav }, '');
      } catch {}
    };

    try {
      window.history.replaceState({ boloNav: true, epoch: navEpochRef.current, ...navRef.current }, '');
    } catch {
      /* ignore */
    }

    const onPopState = (e) => {
      const st = e.state;
      if (!st || !st.boloNav) return;

      if (!currentUserRef.current && st.screen !== 'login') {
        applyRoot('login');
        return;
      }

      if (currentUserRef.current && (st.screen === 'login' || st.epoch !== navEpochRef.current)) {
        applyRoot('home');
        return;
      }

      historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
      window.speechSynthesis?.cancel();

      const nextScreen = st.screen || 'home';
      const nextStep = typeof st.flowStep === 'number' ? st.flowStep : 0;
      const nextActive = st.activeReportId
        ? (reportsRef.current.find(r => r.id === st.activeReportId) || null)
        : null;
      const nextPatientRpt = st.patientReportId
        ? (reportsRef.current.find(r => r.id === st.patientReportId) || null)
        : null;

      navRef.current = {
        screen: nextScreen,
        flowStep: nextStep,
        activeReportId: nextActive?.id || null,
        patientReportId: nextPatientRpt?.id || null,
      };
      setScreenState(nextScreen);
      setFlowStepState(nextStep);
      setActiveReportState(nextActive);
      setPatientReportState(nextPatientRpt);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const setScreen = useCallback((nextScreen, options = {}) => {
    const resetSubViews = nextScreen === 'home' || nextScreen === 'login';
    const nextStep = typeof options.step === 'number'
      ? options.step
      : (resetSubViews ? 0 : navRef.current.flowStep);
    const nextActiveId = resetSubViews || nextScreen !== 'doctor' ? null : navRef.current.activeReportId;
    const nextPatientId = resetSubViews || nextScreen !== 'patient-dashboard' ? null : navRef.current.patientReportId;

    setScreenState(nextScreen);
    if (nextStep !== navRef.current.flowStep) setFlowStepState(nextStep);
    if (!nextActiveId && navRef.current.activeReportId) setActiveReportState(null);
    if (!nextPatientId && navRef.current.patientReportId) setPatientReportState(null);

    commitNav({
      screen: nextScreen,
      flowStep: nextStep,
      activeReportId: nextActiveId,
      patientReportId: nextPatientId,
    }, options.replace ? 'replace' : 'push', !!options.resetEpoch);
  }, [commitNav]);

  const setFlowStep = useCallback((nextStep, options = {}) => {
    setFlowStepState(nextStep);
    commitNav({
      ...navRef.current,
      flowStep: nextStep,
    }, options.replace ? 'replace' : 'push');
  }, [commitNav]);

  const setActiveReport = useCallback((reportOrUpdater) => {
    if (typeof reportOrUpdater === 'function') {
      setActiveReportState(prev => {
        const next = reportOrUpdater(prev);
        const nextId = next?.id || null;
        if (nextId !== navRef.current.activeReportId) {
          commitNav({ ...navRef.current, activeReportId: nextId }, 'replace');
        }
        return next;
      });
      return;
    }
    const nextId = reportOrUpdater?.id || null;
    const prevId = navRef.current.activeReportId;
    setActiveReportState(reportOrUpdater);
    if (nextId !== prevId) {
      commitNav({ ...navRef.current, activeReportId: nextId }, nextId ? 'push' : 'replace');
    }
  }, [commitNav]);

  const setPatientReport = useCallback((report) => {
    const nextId = report?.id || null;
    const prevId = navRef.current.patientReportId;
    setPatientReportState(report);
    if (nextId !== prevId) {
      commitNav({ ...navRef.current, patientReportId: nextId }, nextId ? 'push' : 'replace');
    }
  }, [commitNav]);

  const goBack = useCallback((fallbackScreen) => {
    window.speechSynthesis?.cancel();
    if (historyDepthRef.current > 0) {
      window.history.back();
      return true;
    }
    if (fallbackScreen) {
      setScreen(fallbackScreen, { replace: true });
    }
    return false;
  }, [setScreen]);

  /* ── Persist to localStorage on change ── */
  useEffect(() => { saveJSON('bolo_users', users); }, [users]);
  useEffect(() => { saveJSON('bolo_reports', reports); }, [reports]);

  /* ── Sync users & real-time reports from Firebase when configured ── */
  useEffect(() => {
    if (!cloudUrl) return;

    fetchCloudUsers().then((cloudUsers) => {
      if (cloudUsers) {
        setUsers(prev => ({ ...SEED_USERS, ...prev, ...cloudUsers }));
      }
    });

    const unsubscribe = subscribeCloudReports((cloudList) => {
      setReports(cloudList);
      setActiveReport(prev => {
        if (!prev) return null;
        return cloudList.find(r => r.id === prev.id) || prev;
      });
    });

    return unsubscribe;
  }, [cloudUrl]);

  const updateCloudUrl = useCallback((url) => {
    const saved = setFirebaseUrl(url);
    setCloudUrlState(saved || getFirebaseUrl());
    return saved;
  }, []);

  const refreshReports = useCallback(async () => {
    if (!cloudUrl) return;
    const cloudList = await fetchCloudReports();
    if (Array.isArray(cloudList)) setReports(cloudList);
  }, [cloudUrl]);

  /* ══════════════ AUTH FUNCTIONS ══════════════ */

  const register = useCallback(async (name, phone, password, role, lang) => {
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
    setScreen('home', { replace: true, resetEpoch: true });
    await pushCloudUser(newUser);
    return { success: true };
  }, [setScreen]);

  const login = useCallback(async (phone, password, role) => {
    let pool = users;
    if (cloudUrl) {
      const cloudUsers = await fetchCloudUsers();
      if (cloudUsers) {
        pool = { ...SEED_USERS, ...users, ...cloudUsers };
        setUsers(pool);
      }
    }
    const user = Object.values(pool).find(
      u => u.phone === phone && u.password === password && u.role === role
    );
    if (!user) return { success: false, error: 'Invalid credentials' };
    setCurrentUser(user);
    localStorage.setItem('bolo_current_user', user.id);
    if (user.language) setLanguage(user.language);
    setScreen('home', { replace: true, resetEpoch: true });
    return { success: true };
  }, [users, cloudUrl, setScreen]);

  const resetPatientFlow = useCallback(() => {
    setPatientInfo({ name: '', phone: '' });
    setResponses({ problem: '', symptoms: '', medicines: '', duration: '' });
    setAudioUrls({});
    setFlowStepState(0);
    navRef.current.flowStep = 0;
  }, []);

  const logout = useCallback(() => {
    setCurrentUser(null);
    localStorage.removeItem('bolo_current_user');
    setActiveReportState(null);
    setPatientReportState(null);
    resetPatientFlow();
    setScreen('login', { replace: true, resetEpoch: true });
  }, [resetPatientFlow, setScreen]);

  /* ══════════════ DATA FUNCTIONS ══════════════ */

  const updateResponse = useCallback((key, value) => {
    setResponses(prev => ({ ...prev, [key]: value }));
  }, []);

  const saveAudioUrl = useCallback((key, url) => {
    setAudioUrls(prev => ({ ...prev, [key]: url }));
  }, []);

  const addReport = useCallback(async (report) => {
    setReports(prev => {
      const updated = [report, ...prev.filter(r => r.id !== report.id)];
      saveJSON('bolo_reports', updated);
      return updated;
    });
    await pushCloudReport(report);
  }, []);

  const updateReportStatus = useCallback(async (reportId, status) => {
    setReports(prev => {
      const updated = prev.map(r =>
        r.id === reportId ? { ...r, status } : r
      );
      saveJSON('bolo_reports', updated);
      return updated;
    });
    await patchCloudReport(reportId, { status });
  }, []);

  const updateReportNote = useCallback(async (reportId, note) => {
    setReports(prev => {
      const updated = prev.map(r =>
        r.id === reportId
          ? { ...r, doctorNote: note, status: 'prescribed' }
          : r
      );
      saveJSON('bolo_reports', updated);
      return updated;
    });
    await patchCloudReport(reportId, { doctorNote: note, status: 'prescribed' });
  }, []);

  const deleteReports = useCallback(async (reportIds) => {
    if (currentUser?.role !== 'doctor' || !Array.isArray(reportIds) || !reportIds.length) {
      return 0;
    }
    const idSet = new Set(reportIds);
    const deletableIds = reports
      .filter(r => idSet.has(r.id) && (r.status === 'reviewed' || r.status === 'prescribed'))
      .map(r => r.id);
    if (!deletableIds.length) return 0;

    const deleteSet = new Set(deletableIds);
    setReports(prev => {
      const next = prev.filter(r => !deleteSet.has(r.id));
      saveJSON('bolo_reports', next);
      return next;
    });
    setActiveReport(prev => (prev && deleteSet.has(prev.id) ? null : prev));
    await deleteCloudReports(deletableIds);
    return deletableIds.length;
  }, [currentUser, reports]);

  /* ── Filtered getters ── */
  const getPatientReports = useCallback((patientId) => {
    return reports.filter(
      r => r.patientId === patientId ||
        (currentUser?.phone && r.patientPhone === currentUser.phone)
    );
  }, [reports, currentUser]);

  const getPendingReports = useCallback(() => {
    return reports.filter(r => r.status === 'pending');
  }, [reports]);

  const getReviewedReports = useCallback(() => {
    return reports.filter(r => r.status === 'reviewed' || r.status === 'prescribed');
  }, [reports]);

  return (
    <AppContext.Provider
      value={{
        /* Cloud sync */
        cloudUrl, cloudEnabled, updateCloudUrl, refreshReports,
        /* Auth */
        currentUser, users,
        login, register, logout,
        /* Navigation */
        language, setLanguage,
        screen, setScreen,
        flowStep, setFlowStep, goBack,
        /* Patient flow */
        patientInfo, setPatientInfo,
        responses, updateResponse,
        audioUrls, saveAudioUrl,
        /* Reports */
        reports, addReport,
        activeReport, setActiveReport,
        patientReport, setPatientReport,
        updateReportNote, updateReportStatus, deleteReports,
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
