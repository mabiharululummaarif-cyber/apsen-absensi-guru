import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-dvh w-full bg-bg-page flex items-center justify-center px-4 py-8">
          <section
            role="alert"
            className="w-full max-w-[420px] bg-bg-surface rounded-[24px] border border-border-card px-6 py-8 text-center shadow-[0_14px_34px_-18px_rgba(11,42,91,0.16)]"
          >
            <div className="mx-auto w-12 h-12 rounded-2xl bg-error-bg border border-error-border flex items-center justify-center text-error">
              <AlertCircle className="w-6 h-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-heading">
              Terjadi Kendala Aplikasi
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-text-muted">
              Halaman mengalami gangguan sementara. Silakan muat ulang untuk melanjutkan.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 w-full h-[48px] rounded-full bg-primary hover:bg-primary-hover text-on-primary text-base font-extrabold flex items-center justify-center gap-2 shadow-[0_4px_0_var(--color-primary-shadow)] active:translate-y-[2px] active:shadow-[0_2px_0_var(--color-primary-shadow)] transition-all duration-150 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Muat Ulang</span>
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
