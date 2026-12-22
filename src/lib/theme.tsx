import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark';
export type FontPreference = 'editorial' | 'system';
export type FontScale = 'default' | 'large' | 'xlarge';

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  fontPref: FontPreference;
  setFontPref: (pref: FontPreference) => void;
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('eduquench-theme');
      if (saved === 'light' || saved === 'dark') return saved;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [fontPref, setFontPrefState] = useState<FontPreference>(() => {
    try {
      return localStorage.getItem('eduquench-font') === 'system' ? 'system' : 'editorial';
    } catch {
      return 'editorial';
    }
  });

  const [fontScale, setFontScaleState] = useState<FontScale>(() => {
    try {
      const saved = localStorage.getItem('eduquench-font-scale');
      if (saved === 'large' || saved === 'xlarge') return saved;
      return 'default';
    } catch {
      return 'default';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0f0f0e' : '#ebeae6');
    }
    try {
      localStorage.setItem('eduquench-theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (fontPref === 'system') {
      root.setAttribute('data-font', 'system');
    } else {
      root.removeAttribute('data-font');
    }
    try {
      localStorage.setItem('eduquench-font', fontPref);
    } catch {
      // Ignore storage errors
    }
  }, [fontPref]);

  useEffect(() => {
    const root = document.documentElement;
    if (fontScale === 'default') {
      root.removeAttribute('data-font-scale');
    } else {
      root.setAttribute('data-font-scale', fontScale);
    }
    try {
      localStorage.setItem('eduquench-font-scale', fontScale);
    } catch {
      // Ignore storage errors
    }
  }, [fontScale]);

  const setTheme = (mode: ThemeMode) => setThemeState(mode);
  const toggleTheme = () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        fontPref,
        setFontPref: setFontPrefState,
        fontScale,
        setFontScale: setFontScaleState,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
