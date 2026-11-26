import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi không mong muốn.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyDetail = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error) {
          friendlyDetail = `Lỗi kết nối cơ sở dữ liệu (${parsed.operationType ?? 'read'} ${parsed.path ?? ''}): ${parsed.error}`;
        }
      } catch {
        // Keep raw error message
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
          <div className="vbse-card w-full max-w-md rounded-2xl p-6">
            <h1 className="font-display text-base font-bold text-rose-700">
              Không thể tải dữ liệu hệ thống
            </h1>
            <p className="mt-2 break-words text-xs leading-relaxed text-slate-600">
              {friendlyDetail}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="vbse-btn-primary mt-4 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
