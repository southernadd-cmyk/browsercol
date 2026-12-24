import { describe, expect, it, vi } from 'vite-plus/test';
import {
  hubParent,
  initialSwitchPreferences,
  standalonePreferences,
  subscribeSwitchPreferences,
  updateSwitchPreferences,
} from './switch-preferences';

describe('Switch Hub preferences', () => {
  const fakeHub = (path = '/switch/', origin = 'https://example.test') => {
    const postMessage = vi.fn();
    const parent = {
      location: { origin, pathname: path },
      postMessage,
      NarbeScanManager: { getSettings: () => ({ autoScan: false, scanInterval: 4000 }) },
      NarbeVoiceManager: { getSettings: () => ({ voiceName: 'Test voice', ttsEnabled: false }) },
    };
    const target = Object.assign(new EventTarget(), { location: { origin: 'https://example.test' }, parent });
    return { target: target as unknown as Window, parent: parent as unknown as Window, postMessage };
  };

  it('accepts only the same-origin hub path, with standalone defaults otherwise', () => {
    const { target, parent } = fakeHub();
    expect(hubParent(target)).toBe(parent);
    expect(initialSwitchPreferences(target)).toMatchObject({
      autoScan: false,
      scanInterval: 4000,
      ttsEnabled: false,
      voiceName: 'Test voice',
    });
    expect(hubParent(fakeHub('/unrelated/').target)).toBeNull();
    expect(hubParent(fakeHub('/switch/', 'https://other.test').target)).toBeNull();
    expect(initialSwitchPreferences(fakeHub('/other/').target)).toBe(standalonePreferences);
  });

  it('requests all three categories and rejects spoofed messages, duplicate updates and changes after disposal', () => {
    const { target, parent, postMessage } = fakeHub();
    const change = vi.fn();
    const dispose = subscribeSwitchPreferences(initialSwitchPreferences(target), change, target);
    expect(postMessage.mock.calls).toEqual([
      [{ type: 'narbe-scan-settings-request' }, 'https://example.test'],
      [{ type: 'narbe-voice-settings-request' }, 'https://example.test'],
      [{ type: 'switch-hub-display-settings-request' }, 'https://example.test'],
    ]);
    const send = (source: unknown, origin: string, data: unknown) =>
      target.dispatchEvent(Object.assign(new Event('message'), { source, origin, data }));
    const message = { type: 'switch-hub-display-settings-changed', settings: { largeText: true, highlight: 'pink' } };
    send({}, 'https://example.test', message);
    send(parent, 'https://other.test', message);
    expect(change).not.toHaveBeenCalled();
    send(parent, 'https://example.test', message);
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.calls[0]?.[0]).toMatchObject({ largeText: true, highlight: 'pink', scanInterval: 4000 });
    send(parent, 'https://example.test', message);
    expect(change).toHaveBeenCalledTimes(1);
    dispose();
    send(parent, 'https://example.test', { ...message, settings: { largeText: false } });
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('validates each field independently and accepts legacy indexes only without direct values', () => {
    const settings = updateSwitchPreferences(standalonePreferences, 'narbe-scan-settings-changed', {
      scanSpeedIndex: 4,
      inputSensitivityIndex: 2,
      autoScan: false,
      parking: 'auto',
      loopsBeforeParking: 3,
      spaceBrake: 'false',
      waitForSpeech: true,
    });
    expect(settings).toMatchObject({
      scanInterval: 5000,
      inputSensitivity: 200,
      autoScan: false,
      parking: 'auto',
      loopsBeforeParking: 3,
      spaceBrake: true,
      waitForSpeech: true,
    });
    expect(
      updateSwitchPreferences(settings, 'narbe-scan-settings-changed', { scanInterval: -1, scanSpeedIndex: 0 }),
    ).toBe(settings);
    const voice = updateSwitchPreferences(settings, 'narbe-voice-settings-changed', {
      ttsEnabled: true,
      voiceIndex: 10,
      voiceName: 'Example',
      volume: 0.5,
      rate: 0.75,
      pitch: 4,
    });
    expect(voice).toMatchObject({
      ttsEnabled: true,
      voiceIndex: 10,
      voiceName: 'Example',
      volume: 0.5,
      rate: 0.75,
      pitch: 1,
    });
    expect(
      updateSwitchPreferences(voice, 'narbe-voice-settings-changed', { autoScan: true, rate: '2', voiceIndex: 1.5 }),
    ).toBe(voice);
  });
});
