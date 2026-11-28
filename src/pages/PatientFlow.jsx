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

  useEffect(() => { hasSpokenRef.current = false; }, [step]);

  /* ── Voice fill for text fields ── */
  const voiceFillField = useCallback((setter) => {
    const rec = createRecognition(speechCode);
    if (!rec) return;
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const txt = e.results[0]?.[0]?.transcript || '';
      setter(txt.trim());
    };
    rec.start();
  }, [speechCode]);

  /* ── Start recording ── */
  const startRecording = useCallback(async () => {
    setTranscript('');
    setIsRecording(true);
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.start();
    } catch (err) {
      console.warn('MediaRecorder not available:', err);
    }

    const recognition = createRecognition(speechCode);
    if (recognition) {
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
      recognition.onerror = (e) => console.warn('Recognition error:', e.error);
      recognition.start();
    }
  }, [speechCode]);

  /* ── Stop recording ── */
  const stopRecording = useCallback(() => {
    setIsRecording(false);
    setIsProcessing(true);

    if (recognitionRef.current) {
      recognitionRef.current.stop();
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

    setTimeout(() => { setIsProcessing(false); }, 800);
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
