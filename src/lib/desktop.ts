import type { DesktopEvent } from '../types';

export class DesktopError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function ipc<T = unknown>(method: string, arg?: unknown): Promise<T> {
  if (!window.desktop) {
    throw new DesktopError('NO_DESKTOP', '请通过桌面应用运行 ApolloMarkdown。');
  }
  const res = await window.desktop.call(method, arg);
  if (!res.ok) {
    throw new DesktopError(res.error?.code || 'ERROR', res.error?.message || '操作失败');
  }
  return res.value as T;
}

export function onDesktopEvent(cb: (event: DesktopEvent) => void): () => void {
  if (!window.desktop) return () => {};
  return window.desktop.onEvent(cb);
}

export function getPathForFile(file: File): string {
  return window.desktop?.pathForFile?.(file) || '';
}
