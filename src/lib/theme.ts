import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

export type Theme = 'light' | 'dark';
const STORAGE_KEY = 'wildtrack-theme';

function read(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

/** Re-render whenever <html data-theme> changes, so every toggle stays in sync. */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, read, () => 'dark');
}

type DocWithTransitions = Document & { startViewTransition?: (update: () => void) => unknown };

/**
 * Switch theme and remember it. Cross-fades with the View Transitions API,
 * tweens colors where that API is missing, and is instant for reduced motion.
 * (index.html applies the saved theme before first paint.)
 */
export function switchTheme(next: Theme) {
  const root = document.documentElement;
  if (read() === next) return;
  const apply = () => {
    flushSync(() => {
      root.dataset.theme = next;
    });
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* private browsing: the theme just won't persist */
    }
  };

  const doc = document as DocWithTransitions;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply();
  } else if (doc.startViewTransition) {
    doc.startViewTransition(apply);
  } else {
    root.classList.add('theme-fading');
    apply();
    window.setTimeout(() => root.classList.remove('theme-fading'), 500);
  }
}
