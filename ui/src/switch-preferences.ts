// Browser-side receiver for the documented Switch Game Hub preference protocol.
// It never writes the hub's storage, changes a player profile, or accepts an arbitrary embedding page.
export type Parking = 'off' | 'chosen' | 'auto';
export type Highlight = 'yellow' | 'cyan' | 'white' | 'pink';
export type SwitchPreferences = {
  autoScan: boolean;
  scanInterval: number;
  inputSensitivity: number;
  spaceBrake: boolean;
  waitForSpeech: boolean;
  parking: Parking;
  loopsBeforeParking: number;
  ttsEnabled: boolean;
  voiceIndex: number;
  voiceName: string | null;
  rate: number;
  pitch: number;
  volume: number;
  highContrast: boolean;
  largeText: boolean;
  reducedMotion: boolean;
  highlight: Highlight;
};

export const standalonePreferences: SwitchPreferences = {
  autoScan: true,
  scanInterval: 2000,
  inputSensitivity: 0,
  spaceBrake: true,
  waitForSpeech: false,
  parking: 'off',
  loopsBeforeParking: 2,
  ttsEnabled: false,
  voiceIndex: 0,
  voiceName: null,
  rate: 1,
  pitch: 1,
  volume: 1,
  highContrast: false,
  largeText: false,
  reducedMotion: false,
  highlight: 'yellow',
};

const hubDefaults: SwitchPreferences = {
  ...standalonePreferences,
  inputSensitivity: 50,
  ttsEnabled: true,
  waitForSpeech: true,
};

const scan = 'narbe-scan-settings';
const voice = 'narbe-voice-settings';
const display = 'switch-hub-display-settings';

type HubWindow = Window & {
  NarbeScanManager?: { getSettings: () => unknown };
  NarbeVoiceManager?: { getSettings: () => unknown };
  SwitchHubSpeech?: {
    version: number;
    speak: (caller: Window, text: string, done: () => void) => boolean;
    cancel: (caller: Window) => boolean;
  };
};

export function hubParent(target: Window = window): HubWindow | null {
  try {
    const parent = target.parent as HubWindow;
    if (parent === target || parent.location.origin !== target.location.origin) return null;
    return ['/switch/', '/switch/index.html'].includes(parent.location.pathname) ? parent : null;
  } catch {
    return null;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function allowed<T>(values: readonly T[], candidate: unknown): candidate is T {
  return values.some((value) => value === candidate);
}

function numberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

/** Invalid values and unknown message types leave the previous valid settings intact. */
export function updateSwitchPreferences(previous: SwitchPreferences, type: unknown, value: unknown): SwitchPreferences {
  const data = record(value);
  if (!data) return previous;
  const next = { ...previous };
  if (type === scan + '-changed') {
    for (const key of ['autoScan', 'spaceBrake', 'waitForSpeech'] as const) {
      if (typeof data[key] === 'boolean') next[key] = data[key];
    }
    const intervals = [1000, 2000, 3000, 4000, 5000];
    const sensitivity = [50, 100, 200, 300];
    if (allowed(intervals, data.scanInterval)) next.scanInterval = data.scanInterval;
    else if (!Object.hasOwn(data, 'scanInterval') && allowed([0, 1, 2, 3, 4], data.scanSpeedIndex))
      next.scanInterval = intervals[data.scanSpeedIndex]!;
    if (allowed(sensitivity, data.inputSensitivity)) next.inputSensitivity = data.inputSensitivity;
    else if (!Object.hasOwn(data, 'inputSensitivity') && allowed([0, 1, 2, 3], data.inputSensitivityIndex))
      next.inputSensitivity = sensitivity[data.inputSensitivityIndex]!;
    if (allowed<Parking>(['off', 'chosen', 'auto'], data.parking)) next.parking = data.parking;
    if (allowed([1, 2, 3], data.loopsBeforeParking)) next.loopsBeforeParking = data.loopsBeforeParking;
  } else if (type === voice + '-changed') {
    if (typeof data.ttsEnabled === 'boolean') next.ttsEnabled = data.ttsEnabled;
    if (numberBetween(data.voiceIndex, 0, 999) && Number.isInteger(data.voiceIndex)) next.voiceIndex = data.voiceIndex;
    if (data.voiceName === null || (typeof data.voiceName === 'string' && data.voiceName.length <= 200))
      next.voiceName = data.voiceName;
    if (numberBetween(data.rate, 0.5, 2)) next.rate = data.rate;
    if (numberBetween(data.pitch, 0, 2)) next.pitch = data.pitch;
    if (numberBetween(data.volume, 0, 1)) next.volume = data.volume;
  } else if (type === display + '-changed') {
    for (const key of ['highContrast', 'largeText', 'reducedMotion'] as const) {
      if (typeof data[key] === 'boolean') next[key] = data[key];
    }
    if (allowed<Highlight>(['yellow', 'cyan', 'white', 'pink'], data.highlight)) next.highlight = data.highlight;
  }
  return Object.keys(next).every((key) =>
    Object.is(next[key as keyof SwitchPreferences], previous[key as keyof SwitchPreferences]),
  )
    ? previous
    : next;
}

export function initialSwitchPreferences(target: Window = window): SwitchPreferences {
  const parent = hubParent(target);
  if (!parent) return standalonePreferences;
  let next = hubDefaults;
  try {
    next = updateSwitchPreferences(next, scan + '-changed', parent.NarbeScanManager?.getSettings());
    next = updateSwitchPreferences(next, voice + '-changed', parent.NarbeVoiceManager?.getSettings());
  } catch {
    // The message handshake still works if an older hub does not expose synchronous managers.
  }
  return next;
}

export function subscribeSwitchPreferences(
  initial: SwitchPreferences,
  change: (prefs: SwitchPreferences) => void,
  target: Window = window,
) {
  const parent = hubParent(target);
  if (!parent) return () => {};
  let prefs = initial;
  const origin = target.location.origin;
  const receive = (event: MessageEvent<unknown>) => {
    if (event.source !== parent || event.origin !== origin || hubParent(target) !== parent) return;
    const message = record(event.data);
    if (!message) return;
    const next = updateSwitchPreferences(prefs, message.type, message.settings);
    if (next === prefs) return;
    prefs = next;
    change(next);
  };
  target.addEventListener('message', receive);
  for (const kind of [scan, voice, display]) parent.postMessage({ type: kind + '-request' }, origin);
  return () => target.removeEventListener('message', receive);
}
