import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<React.PropsWithChildren, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || '未知渲染错误'),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('ApolloMarkdown renderer error:', error, info);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--md-bg,#ffffff)] text-[var(--md-ink,#18191b)] p-6">
        <div className="max-w-md w-full rounded-xl border border-[var(--md-line,rgba(0,0,0,0.1))] bg-[var(--md-side,#f6f6f7)] p-6 shadow-lg space-y-3">
          <h1 className="text-[16px] font-semibold">界面出现意外错误</h1>
          <p className="text-[13px] text-[var(--md-secondary,#555)] break-words">
            {this.state.message || '请尝试重新加载应用窗口。未保存的内容已尽力保留在本地草稿中。'}
          </p>
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3.5 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--md-accent,#236e63)] text-white hover:opacity-90 cursor-pointer"
            >
              重新加载
            </button>
          </div>
        </div>
      </div>
    );
  }
}
