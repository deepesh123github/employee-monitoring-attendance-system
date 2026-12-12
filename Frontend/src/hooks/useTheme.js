import { createContext, useContext } from 'react';

export const THEME_STORAGE_KEY = 'ems_theme_preference';

export const ThemeContext = createContext(null);

export function getStoredTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in restricted environments.
  }
  return 'light';
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
