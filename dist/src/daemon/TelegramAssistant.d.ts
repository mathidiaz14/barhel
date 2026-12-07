import type { SessionManager } from '../web/SessionManager.js';
export interface TelegramHistoryEntry {
    role: 'user' | 'assistant';
    text: string;
    ts: string;
}
export interface TelegramAssistantStatus {
    running: boolean;
    configured: boolean;
    enabled: boolean;
    provider: string;
    chatId: string;
    botUsername?: string;
    lastError?: string;
    historyCount: number;
}
interface ControlAction {
    type: 'send_to_session' | 'interrupt_session' | 'create_session';
    sessionId?: string;
    prompt?: string;
    workdir?: string;
}
export declare class TelegramAssistant {
    private sessionManager;
    private driver;
    private driverProviderId;
    private isPolling;
    private pollAbort;
    private lastUpdateId;
    private token;
    private allowedChatIds;
    private providerId;
    private botUsername?;
    private lastError?;
    private history;
    private unsubscribeBus;
    private busy;
    constructor(sessionManager: SessionManager);
    private getHistoryFile;
    private loadHistory;
    private saveHistory;
    getStatus(): TelegramAssistantStatus;
    startFromConfig(): Promise<TelegramAssistantStatus>;
    start(token: string, providerId: string, allowedChatIds?: number[]): Promise<void>;
    stop(): Promise<void>;
    sendTestMessage(targetChatId?: string): Promise<{
        ok: boolean;
        error?: string;
    }>;
    private pollLoop;
    private pollOnce;
    /**
     * Construye un snapshot compacto con el estado vivo de todas las sesiones, tareas y progreso de Barhel
     */
    buildLiveContextSnapshot(): string;
    handleIncomingMessage(chatId: number, text: string): Promise<string>;
    private ensureDriver;
    private buildAssistantPrompt;
    private replyWithLLM;
    extractControlAction(raw: string): {
        cleanReply: string;
        action: ControlAction | null;
    };
    private executeControlAction;
    private sendTyping;
    sendMessage(chatId: number, text: string): Promise<boolean>;
    broadcast(text: string): Promise<void>;
    private splitMessage;
}
export {};
