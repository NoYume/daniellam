import { describe, expect, test } from 'bun:test';
import { timeAgo, visitText } from '../../src/lib/visit-text';

const now = 10_000_000_000;
const ago = (ms: number) => now - ms;

describe('timeAgo', () => {
  test('steps from just now to minutes, hours and days, floored', () => {
    expect(timeAgo(59_999)).toBe('just now');
    expect(timeAgo(60_000)).toBe('1m ago');
    expect(timeAgo(3_599_999)).toBe('59m ago');
    expect(timeAgo(3_600_000)).toBe('1h ago');
    expect(timeAgo(86_399_999)).toBe('23h ago');
    expect(timeAgo(86_400_000)).toBe('1d ago');
    expect(timeAgo(2.5 * 86_400_000)).toBe('2d ago');
  });

  test('a time in the future is just now', () => {
    expect(timeAgo(-5000)).toBe('just now');
  });
});

describe('visitText', () => {
  test('names the count and where the last visitor was', () => {
    expect(visitText({ count: 523, previous: { city: 'Austin', country: 'US', at: ago(6 * 60_000) } }, now)).toBe(
      "you're visitor no. 523 · someone was here 6m ago from austin, us",
    );
  });

  test('the first visitor has no one before them', () => {
    expect(visitText({ count: 1, previous: null }, now)).toBe("you're visitor no. 1");
  });

  test('formats big counts with commas', () => {
    expect(visitText({ count: 1204, previous: null }, now)).toBe("you're visitor no. 1,204");
  });

  test('drops the city, then the place, when they are unknown', () => {
    expect(visitText({ count: 523, previous: { city: null, country: 'US', at: ago(6 * 60_000) } }, now)).toBe(
      "you're visitor no. 523 · someone was here 6m ago from us",
    );
    expect(visitText({ count: 523, previous: { city: null, country: null, at: ago(6 * 60_000) } }, now)).toBe(
      "you're visitor no. 523 · someone was here 6m ago",
    );
  });

  test('just now has no "ago"', () => {
    expect(visitText({ count: 523, previous: { city: 'Austin', country: 'US', at: ago(5000) } }, now)).toBe(
      "you're visitor no. 523 · someone was here just now from austin, us",
    );
  });
});
