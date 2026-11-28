export const MAX_AUDIO_BYTES = 2_500_000;
export const MAX_SECONDS = 30;
export function validateRequest(p) {
  if (!p || !['register', 'session', 'submit'].includes(p.action)) throw new Error('Unknown action.');
  if (p.action === 'register') {
    if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 80) throw new Error('Enter a name (up to 80 characters).');
    if (typeof p.invite !== 'string' || p.invite.length < 8 || p.invite.length > 200) throw new Error('Enter your team access code.');
    if (p.consent !== true) throw new Error('Consent is required.');
    if (!/^[a-f0-9-]{36}$/.test(p.registrationKey || '')) throw new Error('Invalid registration key.');
  } else {
    if (!/^SPK-[a-f0-9]{12}$/.test(p.speakerId || '') || !/^[a-f0-9]{64}$/.test(p.token || '')) throw new Error('Invalid speaker credentials.');
  }
  if (p.action === 'submit') {
    if (!/^[a-f0-9-]{36}$/.test(p.recordingId || '') || !/^[A-Za-z0-9_-]{1,60}$/.test(p.promptId || '')) throw new Error('Invalid recording or prompt.');
    if (!Number.isFinite(p.duration) || p.duration < 1 || p.duration > MAX_SECONDS + 1) throw new Error('Record between 1 and 30 seconds.');
    if (!['audio/webm', 'audio/mp4', 'audio/ogg'].includes(p.mime)) throw new Error('Unsupported recording format.');
    if (typeof p.audio !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(p.audio) || p.audio.length % 4 !== 0) throw new Error('Invalid audio data.');
    const size = p.audio.length * 3 / 4 - (p.audio.endsWith('==') ? 2 : p.audio.endsWith('=') ? 1 : 0);
    if (size < 100 || size > MAX_AUDIO_BYTES) throw new Error('Recording is too large or empty. Please retake a shorter clip.');
  }
  return p;
}
