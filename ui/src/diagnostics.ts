import { api } from "@/api/client";

/** Best-effort frontend logging; never let logging mask the original error. */
export function report(message: string) {
  try {
    void Promise.resolve(api.logFrontend("error", message)).catch(() => {});
  } catch {
    // The Tauri bridge is unavailable (for example in tests).
  }
}

export function installErrorReporting() {
  window.addEventListener("error", (event) => {
    const where = event.filename
      ? `${event.filename}:${event.lineno}:${event.colno}`
      : "unknown location";
    report(`Uncaught error at ${where}: ${event.message}`);
  });
  window.addEventListener("unhandledrejection", (event) => {
    report(`Unhandled rejection: ${String(event.reason)}`);
  });
}
