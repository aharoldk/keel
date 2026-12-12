import React from "react";
import { api } from "@/api/client";
import { report } from "@/diagnostics";

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
}

function openLogs() {
  try {
    void Promise.resolve(api.openLogs()).catch(() => {});
  } catch {
    // The folder may not exist on a fresh install.
  }
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const detail = [error.message, error.stack, info.componentStack]
      .filter(Boolean)
      .join("\n");
    report(`UI crash: ${detail}`);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="h-full flex items-center justify-center bg-bg-0 p-8">
        <div className="w-full max-w-xl rounded-lg border border-line-0 bg-bg-1 p-6 flex flex-col gap-4">
          <div>
            <h1 className="text-sm font-semibold text-fg-0">
              Keel hit an unexpected error
            </h1>
            <p className="mt-1 text-xs text-fg-1">
              Your workspace files were not changed. Reload to continue.
            </p>
          </div>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-bg-2 p-3 font-mono text-[11px] text-fg-2">
            {error.message}
          </pre>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-7 rounded bg-accent px-2.5 text-xs font-semibold text-accent-fg hover:bg-accent-strong"
            >
              Reload
            </button>
            <button
              type="button"
              onClick={openLogs}
              className="h-7 rounded border border-line-0 bg-bg-3 px-2.5 text-xs text-fg-0 hover:bg-bg-hover"
            >
              Open logs
            </button>
          </div>
        </div>
      </div>
    );
  }
}
