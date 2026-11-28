/* ─────────────────────────────────────────────
   bhasiniApi.js — Speech Recognition & TTS
   Supports:
   1. Bhashini (Bhasini) ASR + TTS (if configured)
   2. Gemini Audio STT (if VITE_GEMINI_API_KEY / saved key set)
   3. Browser Web Speech API fallback (zero keys needed)
   ───────────────────────────────────────────── */

const ULCA_PIPELINE_URL =
  'https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline';
const BHASINI_PIPELINE_ID = '64392f96daac500b55c543cd';
const STT_STORAGE_KEY = 'bolo_stt_config';

function cleanVal(v, placeholder) {
  if (!v || typeof v !== 'string') return '';
  const t = v.trim();
  return !t || t === placeholder ? '' : t;
}

function loadStoredSttConfig() {
  try {
    const raw = localStorage.getItem(STT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

class BhasiniService {
  constructor() {
    this.pipelineCache = {};
    this.lastError = '';
    this.reloadConfig();
  }

  reloadConfig() {
    const stored = loadStoredSttConfig();
    this.userId =
      cleanVal(stored.bhasiniUserId, 'your_user_id_here') ||
      cleanVal(import.meta.env.VITE_BHASINI_USER_ID, 'your_user_id_here');
    this.apiKey =
      cleanVal(stored.bhasiniApiKey, 'your_api_key_here') ||
      cleanVal(import.meta.env.VITE_BHASINI_API_KEY, 'your_api_key_here');
    this.ulcaApiKey =
      cleanVal(stored.bhasiniUlcaKey, 'your_ulca_api_key_here') ||
      cleanVal(import.meta.env.VITE_BHASINI_ULCA_API_KEY, 'your_ulca_api_key_here');
    this.geminiApiKey =
      cleanVal(stored.geminiApiKey, 'your_gemini_api_key_here') ||
      cleanVal(import.meta.env.VITE_GEMINI_API_KEY, 'your_gemini_api_key_here');

    this.isConfigured = !!(this.userId && this.ulcaApiKey);
    this.hasCloudStt = this.isConfigured || !!this.geminiApiKey;
  }

  saveConfig({ bhasiniUserId, bhasiniUlcaKey, bhasiniApiKey, geminiApiKey }) {
    const payload = {
      bhasiniUserId: bhasiniUserId?.trim() || '',
      bhasiniUlcaKey: bhasiniUlcaKey?.trim() || '',
      bhasiniApiKey: bhasiniApiKey?.trim() || '',
      geminiApiKey: geminiApiKey?.trim() || '',
    };
    localStorage.setItem(STT_STORAGE_KEY, JSON.stringify(payload));
    this.pipelineCache = {};
    this.reloadConfig();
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

  /* ── Bhashini ASR: 16kHz WAV base64 -> text ── */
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

  /* ── Gemini Audio Transcription (supports regional + mixed languages) ── */
  async transcribeWithGemini(base64OrDataUrl, mimeType, languageName) {
    this.lastError = '';
    if (!this.geminiApiKey || !base64OrDataUrl) return null;
    const base64 = base64OrDataUrl.includes(',')
      ? base64OrDataUrl.split(',')[1]
      : base64OrDataUrl;
    const cleanMime = (mimeType || 'audio/wav').split(';')[0];

    const models = [
      'gemini-3.8-flash',
      'gemini-flash-latest',
      'gemini-3.7-flash',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
    ];

    const contents = [
      {
        role: 'user',
        parts: [
          {
            text:
              `Transcribe this patient's spoken health recording verbatim in ${languageName || 'the spoken language'}. ` +
              'Keep any mixed English words as spoken. Return ONLY the plain transcription text without quotes or commentary.',
          },
          {
            inlineData: {
              mimeType: cleanMime,
              data: base64,
            },
          },
        ],
      },
    ];

    try {
      for (const model of models) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        let useThinkingZero = true;

        for (let attempt = 0; attempt < 2; attempt++) {
          const payload = useThinkingZero
            ? { contents, generationConfig: { thinkingConfig: { thinkingBudget: 0 } } }
            : { contents };

          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': this.geminiApiKey,
            },
            body: JSON.stringify(payload),
          });

          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            const msg = data?.error?.message || `HTTP ${res.status}`;
            this.lastError = `Gemini ${model} (${res.status}): ${msg}`;

            if (res.status === 400 && useThinkingZero && /thinking/i.test(msg)) {
              useThinkingZero = false;
              continue;
            }
            if (res.status === 404 || res.status === 429 || res.status >= 500) {
              break; // try next model
            }
            throw new Error(this.lastError);
          }

          const parts = data?.candidates?.[0]?.content?.parts || [];
          const text = parts
            .filter((p) => !p.thought && typeof p.text === 'string')
            .map((p) => p.text)
            .join(' ')
            .trim();

          if (text) {
            this.lastError = '';
            return text;
          }

          const reason = data?.candidates?.[0]?.finishReason || 'empty response';
          this.lastError = `Gemini ${model}: ${reason}`;
          break;
        }
      }

      if (this.lastError) throw new Error(this.lastError);
      return '';
    } catch (err) {
      if (!this.lastError) this.lastError = `Gemini: ${err.message}`;
      console.warn('Gemini STT failed:', this.lastError);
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
