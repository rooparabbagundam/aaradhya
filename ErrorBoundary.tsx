import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage = `Access or connectivity error (${parsed.operationType} on ${parsed.path || 'database'}): ${parsed.error}`;
        }
      } catch {
        // plain string message
      }

      return (
        <div className="min-h-screen bg-[#FAF7F2] text-[#1F1712] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E3D9C6] p-8">
            <p className="text-xs uppercase tracking-widest text-[#6B1D24] mb-2">
              Application Notice
            </p>
            <h1 className="text-2xl font-semibold mb-3">
              Unable to complete request
            </h1>
            <p className="text-sm text-[#6A5B4D] leading-relaxed mb-6">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#6B1D24] text-white text-sm font-medium hover:bg-[#53151B]"
            >
              Reload Storefront
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
