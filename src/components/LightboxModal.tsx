import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface LightboxPayload {
  kind: 'image' | 'svg';
  src?: string;
  alt?: string;
  svgHtml?: string;
}

interface LightboxModalProps {
  payload: LightboxPayload | null;
  onClose: () => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({ payload, onClose }) => {
  const [scale, setScale] = useState(1);
  const boxRef = useRef<HTMLDivElement>(null);

  const safeSvgHtml = useMemo(() => {
    if (payload?.kind !== 'svg' || !payload.svgHtml) return '';
    return DOMPurify.sanitize(payload.svgHtml, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ['foreignObject'],
      ADD_ATTR: ['xmlns'],
    });
  }, [payload]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !payload) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setScale((s) => Math.max(0.4, Math.min(4, +(s + (e.deltaY < 0 ? 0.12 : -0.12)).toFixed(2))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [payload]);

  useEffect(() => {
    setScale(1);
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setScale((s) => Math.min(4, +(s + 0.25).toFixed(2)));
      if (e.key === '-') setScale((s) => Math.max(0.4, +(s - 0.25).toFixed(2)));
      if (e.key === '0') setScale(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [payload, onClose]);

  if (!payload) return null;

  return (
    <div
      ref={boxRef}
      className="fixed inset-0 z-[80] flex flex-col bg-black/75 backdrop-blur-xs select-none"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Controls */}
      <div className="flex items-center justify-between px-4 py-3 text-white/90 text-[12.5px]">
        <span className="truncate max-w-[50vw] opacity-80">{payload.alt || (payload.kind === 'svg' ? 'Mermaid 图表预览' : '图片预览')}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.4, +(s - 0.25).toFixed(2)))}
            title="缩小 (-)"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="w-12 text-center text-[12px] font-mono">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(4, +(s + 0.25).toFixed(2)))}
            title="放大 (+)"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            title="重置 (0)"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭 (ESC)"
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/25 inline-flex items-center justify-center cursor-pointer ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Viewport */}
      <div
        className="flex-1 overflow-auto flex items-center justify-center p-8"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {payload.kind === 'image' && payload.src ? (
          <img
            src={payload.src}
            alt={payload.alt || ''}
            style={{ transform: `scale(${scale})`, transformOrigin: 'center center' }}
            className="max-w-[90vw] max-h-[82vh] rounded-lg shadow-2xl transition-transform duration-100"
          />
        ) : payload.kind === 'svg' && safeSvgHtml ? (
          <div
            style={{ transform: `scale(${scale})`, transformOrigin: 'center center' }}
            className="p-6 rounded-xl bg-[var(--md-bg)] shadow-2xl max-w-[92vw] transition-transform duration-100"
            dangerouslySetInnerHTML={{ __html: safeSvgHtml }}
          />
        ) : null}
      </div>
    </div>
  );
};
