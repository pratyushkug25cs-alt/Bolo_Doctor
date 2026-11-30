/* ─────────────────────────────────────────────
   firebaseSync.js — Real-time cross-device sync
   using Firebase Realtime Database REST + SSE.
   Falls back cleanly to localStorage if not set.
   ───────────────────────────────────────────── */

const STORAGE_KEY = 'bolo_firebase_url';

function normalizeUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim().replace(/\/+$/, '');
  if (
    !trimmed ||
    trimmed === 'your_firebase_db_url_here' ||
    !trimmed.startsWith('https://')
  ) {
    return '';
  }
  return trimmed;
}

/* Check query param (?db=...) once on load and store in localStorage */
export function initFirebaseUrlFromQuery() {
  try {
    const params = new URLSearchParams(window.location.search);
    const dbParam = normalizeUrl(params.get('db') || '');
    if (dbParam) {
      localStorage.setItem(STORAGE_KEY, dbParam);
      return dbParam;
    }
  } catch {
    /* ignore */
  }
  return getFirebaseUrl();
}

export function getFirebaseUrl() {
  const fromStorage = normalizeUrl(localStorage.getItem(STORAGE_KEY) || '');
  if (fromStorage) return fromStorage;
  return normalizeUrl(import.meta.env.VITE_FIREBASE_DB_URL || '');
}

export function setFirebaseUrl(url) {
  const clean = normalizeUrl(url);
  if (clean) {
    localStorage.setItem(STORAGE_KEY, clean);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
  return clean;
}

export function isCloudSyncEnabled() {
  return !!getFirebaseUrl();
}

async function fbFetch(path, options = {}) {
  const base = getFirebaseUrl();
  if (!base) return null;
  const res = await fetch(`${base}/bolo_doctor${path}.json`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    throw new Error(`Firebase ${res.status}`);
  }
  return res.json();
}

/* ── Users ── */
export async function fetchCloudUsers() {
  try {
    const data = await fbFetch('/users');
    return data && typeof data === 'object' ? data : {};
  } catch (err) {
    console.warn('Cloud users fetch failed:', err.message);
    return null;
  }
}

export async function pushCloudUser(user) {
  if (!user?.id || !isCloudSyncEnabled()) return false;
  try {
    await fbFetch(`/users/${encodeURIComponent(user.id)}`, {
      method: 'PUT',
      body: JSON.stringify(user),
    });
    return true;
  } catch (err) {
    console.warn('Cloud user save failed:', err.message);
    return false;
  }
}

/* ── Reports ── */
export async function fetchCloudReports() {
  try {
    const data = await fbFetch('/reports');
    if (!data || typeof data !== 'object') return [];
    return Object.values(data).sort(
      (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    );
  } catch (err) {
    console.warn('Cloud reports fetch failed:', err.message);
    return null;
  }
}

export async function pushCloudReport(report) {
  if (!report?.id || !isCloudSyncEnabled()) return false;
  try {
    await fbFetch(`/reports/${encodeURIComponent(report.id)}`, {
      method: 'PUT',
      body: JSON.stringify(report),
    });
    return true;
  } catch (err) {
    console.warn('Cloud report save failed:', err.message);
    return false;
  }
}

export async function patchCloudReport(reportId, updates) {
  if (!reportId || !isCloudSyncEnabled()) return false;
  try {
    await fbFetch(`/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return true;
  } catch (err) {
    console.warn('Cloud report patch failed:', err.message);
    return false;
  }
}

export async function deleteCloudReports(reportIds) {
  if (!Array.isArray(reportIds) || !reportIds.length || !isCloudSyncEnabled()) {
    return false;
  }
  try {
    await Promise.all(
      reportIds.map((id) =>
        fbFetch(`/reports/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        })
      )
    );
    return true;
  } catch (err) {
    console.warn('Cloud report delete failed:', err.message);
    return false;
  }
}

/**
 * Subscribe to real-time report updates using Firebase SSE + polling fallback.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeCloudReports(onReports) {
  const base = getFirebaseUrl();
  if (!base) return () => {};

  let stopped = false;
  let source = null;
  let refreshTimer = null;

  const refresh = async () => {
    if (stopped) return;
    const list = await fetchCloudReports();
    if (!stopped && Array.isArray(list)) {
      onReports(list);
    }
  };

  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 250);
  };

  /* Initial fetch */
  refresh();

  /* Server-Sent Events stream from Firebase RTDB */
  try {
    source = new EventSource(`${base}/bolo_doctor/reports.json`);
    source.addEventListener('put', scheduleRefresh);
    source.addEventListener('patch', scheduleRefresh);
    source.onerror = () => {
      /* Fallback polling handles temporary mobile drops */
    };
  } catch {
    /* EventSource unavailable */
  }

  /* Lightweight polling backup for mobile browsers that suspend SSE */
  const pollId = setInterval(() => {
    if (document.visibilityState === 'visible') refresh();
  }, 6000);

  const onVisible = () => {
    if (document.visibilityState === 'visible') refresh();
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    stopped = true;
    clearTimeout(refreshTimer);
    clearInterval(pollId);
    document.removeEventListener('visibilitychange', onVisible);
    if (source) source.close();
  };
}
