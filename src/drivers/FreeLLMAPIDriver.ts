import { BaseDriver, DriverHealthReport } from './BaseDriver.js';
import { ProviderConfig, ProviderType } from '../types/providers.js';
import { ConfigManager } from '../utils/config.js';
import { logger } from '../utils/logger.js';

export const FREELLMAPI_CONFIG: ProviderConfig = {
  id: ProviderType.FREELLMAPI,
  displayName: 'FreeLLMAPI (Self-Hosted / Gateway OpenAI-Compatible)',
  url: 'http://localhost:3001',
  sessionDirName: 'freellmapi',
  defaultTimeoutMs: 180000,
  selectors: {
    inputPrompt: [],
    sendButton: [],
    stopButton: [],
    responseContainer: [],
    chatTurns: [],
  },
};

export const FREELLMAPI_RECOMMENDED_MODELS = [
  { id: 'auto', name: 'Auto-Routing / Failover Automático', desc: 'Ruta al mejor proveedor gratuito disponible' },
  { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash (Google AI Studio)', desc: 'Ultra rápido con amplia ventana de contexto' },
  { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B (Groq / Cerebras)', desc: 'Gran conocimiento general a máxima velocidad' },
  { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1 Distill 70B (Groq)', desc: 'Razonamiento lógico y código' },
  { id: 'qwen-2.5-coder-32b', name: 'Qwen 2.5 Coder 32B', desc: 'Especialista en desarrollo y refactor' },
  { id: 'mistral-large-latest', name: 'Mistral Large', desc: 'Modelo insignia de Mistral AI' },
];

export class FreeLLMAPIDriver extends BaseDriver {
  private activeController: AbortController | null = null;
  private isStreamingActive = false;
  private customBaseUrl?: string;
  private customApiKey?: string;
  private customModel?: string;
  private messages: { role: 'user' | 'assistant'; content: string }[] = [];

  constructor(
    customConfig?: Partial<ProviderConfig>,
    options?: { baseUrl?: string; apiKey?: string; model?: string }
  ) {
    super({ ...FREELLMAPI_CONFIG, ...customConfig });
    this.customBaseUrl = options?.baseUrl;
    this.customApiKey = options?.apiKey;
    this.customModel = options?.model;
  }

  public getBaseUrl(): string {
    const cfg = ConfigManager.loadConfig();
    const raw =
      this.customBaseUrl ||
      process.env.FREELLMAPI_BASE_URL ||
      cfg?.freellmapiBaseUrl ||
      'http://localhost:3001/v1';
    return raw.replace(/\/+$/, '');
  }

  public getApiKey(): string {
    const cfg = ConfigManager.loadConfig();
    return (
      this.customApiKey ||
      process.env.FREELLMAPI_API_KEY ||
      cfg?.freellmapiApiKey ||
      'free'
    );
  }

  public getModel(): string {
    const cfg = ConfigManager.loadConfig();
    return (
      this.customModel ||
      process.env.FREELLMAPI_MODEL ||
      cfg?.freellmapiModel ||
      'auto'
    );
  }

  public override async init(headless = true, initialChatUrl?: string): Promise<void> {
    this.isInitialized = true;
  }

  public override async ensureChatPage(targetChatUrl?: string): Promise<void> {
    if (!targetChatUrl) {
      this.messages = [];
    }
  }

  public override async isStreaming(): Promise<boolean> {
    return this.isStreamingActive;
  }

  public override async stopGeneration(): Promise<boolean> {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
      this.isStreamingActive = false;
      return true;
    }
    return false;
  }

  public override async close(): Promise<void> {
    await this.stopGeneration();
    this.isInitialized = false;
  }

  private buildBoundedMessages(maxTotalChars = 14000): { role: 'user' | 'assistant'; content: string }[] {
    // 1. Fusionar mensajes consecutivos del mismo rol (OVH/NVIDIA/Mistral devuelven 400 si hay dos 'user' seguidos)
    const normalized: { role: 'user' | 'assistant'; content: string }[] = [];
    for (const m of this.messages) {
      if (normalized.length > 0 && normalized[normalized.length - 1].role === m.role) {
        normalized[normalized.length - 1] = {
          role: m.role,
          content: `${normalized[normalized.length - 1].content}\n\n${m.content}`,
        };
      } else {
        normalized.push({ ...m });
      }
    }

    if (normalized.length <= 2) return normalized;

    // 2. Preservar messages[0] (System Prompt) + últimos mensajes dentro del presupuesto de caracteres
    const first = normalized[0];
    const tail: { role: 'user' | 'assistant'; content: string }[] = [];
    let used = first.content.length;

    for (let i = normalized.length - 1; i >= 1; i--) {
      const m = normalized[i];
      if (tail.length === 0) {
        // Siempre incluir el último mensaje (acotado si supera el presupuesto)
        const content = m.content.length > maxTotalChars - 2000
          ? `${m.content.slice(0, maxTotalChars - 2000)}\n... [truncado por límite de contexto]`
          : m.content;
        tail.unshift({ role: m.role, content });
        used += content.length;
      } else if (used + m.content.length <= maxTotalChars) {
        tail.unshift(m);
        used += m.content.length;
      } else {
        break;
      }
    }

    // Asegurar alternancia limpia tras el primer mensaje
    const combined = [first, ...tail];
    if (combined.length >= 2 && combined[1].role === 'user') {
      combined.splice(1, 0, { role: 'assistant', content: '{"thought":"Continuando contexto.","action":{"type":"check"}}' });
    }
    return combined;
  }

  public override async sendMessage(prompt: string, onChunk?: (chunk: string) => void): Promise<string> {
    const baseUrl = this.getBaseUrl();
    const apiKey = this.getApiKey();
    const model = this.getModel();

    const endpoint = baseUrl.endsWith('/v1')
      ? `${baseUrl}/chat/completions`
      : `${baseUrl}/v1/chat/completions`;

    this.messages.push({ role: 'user', content: prompt });
    if (this.messages.length > 40) {
      this.messages = [this.messages[0], ...this.messages.slice(-39)];
    }

    const payloadMessages = this.buildBoundedMessages(14000);

    this.isStreamingActive = true;
    this.activeController = new AbortController();

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: payloadMessages,
          stream: true,
        }),
        signal: this.activeController.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        let parsedMessage = errorText;
        try {
          const parsed = JSON.parse(errorText);
          parsedMessage = parsed.error?.message || parsed.message || errorText;
        } catch {
          // Usar errorText
        }
        throw new Error(`FreeLLMAPI (${endpoint}) HTTP ${response.status}: ${parsedMessage}`);
      }

      if (!response.body) {
        throw new Error(`FreeLLMAPI no devolvió cuerpo de respuesta en el stream (${endpoint}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let fullText = '';
      let reasoningFallback = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;
          const dataStr = trimmed.replace(/^data:\s*/, '');
          if (dataStr === '[DONE]') break;

          try {
            const data = JSON.parse(dataStr);
            const delta = data.choices?.[0]?.delta;
            const content = delta?.content || '';
            const reasoning = delta?.reasoning || delta?.reasoning_content || '';
            if (content) {
              fullText += content;
              if (onChunk) onChunk(content);
            } else if (reasoning) {
              reasoningFallback += reasoning;
            }
          } catch {
            // Ignorar líneas no JSON
          }
        }
      }

      const finalOut = (fullText || reasoningFallback).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      if (finalOut) {
        this.messages.push({ role: 'assistant', content: finalOut });
      }
      return finalOut;
    } catch (err: any) {
      this.messages.pop();
      if (err.name === 'AbortError') {
        return 'Turno interrumpido por el usuario.';
      }
      logger.error('Error en llamada a FreeLLMAPI', err);
      throw err;
    } finally {
      this.isStreamingActive = false;
      this.activeController = null;
    }
  }

  public override async verifyHealth(testPing = false): Promise<DriverHealthReport> {
    const baseUrl = this.getBaseUrl();
    const model = this.getModel();
    const start = performance.now();

    const endpoint = baseUrl.endsWith('/v1')
      ? `${baseUrl}/chat/completions`
      : `${baseUrl}/v1/chat/completions`;

    const report: DriverHealthReport = {
      providerId: this.config.id,
      displayName: this.config.displayName,
      url: baseUrl,
      currentUrl: `${endpoint} (Modelo: ${model})`,
      authenticated: true,
      cloudflareBlocked: false,
      inputSelectorFound: true,
      sendButtonFound: true,
      responseContainerFound: true,
      latencyMs: 0,
    };

    if (testPing) {
      try {
        const pingResp = await this.sendMessage('Responde estrictamente "OK" para prueba de diagnóstico.');
        report.pingDurationMs = Math.round(performance.now() - start);
        report.pingSuccess = pingResp.trim().length > 0;
        report.pingResponse = pingResp.slice(0, 100);
      } catch (err: any) {
        report.pingSuccess = false;
        report.pingDurationMs = Math.round(performance.now() - start);
        report.error = err?.message || String(err);
      }
    }

    report.latencyMs = Math.round(performance.now() - start);
    return report;
  }
}
