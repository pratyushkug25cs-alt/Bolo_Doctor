/* ─────────────────────────────────────────────
   LoginPage.jsx — Login / Register with voice
   input support for every credential field
   ───────────────────────────────────────────── */

import React, { useState, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, t } from '../utils/languages';
import { bhasini, createRecognition } from '../utils/bhasiniApi';
import { processSpeechText } from '../utils/speechProcessor';

/* ── Tiny mic-input button next to a text field ── */
function VoiceFillButton({ onResult, speechCode, label }) {
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  const toggle = () => {
    if (listening) {
      recRef.current?.stop();
      setListening(false);
      return;
    }
    window.speechSynthesis?.cancel();
    const rec = createRecognition(speechCode || 'en-IN');
    if (!rec) return;
    recRef.current = rec;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const text = e.results[0]?.[0]?.transcript || '';
      onResult(processSpeechText(text.trim(), speechCode?.split('-')[0] || 'en'));
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
    setListening(true);
  };

  return (
    <button
      type="button"
      className={`voice-fill-btn ${listening ? 'listening' : ''}`}
      onClick={toggle}
      title={label || 'Speak to fill'}
    >
      {listening ? '⏹️' : '🎙️'}
    </button>
  );
}

export default function LoginPage() {
  const { login, register, cloudUrl, cloudEnabled, updateCloudUrl } = useApp();

  const [role, setRole] = useState('patient');   // 'patient' | 'doctor'
  const [mode, setMode] = useState('login');     // 'login'   | 'register'
  const [lang, setLang] = useState('hi');
  const [showLangPicker, setShowLangPicker] = useState(false);

  /* form fields */
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /* cloud sync & 1-tap voice STT setup */
  const [showSyncBox, setShowSyncBox] = useState(false);
  const [syncInput, setSyncInput] = useState(cloudUrl || '');
  const [geminiKeyInput, setGeminiKeyInput] = useState(bhasini.geminiApiKey || '');
  const [bhashiniUserInput, setBhashiniUserInput] = useState(bhasini.userId || '');
  const [bhashiniUlcaInput, setBhashiniUlcaInput] = useState(bhasini.ulcaApiKey || '');
  const [sttActive, setSttActive] = useState(bhasini.hasCloudStt);
  const [syncMsg, setSyncMsg] = useState('');

  const labels = t(lang);
  const speechCode = LANGUAGES.find(l => l.code === lang)?.speechCode || 'hi-IN';

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const res = await login(phone.trim(), password, role);
    setSubmitting(false);
    if (!res.success) setError(role === 'patient'
      ? 'गलत फ़ोन नंबर या पासवर्ड / Wrong phone or password'
      : 'Invalid phone or password');
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !phone.trim() || !password.trim()) {
      setError('Please fill all fields / कृपया सभी जानकारी भरें');
      return;
    }
    setSubmitting(true);
    await register(name.trim(), phone.trim(), password, role, lang);
    setSubmitting(false);
  };

  const handleSaveSync = () => {
    const saved = updateCloudUrl(syncInput);
    bhasini.saveConfig({
      geminiApiKey: geminiKeyInput,
      bhasiniUserId: bhashiniUserInput,
      bhasiniUlcaKey: bhashiniUlcaInput,
    });
    setSttActive(bhasini.hasCloudStt);

    if (saved || bhasini.hasCloudStt) {
      setSyncMsg(lang === 'hi'
        ? '✅ सेटिंग्स सेव हो गईं!'
        : '✅ Settings saved!');
    } else {
      setSyncMsg(lang === 'hi'
        ? '⚠️ कृपया सही Firebase URL या Voice API कुंजी डालें'
        : '⚠️ Enter a valid Firebase URL or Voice STT API key');
    }
  };

  const handleCopySyncLink = () => {
    if (!cloudUrl) return;
    const url = `${window.location.origin}${window.location.pathname}?db=${encodeURIComponent(cloudUrl)}`;
    navigator.clipboard?.writeText(url);
    setSyncMsg(lang === 'hi' ? '📋 दूसरे फ़ोन के लिए लिंक कॉपी हो गया!' : '📋 Sync link copied for other phone!');
  };

  /* ── Clean digits from voice (e.g. "nine eight seven six" → numbers) ── */
  const cleanPhone = (txt) => {
    let cleaned = txt.replace(/\s+/g, '');
    /* Hindi digit words → digits */
    const hindiMap = { 'शून्य':'0','एक':'1','दो':'2','तीन':'3','चार':'4',
      'पाँच':'5','पांच':'5','छह':'6','छ:':'6','सात':'7','आठ':'8','नौ':'9' };
    const engMap = { 'zero':'0','one':'1','two':'2','three':'3','four':'4',
      'five':'5','six':'6','seven':'7','eight':'8','nine':'9' };
    Object.entries({ ...hindiMap, ...engMap }).forEach(([w, d]) => {
      cleaned = cleaned.replace(new RegExp(w, 'gi'), d);
    });
    return cleaned.replace(/[^0-9+]/g, '');
  };

  return (
    <div className="page login-page">
      {/* ── Branding ── */}
      <div className="login-brand">
        <span className="logo-icon">🩺</span>
        <h1 className="app-title">Bolo Doctor</h1>
        <p className="app-subtitle">बोलो डॉक्टर</p>
      </div>

      {/* ── Role Tabs ── */}
      <div className="role-tabs">
        <button
          className={`role-tab ${role === 'patient' ? 'active' : ''}`}
          onClick={() => { setRole('patient'); setError(''); }}
        >
          🧑 {lang === 'hi' ? 'मरीज़' : 'Patient'}
        </button>
        <button
          className={`role-tab ${role === 'doctor' ? 'active' : ''}`}
          onClick={() => { setRole('doctor'); setError(''); }}
        >
          👨‍⚕️ {lang === 'hi' ? 'डॉक्टर' : 'Doctor'}
        </button>
      </div>

      {/* ── Language selector (for both roles) ── */}
      <button className="lang-pick-btn" onClick={() => setShowLangPicker(!showLangPicker)}>
        🌐 {LANGUAGES.find(l => l.code === lang)?.name || 'हिन्दी'} ▾
      </button>
      {showLangPicker && (
        <div className="lang-mini-grid">
          {LANGUAGES.map(l => (
            <button key={l.code}
              className={`lang-mini-btn ${lang === l.code ? 'active' : ''}`}
              onClick={() => { setLang(l.code); setShowLangPicker(false); }}
            >{l.name}</button>
          ))}
        </div>
      )}

      {/* ── Mode Tabs ── */}
      <div className="mode-tabs">
        <button
          className={`mode-tab ${mode === 'login' ? 'active' : ''}`}
          onClick={() => { setMode('login'); setError(''); }}
        >
          {lang === 'hi' ? 'लॉगिन' : 'Login'}
        </button>
        <button
          className={`mode-tab ${mode === 'register' ? 'active' : ''}`}
          onClick={() => { setMode('register'); setError(''); }}
        >
          {lang === 'hi' ? 'रजिस्टर' : 'Register'}
        </button>
      </div>

      {/* ── Form ── */}
      <form className="login-form" onSubmit={mode === 'login' ? handleLogin : handleRegister}>
        {mode === 'register' && (
          <div className="field-with-mic">
            <label className="form-label">{labels.name}</label>
            <div className="input-row">
              <input
                type="text" className="form-input"
                placeholder={labels.enterName}
                value={name} onChange={(e) => setName(e.target.value)}
              />
              <VoiceFillButton
                speechCode={speechCode}
                onResult={(txt) => setName(prev => prev ? prev + ' ' + txt : txt)}
                label="Speak your name"
              />
            </div>
          </div>
        )}

        <div className="field-with-mic">
          <label className="form-label">{labels.phone}</label>
          <div className="input-row">
            <input
              type="tel" className="form-input"
              placeholder={labels.enterPhone}
              value={phone} onChange={(e) => setPhone(e.target.value)}
              inputMode="numeric"
            />
            <VoiceFillButton
              speechCode={speechCode}
              onResult={(txt) => setPhone(cleanPhone(txt))}
              label="Speak your phone number"
            />
          </div>
        </div>

        <div className="field-with-mic">
          <label className="form-label">
            {lang === 'hi' ? 'पासवर्ड' : 'Password'}
          </label>
          <div className="input-row">
            <input
              type={showPassword ? 'text' : 'password'} className="form-input"
              placeholder={lang === 'hi' ? 'पासवर्ड डालें' : 'Enter password'}
              value={password} onChange={(e) => setPassword(e.target.value)}
            />
            <button type="button" className="toggle-pwd-btn"
              onClick={() => setShowPassword(p => !p)}
              title={showPassword ? 'Hide' : 'Show'}>
              {showPassword ? '🙈' : '👁️'}
            </button>
            <VoiceFillButton
              speechCode={speechCode}
              onResult={(txt) => setPassword(txt.replace(/\s/g, ''))}
              label="Speak your password"
            />
          </div>
        </div>

        {error && <p className="login-error">⚠️ {error}</p>}

        <button type="submit" className="next-btn" style={{ marginTop: 16 }} disabled={submitting}>
          {submitting
            ? (lang === 'hi' ? 'प्रतीक्षा करें...' : 'Please wait...')
            : mode === 'login'
              ? (lang === 'hi' ? 'लॉगिन करें' : 'Login')
              : (lang === 'hi' ? 'रजिस्टर करें' : 'Register')
          }
        </button>
      </form>

      {/* ── Cloud Sync & 1-Tap Voice Settings ── */}
      <div className="sync-banner-wrap">
        <button
          type="button"
          className="sync-toggle-btn"
          onClick={() => setShowSyncBox(s => !s)}
        >
          {cloudEnabled
            ? `☁️ ${labels.cloudSynced || 'Cloud Sync Active'}`
            : `💾 ${labels.localOnlyMode || 'Local Mode'}`}
          {' · '}
          {sttActive ? '🎙️ 1-Tap STT Ready' : '🎙️ Browser Speech'} ▾
        </button>

        {showSyncBox && (
          <div className="sync-config-box">
            <p className="sync-help">
              {lang === 'hi'
                ? '1) अलग-अलग फ़ोन पर डेटा सिंक के लिए Firebase URL:'
                : '1) Firebase Realtime Database URL (cross-phone sync):'}
            </p>
            <input
              type="url"
              className="form-input"
              style={{ fontSize: '0.8rem', padding: '10px', marginBottom: 10 }}
              placeholder="https://your-project-default-rtdb.firebaseio.com"
              value={syncInput}
              onChange={(e) => setSyncInput(e.target.value)}
            />

            <p className="sync-help">
              {lang === 'hi'
                ? '2) मोबाइल पर एक साथ आवाज़ + लिखावट के लिए Gemini API Key (या Bhashini):'
                : '2) For 1-tap simultaneous audio + text on mobile (Gemini API Key or Bhashini):'}
            </p>
            <input
              type="password"
              className="form-input"
              style={{ fontSize: '0.8rem', padding: '10px', marginBottom: 8 }}
              placeholder="Gemini API Key (AQ... or AIza...)"
              value={geminiKeyInput}
              onChange={(e) => setGeminiKeyInput(e.target.value)}
            />
            <input
              type="text"
              className="form-input"
              style={{ fontSize: '0.8rem', padding: '10px', marginBottom: 8 }}
              placeholder="Bhashini User ID (optional)"
              value={bhashiniUserInput}
              onChange={(e) => setBhashiniUserInput(e.target.value)}
            />
            <input
              type="password"
              className="form-input"
              style={{ fontSize: '0.8rem', padding: '10px' }}
              placeholder="Bhashini ULCA API Key (optional)"
              value={bhashiniUlcaInput}
              onChange={(e) => setBhashiniUlcaInput(e.target.value)}
            />

            <div className="sync-btn-row">
              <button type="button" className="edit-btn" style={{ padding: '10px', fontSize: '0.85rem' }}
                onClick={handleSaveSync}>
                {lang === 'hi' ? 'सेव करें' : 'Save Settings'}
              </button>
              {cloudEnabled && (
                <button type="button" className="edit-btn" style={{ padding: '10px', fontSize: '0.85rem' }}
                  onClick={handleCopySyncLink}>
                  🔗 {lang === 'hi' ? 'लिंक कॉपी करें' : 'Copy Sync Link'}
                </button>
              )}
            </div>
            {syncMsg && <p className="sync-msg">{syncMsg}</p>}
          </div>
        )}
      </div>

      {/* ── Demo credentials hint ── */}
      <div className="demo-hint">
        <p className="demo-title">Demo Accounts:</p>
        <p>🧑 Patient: <strong>9876543210</strong> / <strong>1234</strong></p>
        <p>👨‍⚕️ Doctor: <strong>9876543211</strong> / <strong>1234</strong></p>
      </div>

      {/* ── Disclaimer ── */}
      <div className="disclaimer-banner" style={{ marginTop: 16 }}>
        <span className="disclaimer-icon">ℹ️</span>
        <span>{labels.disclaimer}</span>
      </div>
    </div>
  );
}
