import { switchTheme, useTheme } from '../lib/theme';

/** Text toggle between light and dark, shown in the header and sign-in screens. */
export default function ThemeToggle({ className = '' }: { className?: string }) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`}
      onClick={() => switchTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      {next === 'light' ? '○ Light' : '● Dark'}
    </button>
  );
}
