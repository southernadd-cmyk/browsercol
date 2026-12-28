// The compass over the map while switch controls are on: which way each direction of the Move choices goes. FreeCol's
// own rose (compass.css) has no letters. It is flattened as the map's tiles are, twice as wide as high, so each point
// aims just where the unit would go; the one being scanned lights up (switch-compass.css).
import type { SwitchPreferences } from './switch-preferences';
import './switch-compass.css';

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** A place on the rose, `r` of the way out from its middle, `eighths` of a turn on from north. */
const place = (r: number, eighths: number): [number, number] => {
  const angle = (eighths * Math.PI) / 4;
  return [Math.round(200 * r * Math.sin(angle)) / 2, Math.round(-100 * r * Math.cos(angle)) / 2];
};

export function SwitchCompass({ prefs }: { prefs: SwitchPreferences }) {
  return (
    <svg
      className="switch-compass"
      viewBox="-104 -62 208 124"
      role="img"
      aria-label="Compass: north is up"
      data-switch-contrast={prefs.highContrast || undefined}
      data-switch-large={prefs.largeText || undefined}
      data-switch-colour={prefs.highlight}
    >
      <ellipse className="back" rx="102" ry="60" />
      {POINTS.map((name, i) => {
        const [x, y] = place(name.length === 1 ? 0.82 : 0.84, i);
        const points = [place(0.6, i), place(0.16, i + 1), [0, 0], place(0.16, i - 1)];
        return (
          <g key={name} data-point={name}>
            <polygon points={points.map((p) => p.join()).join(' ')} />
            <text x={x} y={y}>
              {name}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
