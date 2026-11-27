import { useState } from 'react';
import { flushSync } from 'react-dom';

type Theme = 'light' | 'dark';
const STORAGE_KEY = 'wildtrack-theme';

function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* private browsing: the theme just won't persist */
  }
}

type DocWithTransitions = Document & { startViewTransition?: (update: () => void) => unknown };

/**
 * Text toggle between light and dark. index.html applies the saved theme
 * before first paint; switching cross-fades via the View Transitions API,
 * or tweens colors where that API is missing.
 */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const next: Theme = theme === 'dark' ? 'light' : 'dark';

  function toggle() {
    const root = document.documentElement;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as DocWithTransitions;
    const update = () => {
      applyTheme(next);
      flushSync(() => setTheme(next)); // so the new snapshot already shows the new label
    };

    if (reduceMotion) {
      update();
    } else if (doc.startViewTransition) {
      doc.startViewTransition(update);
    } else {
      root.classList.add('theme-fading');
      update();
      window.setTimeout(() => root.classList.remove('theme-fading'), 500);
    }
  }

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`}
      onClick={toggle}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      {next === 'light' ? '○ Light' : '● Dark'}
    </button>
  );
}
