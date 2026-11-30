/* ─────────────────────────────────────────────
   PatientFlow.jsx — Multi-step voice recording
   Auto-fills patient info from logged-in user
   ───────────────────────────────────────────── */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { t, getLanguage } from '../utils/languages';
import { bhasini, createRecognition, speakText, loadVoices } from '../utils/bhasiniApi';
import { processSpeechText } from '../utils/speechProcessor';
import { createAudioSession, blobToWavBase64 } from '../utils/audioRecorder';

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
    flowStep: step, setFlowStep: setStep, goBack,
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
  const [isRecording, setIsRecording] = useState(false);
  const [isVoiceNoteRecording, setIsVoiceNoteRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [typedText, setTypedText] = useState('');
  const [speechError, setSpeechError] = useState('');

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const hasSpokenRef = useRef(false);

  /* ── Reset transient UI & restore saved draft when step changes (supports Back button) ── */
  useEffect(() => {
    hasSpokenRef.current = false;
    setSpeechError('');
    setIsVoiceNoteRecording(false);
    setTranscript('');
    if (step >= 1 && step <= 4) {
      const qKey = QUESTION_KEYS[step - 1];
      const existing = responses?.[qKey] || '';
      const voiceLabel = `(${labels.originalVoiceSaved || 'Voice recording'})`;
      setTypedText(existing === voiceLabel ? '' : existing);
    } else {
      setTypedText('');
    }
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, [step]);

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

  /* ── Helper: start MediaRecorder cleanly (optionally with Cloud STT) ── */
  const beginMediaRecording = useCallback(async (questionKey, withCloudStt = false) => {
    const recorder = await createAudioSession({
      onComplete: async (dataUrl, blob, mimeType) => {
        saveAudioUrl(questionKey, dataUrl);

        if (withCloudStt && bhasini.hasCloudStt) {
          try {
            let text = '';
            let wavBase64 = '';
            if (bhasini.isConfigured || bhasini.geminiApiKey) {
              try {
                wavBase64 = await blobToWavBase64(blob);
              } catch (wavErr) {
                console.warn('WAV encode fallback to raw blob:', wavErr);
              }
            }
            if (bhasini.isConfigured && wavBase64) {
              text = (await bhasini.speechToText(wavBase64, language)) || '';
            }
            if (!text && bhasini.geminiApiKey) {
              text = (await bhasini.transcribeWithGemini(
                wavBase64 || dataUrl,
                wavBase64 ? 'audio/wav' : mimeType,
                langObj.nameEn
              )) || '';
            }
            if (text) {
              setTranscript(processSpeechText(text, language));
            } else {
              const detail = bhasini.lastError ? ` (${bhasini.lastError})` : '';
              setSpeechError(language === 'hi'
                ? `असली आवाज़ सेव हो गई, लेकिन ट्रांसक्रिप्शन नहीं मिला${detail}`
                : `Original voice saved, but transcription failed${detail}`);
            }
          } catch (err) {
            console.warn('Cloud STT failed:', err);
          }
        }
        setIsProcessing(false);
      },
      onError: (err) => {
        setSpeechError(err === 'empty'
          ? (language === 'hi'
              ? 'ऑडियो रिकॉर्डिंग खाली रही। कृपया फिर से बोलकर रोकें।'
              : 'Recorded audio was empty. Please tap record, speak, then tap stop.')
          : (language === 'hi'
              ? 'ऑडियो सेव करने में समस्या आई।'
              : 'Failed to save recorded audio.'));
        setIsProcessing(false);
      },
    });
    mediaRecorderRef.current = recorder;
  }, [saveAudioUrl, language, langObj.nameEn]);

  /* ── Start Speech-to-Text (+ Audio) recording ── */
  const startRecording = useCallback(async () => {
    /* Stop any AI voice playback first so Android releases audio focus */
    window.speechSynthesis?.cancel();
    setIsSpeaking(false);
    setSpeechError('');
    setTranscript('');
    setIsRecording(true);
    audioChunksRef.current = [];

    const questionKey = QUESTION_KEYS[step - 1];

    /* If Bhashini or Gemini STT is configured: 1-tap MediaRecorder ONLY!
       Captures original voice AND transcribes it simultaneously on ALL phones. */
    if (bhasini.hasCloudStt) {
      try {
        await beginMediaRecording(questionKey, true);
      } catch (err) {
        console.warn('MediaRecorder failed:', err);
        setSpeechError(language === 'hi'
          ? 'माइक्रोफोन की अनुमति नहीं मिली।'
          : 'Microphone permission denied or unavailable.');
        setIsRecording(false);
      }
      return;
    }

    const recognition = createRecognition(speechCode);
    const mobile = isMobileBrowser();

    /* Without Cloud STT on mobile, opening getUserMedia locks Chrome's mic
       and blocks Google Speech Services. On desktop, both run together. */
    if (!recognition || !mobile) {
      try {
        await beginMediaRecording(questionKey, false);
      } catch (err) {
        console.warn('MediaRecorder not available:', err);
      }
    }

    if (recognition) {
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
  }, [speechCode, language, step, beginMediaRecording]);

  /* ── Stop Speech-to-Text recording ── */
  const stopRecording = useCallback(() => {
    setIsRecording(false);
    setIsProcessing(true);

    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      /* Cloud STT clears isProcessing inside onComplete/onError */
      if (!bhasini.hasCloudStt) {
        setTimeout(() => { setIsProcessing(false); }, 600);
      }
    } else {
      setTimeout(() => { setIsProcessing(false); }, 600);
    }
  }, []);

  /* ── Dedicated Original Voice Recording (avoids mobile Chrome lock conflict) ── */
  const startVoiceNoteRecording = useCallback(async () => {
    window.speechSynthesis?.cancel();
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
    setIsRecording(false);
    setIsSpeaking(false);
    setSpeechError('');

    const questionKey = QUESTION_KEYS[step - 1];
    try {
      await beginMediaRecording(questionKey);
      setIsVoiceNoteRecording(true);
    } catch (err) {
      console.warn('Voice note recording failed:', err);
      setSpeechError(language === 'hi'
        ? 'असली आवाज़ रिकॉर्ड नहीं हो सकी। कृपया माइक्रोफोन अनुमति जांचें।'
        : 'Could not record original audio. Please check microphone permission.');
      setIsVoiceNoteRecording(false);
    }
  }, [step, beginMediaRecording, language]);

  const stopVoiceNoteRecording = useCallback(() => {
    setIsVoiceNoteRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      setIsProcessing(true);
      mediaRecorderRef.current.stop();
    }
  }, []);

  /* ── Save & advance ── */
  const handleNext = () => {
    if (step === 0) {
      setScreen('patient-flow', { step: 1 });
      return;
    }

    const questionKey = QUESTION_KEYS[step - 1];
    const finalText =
      transcript.trim() ||
      typedText.trim() ||
      (audioUrls?.[questionKey] ? `(${labels.originalVoiceSaved || 'Voice recording'})` : '');
    updateResponse(questionKey, finalText);
    setTranscript('');
    setTypedText('');

    if (step < 4) {
      setStep(step + 1);
    } else {
      /* Don't add report here — SummaryPage handles it on confirm */
      setScreen('summary');
    }
  };

  const handleBack = () => {
    if (!goBack()) {
      if (step === 0) setScreen('home', { replace: true });
      else setStep(step - 1);
    }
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
  const savedVoiceUrl = audioUrls?.[questionKey];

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
        disabled={isProcessing || isSpeaking || isVoiceNoteRecording}>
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

      {/* ── Separate Original Voice Clip for Doctor (visible right below transcript) ── */}
      <div className="voice-note-box">
        <button
          type="button"
          className={`voice-note-btn ${isVoiceNoteRecording ? 'recording' : ''}`}
          onClick={isVoiceNoteRecording ? stopVoiceNoteRecording : startVoiceNoteRecording}
          disabled={isRecording || isProcessing || isSpeaking}
        >
          {isVoiceNoteRecording
            ? `⏹️ ${labels.stopVoiceNote || 'Stop voice recording'}`
            : savedVoiceUrl
              ? `🎙️ ${labels.reRecordVoice || 'Re-record original voice'}`
              : `🎙️ ${labels.recordOriginalVoice || 'Record original voice for doctor'}`}
        </button>

        {savedVoiceUrl && !isVoiceNoteRecording && (
          <div className="audio-player-inline" style={{ marginTop: 10, justifyContent: 'center', flexDirection: 'column' }}>
            <span className="voice-saved-tag">✅ {labels.originalVoiceSaved || 'Original voice saved'}</span>
            <audio controls src={savedVoiceUrl} className="audio-el" />
          </div>
        )}
      </div>

      <textarea className="text-fallback" placeholder={labels.typeInstead}
        value={typedText} onChange={(e) => setTypedText(e.target.value)} rows={3} />

      <button className="next-btn" onClick={handleNext}
        disabled={
          isRecording ||
          isVoiceNoteRecording ||
          isProcessing ||
          (!transcript.trim() && !typedText.trim() && !savedVoiceUrl)
        }>
        {step < 4 ? `${labels.next} →` : `${labels.reviewSummary} →`}
      </button>
    </div>
  );
}
