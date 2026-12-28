import { describe, expect, it, vi } from 'vite-plus/test';
import config from '../site/hub.config.json';
import messages from '../../freecol/data/strings/FreeColMessages.properties?raw';
import { award, fatherJoined, landed, mapAwards, sold, type Award } from './hub-awards';

const colonies = (own: number) => ({
  settlements: [{ own: false }, ...Array.from({ length: own }, () => ({ own: true }))],
});

describe('milestones for the hub', () => {
  it('counts a colony as it is founded, not those of a loaded game', () => {
    expect(mapAwards(null, colonies(6))).toEqual([]);
    expect(mapAwards(colonies(0), colonies(1))).toEqual(['first-colony']);
    expect(mapAwards(colonies(4), colonies(5))).toEqual(['five-colonies']);
    expect(mapAwards(colonies(5), colonies(4))).toEqual([]);
  });

  it('knows a landing from a step on land or at sea', () => {
    const m = { w: 3, tiles: 'ABB', types: [{ land: false }, { land: true }] };
    expect(landed(m, [0, 0], [1, 0])).toBe(true);
    expect(landed(m, [1, 0], [2, 0])).toBe(false);
    expect(landed(m, [1, 0], [0, 0])).toBe(false);
  });

  it('knows a sale in Europe from a purchase', () => {
    const log = (...entries: string[][]) => ({ log: { entries } });
    const bought = ['Bought 100 Food at 8', 'Total 800'];
    const sale = ['Sold 100 Food at 1', 'Total 100', 'Tax 0', 'Net 100'];
    expect(sold(null, log(sale))).toBe(false);
    expect(sold(log(), log(bought))).toBe(false);
    expect(sold(log(bought), log(bought, sale))).toBe(true);
  });

  it("knows FreeCol's own words for a founding father who joins", () => {
    const text = /^model\.player\.foundingFatherJoinedCongress=(.*)$/m.exec(messages)![1];
    expect(fatherJoined([{ text: text.replace('%foundingFather%', 'Peter Minuit') }])).toBe(true);
    expect(fatherJoined([{ text: 'The rebels grow.' }])).toBe(false);
  });

  it('tells only the hub, and only of milestones it lists', () => {
    const location = { origin: 'https://example.test', pathname: '/switch/' };
    const postMessage = vi.fn();
    award('first-landing', { location, parent: { location, postMessage } } as unknown as Window);
    expect(postMessage).toHaveBeenCalledWith(
      { type: 'hub-achievement-unlocked', achievementId: 'first-landing' },
      location.origin,
    );
    const silent = vi.fn();
    const alone = { location, postMessage: silent } as unknown as Window & { parent: Window };
    alone.parent = alone;
    award('first-landing', alone);
    expect(silent).not.toHaveBeenCalled();
    const all: Record<Award, true> = {
      'first-landing': true,
      'first-colony': true,
      'five-colonies': true,
      'first-sale': true,
      'first-treaty': true,
      'first-father': true,
    };
    expect(config.achievements.map((a) => a.id).sort()).toEqual(Object.keys(all).sort());
  });

  it('is listed as the hub accepts it, and not shown to players yet', () => {
    expect(config).toMatchObject({ schemaVersion: 1, id: 'browsercol', launchPath: './play/', profileSaves: 1 });
    expect(config.hubs).toEqual({ switch: false, benny: false });
    expect(config.description.length).toBeLessThanOrEqual(200);
  });
});
