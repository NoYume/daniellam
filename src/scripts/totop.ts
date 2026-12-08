// The Shots page's back-to-top button: it shows once the page's heading and trip list
// have scrolled away, and a click goes back up and puts focus at the start of the page.

export function initToTop(): void {
  const button = document.querySelector<HTMLButtonElement>('.to-top');
  const head = document.querySelector('.sh-head');
  const main = document.getElementById('main');
  if (!button || !head || !main) return;

  new IntersectionObserver(([e]) => button.classList.toggle('shown', !e.isIntersecting)).observe(head);

  button.addEventListener('click', () => {
    // The page's smooth scrolling applies, and turns instant under reduced motion.
    scrollTo({ top: 0 });
    main.focus({ preventScroll: true });
  });
}
