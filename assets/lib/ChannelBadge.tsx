import React from 'react';
import { useHyperFramesAuditProbe } from './HyperFramesLayoutProbe';

export interface ChannelBadgeProps {
  /** 频道名（默认「事件」） */
  name?: string;
  /** 明暗主题，默认 dark */
  theme?: 'dark' | 'paper';
  style?: React.CSSProperties;
}

/**
 * 统一右上角常驻频道角标组件：
 * - 锁定右上角安全区 top: 48, right: 72, zIndex: 70
 * - 位于 EvidenceShot / SourceCredit / 暗角纹理之上，确保 S01–S14 不断档、不被遮挡
 */
export const ChannelBadge: React.FC<ChannelBadgeProps> = ({
  name = '事件',
  theme = 'dark',
  style,
}) => {
  useHyperFramesAuditProbe();
  const label = name.trim();
  if (!label) return null;

  const isPaper = theme === 'paper';

  return (
    <div
      data-hf-overlay="channel-badge"
      style={{
        position: 'absolute',
        top: 48,
        right: 72,
        zIndex: 70,
        padding: '5px 12px',
        borderRadius: 6,
        border: isPaper
          ? '1px solid rgba(20, 24, 31, 0.16)'
          : '1px solid rgba(255, 255, 255, 0.16)',
        background: isPaper
          ? 'rgba(244, 241, 234, 0.78)'
          : 'rgba(18, 20, 24, 0.62)',
        color: isPaper
          ? 'rgba(24, 28, 36, 0.72)'
          : 'rgba(226, 232, 240, 0.72)',
        fontFamily: '"PingFang SC", "Hiragino Sans GB", -apple-system, sans-serif',
        fontSize: 18,
        fontWeight: 600,
        letterSpacing: '0.08em',
        lineHeight: 1.2,
        pointerEvents: 'none',
        ...style,
      }}
    >
      {label}
    </div>
  );
};

ChannelBadge.displayName = 'ChannelBadge';
