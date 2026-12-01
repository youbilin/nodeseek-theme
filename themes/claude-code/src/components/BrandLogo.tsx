import { useEffect, useState } from 'preact/hooks';
import type { ClaudeLogoConfig } from '../services/preferences';
import { IconClaudeCodeMark, IconClaudeStarburst, IconTerminal } from './Icons';

const OFFICIAL_NODESEEK_LOGO_URL = '/static/image/favicon/android-chrome-192x192.png';

export interface BrandLogoProps {
  config: ClaudeLogoConfig;
  size?: number;
  showWordmark?: boolean;
  busy?: boolean;
}

/**
 * Customizable Brand Logo for NodeSeek Claude Code.
 * Defaults to the Claude Code Desktop terracotta starburst emblem,
 * and supports built-in presets (including the official NodeSeek logo),
 * custom image URL / uploaded data URL, or custom emoji/monogram badge.
 */
export function BrandLogo({ config, size = 24, showWordmark = true, busy = false }: BrandLogoProps) {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [config.mode, config.customUrl]);

  const renderMark = () => {
    if (config.mode === 'custom-url' && config.customUrl && !imgErr) {
      return (
        <span className="ns-claude-code-logo-mark" style={{ width: size, height: size }}>
          <img
            src={config.customUrl}
            alt={config.brandTitle}
            className="ns-claude-code-logo-img"
            onError={() => setImgErr(true)}
          />
        </span>
      );
    }

    if (config.mode === 'custom-text') {
      return (
        <span
          className="ns-claude-code-logo-mark"
          style={{
            width: size,
            height: size,
            background: config.customBg || '#d97757',
            color: '#faf9f5',
          }}
        >
          <span className="ns-claude-code-logo-text">{config.customText || '✦'}</span>
        </span>
      );
    }

    if (config.mode === 'claude-spark') {
      return (
        <span className="ns-claude-code-logo-mark is-tile" style={{ width: size, height: size }}>
          <IconClaudeStarburst
            size={Math.round(size * 0.78)}
            className={busy ? 'ns-claude-code-spark-busy' : undefined}
          />
        </span>
      );
    }

    if (config.mode === 'terminal') {
      return (
        <span
          className="ns-claude-code-logo-mark"
          style={{
            width: size,
            height: size,
            background: '#d97757',
            color: '#faf9f5',
          }}
        >
          <IconTerminal size={Math.round(size * 0.62)} />
        </span>
      );
    }

    if (config.mode === 'minimal-ns') {
      if (!imgErr) {
        return (
          <span
            className="ns-claude-code-logo-mark is-native-ns"
            style={{ width: size, height: size }}
          >
            <img
              src={OFFICIAL_NODESEEK_LOGO_URL}
              alt={config.brandTitle || 'NodeSeek'}
              className="ns-claude-code-logo-img"
              onError={() => setImgErr(true)}
            />
          </span>
        );
      }
      return (
        <span
          className="ns-claude-code-logo-mark"
          style={{
            width: size,
            height: size,
            background: '#1f1e1d',
            color: '#faf9f5',
            border: '1px solid rgba(217,119,87,0.45)',
          }}
        >
          <span className="ns-claude-code-logo-text" style={{ fontFamily: 'var(--cc-font-mono)', fontSize: 11 }}>
            NS
          </span>
        </span>
      );
    }

    // Default: authentic Claude Code Desktop badge
    return (
      <span className="ns-claude-code-logo-mark" style={{ width: size, height: size }}>
        <IconClaudeCodeMark size={size} className={busy ? 'ns-claude-code-spark-busy' : undefined} />
      </span>
    );
  };

  return (
    <>
      {renderMark()}
      {showWordmark && (
        <>
          <span className="ns-claude-code-brand-name">{config.brandTitle || 'NodeSeek'}</span>
          {config.brandBadge && <span className="ns-claude-code-brand-pill">{config.brandBadge}</span>}
        </>
      )}
    </>
  );
}
