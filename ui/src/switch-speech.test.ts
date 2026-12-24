import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { standalonePreferences } from './switch-preferences';
import { resolveSwitchVoice, speakSwitchLabel } from './switch-speech';

afterEach(() => {
  vi.useRealTimers();
});

describe('switch label speech', () => {
  const enabled = { ...standalonePreferences, ttsEnabled: true, waitForSpeech: true };
  const fakeHub = () => {
    const location = { origin: 'https://example.test', pathname: '/switch/' };
    const speak = vi.fn<(_caller: Window, _text: string, done: () => void) => boolean>(() => true);
    const cancel = vi.fn(() => true);
    const target = {
      location,
      parent: { location, SwitchHubSpeech: { version: 1, speak, cancel } },
      setTimeout,
      clearTimeout,
    } as unknown as Window;
    return { target, speak, cancel };
  };
  it('uses the trusted hub speech bridge and completes exactly once', () => {
    vi.useFakeTimers();
    const { target, speak, cancel } = fakeHub();
    const done = vi.fn();
    const dispose = speakSwitchLabel('Next unit', enabled, done, target);
    expect(speak).toHaveBeenCalledWith(target, 'Next unit', expect.any(Function));
    speak.mock.calls[0]?.[2]();
    vi.advanceTimersByTime(10000);
    dispose();
    expect(done).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
  });
  it('cancels stalled speech and releases scanning after a bounded wait', () => {
    vi.useFakeTimers();
    const { target, speak, cancel } = fakeHub();
    const done = vi.fn();
    speakSwitchLabel('Next unit', enabled, done, target);
    vi.advanceTimersByTime(6000);
    expect(cancel).toHaveBeenCalledWith(target);
    expect(done).toHaveBeenCalledTimes(1);
    speak.mock.calls[0]?.[2]();
    expect(done).toHaveBeenCalledTimes(1);
  });
  it('resolves the same English voice index as the hub and preserves exact legacy names', () => {
    const voices = [
      { name: 'French', lang: 'fr-FR' },
      { name: 'British', lang: 'en-GB' },
      { name: 'American', lang: 'en-US' },
    ] as SpeechSynthesisVoice[];
    expect(resolveSwitchVoice(voices, { ...enabled, voiceIndex: 1 })?.name).toBe('American');
    expect(resolveSwitchVoice(voices, { ...enabled, voiceName: 'French' })?.name).toBe('French');
    expect(resolveSwitchVoice(voices, { ...enabled, voiceName: 'Missing', voiceIndex: 1 })?.name).toBe('British');
  });
  it('does not request speech when the setting is off', () => {
    const { target, speak } = fakeHub();
    const done = vi.fn();
    speakSwitchLabel('Next unit', standalonePreferences, done, target);
    expect(speak).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalledTimes(1);
  });
});
