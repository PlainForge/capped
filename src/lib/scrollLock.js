import { useEffect } from 'react';

// Stops the page behind a sheet or popup from scrolling (and from showing its scrollbar).
// Counted, so nested overlays release it only when the last one closes.
let locks = 0;

export function useScrollLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    locks += 1;
    document.documentElement.classList.add('scroll-locked');
    return () => {
      locks -= 1;
      if (!locks) document.documentElement.classList.remove('scroll-locked');
    };
  }, [active]);
}
