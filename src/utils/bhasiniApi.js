/* ─────────────────────────────────────────────
   bhasiniApi.js — Bhashini (Bhasini) API integration
   Falls back to browser Speech API when credentials are absent
   ───────────────────────────────────────────── */

const ULCA_PIPELINE_URL =
  'https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline';
const BHASINI_PIPELINE_ID = '64392f96daac500b55c543cd';

class BhasiniService {
  constructor() {
    this.userId = import.meta.env.VITE_BHASINI_USER_ID || '';
    this.apiKey = import.meta.env.VITE_BHASINI_API_KEY || '';
    this.ulcaApiKey = import.meta.env.VITE_BHASINI_ULCA_API_KEY || '';
    this.isConfigured = !!(this.userId && this.ulcaApiKey &&
      this.userId !== 'your_user_id_here');
    this.pipelineCache = {};
  }

  /* ── Discover pipeline models for a given task + language ── */
  async getPipelineConfig(taskType, sourceLanguage) {
    const cacheKey = `${taskType}_${sourceLanguage}`;
    if (this.pipelineCache[cacheKey]) return this.pipelineCache[cacheKey];

    try {
      const res = await fetch(ULCA_PIPELINE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ulcaApiKey: this.ulcaApiKey,
          userID: this.userId,
        },
        body: JSON.stringify({
          pipelineTasks: [
            { taskType, config: { language: { sourceLanguage } } },
          ],
          pipelineRequestConfig: { pipelineId: BHASINI_PIPELINE_ID },
        }),
      });

      if (!res.ok) throw new Error(`ULCA ${res.status}`);
      const data = await res.json();

      const config = {
        endpoint:
          data.pipelineInferenceAPIEndPoint?.callbackUrl || '',
        authHeader:
          data.pipelineInferenceAPIEndPoint?.inferenceApiKey?.value || '',
        authName:
          data.pipelineInferenceAPIEndPoint?.inferenceApiKey?.name || 'Authorization',
        serviceId:
          data.pipelineResponseConfig?.[0]?.config?.[0]?.serviceId || '',
      };
      this.pipelineCache[cacheKey] = config;
      return config;
    } catch (err) {
      console.warn('Bhasini pipeline discovery failed:', err.message);
      return null;
    }
  }

  /* ── ASR: Speech-to-Text ── */
  async speechToText(audioBase64, languageCode) {
    if (!this.isConfigured) return null;

    const config = await this.getPipelineConfig('asr', languageCode);
    if (!config?.endpoint) return null;

    try {
      const res = await fetch(config.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [config.authName]: config.authHeader,
        },
        body: JSON.stringify({
          pipelineTasks: [
            {
              taskType: 'asr',
              config: {
                language: { sourceLanguage: languageCode },
                serviceId: config.serviceId,
                audioFormat: 'wav',
                samplingRate: 16000,
              },
            },
          ],
          inputData: {
            audio: [{ audioContent: audioBase64 }],
          },
        }),
      });

      if (!res.ok) throw new Error(`ASR ${res.status}`);
      const data = await res.json();
      return data.pipelineResponse?.[0]?.output?.[0]?.source || '';
    } catch (err) {
      console.warn('Bhasini ASR failed:', err.message);
      return null;
    }
  }

  /* ── TTS: Text-to-Speech ── */
  async textToSpeech(text, languageCode, gender = 'female') {
    if (!this.isConfigured) return null;

    const config = await this.getPipelineConfig('tts', languageCode);
    if (!config?.endpoint) return null;

    try {
      const res = await fetch(config.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [config.authName]: config.authHeader,
        },
        body: JSON.stringify({
          pipelineTasks: [
            {
              taskType: 'tts',
              config: {
                language: { sourceLanguage: languageCode },
                serviceId: config.serviceId,
                gender,
              },
            },
          ],
          inputData: {
            input: [{ source: text }],
          },
        }),
      });

      if (!res.ok) throw new Error(`TTS ${res.status}`);
      const data = await res.json();
      const audioContent =
        data.pipelineResponse?.[0]?.audio?.[0]?.audioContent || '';
      if (!audioContent) return null;

      /* Convert base64 audio to a playable blob URL */
      const byteChars = atob(audioContent);
      const byteNums = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNums[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([new Uint8Array(byteNums)], { type: 'audio/wav' });
      return URL.createObjectURL(blob);
    } catch (err) {
      console.warn('Bhasini TTS failed:', err.message);
      return null;
    }
  }
}

/* Singleton */
export const bhasini = new BhasiniService();

/* ─── Browser Speech API fallback helpers ─── */

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

export function createRecognition(speechCode) {
  if (!SpeechRecognition) return null;
  const recognition = new SpeechRecognition();
  recognition.lang = speechCode;
  recognition.interimResults = true;
  recognition.continuous = true;
  recognition.maxAlternatives = 1;
  return recognition;
}

export function speakText(text, speechCode) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) { resolve(); return; }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = speechCode;
    utter.rate = 0.9;
    utter.pitch = 1;

    /* Try to pick a voice that matches the language */
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find(v => v.lang.startsWith(speechCode.split('-')[0]));
    if (match) utter.voice = match;

    utter.onend = resolve;
    utter.onerror = resolve;
    window.speechSynthesis.speak(utter);
  });
}

/* Ensure voices are loaded (Chrome loads them async) */
export function loadVoices() {
  return new Promise((resolve) => {
    const voices = window.speechSynthesis?.getVoices();
    if (voices?.length) { resolve(voices); return; }
    window.speechSynthesis?.addEventListener('voiceschanged', () => {
      resolve(window.speechSynthesis.getVoices());
    });
    setTimeout(() => resolve([]), 2000);
  });
}
