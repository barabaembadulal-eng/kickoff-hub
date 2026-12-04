import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Kickoff Hub ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full w-full flex items-center justify-center p-8 bg-[#06080E]">
          <div className="max-w-md w-full rounded-2xl bg-[#0D121E] border border-rose-500/30 p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-300 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-fc text-lg text-white">
                {this.props.fallbackTitle || "VIEW RECOVERED"}
              </h2>
              <p className="text-xs text-slate-400 mt-1.5 break-words">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: "" })}
              className="h-10 px-5 rounded-xl bg-[#D9FF3F] text-[#06080E] font-fc text-xs tracking-wide inline-flex items-center gap-2 press-scale"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RELOAD VIEW</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
