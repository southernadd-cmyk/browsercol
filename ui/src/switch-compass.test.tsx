// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vite-plus/test';
import { mapGrid, projection } from './projection';
import { SwitchCompass } from './switch-compass';
import { initialSwitchPreferences } from './switch-preferences';

it('points each way as the map goes', () => {
  const html = renderToStaticMarkup(<SwitchCompass prefs={initialSwitchPreferences()} />);
  const points = [...html.matchAll(/data-point="(\w+)".*?<text x="([-\d.]+)" y="([-\d.]+)"/g)];
  expect(points.map((p) => p[1])).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);
  const from = projection.centre(6, 10);
  for (const [, name, x, y] of points) {
    const to = projection.centre(...mapGrid.neighbour(6, 10, name as 'N'));
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    expect(Math.atan2(Number(y), Number(x)), name).toBeCloseTo(angle, 1);
  }
});
