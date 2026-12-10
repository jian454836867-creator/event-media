import { useVisualTheme, themePaint } from '../themes/visual-theme';
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';

/** Bright-field cut: a warm-white bloom that flashes over the hard cut. */
export const FlashCut: React.FC<{ duration?: number }> = ({ duration = 10 }) => {
  const theme = useVisualTheme();
  const paperStyle = theme.id === 'ink-press';
  const paint = (css: string) => themePaint(theme, css);

  const frame = useCurrentFrame();
  if (duration <= 0) return null;
  const safeDur = Math.max(1, duration);
  const o = interpolate(frame, [0, safeDur * 0.4, safeDur], [0, paperStyle ? 0.85 : 0.24, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        opacity: o,
        background: paint('radial-gradient(ellipse at 50% 45%, rgba(255,248,235,0.98), rgba(255,244,224,0.55) 55%, transparent 80%)'),
      }}
    />
  );
};
