// Phones fold each Experience entry's bullets behind its Details button. The CSS folds
// them only once this has run, so a page whose script fails to load shows every bullet.

export function initFolds(): void {
  const ex = document.querySelector<HTMLElement>('#experience .ex');
  if (!ex) return;
  for (const button of ex.querySelectorAll<HTMLButtonElement>('.ex-more')) {
    const fold = document.getElementById(button.getAttribute('aria-controls')!);
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      fold?.classList.toggle('open', open);
    });
  }
  ex.classList.add('folds');
}
