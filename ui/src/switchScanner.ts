import type { Parking } from './switch-preferences';

export type ScanMode = 'auto' | 'manual';
export type ScanOptions = {
  spaceBrake: boolean;
  parking: Parking;
  loopsBeforeParking: number;
};
const defaultOptions: ScanOptions = { spaceBrake: true, parking: 'off', loopsBeforeParking: 2 };

export type ScanState = Readonly<{
  mode: ScanMode;
  index: number;
  count: number;
  parked: boolean;
  braked: boolean;
  speaking: boolean;
  options: ScanOptions;
  loops: number;
}>;
export type ScanEvent =
  | { type: 'space' | 'enter' | 'tick' | 'park' }
  | { type: 'speech'; active: boolean }
  | { type: 'reset'; count: number }
  | { type: 'mode'; mode: ScanMode; count: number; options?: ScanOptions };
export type ScanResult = { state: ScanState; selected: number | null };

export function createScanner(mode: ScanMode, count: number, options: ScanOptions = defaultOptions): ScanState {
  return {
    mode,
    count: Math.max(0, Math.floor(count)),
    index: -1,
    parked: false,
    braked: false,
    speaking: false,
    options,
    loops: 0,
  };
}

// Index -1 is a neutral stop. The host owns timing, focus, and key filtering.
export function scan(state: ScanState, event: ScanEvent): ScanResult {
  const result = (next: ScanState = state, selected: number | null = null): ScanResult => ({
    state: next,
    selected,
  });
  const advance = () => {
    if (state.count === 0) return result();
    const index = state.index + 1 >= state.count ? -1 : state.index + 1;
    const loops = state.loops + (index === -1 ? 1 : 0);
    const parked =
      state.mode === 'auto' && state.options.parking === 'auto' && loops >= state.options.loopsBeforeParking;
    return result({ ...state, index, loops, parked });
  };
  switch (event.type) {
    case 'mode':
      return result(createScanner(event.mode, event.count, event.options ?? state.options));
    case 'reset':
      return result({ ...createScanner(state.mode, event.count, state.options), speaking: state.speaking });
    case 'speech':
      return result({ ...state, speaking: event.active });
    case 'park':
      return result({ ...state, parked: true, index: -1 });
    case 'tick':
      return state.mode === 'auto' && !state.parked && !state.braked && !state.speaking ? advance() : result();
    // Speech holds the next automatic step, never a press: a player may answer before the label is finished.
    case 'space':
      if (state.parked) return result();
      return state.mode === 'manual'
        ? advance()
        : state.options.spaceBrake
          ? result({ ...state, braked: !state.braked })
          : result();
    case 'enter':
      if (state.parked) return result({ ...state, parked: false, loops: 0 });
      return state.index < 0
        ? result()
        : result(
            { ...state, index: -1, loops: 0, parked: state.mode === 'auto' && state.options.parking === 'chosen' },
            state.index,
          );
  }
}
