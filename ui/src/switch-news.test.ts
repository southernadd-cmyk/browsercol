import { describe, expect, it } from 'vite-plus/test';
import { frontSays, type Ground, orderNews } from './switch-news';

const ground = {
  w: 2,
  types: [{ name: 'Ocean' }, { name: 'Plains' }],
  tiles: 'AB?B',
  settlements: [{ x: 1, y: 1, name: 'Jamestown' }],
} as unknown as Ground;

describe('what the switch panel says', () => {
  it('says where a move went, and that one did not', () => {
    expect(orderNews(ground, { moving: true, to: [1, 0] })).toBe('Moved to Plains.');
    expect(orderNews(ground, { moving: true, to: [1, 1] })).toBe('Arrived at Jamestown.');
    expect(orderNews(ground, { moving: true, to: [0, 1] })).toBe('Moved.');
    expect(orderNews(ground, { moving: true, to: null })).toBe('Did not move.');
    expect(orderNews(ground, { moving: false, to: null })).toBe('');
  });

  it('says the news before the unit, and whose turn it is', () => {
    const unit = { label: 'Caravel', status: '4 moves' };
    expect(frontSays({ ourTurn: true, news: 'Turn 2, 1493.', unit })).toBe('Turn 2, 1493. Caravel · 4 moves');
    expect(frontSays({ ourTurn: true, news: '', unit: null })).toBe('No units left to move.');
    expect(frontSays({ ourTurn: false, news: 'Moved.', unit })).toBe('Other players are moving.');
  });
});
