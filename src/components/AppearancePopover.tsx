import React, { useEffect, useRef } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { DEFAULT_SETTINGS, type AppSettings } from '../types';
import { ACCENT_COLORS, CODE_FONTS, READING_FONTS, SURFACE_THEMES } from '../lib/themes';

interface AppearancePopoverProps {
  open: boolean;
  dark: boolean;
  settings: AppSettings;
  onUpdate: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onReset: () => void;
  onClose: () => void;
}

export const AppearancePopover: React.FC<AppearancePopoverProps> = ({ open, dark, settings, onUpdate, onReset, onClose }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (!target.closest('[aria-label="外观与排版"]')) onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const activeThemeLabel = SURFACE_THEMES.find((t) => t.id === settings.theme)?.label || '';
  const activeAccentLabel = ACCENT_COLORS.find((a) => a.id === settings.accent)?.label || '';

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="外观与排版"
      style={{ boxShadow: 'var(--md-shadow)' }}
      className="animate-pop fixed right-3 top-[48px] z-50 w-[348px] max-h-[calc(100vh-76px)] overflow-y-auto rounded-[14px] bg-[var(--md-elevated)] p-4 space-y-4 text-[12.5px] select-none"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-semibold text-[var(--md-ink)]">外观与排版</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onReset}
            aria-label="重置为默认外观"
            title="重置为默认外观"
            className="inline-flex items-center gap-1 px-2 h-6 rounded-md text-[11px] text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭外观面板"
            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[var(--md-hover)] cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Surface Themes: Miniature Preview Cards (clearly distinguishable in dark & light popovers) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11.5px] font-semibold text-[var(--md-muted)]">
          <span>背景纸面</span>
          <span className="font-normal text-[var(--md-secondary)]">{activeThemeLabel}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {SURFACE_THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdate('theme', t.id)}
                className={`flex flex-col items-center gap-1.5 p-1.5 rounded-[9px] border transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--md-accent)] bg-[var(--md-tint)] text-[var(--md-accent)] font-semibold'
                    : 'border-[var(--md-line)] text-[var(--md-secondary)] hover:border-[var(--md-line-strong)] hover:text-[var(--md-ink)]'
                }`}
              >
                {t.id === 'auto' ? (
                  <span
                    className="w-full h-6 rounded-[5px] border border-neutral-500/30 flex overflow-hidden"
                    style={{ background: 'linear-gradient(135deg, #ffffff 50%, #1a1e24 50%)' }}
                  />
                ) : (
                  <span
                    className="w-full h-6 rounded-[5px] border border-neutral-500/30 flex overflow-hidden"
                    style={{ background: t.bg }}
                  >
                    <span
                      className="w-[28%] h-full border-r border-neutral-500/20 shrink-0"
                      style={{ background: t.side }}
                    />
                    <span className="flex-1 px-1.5 py-1 flex flex-col justify-center gap-[3px]">
                      <span
                        className="block h-[2px] rounded-full opacity-75"
                        style={{ width: '78%', background: t.ink }}
                      />
                      <span
                        className="block h-[2px] rounded-full opacity-60"
                        style={{ width: '54%', background: t.muted }}
                      />
                    </span>
                  </span>
                )}
                <span className="text-[11px] truncate max-w-full leading-none">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Colors */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11.5px] font-semibold text-[var(--md-muted)]">
          <span>强调色</span>
          <span className="font-normal text-[var(--md-secondary)]">{activeAccentLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          {ACCENT_COLORS.map((a) => {
            const active = settings.accent === a.id;
            const color = dark ? a.dark : a.light;
            return (
              <button
                key={a.id}
                type="button"
                title={a.label}
                aria-label={a.label}
                onClick={() => onUpdate('accent', a.id)}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                  active ? 'scale-105' : 'hover:scale-108'
                }`}
                style={{
                  backgroundColor: color,
                  boxShadow: active ? '0 0 0 2px var(--md-elevated), 0 0 0 3.5px var(--md-accent)' : undefined,
                }}
              >
                {active && <Check className="w-3 h-3 text-white drop-shadow" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[var(--md-line)]" />

      {/* Reading Fonts */}
      <div className="space-y-2">
        <div className="text-[11.5px] font-semibold text-[var(--md-muted)]">阅读字体</div>
        <div className="grid grid-cols-3 gap-1.5">
          {READING_FONTS.map((f) => {
            const active = settings.font === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onUpdate('font', f.id)}
                className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--md-accent)] bg-[var(--md-tint)] text-[var(--md-accent)]'
                    : 'border-[var(--md-line)] text-[var(--md-ink)] hover:border-[var(--md-line-strong)]'
                }`}
              >
                <div className="text-[12px] font-medium truncate" style={{ fontFamily: f.family }}>
                  {f.label}
                </div>
                <div className="text-[10.5px] text-[var(--md-muted)] truncate mt-0.5">{f.sample}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Code & Editor Font */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[var(--md-muted)]">代码与编辑字体</span>
        <select
          value={settings.codeFont}
          onChange={(e) => onUpdate('codeFont', e.target.value as AppSettings['codeFont'])}
          className="h-7 px-2 rounded-md border border-[var(--md-line)] bg-[var(--md-bg)] text-[12px] text-[var(--md-ink)] focus:outline-none focus:border-[var(--md-accent)]"
        >
          {CODE_FONTS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </div>

      <div className="border-t border-[var(--md-line)]" />

      {/* Typography Sliders & Width Presets */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex justify-between items-center text-[11.5px]">
            <span className="font-semibold text-[var(--md-muted)]">阅读版宽</span>
            <span className="font-mono tabular-nums text-[var(--md-secondary)]">
              {settings.widthMode === 'full' || settings.widthMode === 'adaptive' ? '100% 平铺' : `${settings.width} px`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'narrow', label: '居中', px: 720 },
                { id: 'wide', label: '宽屏', px: 960 },
                { id: 'ultrawide', label: '超宽', px: 1200 },
                { id: 'full', label: '平铺', px: settings.width },
              ] as const
            ).map((preset) => {
              const active =
                settings.widthMode === preset.id ||
                (preset.id === 'full' && settings.widthMode === 'adaptive') ||
                (preset.id === 'narrow' && settings.widthMode === 'fixed' && settings.width <= 760);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onUpdate('widthMode', preset.id);
                    if (preset.id !== 'full') onUpdate('width', preset.px);
                  }}
                  className={`py-1.5 rounded-[7px] border text-[11.5px] transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--md-accent)] bg-[var(--md-tint)] text-[var(--md-accent)] font-semibold'
                      : 'border-[var(--md-line)] text-[var(--md-secondary)] hover:border-[var(--md-line-strong)] hover:text-[var(--md-ink)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          {settings.widthMode !== 'full' && settings.widthMode !== 'adaptive' && (
            <input
              type="range"
              min={560}
              max={1440}
              step={20}
              value={settings.width}
              onChange={(e) => {
                onUpdate('widthMode', 'custom');
                onUpdate('width', Number(e.target.value));
              }}
              className="w-full accent-[var(--md-accent)] cursor-pointer"
            />
          )}
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="font-semibold text-[var(--md-muted)]">阅读字号</span>
            <span className="font-mono tabular-nums text-[var(--md-secondary)]">{settings.size} px</span>
          </div>
          <input
            type="range"
            min={13}
            max={24}
            step={1}
            value={settings.size}
            onChange={(e) => onUpdate('size', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="font-semibold text-[var(--md-muted)]">编辑区字号</span>
            <span className="font-mono tabular-nums text-[var(--md-secondary)]">{settings.editorSize} px</span>
          </div>
          <input
            type="range"
            min={12}
            max={20}
            step={1}
            value={settings.editorSize}
            onChange={(e) => onUpdate('editorSize', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="font-semibold text-[var(--md-muted)]">行间距</span>
            <span className="font-mono tabular-nums text-[var(--md-secondary)]">{settings.leading} 倍</span>
          </div>
          <input
            type="range"
            min={1.4}
            max={2.4}
            step={0.05}
            value={settings.leading}
            onChange={(e) => onUpdate('leading', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="font-semibold text-[var(--md-muted)]">左右页边距</span>
            <span className="font-mono tabular-nums text-[var(--md-secondary)]">{settings.margin} px</span>
          </div>
          <input
            type="range"
            min={16}
            max={72}
            step={4}
            value={settings.margin}
            onChange={(e) => onUpdate('margin', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)] cursor-pointer"
          />
        </div>
      </div>
    </div>
  );
};
