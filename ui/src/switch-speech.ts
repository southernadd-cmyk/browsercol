import { hubParent, type SwitchPreferences } from './switch-preferences';

// Match the hub's index convention (English-compatible voices) and preserve an exact saved name.
export function resolveSwitchVoice(available: readonly SpeechSynthesisVoice[], prefs: SwitchPreferences) {
  const voices = available.filter((voice) => typeof voice.name === 'string');
  const exact = voices.find((voice) => voice.name === prefs.voiceName);
  if (exact) return exact;
  const english = voices.filter(
    (voice) => voice.lang.startsWith('en-') || voice.lang === 'en' || /english/i.test(voice.name),
  );
  const otherEnglish = voices.filter((voice) => voice.lang.startsWith('en'));
  const compatible = english.length ? english : otherEnglish.length ? otherEnglish : voices.slice(0, 1);
  return prefs.voiceName ? compatible[0] : (compatible[prefs.voiceIndex] ?? compatible[0]);
}

// Speak a short highlighted choice through the hub's optional voice bridge, or the device voice.
// The completion timer prevents a missing speech event from blocking all scan input.
export function speakSwitchLabel(label: string, prefs: SwitchPreferences, done: () => void, target: Window = window) {
  if (!prefs.ttsEnabled || !label) {
    done();
    return () => {};
  }
  let active = true;
  let native = false;
  const parent = hubParent(target);
  const hub = parent?.SwitchHubSpeech;
  let borrowed = false;
  const timeout = target.setTimeout(
    () => {
      if (!active) return;
      stop();
      finish();
    },
    Math.max(6000, Math.ceil((label.length * 200) / prefs.rate)),
  );
  function finish() {
    if (!active) return;
    active = false;
    target.clearTimeout(timeout);
    done();
  }
  try {
    borrowed = hub?.version === 1 && hub.speak(target, label, finish);
    if (!borrowed) {
      const engine = target.speechSynthesis;
      if (!engine || typeof SpeechSynthesisUtterance !== 'function') finish();
      else {
        const utterance = new SpeechSynthesisUtterance(label);
        utterance.rate = prefs.rate;
        utterance.pitch = prefs.pitch;
        utterance.volume = prefs.volume;
        const voices = engine.getVoices();
        const preferred = resolveSwitchVoice(voices, prefs);
        if (preferred) utterance.voice = preferred;
        utterance.onend = finish;
        utterance.onerror = finish;
        native = true;
        engine.speak(utterance);
      }
    }
  } catch {
    finish();
  }
  function stop() {
    try {
      if (borrowed) hub?.cancel(target);
      else if (native) target.speechSynthesis.cancel();
    } catch {
      // Disconnection or an unavailable speech engine must not trap scanning.
    }
  }
  return () => {
    if (!active) return;
    active = false;
    target.clearTimeout(timeout);
    stop();
  };
}
