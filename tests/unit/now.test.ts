import { expect, test } from 'bun:test';
import { inlineLinks } from '../../src/lib/now';

test('a Markdown link becomes a link part', () => {
  expect(inlineLinks('Damage-aware robot learning at the [RobIn Lab](https://robin-lab.cs.utexas.edu/)')).toEqual([
    'Damage-aware robot learning at the ',
    { text: 'RobIn Lab', href: 'https://robin-lab.cs.utexas.edu/' },
  ]);
});

test('plain text stays one part', () => {
  expect(inlineLinks('plain')).toEqual(['plain']);
});

test('only https links count; other Markdown stays as typed', () => {
  expect(inlineLinks('[x](javascript:alert(1)) and **bold**')).toEqual(['[x](javascript:alert(1)) and **bold**']);
});

test('two links in one line give five parts, in order', () => {
  expect(inlineLinks('a [B](https://b.example/) c [D](https://d.example/) e')).toEqual([
    'a ',
    { text: 'B', href: 'https://b.example/' },
    ' c ',
    { text: 'D', href: 'https://d.example/' },
    ' e',
  ]);
});
