import { IconMoon, IconSun } from './AppIcons';
import { useTheme } from '../hooks/useTheme';

function ThemeToggle({ showLabel = true }) {
  const { isDark, toggleTheme } = useTheme();
  const nextModeLabel = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  return (
    <button
      type="button"
      className="theme-toggle-btn"
      onClick={toggleTheme}
      aria-label={nextModeLabel}
      title={nextModeLabel}
      aria-pressed={isDark}
    >
      {isDark ? <IconMoon size={16} /> : <IconSun size={16} />}
      {showLabel && <span className="theme-toggle-label">{isDark ? 'Dark' : 'Light'}</span>}
    </button>
  );
}

export default ThemeToggle;
