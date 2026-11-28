/* ─────────────────────────────────────────────
   PatientFlow.jsx — Multi-step voice recording
   Auto-fills patient info from logged-in user
   ───────────────────────────────────────────── */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { t, getLanguage } from '../utils/languages';
import { bhasini, createRecognition, speakText, loadVoices } from '../utils/bhasiniApi';
import { processSpeechText } from '../utils/speechProcessor';

const QUESTION_KEYS = ['problem', 'symptoms', 'medicines', 'duration'];

function isMobileBrowser() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

function questionLabel(labels, key) {
  const map = {
    problem:   labels.questionProblem,
    symptoms:  labels.questionSymptoms,
    medicines: labels.questionMedicines,
    duration:  labels.questionDuration,
  };
  return map[key] || '';
}

function voicePrompt(labels, key) {
  const map = {
    problem:   labels.voiceAskProblem,
    symptoms:  labels.voiceAskSymptoms,
    medicines: labels.voiceAskMedicines,
    duration:  labels.voiceAskDuration,
  };
  return map[key] || '';
}

export default function PatientFlow() {
  const {
    language, setScreen, currentUser,
    patientInfo, setPatientInfo,
    responses, updateResponse,
    saveAudioUrl, audioUrls,
  } = useApp();

  const labels = t(language);
  const langObj = getLanguage(language);
  const speechCode = langObj.speechCode;

  /* Auto-fill patient info from logged-in user */
  useEffect(() => {
    if (currentUser && currentUser.role === 'patient') {
      setPatientInfo({
        name: currentUser.name || '',
        phone: currentUser.phone || '',
      });
    }
  }, [currentUser, setPatientInfo]);

  /* ── Step management ── */
  const [step, setStep] = useState(0); // 0 = patient info, 1-4 = questions
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [typedText, setTypedText] = useState('');
  const [speechError, setSpeechError] = useState('');

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const hasSpokenRef = useRef(false);

  /* ── AI voice greeting on first question ── */
  useEffect(() => {
    if (step >= 1 && step <= 4 && !hasSpokenRef.current) {
      hasSpokenRef.current = true;
      const questionKey = QUESTION_KEYS[step - 1];
      const prompt = step === 1
        ? labels.voiceGreeting + ' ' + voicePrompt(labels, questionKey)
        : voicePrompt(labels, questionKey);

      (async () => {
        setIsSpeaking(true);
        const audioUrl = await bhasini.textToSpeech(prompt, language);
        if (audioUrl) {
          const audio = new Audio(audioUrl);
          audio.onended = () => setIsSpeaking(false);
          audio.play().catch(() => setIsSpeaking(false));
        } else {
          await loadVoices();
          await speakText(prompt, speechCode);
          setIsSpeaking(false);
        }
      })();
    }
  }, [step]);

  useEffect(() => {
    hasSpokenRef.current = false;
    setSpeechError('');
  }, [step]);

  /* Cleanup mic/TTS on unmount */
  useEffect(() => {
    return () => {
      try { recognitionRef.current?.stop(); } catch {}
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try { mediaRecorderRef.current.stop(); } catch {}
        mediaRecorderRef.current.stream?.getTracks().forEach(tr => tr.stop());
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  /* ── Voice fill for text fields ── */
  const voiceFillField = useCallback((setter) => {
    window.speechSynthesis?.cancel();
    const rec = createRecognition(speechCode);
    if (!rec) return;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const txt = e.results[0]?.[0]?.transcript || '';
      setter(processSpeechText(txt.trim(), language));
    };
    rec.start();
  }, [speechCode, language]);

  /* ── Start recording ── */
  const startRecording = useCallback(async () => {
    /* Stop any AI voice playback first so Android releases audio focus */
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setSpeechError('');
    setTranscript('');
    setIsRecording(true);
    audioChunksRef.current = [];

    const recognition = createRecognition(speechCode);
    const mobile = isMobileBrowser();

    /* On mobile, opening getUserMedia locks the mic in Chrome and blocks
       Google Speech Recognition ("Chrome is recording"). Only capture
       MediaRecorder audio when Bhasini ASR is used or on desktop. */
    if (!recognition || bhasini.isConfigured || !mobile) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data);
        };
        recorder.start();
      } catch (err) {
        console.warn('MediaRecorder not available:', err);
      }
    }

    if (recognition) {
      /* On mobile Android Chrome, continuous=false is far more reliable and
         avoids repeated phrase duplication; desktop supports continuous=true */
      recognition.continuous = !mobile;
      recognitionRef.current = recognition;
      recognition.onresult = (event) => {
        let final = '';
        let interim = '';
        for (let i = 0; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript + ' ';
          } else {
            interim += event.results[i][0].transcript;
          }
        }
        setTranscript(processSpeechText(final + interim, language));
      };
      recognition.onerror = (e) => {
        console.warn('Recognition error:', e.error);
        if (e.error === 'not-allowed') {
          setSpeechError(language === 'hi'
            ? 'माइक्रोफोन की अनुमति नहीं है। कृपया ब्राउज़र सेटिंग्स में अनुमति दें।'
            : 'Microphone permission denied. Please allow mic access in browser settings.');
        } else if (e.error === 'audio-capture') {
          setSpeechError(language === 'hi'
            ? 'माइक्रोफोन उपलब्ध नहीं है। कोई अन्य ऐप बंद करें या नीचे टाइप करें।'
            : 'Microphone busy or unavailable. Close other recording apps or type below.');
        } else if (e.error !== 'aborted' && e.error !== 'no-speech') {
          setSpeechError(language === 'hi'
            ? 'आवाज़ पहचानने में समस्या आई। फिर कोशिश करें या नीचे टाइप करें।'
            : 'Could not recognize speech. Please try again or type below.');
        }
        setIsRecording(false);
        setIsProcessing(false);
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setIsRecording(false);
        setIsProcessing(false);
      };
      try {
        recognition.start();
      } catch (err) {
        console.warn('Recognition start failed:', err);
        setIsRecording(false);
      }
    } else {
      setSpeechError(language === 'hi'
        ? 'इस ब्राउज़र में वॉइस टाइपिंग उपलब्ध नहीं है। कृपया नीचे टाइप करें।'
        : 'Speech recognition is not supported in this browser. Please type below.');
      setIsRecording(false);
    }
  }, [speechCode, language]);

  /* ── Stop recording ── */
  const stopRecording = useCallback(() => {
    setIsRecording(false);
    setIsProcessing(true);

    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        const questionKey = QUESTION_KEYS[step - 1];
        saveAudioUrl(questionKey, url);
        mediaRecorderRef.current.stream?.getTracks().forEach(t => t.stop());
      };
      mediaRecorderRef.current.stop();
    }

    setTimeout(() => { setIsProcessing(false); }, 600);
  }, [step, saveAudioUrl]);

  /* ── Save & advance ── */
  const handleNext = () => {
    if (step === 0) { setStep(1); return; }

    const questionKey = QUESTION_KEYS[step - 1];
    const finalText = transcript.trim() || typedText.trim();
    updateResponse(questionKey, finalText);
    setTranscript('');
    setTypedText('');

    if (step < 4) {
      setStep(step + 1);
    } else {
      const finalResponses = { ...responses, [questionKey]: finalText };
      /* Don't add report here — SummaryPage handles it on confirm */
      setScreen('summary');
    }
  };

  const handleBack = () => {
    if (step === 0) { setScreen('home'); }
    else { setTranscript(''); setTypedText(''); setStep(step - 1); }
  };

  /* ─────── RENDER: Patient Info (step 0) ─────── */
  if (step === 0) {
    return (
      <div className="page patient-info-page">
        <div className="flow-header">
          <button className="back-btn" onClick={handleBack}>← {labels.back}</button>
          <span className="step-counter">{labels.step} 1 {labels.of} 5</span>
        </div>

        <h2 className="question-title">{labels.personalDetails}</h2>

        <div className="info-form">
          <label className="form-label">{labels.name}</label>
          <div className="input-row">
            <input type="text" className="form-input"
              placeholder={labels.enterName} value={patientInfo.name}
              onChange={(e) => setPatientInfo({ ...patientInfo, name: e.target.value })} />
            <button type="button" className="voice-fill-btn"
              onClick={() => voiceFillField((v) => setPatientInfo(p => ({ ...p, name: v })))}>
              🎙️
            </button>
          </div>

          <label className="form-label">{labels.phone}</label>
          <div className="input-row">
            <input type="tel" className="form-input"
              placeholder={labels.enterPhone} value={patientInfo.phone}
              onChange={(e) => setPatientInfo({ ...patientInfo, phone: e.target.value })} />
            <button type="button" className="voice-fill-btn"
              onClick={() => voiceFillField((v) => {
                const digits = v.replace(/[^0-9+]/g, '');
                setPatientInfo(p => ({ ...p, phone: digits }));
              })}>
              🎙️
            </button>
          </div>
        </div>

        <button className="next-btn" onClick={handleNext}
          disabled={!patientInfo.name.trim()}>
          {labels.next} →
        </button>
      </div>
    );
  }

  /* ─────── RENDER: Question screens (steps 1-4) ─────── */
  const questionKey = QUESTION_KEYS[step - 1];

  return (
    <div className="page question-page">
      <div className="flow-header">
        <button className="back-btn" onClick={handleBack}>← {labels.back}</button>
        <span className="step-counter">
          {labels.step} {step + 1} {labels.of} 5
        </span>
      </div>

      <h2 className="question-title">{questionLabel(labels, questionKey)}</h2>

      {isSpeaking && (
        <div className="ai-speaking-indicator">
          <span className="ai-wave">🔊</span> AI is speaking...
        </div>
      )}

      <button
        className={`record-mic-btn ${isRecording ? 'recording' : ''}`}
        onClick={isRecording ? stopRecording : startRecording}
        disabled={isProcessing || isSpeaking}>
        <span className="mic-icon-large">{isRecording ? '⏹️' : '🎙️'}</span>
      </button>
      <p className="mic-status">
        {isRecording ? labels.tapToStop
          : isProcessing ? labels.processing
          : labels.tapToSpeak}
      </p>

      {speechError && (
        <p className="login-error" style={{ width: '100%', marginBottom: 12 }}>
          ⚠️ {speechError}
        </p>
      )}

      {(transcript || isRecording) && (
        <div className="transcript-box">
          <p className="transcript-text">{transcript || '...'}</p>
        </div>
      )}

      <textarea className="text-fallback" placeholder={labels.typeInstead}
        value={typedText} onChange={(e) => setTypedText(e.target.value)} rows={3} />

      <button className="next-btn" onClick={handleNext}
        disabled={isRecording || isProcessing || (!transcript.trim() && !typedText.trim())}>
        {step < 4 ? `${labels.next} →` : `${labels.reviewSummary} →`}
      </button>
    </div>
  );
}
