// The Now lines allow inline Markdown links and nothing else (log page spec 5.2).

export type NowPart = string | { text: string; href: string };

const LINK = /\[([^\]]+)\]\((https:\/\/[^\s()]+)\)/g;

/** Splits a Now line into text and `[text](https://...)` links, in order. */
export function inlineLinks(text: string): NowPart[] {
  const parts: NowPart[] = [];
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    parts.push({ text: m[1], href: m[2] });
    at = m.index + m[0].length;
  }
  if (at < text.length || parts.length === 0) parts.push(text.slice(at));
  return parts;
}
