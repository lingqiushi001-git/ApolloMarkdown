import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AppSettings } from '../types';
import { shortcutLabel } from '../lib/platform';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onUpdate: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, settings, onUpdate, onClose }) => {
  const [imageFolderInput, setImageFolderInput] = useState(settings.imageFolder);

  useEffect(() => {
    setImageFolderInput(settings.imageFolder);
  }, [settings.imageFolder, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-pop w-[460px] max-w-[92vw] rounded-2xl border border-[var(--md-line)] bg-[var(--md-elevated)] shadow-2xl p-5 space-y-4 text-[13px]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--md-ink)]">偏好设置</h2>
            <p className="text-[11.5px] text-[var(--md-muted)]">设置保存在本机，修改即时生效</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--md-muted)] hover:text-[var(--md-ink)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[var(--md-ink)]">保存方式</span>
            <select
              value={settings.save}
              onChange={(e) => onUpdate('save', e.target.value as 'manual' | 'auto')}
              className="h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)]"
            >
              <option value="manual">手动保存 ({shortcutLabel('Mod+S')})</option>
              <option value="auto">自动保存</option>
            </select>
          </div>

          {settings.save === 'auto' && (
            <div className="flex items-center justify-between">
              <span className="text-[var(--md-ink)]">自动保存延迟</span>
              <select
                value={settings.delay}
                onChange={(e) => onUpdate('delay', Number(e.target.value))}
                className="h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)]"
              >
                <option value={1000}>1 秒</option>
                <option value={2000}>2 秒</option>
                <option value={5000}>5 秒</option>
              </select>
            </div>
          )}

          <div className="border-t border-[var(--md-line)]" />

          <div className="flex items-center justify-between">
            <span className="text-[var(--md-ink)]">目录显示方式</span>
            <select
              value={settings.outlineStyle}
              onChange={(e) => onUpdate('outlineStyle', e.target.value as 'sidebar' | 'floating')}
              className="h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)]"
            >
              <option value="sidebar">侧栏停靠（推荐）</option>
              <option value="floating">悬浮卡片</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[var(--md-ink)]">目录位置</span>
            <select
              value={settings.outlinePosition}
              onChange={(e) => onUpdate('outlinePosition', e.target.value as 'left' | 'right')}
              className="h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)]"
            >
              <option value="right">正文右侧（推荐）</option>
              <option value="left">正文左侧</option>
            </select>
          </div>

          <div className="border-t border-[var(--md-line)]" />

          <div className="flex items-center justify-between">
            <span className="text-[var(--md-ink)]">导出背景配色</span>
            <select
              value={String(settings.exportTheme)}
              onChange={(e) => onUpdate('exportTheme', e.target.value === 'true')}
              className="h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)]"
            >
              <option value="false">纯白打印风格</option>
              <option value="true">保持当前背景主题</option>
            </select>
          </div>

          <div className="border-t border-[var(--md-line)]" />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[var(--md-ink)]">图片存放子目录</span>
                <div className="text-[11.5px] text-[var(--md-muted)] mt-0.5">
                  粘贴或拖入的图片保存至文档同级目录下的此子目录
                </div>
              </div>
              <select
                value={['assets', 'images', '.assets'].includes(settings.imageFolder) ? settings.imageFolder : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') onUpdate('imageFolder', e.target.value);
                }}
                className="h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)]"
              >
                <option value="assets">assets/（默认）</option>
                <option value="images">images/</option>
                <option value=".assets">.assets/（隐藏）</option>
                {!['assets', 'images', '.assets'].includes(settings.imageFolder) && (
                  <option value="__custom__">{settings.imageFolder}/（自定义）</option>
                )}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={imageFolderInput}
                placeholder="assets"
                onChange={(e) => {
                  const v = e.target.value.replace(/[/\\:*?"<>|]/g, '').slice(0, 64);
                  setImageFolderInput(v);
                  const trimmed = v.trim();
                  if (trimmed && trimmed !== '.' && trimmed !== '..') {
                    onUpdate('imageFolder', trimmed);
                  }
                }}
                onBlur={() => {
                  const trimmed = imageFolderInput.trim();
                  const fallback = !trimmed || trimmed === '.' || trimmed === '..' ? 'assets' : trimmed;
                  setImageFolderInput(fallback);
                  if (fallback !== settings.imageFolder) onUpdate('imageFolder', fallback);
                }}
                className="flex-1 h-8 px-2.5 rounded-lg border border-[var(--md-line)] bg-[var(--md-bg)] text-[var(--md-ink)] text-[12.5px] font-mono focus:outline-none focus:border-[var(--md-accent)]"
              />
              <span className="text-[12px] text-[var(--md-muted)] shrink-0">/ 相对于文档目录</span>
            </div>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[var(--md-accent)] text-white text-[12.5px] font-medium cursor-pointer hover:opacity-90"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
