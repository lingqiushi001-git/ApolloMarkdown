import React, { useEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';
import type { AppSettings } from '../types';
import { ACCENT_COLORS, CODE_FONTS, READING_FONTS, SURFACE_THEMES } from '../lib/themes';

interface AppearancePopoverProps {
  open: boolean;
  dark: boolean;
  settings: AppSettings;
  onUpdate: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onClose: () => void;
}

export const AppearancePopover: React.FC<AppearancePopoverProps> = ({ open, dark, settings, onUpdate, onClose }) => {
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

  return (
    <div
      ref={ref}
      className="animate-pop fixed right-3 top-[48px] z-50 w-[348px] max-h-[calc(100vh-76px)] overflow-y-auto rounded-2xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-2xl p-4 space-y-4 text-[12.5px] select-none"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[13.5px] font-semibold text-[var(--md-ink)]">外观与排版</h2>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] hover:bg-[color-mix(in_srgb,var(--md-ink)_7%,transparent)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Surface Themes */}
      <div className="space-y-2">
        <div className="text-[11.5px] font-medium text-[var(--md-muted)]">背景主题</div>
        <div className="grid grid-cols-4 gap-1.5">
          {SURFACE_THEMES.map((t) => {
            const active = settings.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onUpdate('theme', t.id)}
                className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border transition-all cursor-pointer ${
                  active
                    ? 'border-[var(--md-accent)] bg-[var(--md-tint)]'
                    : 'border-[var(--md-line)] hover:border-[var(--md-muted)]'
                }`}
              >
                <span
                  className="w-full h-5 rounded-md border border-black/10 block"
                  style={{ background: t.swatchBg }}
                />
                <span className={`text-[11px] truncate max-w-full ${active ? 'text-[var(--md-accent)] font-medium' : 'text-[var(--md-ink)]'}`}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Colors */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-medium text-[var(--md-muted)]">强调色</span>
          <span className="text-[11px] text-[var(--md-muted)]">
            {ACCENT_COLORS.find((a) => a.id === settings.accent)?.label}
          </span>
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
                onClick={() => onUpdate('accent', a.id)}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                  active ? 'scale-110 ring-2 ring-offset-2 ring-[var(--md-accent)] ring-offset-[var(--md-elevated)]' : 'hover:scale-105'
                }`}
                style={{ backgroundColor: color }}
              >
                {active && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-[var(--md-line)]" />

      {/* Reading Fonts */}
      <div className="space-y-2">
        <div className="text-[11.5px] font-medium text-[var(--md-muted)]">阅读字体</div>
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
                    : 'border-[var(--md-line)] text-[var(--md-ink)] hover:border-[var(--md-muted)]'
                }`}
              >
                <div className="text-[12px] font-medium truncate" style={{ fontFamily: f.family }}>
                  {f.label}
                </div>
                <div className="text-[10.5px] opacity-70 truncate">{f.sample}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Code & Editor Font */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium text-[var(--md-muted)]">代码与编辑字体</span>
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

      {/* Typography Sliders */}
      <div className="space-y-3">
        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="text-[var(--md-muted)]">阅读字号</span>
            <span className="text-[var(--md-ink)] font-medium">{settings.size} px</span>
          </div>
          <input
            type="range"
            min={13}
            max={24}
            step={1}
            value={settings.size}
            onChange={(e) => onUpdate('size', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="text-[var(--md-muted)]">编辑区字号</span>
            <span className="text-[var(--md-ink)] font-medium">{settings.editorSize} px</span>
          </div>
          <input
            type="range"
            min={12}
            max={20}
            step={1}
            value={settings.editorSize}
            onChange={(e) => onUpdate('editorSize', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="text-[var(--md-muted)]">行间距</span>
            <span className="text-[var(--md-ink)] font-medium">{settings.leading} 倍</span>
          </div>
          <input
            type="range"
            min={1.4}
            max={2.4}
            step={0.05}
            value={settings.leading}
            onChange={(e) => onUpdate('leading', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between items-center text-[11.5px]">
            <span className="text-[var(--md-muted)]">阅读版宽</span>
            <span className="text-[var(--md-ink)] font-medium">
              {settings.widthMode === 'full' || settings.widthMode === 'adaptive' ? '100% 平铺' : `${settings.width} px`}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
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
                  className={`py-1.5 rounded-lg border text-[11.5px] transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--md-accent)] bg-[var(--md-tint)] text-[var(--md-accent)] font-medium'
                      : 'border-[var(--md-line)] text-[var(--md-ink)] hover:border-[var(--md-muted)]'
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
              className="w-full accent-[var(--md-accent)]"
            />
          )}
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11.5px]">
            <span className="text-[var(--md-muted)]">左右页边距</span>
            <span className="text-[var(--md-ink)] font-medium">{settings.margin} px</span>
          </div>
          <input
            type="range"
            min={16}
            max={72}
            step={4}
            value={settings.margin}
            onChange={(e) => onUpdate('margin', Number(e.target.value))}
            className="w-full accent-[var(--md-accent)]"
          />
        </div>
      </div>
    </div>
  );
};
