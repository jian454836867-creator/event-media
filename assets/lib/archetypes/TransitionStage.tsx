import React, { useMemo, useRef } from 'react';
import { AbsoluteFill, getRemotionEnvironment } from 'remotion';
import { validateArchetypeProps } from '../catalog/validate.ts';
import { isWorkbenchLivePlaying } from '../helpers/resolveAssetSrc';
import { resolveArchetypeTheme, type ArchetypeThemePreset, type ArchetypeThemeTokens } from '../themeTokens';

export interface BaseTransitionProps {
  /** 转场 ID，写入探针定位 */
  readonly shotId: string;
  /** 转场总帧数（典型 14–30f） */
  readonly duration: number;
  /** 遮挡峰值帧（默认居中 duration / 2，用于盖住下方硬切点） */
  readonly cutFrame?: number;
  readonly theme?: ArchetypeThemePreset | Partial<ArchetypeThemeTokens>;
}

export interface TransitionStageProps extends BaseTransitionProps {
  readonly component: string;
  readonly contractProps?: object;
  readonly children: React.ReactNode;
}

/**
 * 编辑部转场轨遮罩统一舞台：
 * - 不画 header / SourceCredit / ChannelBadge，纯透明覆盖在转场轨上只盖硬切接缝
 * - 接入 validateArchetypeProps：预览态标红，渲染态上报 HF_PROPS_CONTRACT
 */
export const TransitionStage: React.FC<TransitionStageProps> = ({
  shotId,
  duration,
  theme,
  component,
  contractProps,
  children,
}) => {
  const tokens = resolveArchetypeTheme(theme);
  const isRendering = getRemotionEnvironment().isRendering;
  const livePlaying = isWorkbenchLivePlaying(isRendering);
  const validationCacheRef = useRef<{
    key: string;
    violations: ReturnType<typeof validateArchetypeProps>;
  } | null>(null);
  const cacheKey = `${component}\0${shotId}\0${duration}`;

  const contractViolations = useMemo(() => {
    if (livePlaying && validationCacheRef.current?.key === cacheKey) {
      return validationCacheRef.current.violations;
    }
    const target = contractProps ?? { shotId, duration };
    const violations = validateArchetypeProps(component, target);
    validationCacheRef.current = { key: cacheKey, violations };
    return violations;
  }, [component, contractProps, shotId, duration, livePlaying, cacheKey]);

  return (
    <AbsoluteFill
      data-hf-transition={component}
      data-hf-shot={shotId}
      style={{
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {children}

      {contractViolations.length > 0 && (
        <div
          aria-hidden="true"
          data-hf-contract-violations={JSON.stringify(contractViolations)}
          style={{ display: 'none' }}
        />
      )}

      {!isRendering && contractViolations.length > 0 && (
        <div
          data-hf-preview-warning="true"
          style={{
            position: 'absolute',
            top: 12,
            left: 16,
            right: 160,
            zIndex: 9999,
            backgroundColor: tokens.danger,
            color: tokens.textPrimary,
            borderRadius: 10,
            padding: '10px 16px',
            fontFamily: tokens.monoFamily,
            fontSize: 16,
            lineHeight: 1.4,
            fontWeight: 600,
          }}
        >
          <div>[转场契约违例 · {contractViolations.length} 项]</div>
          {contractViolations.slice(0, 2).map((v, idx) => (
            <div key={`tcv-${idx}`}>{v.detail}</div>
          ))}
        </div>
      )}
    </AbsoluteFill>
  );
};

TransitionStage.displayName = 'TransitionStage';
