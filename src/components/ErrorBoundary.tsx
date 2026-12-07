import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button, Card } from './ui';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable =
      'Something interrupted Synergy Hub. Check your connection and reload to continue.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && parsed.error) {
        readable = `We couldn't complete that action (${parsed.operationType ?? 'sync'} on ${parsed.path ?? 'data'}). Check your permissions or connection and try again.`;
      } else if (error.message) {
        readable = error.message;
      }
    } catch {
      if (error.message) readable = error.message;
    }
    return {
      hasError: true,
      message: readable,
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Synergy Hub ErrorBoundary caught:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAFAF7] flex items-center justify-center p-6">
          <Card padding="lg" className="w-full max-w-md space-y-5">
            <div className="w-12 h-12 rounded-full bg-[#FFF4CC] text-[#0A0A0A] flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0A0A0A]">
                Something interrupted your session
              </h1>
              <p className="text-sm text-[#5C5C5C] leading-relaxed mt-2">
                {this.state.message}
              </p>
            </div>
            <Button
              variant="primary"
              onClick={this.handleReset}
              leftIcon={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
            >
              Reload Synergy Hub
            </Button>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}
