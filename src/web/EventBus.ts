import type { TodoItem } from '../types/actions.js';
import type { SupervisionSnapshot } from '../engine/ProgressSupervisor.js';

export type BusEventType =
  | 'system'
  | 'stream'
  | 'thought'
  | 'action'
  | 'tool_result'
  | 'diff'
  | 'todos'
  | 'worker'
  | 'finish'
  | 'error'
  | 'interrupt'
  | 'model'
  | 'auth_status'
  | 'turn_start'
  | 'turn_end'
  | 'session_meta'
  | 'clear'
  | 'progress'
  | 'confirm_request'
  | 'confirm_resolved';

export interface BusEventPayload {
  thought?: string;
  durationMs?: number;
  type?: string;
  details?: Record<string, unknown>;
  success?: boolean;
  output?: string;
  error?: string;
  toolType?: string;
  path?: string;
  oldContent?: string | null;
  newContent?: string;
  todos?: TodoItem[];
  workerName?: string;
  subtaskPrompt?: string;
  fullResponse?: string;
  summary?: string;
  preview?: string;
  chars?: number;
  modelName?: string;
  message?: string;
  level?: string;
  autonomous?: boolean;
  planOnly?: boolean;
  thinking?: boolean;
  workdir?: string;
  snapshot?: SupervisionSnapshot;
  confirmId?: string;
  action?: string;
  command?: string;
  reason?: string;
  diff?: string;
  approved?: boolean;
}

export interface BusMessage {
  sessionId: string;
  type: BusEventType;
  payload: BusEventPayload;
  ts: string;
}

export type BusListener = (msg: BusMessage) => void;

type SessionSnapshot = {
  todos: TodoItem[];
  progress: SupervisionSnapshot | null;
  turnRunning: boolean;
  turnCount: number;
  title: string;
  leader: string;
  workers: string[];
  autonomous: boolean;
  planOnly: boolean;
  thinking: boolean;
  workdir: string;
  chatUrl?: string;
  summary?: string;
  finishedLast: boolean;
  liveEvents: BusMessage[];
};

/**
 * Bus de eventos global con namespace por sessionId.
 * Permite a cualquier módulo (TUI, logger, Orchestrator) emitir eventos programáticos
 * en paralelo a la salida de consola, y al servidor web reenviarlos por WebSocket.
 */
export class EventBus {
  private static listeners: BusListener[] = [];
  private static sessions: Map<string, SessionSnapshot> = new Map();

  public static subscribe(listener: BusListener): () => void {
    this.listeners.push(listener);
    return () => {
      const idx = this.listeners.indexOf(listener);
      if (idx !== -1) this.listeners.splice(idx, 1);
    };
  }

  public static emit(sessionId: string, type: BusEventType, payload: BusEventPayload = {}): void {
    const msg: BusMessage = { sessionId, type, payload, ts: new Date().toISOString() };
    this.updateSnapshot(sessionId, type, payload, msg);
    for (const listener of this.listeners) {
      try {
        listener(msg);
      } catch {
        // Silencioso
      }
    }
  }

  public static register(sessionId: string, meta: BusEventPayload = {}): void {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        todos: [],
        progress: null,
        turnRunning: false,
        turnCount: 0,
        title: 'Nueva sesión',
        leader: '',
        workers: [],
        autonomous: meta.autonomous ?? false,
        planOnly: meta.planOnly ?? false,
        thinking: meta.thinking ?? true,
        workdir: '',
        finishedLast: false,
        liveEvents: [],
      });
    }
    this.emit(sessionId, 'session_meta', meta);
  }

  public static getSnapshot(sessionId: string): SessionSnapshot | null {
    return this.sessions.get(sessionId) || null;
  }

  public static listSnapshots(): BusMessage[] {
    const out: BusMessage[] = [];
    for (const [sessionId, snap] of this.sessions.entries()) {
      out.push({ sessionId, type: 'session_meta', payload: { ...snap } as unknown as BusEventPayload, ts: new Date().toISOString() });
    }
    return out;
  }

  public static clear(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  private static updateSnapshot(sessionId: string, type: BusEventType, payload: BusEventPayload, msg: BusMessage): void {
    const snap = this.sessions.get(sessionId);
    if (!snap) return;

    switch (type) {
      case 'todos':
        if (payload.todos) snap.todos = payload.todos;
        break;
      case 'progress':
        if (payload.snapshot) snap.progress = payload.snapshot;
        break;
      case 'turn_start':
        snap.turnRunning = true;
        snap.liveEvents = [msg];
        break;
      case 'stream':
        if (snap.turnRunning) {
          const lastIdx = snap.liveEvents.length - 1;
          if (lastIdx >= 0 && snap.liveEvents[lastIdx].type === 'stream') {
            snap.liveEvents[lastIdx] = msg;
          } else {
            snap.liveEvents.push(msg);
          }
        }
        break;
      case 'thought':
      case 'action':
      case 'tool_result':
      case 'diff':
      case 'worker':
      case 'system':
      case 'error':
      case 'confirm_request':
      case 'confirm_resolved':
        if (snap.turnRunning) {
          snap.liveEvents.push(msg);
          if (snap.liveEvents.length > 150) {
            snap.liveEvents = snap.liveEvents.slice(-150);
          }
        }
        break;
      case 'clear':
        snap.liveEvents = [];
        break;
      case 'turn_end':
      case 'finish':
      case 'interrupt':
        if (type === 'finish') {
          snap.finishedLast = true;
          if (snap.turnRunning) snap.liveEvents.push(msg);
        }
        if (type === 'turn_end' || type === 'interrupt') {
          snap.turnRunning = false;
          snap.liveEvents = [];
        }
        if (type === 'interrupt') snap.finishedLast = false;
        break;
      case 'session_meta':
        if (payload.todos) snap.todos = payload.todos;
        if (typeof payload.message === 'string') snap.title = payload.message;
        if (payload.modelName) snap.leader = payload.modelName;
        if (payload.autonomous !== undefined) snap.autonomous = payload.autonomous;
        if (payload.planOnly !== undefined) snap.planOnly = payload.planOnly;
        if (payload.thinking !== undefined) snap.thinking = payload.thinking;
        if (payload.workdir !== undefined) snap.workdir = payload.workdir;
        break;
      case 'model':
        if (payload.modelName) snap.leader = payload.modelName;
        if (payload.autonomous !== undefined) snap.autonomous = payload.autonomous;
        if (payload.planOnly !== undefined) snap.planOnly = payload.planOnly;
        if (payload.thinking !== undefined) snap.thinking = payload.thinking;
        break;
      default:
        break;
    }
  }
}
