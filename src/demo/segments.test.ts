import {huntList, summarize} from '../models/segments';
import {generateDemo} from './generate';
import {demoSegments} from './segments';

describe('the demo’s KOM hunt', () => {
  it('has records held, some within reach, and best times set on its own activities', () => {
    const today = new Date('2026-12-02T12:00:00Z');
    const {activities} = generateDemo(today);
    const segments = demoSegments(activities, today);
    const summary = summarize(segments);
    const ids = new Set(activities.map(({id}) => id));

    expect(summary.known).toBe(segments.length);
    expect(summary.held).toBeGreaterThan(0);
    expect(summary.within10).toBeGreaterThan(2);
    expect(segments.every(({bestActivity}) => ids.has(bestActivity))).toBe(true);
    expect(
      huntList(segments, {sport: 'Run', terrain: null, length: null, popular: false, held: false}),
    ).not.toHaveLength(0);
    // The same segments on every load.
    expect(demoSegments(activities, today)).toEqual(segments);
  });
});
