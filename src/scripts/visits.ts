// The footer's visitor line. A tab counts once: the answer is kept in
// sessionStorage, and with storage blocked every load counts.
import type { Visit } from '../lib/api-types';
import { visitText } from '../lib/visit-text';

const KEY = 'visit';

function kept(): Visit | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Visit) : null;
  } catch {
    return null;
  }
}

async function count(): Promise<Visit | null> {
  try {
    const res = await fetch('/api/visit', { method: 'POST' });
    if (!res.ok) return null;
    const v = (await res.json()) as Visit;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(v));
    } catch {}
    return v;
  } catch {
    return null;
  }
}

export async function initVisits(): Promise<void> {
  const el = document.getElementById('visits');
  if (!el) return;
  const v = kept() ?? (await count());
  if (!v || typeof v.count !== 'number') return;
  el.textContent = visitText(v, Date.now());
  el.classList.add('on');
}
