/* ─────────────────────────────────────────────
   audioRecorder.js — Shared MediaRecorder helper
   Converts voice recordings into persistent base64
   data URLs playable across devices
   ───────────────────────────────────────────── */

export function pickAudioMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || '';
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export async function createAudioSession({ onComplete, onError }) {
  const chunks = [];
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mimeType = pickAudioMimeType();

  let recorder;
  try {
    recorder = new MediaRecorder(
      stream,
      mimeType ? { mimeType, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 }
    );
  } catch {
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
  }

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onstop = async () => {
    try {
      const blobType = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: blobType });
      if (blob.size > 0) {
        const dataUrl = await blobToDataUrl(blob);
        onComplete?.(dataUrl);
      } else {
        onError?.('empty');
      }
    } catch (err) {
      onError?.(err);
    } finally {
      stream.getTracks().forEach((tr) => tr.stop());
    }
  };

  recorder.start(250);
  return recorder;
}
