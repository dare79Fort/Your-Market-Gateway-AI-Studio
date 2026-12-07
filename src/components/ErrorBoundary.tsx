import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'An unexpected rendering error occurred.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown) {
    console.error('Your Market Gateway UI ErrorBoundary caught:', error);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetHome = () => {
    this.setState({ hasError: false, message: '' });
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F9F8F6] text-[#0F1B2D] flex items-center justify-center px-6 py-16">
          <div className="max-w-lg w-full bg-white border border-[#E2DED6] rounded-md p-8 shadow-sm text-center space-y-5">
            <div className="w-12 h-12 rounded-full bg-[#FDF3F2] border border-[#F4C7C3] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6 text-[#B42318]" />
            </div>
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.14em] text-[#5B6472] mb-2">
                Your Market Gateway
              </p>
              <h1 className="font-serif text-2xl font-semibold text-[#0F1B2D]">
                Unable to display this page
              </h1>
              <p className="text-sm text-[#4A5568] mt-2 leading-relaxed">
                A temporary display or data-loading issue interrupted this view. Please reload the page or return to the homepage.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 bg-[#0F1B2D] text-white px-5 py-2.5 rounded text-sm font-medium hover:bg-[#1A4B84] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Reload Page
              </button>
              <button
                type="button"
                onClick={this.handleResetHome}
                className="inline-flex items-center gap-2 border border-[#D8D3C8] bg-white text-[#0F1B2D] px-5 py-2.5 rounded text-sm font-medium hover:border-[#0F1B2D] transition-colors cursor-pointer"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
