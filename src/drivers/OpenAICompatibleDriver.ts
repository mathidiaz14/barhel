import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BaseDriver, DriverHealthReport, WebProviderError } from './BaseDriver.js';
import { ProviderConfig, ProviderType } from '../types/providers.js';

export interface OpenAICompatOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

const EMPTY_SELECTORS = {
  inputPrompt: [],
  sendButton: [],
  stopButton: [],
  responseContainer: [],
  chatTurns: [],
};

export const OLLAMA_CONFIG: ProviderConfig = {
  id: ProviderType.OLLAMA,
  displayName: 'Ollama (Local API)',
  url: 'http://localhost:11434/v1',
  sessionDirName: 'ollama',
  defaultTimeoutMs: 180000,
  selectors: EMPTY_SELECTORS,
};

export const API_CONFIG: ProviderConfig = {
  id: ProviderType.API,
  displayName: 'API OpenAI-Compatible',
  url: 'https://openrouter.ai/api/v1',
  sessionDirName: 'api',
  defaultTimeoutMs: 180000,
  selectors: EMPTY_SELECTORS,
};

export class OpenAICompatibleDriver extends BaseDriver {
  private messages: { role: 'user' | 'assistant'; content: string }[] = [];
  private abortController: AbortController | null = null;
  private streamingNow = false;
  private overrides?: Partial<OpenAICompatOptions>;

  constructor(config: ProviderConfig, overrides?: Partial<OpenAICompatOptions>) {
    super(config);
    this.overrides = overrides;
  }

  private loadSavedConfig(): {
    ollama?: { baseUrl?: string; model?: string };
    apiProvider?: { baseUrl?: string; model?: string; apiKey?: string };
  } | null {
    try {
      const cfgPath = path.join(os.homedir(), '.dev-agent-sessions', 'config.json');
      if (fs.existsSync(cfgPath)) {
        return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      }
    } catch {
      // ignorar
    }
    return null;
  }

  private resolveOptions(): OpenAICompatOptions {
    const saved = this.loadSavedConfig();
    if (this.config.id === ProviderType.OLLAMA) {
      return {
        baseUrl: (
          this.overrides?.baseUrl ||
          process.env.OLLAMA_HOST ||
          saved?.ollama?.baseUrl ||
          'http://localhost:11434/v1'
        ).replace(/\/$/, ''),
        model:
          this.overrides?.model ||
          process.env.OLLAMA_MODEL ||
          saved?.ollama?.model ||
          'qwen2.5-coder:7b',
        apiKey: this.overrides?.apiKey || 'ollama',
      };
    }

    return {
      baseUrl: (
        this.overrides?.baseUrl ||
        process.env.BARHEL_API_URL ||
        saved?.apiProvider?.baseUrl ||
        this.config.url
      ).replace(/\/$/, ''),
      model:
        this.overrides?.model ||
        process.env.BARHEL_API_MODEL ||
        saved?.apiProvider?.model ||
        'gpt-4o-mini',
      apiKey:
        this.overrides?.apiKey ||
        process.env.BARHEL_API_KEY ||
        process.env.OPENAI_API_KEY ||
        saved?.apiProvider?.apiKey ||
        '',
    };
  }

  public override async init(): Promise<void> {
    this.isInitialized = true;
  }

  public override async ensureChatPage(): Promise<void> {
    // No-op: driver API no usa navegador
  }

  public override async isStreaming(): Promise<boolean> {
    return this.streamingNow;
  }

  public override async stopGeneration(): Promise<boolean> {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
      this.streamingNow = false;
      return true;
    }
    return false;
  }

  public override async close(): Promise<void> {
    await this.stopGeneration();
    this.isInitialized = false;
  }

  public resetConversation(): void {
    this.messages = [];
  }

  public override async sendMessage(prompt: string, onChunk?: (chunk: string) => void): Promise<string> {
    const opts = this.resolveOptions();
    if (this.config.id === ProviderType.API && !opts.apiKey) {
      throw new WebProviderError(
        'Falta API Key para el proveedor "api". Configúrala en Ajustes o en BARHEL_API_KEY.',
        'missing_api_key'
      );
    }

    this.messages.push({ role: 'user', content: prompt });
    if (this.messages.length > 40) {
      this.messages = [this.messages[0], ...this.messages.slice(-39)];
    }

    this.abortController = new AbortController();
    this.streamingNow = true;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (opts.apiKey) {
      headers['Authorization'] = `Bearer ${opts.apiKey}`;
    }

    try {
      const res = await fetch(`${opts.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal: this.abortController.signal,
        body: JSON.stringify({
          model: opts.model,
          messages: this.messages,
          stream: true,
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        if (res.status === 429) {
          throw new WebProviderError(`Rate limit (429) en ${opts.baseUrl}: ${errBody.slice(0, 200)}`, 'rate_limit');
        }
        throw new Error(`HTTP ${res.status} desde ${opts.baseUrl}: ${errBody.slice(0, 300)}`);
      }

      const contentType = res.headers.get('content-type') || '';
      let fullText = '';

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const parsed = JSON.parse(payload) as {
                choices?: { delta?: { content?: string }; message?: { content?: string } }[];
              };
              const delta = parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? '';
              if (delta) {
                fullText += delta;
                if (onChunk) onChunk(delta);
              }
            } catch {
              // ignorar fragmentos parciales no JSON
            }
          }
        }
      } else {
        const data = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        fullText = data.choices?.[0]?.message?.content || '';
        if (fullText && onChunk) onChunk(fullText);
      }

      const trimmed = fullText.trim();
      if (!trimmed) {
        throw new Error(`Respuesta vacía desde ${opts.baseUrl} (${opts.model}).`);
      }

      this.messages.push({ role: 'assistant', content: trimmed });
      return trimmed;
    } finally {
      this.streamingNow = false;
      this.abortController = null;
    }
  }

  public override async verifyHealth(): Promise<DriverHealthReport> {
    const opts = this.resolveOptions();
    const start = performance.now();
    try {
      const headers: Record<string, string> = {};
      if (opts.apiKey) headers['Authorization'] = `Bearer ${opts.apiKey}`;
      const res = await fetch(`${opts.baseUrl}/models`, { headers, signal: AbortSignal.timeout(5000) });
      const latencyMs = Math.round(performance.now() - start);
      const ok = res.ok;
      return {
        providerId: this.config.id,
        displayName: `${this.config.displayName} (${opts.model})`,
        url: opts.baseUrl,
        currentUrl: `${opts.baseUrl}/models`,
        authenticated: ok,
        authReason: ok ? undefined : `HTTP ${res.status}`,
        cloudflareBlocked: false,
        inputSelectorFound: ok,
        sendButtonFound: ok,
        responseContainerFound: ok,
        latencyMs,
      };
    } catch (err) {
      return {
        providerId: this.config.id,
        displayName: `${this.config.displayName} (${opts.model})`,
        url: opts.baseUrl,
        authenticated: false,
        authReason: err instanceof Error ? err.message : String(err),
        cloudflareBlocked: false,
        inputSelectorFound: false,
        sendButtonFound: false,
        responseContainerFound: false,
        latencyMs: Math.round(performance.now() - start),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
