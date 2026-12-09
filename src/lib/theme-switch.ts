// Switch between light and dark as one smooth, page-wide crossfade.
//
// Several elements (post cards, reaction/bookmark buttons, the newsletter card)
// carry `transition-colors` or similar for their hover effects. Left alone, a
// theme switch animates just those over ~150–200ms while everything else
// changes instantly, so they visibly trail the page. Instead:
//
// 1. Element transitions are suspended for the switch, so every element takes
//    its new colors in the same frame.
// 2. Where the browser supports the View Transitions API, the whole page
//    crossfades from the old theme to the new one (timing lives in the
//    `::view-transition-*(root)` rules in globals.css). Text, borders, icons and
//    images all fade together, so nothing can fall out of step.
// 3. Older browsers, and readers with reduced motion turned on, get the
//    instant switch.
//
// Hover and open/close animations keep working normally afterwards.
export function switchTheme(apply: () => void) {
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => unknown;
  };
  if (!reduceMotion && typeof doc.startViewTransition === "function") {
    doc.startViewTransition(() => applyWithoutTransitions(apply));
  } else {
    applyWithoutTransitions(apply);
  }
}

function applyWithoutTransitions(apply: () => void) {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(style);
  try {
    apply();
  } finally {
    // Reading a computed value forces the style flush, so the new colors are
    // computed while transitions are off.
    void window.getComputedStyle(document.documentElement).color;
    requestAnimationFrame(() => requestAnimationFrame(() => style.remove()));
  }
}
