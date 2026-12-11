import { useEffect } from 'react';

// Stops the page behind a sheet or popup from scrolling (and from showing its scrollbar).
// Counted, so nested overlays release it only when the last one closes.
// Hiding the scrollbar would widen the page and nudge everything sideways, so the space the
// scrollbar took is put back as padding (only if the browser didn't keep the space itself).
let locks = 0;

export function useScrollLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    locks += 1;
    const html = document.documentElement;
    if (locks === 1) {
      const before = html.clientWidth;
      html.classList.add('scroll-locked');
      const gap = html.clientWidth - before;
      if (gap > 0) html.style.paddingRight = `${gap}px`;
    }
    return () => {
      locks -= 1;
      if (!locks) {
        html.classList.remove('scroll-locked');
        html.style.paddingRight = '';
      }
    };
  }, [active]);
}
