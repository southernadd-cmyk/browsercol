export type ScanMode = 'auto' | 'manual';
export type ScanState = Readonly<{
  mode: ScanMode;
  index: number;
  count: number;
  parked: boolean;
  braked: boolean;
  speaking: boolean;
}>;
export type ScanEvent =
  | { type: 'space' | 'enter' | 'tick' | 'park' }
  | { type: 'speech'; active: boolean }
  | { type: 'reset'; count: number }
  | { type: 'mode'; mode: ScanMode; count: number };
export type ScanResult = { state: ScanState; selected: number | null };

export function createScanner(mode: ScanMode, count: number): ScanState {
  return { mode, count: Math.max(0, Math.floor(count)), index: -1, parked: false, braked: false, speaking: false };
}

// Index -1 is a neutral stop. The host owns timing, focus, and key filtering.
export function scan(state: ScanState, event: ScanEvent): ScanResult {
  const result = (next: ScanState = state, selected: number | null = null): ScanResult => ({
    state: next,
    selected,
  });
  const advance = () => result({ ...state, index: state.index + 1 >= state.count ? -1 : state.index + 1 });
  switch (event.type) {
    case 'mode':
      return result(createScanner(event.mode, event.count));
    case 'reset':
      return result({ ...createScanner(state.mode, event.count), speaking: state.speaking });
    case 'speech':
      return result({ ...state, speaking: event.active });
    case 'park':
      return result({ ...state, parked: true, index: -1 });
    case 'tick':
      return state.mode === 'auto' && !state.parked && !state.braked && !state.speaking ? advance() : result();
    case 'space':
      if (state.parked || state.speaking) return result();
      return state.mode === 'manual' ? advance() : result({ ...state, braked: !state.braked });
    case 'enter':
      if (state.speaking) return result();
      if (state.parked) return result({ ...state, parked: false });
      return state.index < 0 ? result() : result({ ...state, index: -1 }, state.index);
  }
}
