import { BaseDriver, DriverHealthReport } from './BaseDriver.js';
import { ProviderConfig } from '../types/providers.js';
export interface OpenAICompatOptions {
    baseUrl: string;
    model: string;
    apiKey?: string;
}
export declare const OLLAMA_CONFIG: ProviderConfig;
export declare const API_CONFIG: ProviderConfig;
export declare class OpenAICompatibleDriver extends BaseDriver {
    private messages;
    private abortController;
    private streamingNow;
    private overrides?;
    constructor(config: ProviderConfig, overrides?: Partial<OpenAICompatOptions>);
    private loadSavedConfig;
    private resolveOptions;
    init(): Promise<void>;
    ensureChatPage(): Promise<void>;
    isStreaming(): Promise<boolean>;
    stopGeneration(): Promise<boolean>;
    close(): Promise<void>;
    resetConversation(): void;
    sendMessage(prompt: string, onChunk?: (chunk: string) => void): Promise<string>;
    verifyHealth(): Promise<DriverHealthReport>;
}
