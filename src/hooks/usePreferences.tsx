import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTheme } from './useTheme';
import type { AppLanguage, AppPreferences, OcrLanguage, ThemeMode } from '@/types';

const PREFS_STORAGE_KEY = 'docuflow:preferences';

const DEFAULT_PREFERENCES: Omit<AppPreferences, 'updatedAt'> = {
  theme: 'system',
  language: 'en',
  defaultOcrLanguage: 'eng',
};

interface PreferencesContextValue {
  preferences: AppPreferences;
  updatePreferences: (
    patch: Partial<Pick<AppPreferences, 'theme' | 'language' | 'defaultOcrLanguage'>>,
  ) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined);

function readLocalPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      return {
        theme: (['light', 'dark', 'system'].includes(String(parsed.theme))
          ? parsed.theme
          : DEFAULT_PREFERENCES.theme) as ThemeMode,
        language: (['en', 'ar', 'om', 'am'].includes(String(parsed.language))
          ? parsed.language
          : DEFAULT_PREFERENCES.language) as AppLanguage,
        defaultOcrLanguage: (['eng', 'ara', 'orm', 'amh'].includes(
          String(parsed.defaultOcrLanguage),
        )
          ? parsed.defaultOcrLanguage
          : DEFAULT_PREFERENCES.defaultOcrLanguage) as OcrLanguage,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_PREFERENCES, updatedAt: null };
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useTheme();
  const [preferences, setPreferences] = useState<AppPreferences>(() => ({
    ...readLocalPreferences(),
    theme,
  }));

  useEffect(() => {
    setPreferences((prev) => (prev.theme === theme ? prev : { ...prev, theme }));
  }, [theme]);

  const updatePreferences = useCallback(
    (patch: Partial<Pick<AppPreferences, 'theme' | 'language' | 'defaultOcrLanguage'>>) => {
      setPreferences((prev) => {
        const next: AppPreferences = {
          ...prev,
          ...patch,
          updatedAt: new Date().toISOString(),
        };
        try {
          localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Ignore storage errors
        }
        return next;
      });

      if (patch.theme) {
        setTheme(patch.theme);
      }
    },
    [setTheme],
  );

  const value = useMemo(
    () => ({ preferences, updatePreferences }),
    [preferences, updatePreferences],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within a PreferencesProvider');
  }
  return ctx;
}
