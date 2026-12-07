import { AiflMain } from '../aifl/Main';
import { resolveTheme, VisualThemeProvider } from './visual-theme';

export const ThemedFilm: React.FC<{theme?: string; colors?: Record<string,string>; plate?: boolean; bgm?: boolean}> = ({theme, colors, plate = false, bgm = true}) => {
  const selected = resolveTheme(theme);
  return <VisualThemeProvider theme={selected.id} colors={colors}><AiflMain plate={plate} bgm={bgm} /></VisualThemeProvider>;
};
