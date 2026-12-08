import { expect, test } from 'bun:test';
import { captionText, formatMonth, formatWhen, photoCount } from '../../src/lib/shots';

test('formatMonth writes the month out', () => {
  expect(formatMonth('2026-03')).toBe('March 2026');
  expect(formatMonth('2025-12')).toBe('December 2025');
  expect(formatMonth('2024-01')).toBe('January 2024');
});

test('formatWhen writes one month, or the months a trip spans', () => {
  expect(formatWhen('2026-05')).toBe('May 2026');
  expect(formatWhen('2026-05', '2026-05')).toBe('May 2026');
  expect(formatWhen('2024-07', '2024-06')).toBe('June - July 2024');
  expect(formatWhen('2026-06', '2025-09')).toBe('September 2025 - June 2026');
});

test('photoCount says photo or photos', () => {
  expect(photoCount(1)).toBe('1 photo');
  expect(photoCount(6)).toBe('6 photos');
});

test('captionText joins the caption and the credit', () => {
  expect(captionText({ caption: 'Shinjuku on a rainy night', credit: 'Pema G. Lama' })).toBe('Shinjuku on a rainy night. Photo: Pema G. Lama');
  expect(captionText({ caption: 'Shinjuku on a rainy night' })).toBe('Shinjuku on a rainy night');
  expect(captionText({ credit: 'Pema G. Lama' })).toBe('Photo: Pema G. Lama');
  expect(captionText({})).toBeUndefined();
});
