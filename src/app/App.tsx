import { ThemeProvider } from '@/hooks/useTheme';
import { PreferencesProvider } from '@/hooks/usePreferences';
import { AppRoutes } from './routes';

export function App() {
  return (
    <ThemeProvider>
      <PreferencesProvider>
        <AppRoutes />
      </PreferencesProvider>
    </ThemeProvider>
  );
}
