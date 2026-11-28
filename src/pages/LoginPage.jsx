/* ─────────────────────────────────────────────
   LoginPage.jsx — Login / Register with voice
   input support for every credential field
   ───────────────────────────────────────────── */

import React, { useState, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, t } from '../utils/languages';
import { createRecognition } from '../utils/bhasiniApi';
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
  const { login, register } = useApp();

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

  const labels = t(lang);
  const speechCode = LANGUAGES.find(l => l.code === lang)?.speechCode || 'hi-IN';

  const handleLogin = (e) => {
    e.preventDefault();
    setError('');
    const res = login(phone.trim(), password, role);
    if (!res.success) setError(role === 'patient'
      ? 'गलत फ़ोन नंबर या पासवर्ड / Wrong phone or password'
      : 'Invalid phone or password');
  };

  const handleRegister = (e) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !phone.trim() || !password.trim()) {
      setError('Please fill all fields / कृपया सभी जानकारी भरें');
      return;
    }
    register(name.trim(), phone.trim(), password, role, lang);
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

        <button type="submit" className="next-btn" style={{ marginTop: 16 }}>
          {mode === 'login'
            ? (lang === 'hi' ? 'लॉगिन करें' : 'Login')
            : (lang === 'hi' ? 'रजिस्टर करें' : 'Register')
          }
        </button>
      </form>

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
