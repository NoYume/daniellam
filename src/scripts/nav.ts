// The fixed bar: solid after the first scroll, the name docked after the
// hero title, the current section underlined, and on phones the menu.

export function initNav(): void {
  const bar = document.querySelector<HTMLElement>('.bar');
  if (!bar) return;

  const sentinel = document.getElementById('sentinel');
  if (sentinel) new IntersectionObserver(([e]) => bar.classList.toggle('solid', !e.isIntersecting)).observe(sentinel);

  // Pages without a hero (the 404 and Shots pages) show the name from the start.
  const heroName = document.querySelector('.hero-name');
  if (heroName) {
    new IntersectionObserver(([e]) => bar.classList.toggle('docked', !e.isIntersecting), {
      rootMargin: '-64px 0px 0px 0px',
    }).observe(heroName);
  } else {
    bar.classList.add('docked');
  }

  // The scroll spy runs on the homepage only (the page with a hero), so on another page
  // it never clears the mark on that page's own link.
  if (document.querySelector('.hero')) {
    // The bar's links and the menu's rows, both marked.
    const links = [...bar.querySelectorAll<HTMLAnchorElement>('.bar-links a, .menu-rows a')];
    const spy = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          for (const a of links) a.classList.toggle('is-active', a.hash.slice(1) === entry.target.id);
        }
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    document.querySelectorAll('main section, .hero').forEach((section) => spy.observe(section));
  }

  initMenu(bar);
}

// The phone menu: a panel under the bar. While it is open the page holds still and is
// inert (out of reach for Tab and screen readers), and Esc, the dimmed page or a row closes it.
function initMenu(bar: HTMLElement): void {
  const button = bar.querySelector<HTMLButtonElement>('.bar-burger');
  const menu = bar.querySelector<HTMLElement>('#menu');
  const scrim = bar.querySelector<HTMLElement>('.menu-scrim');
  if (!button || !menu || !scrim) return;
  const links = [...menu.querySelectorAll<HTMLAnchorElement>('a')];
  const phone = matchMedia('(max-width: 900px)');

  const html = document.documentElement;
  const set = (open: boolean) => {
    // A narrow desktop window can have a scrollbar that takes up room; the lock hides it,
    // so its width pads the page and the bar instead, and nothing shifts sideways.
    if (open) html.style.setProperty('--scrollbar', `${innerWidth - html.clientWidth}px`);
    bar.classList.toggle('open', open);
    html.classList.toggle('menu-open', open);
    for (const el of document.body.children) if (el !== bar) (el as HTMLElement).inert = open;
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
  };
  const close = (refocus: boolean) => {
    if (!bar.classList.contains('open')) return;
    set(false);
    if (refocus) button.focus();
  };

  button.addEventListener('click', () => {
    if (bar.classList.contains('open')) return close(true);
    set(true);
    links[0]?.focus();
  });
  scrim.addEventListener('click', () => close(true));
  // A row, or the name (it shows while the menu is open), closes the menu; the browser then follows the link.
  const name = bar.querySelector<HTMLAnchorElement>('.bar-name');
  for (const a of name ? [...links, name] : links) a.addEventListener('click', () => close(false));

  document.addEventListener('keydown', (e) => {
    if (!bar.classList.contains('open')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    } else if (e.key === 'Tab') {
      const stops = [button, ...links];
      const at = stops.indexOf(document.activeElement as HTMLAnchorElement);
      const next = at === -1 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
      e.preventDefault();
      stops[next].focus();
    }
  });
  phone.addEventListener('change', (e) => {
    if (!e.matches) close(false);
  });
}
