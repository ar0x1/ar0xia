import type {
  EngineEventMap,
  RuntimeErrorRecord,
  RuntimeErrorSeverity,
} from './EngineEvents';
import type { EventBus } from './EventBus';

/**
 * Centralized runtime error boundary and bounded diagnostic history.
 * Captures uncaught exceptions, unhandled rejections, and explicit subsystem errors.
 */
export class RuntimeErrorReporter {
  private readonly history: RuntimeErrorRecord[] = [];
  private readonly maxHistory: number;
  private nextId = 1;
  private detachGlobalHandlers: (() => void) | null = null;

  public constructor(
    private readonly eventBus: EventBus<EngineEventMap>,
    maxHistory: number = 32,
  ) {
    this.maxHistory = Math.max(4, maxHistory);
  }

  public attachWindowListeners(targetWindow: Window = window): void {
    if (this.detachGlobalHandlers) return;

    const onWindowError = (event: ErrorEvent): void => {
      const detail =
        event.error instanceof Error
          ? event.error.message
          : event.message || 'Unhandled runtime error';
      this.report('error', 'window.onerror', detail);
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent): void => {
      const reason = event.reason;
      const detail =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : 'Unhandled promise rejection';
      this.report('error', 'unhandledrejection', detail);
    };

    targetWindow.addEventListener('error', onWindowError);
    targetWindow.addEventListener('unhandledrejection', onUnhandledRejection);

    this.detachGlobalHandlers = () => {
      targetWindow.removeEventListener('error', onWindowError);
      targetWindow.removeEventListener('unhandledrejection', onUnhandledRejection);
      this.detachGlobalHandlers = null;
    };
  }

  public report(
    severity: RuntimeErrorSeverity,
    source: string,
    errorOrMessage: unknown,
  ): RuntimeErrorRecord {
    const message =
      errorOrMessage instanceof Error
        ? errorOrMessage.message
        : typeof errorOrMessage === 'string'
          ? errorOrMessage
          : String(errorOrMessage);

    const record: RuntimeErrorRecord = {
      id: this.nextId,
      severity,
      source,
      message,
      timestampMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
    this.nextId += 1;

    if (this.history.length >= this.maxHistory) {
      this.history.shift();
    }
    this.history.push(record);

    if (severity === 'warning') {
      console.warn(`[AR0XIA:${source}] ${message}`);
    } else {
      console.error(`[AR0XIA:${source}] ${message}`);
    }

    this.eventBus.emit('engine:error', record);
    return record;
  }

  public getRecords(): readonly RuntimeErrorRecord[] {
    return this.history;
  }

  public getLatestFatalOrError(): RuntimeErrorRecord | null {
    for (let i = this.history.length - 1; i >= 0; i -= 1) {
      const item = this.history[i];
      if (item && (item.severity === 'fatal' || item.severity === 'error')) {
        return item;
      }
    }
    return null;
  }

  public dispose(): void {
    if (this.detachGlobalHandlers) {
      this.detachGlobalHandlers();
    }
    this.history.length = 0;
  }
}
