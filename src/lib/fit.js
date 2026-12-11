import { useEffect, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

const typing = () => {
  const el = document.activeElement;
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
};

// The screen height the page must fit: the small viewport (100svh), measured with a hidden probe.
// Unlike window.innerHeight (and dvh), it stays the same while a mobile browser's toolbar shrinks
// and grows on scroll, so a scroll gesture can't push the page to a smaller level.
let probe;
function screenHeight() {
  if (!probe) {
    probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100svh;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
  }
  return probe.offsetHeight || window.innerHeight;
}

const tooTall = (el) => Boolean(el) && el.getBoundingClientRect().height > screenHeight() + 0.5 && !typing();

// Keeps a full-height page on one screen. Returns [level, ref]: put the ref on the page element.
// The level runs from 0 (roomy) to max (tightest). Whenever the window changes size or the page's
// content changes (data arriving, a loader replaced, an entry added), it starts roomy again and
// steps up one level at a time until the page fits. The steps run in layout effects, before the
// browser paints, so the in-between levels are never seen. While a field is focused the
// on-screen keyboard may be squeezing the window, so the level is left alone.
export function useFitToScreen(max = 3, key) {
  const [el, setEl] = useState(null);
  const [fit, setFit] = useState(0);
  // Bumped to force a measuring render, even when the level itself ends up unchanged.
  const [, setTick] = useState(0);

  // After every render: still too tall? Go one level tighter.
  useLayoutEffect(() => {
    if (fit < max && tooTall(el)) setFit(fit + 1);
  });

  useEffect(() => {
    if (!el) return undefined;
    // Observer callbacks run before the next paint; flushSync re-renders (and steps up) right
    // there, so a roomy level that doesn't fit is never painted.
    const refit = () => {
      if (typing()) return;
      flushSync(() => {
        setFit(0);
        setTick((t) => t + 1);
      });
    };
    let size = `${window.innerWidth}x${screenHeight()}`;
    const onResize = () => {
      const next = `${window.innerWidth}x${screenHeight()}`;
      if (next === size) return;
      size = next;
      refit();
    };
    const resized = new ResizeObserver(refit);
    resized.observe(el);
    const changed = new MutationObserver(refit);
    changed.observe(el, { childList: true, subtree: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      resized.disconnect();
      changed.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [el]);

  // A different group starts roomy again.
  useEffect(() => setFit(0), [key]);

  return [fit, setEl];
}
