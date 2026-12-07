import { DeepSeekDriver, DEEPSEEK_CONFIG } from './DeepSeekDriver.js';
import { ClaudeDriver, CLAUDE_CONFIG } from './ClaudeDriver.js';
import { ChatGPTDriver, CHATGPT_CONFIG } from './ChatGPTDriver.js';
import { GeminiDriver, GEMINI_CONFIG } from './GeminiDriver.js';
import { QwenDriver, QWEN_CONFIG } from './QwenDriver.js';
import { MistralDriver, MISTRAL_CONFIG } from './MistralDriver.js';
import { PerplexityDriver, PERPLEXITY_CONFIG } from './PerplexityDriver.js';
import { OpenAICompatibleDriver, OLLAMA_CONFIG, API_CONFIG } from './OpenAICompatibleDriver.js';
import { OpenRouterDriver, OPENROUTER_CONFIG } from './OpenRouterDriver.js';
import { FreeLLMAPIDriver, FREELLMAPI_CONFIG } from './FreeLLMAPIDriver.js';
import { ProviderType } from '../types/providers.js';
export const AVAILABLE_PROVIDERS = {
    [ProviderType.FREELLMAPI]: {
        id: ProviderType.FREELLMAPI,
        name: 'FreeLLMAPI (Self-Hosted / Gateway Gratuito)',
        url: 'https://github.com/tashfeenahmed/freellmapi',
        description: 'Gateway OpenAI-compatible local con auto-failover y agregador de APIs gratuitas.',
        config: FREELLMAPI_CONFIG,
        createDriver: () => new FreeLLMAPIDriver(),
    },
    [ProviderType.OPENROUTER]: {
        id: ProviderType.OPENROUTER,
        name: 'OpenRouter (Modelos Gratuitos / API)',
        url: 'https://openrouter.ai',
        description: 'Acceso directo a DeepSeek R1, Llama 3.3 70B, Qwen 2.5 Coder y Gemini gratis sin Playwright.',
        config: OPENROUTER_CONFIG,
        createDriver: () => new OpenRouterDriver(),
    },
    [ProviderType.DEEPSEEK]: {
        id: ProviderType.DEEPSEEK,
        name: 'DeepSeek Chat (V3 / R1)',
        url: 'https://chat.deepseek.com',
        description: 'Excelente para razonamiento lógico complejo, matemáticas y código.',
        config: DEEPSEEK_CONFIG,
        createDriver: () => new DeepSeekDriver(),
    },
    [ProviderType.CLAUDE]: {
        id: ProviderType.CLAUDE,
        name: 'Claude (Sonnet 3.5 / 3.7)',
        url: 'https://claude.ai',
        description: 'Líder en arquitectura de software, refactorización y comprensión profunda.',
        config: CLAUDE_CONFIG,
        createDriver: () => new ClaudeDriver(),
    },
    [ProviderType.CHATGPT]: {
        id: ProviderType.CHATGPT,
        name: 'ChatGPT (GPT-4o / o1)',
        url: 'https://chatgpt.com',
        description: 'Gran conocimiento general, depuración y soporte multitarea.',
        config: CHATGPT_CONFIG,
        createDriver: () => new ChatGPTDriver(),
    },
    [ProviderType.GEMINI]: {
        id: ProviderType.GEMINI,
        name: 'Gemini (Flash 2.0 / Pro)',
        url: 'https://gemini.google.com',
        description: 'Gran velocidad y enorme ventana de contexto para código extenso.',
        config: GEMINI_CONFIG,
        createDriver: () => new GeminiDriver(),
    },
    [ProviderType.QWEN]: {
        id: ProviderType.QWEN,
        name: 'Qwen Chat (Qwen 2.5 Coder)',
        url: 'https://chat.qwen.ai',
        description: 'Especialista en código y algoritmos open-weight de Alibaba.',
        config: QWEN_CONFIG,
        createDriver: () => new QwenDriver(),
    },
    [ProviderType.MISTRAL]: {
        id: ProviderType.MISTRAL,
        name: 'Mistral Le Chat (Codestral)',
        url: 'https://chat.mistral.ai',
        description: 'Especializado en generación precisa y síntesis técnica.',
        config: MISTRAL_CONFIG,
        createDriver: () => new MistralDriver(),
    },
    [ProviderType.PERPLEXITY]: {
        id: ProviderType.PERPLEXITY,
        name: 'Perplexity AI',
        url: 'https://www.perplexity.ai',
        description: 'Ideal para investigación web, búsqueda de docs y librerías actualizadas.',
        config: PERPLEXITY_CONFIG,
        createDriver: () => new PerplexityDriver(),
    },
    [ProviderType.OLLAMA]: {
        id: ProviderType.OLLAMA,
        name: 'Ollama (Local)',
        url: 'http://localhost:11434/v1',
        description: 'Modelos locales ultrarrápidos vía API OpenAI-compatible sin navegador.',
        config: OLLAMA_CONFIG,
        createDriver: () => new OpenAICompatibleDriver(OLLAMA_CONFIG),
    },
    [ProviderType.API]: {
        id: ProviderType.API,
        name: 'API OpenAI-Compatible',
        url: 'https://openrouter.ai/api/v1',
        description: 'Conecta OpenRouter, Groq, OpenAI o Gemini API para respuestas en 1-2s.',
        config: API_CONFIG,
        createDriver: () => new OpenAICompatibleDriver(API_CONFIG),
    },
};
export class DriverFactory {
    static createDriver(providerId) {
        const raw = providerId || ProviderType.DEEPSEEK;
        const normalized = String(raw).toLowerCase().trim();
        const meta = AVAILABLE_PROVIDERS[normalized];
        if (!meta) {
            const valid = Object.keys(AVAILABLE_PROVIDERS).join(', ');
            throw new Error(`Proveedor desconocido: "${providerId}". Disponibles: ${valid}`);
        }
        return meta.createDriver();
    }
    static getMeta(providerId) {
        if (!providerId)
            return AVAILABLE_PROVIDERS[ProviderType.DEEPSEEK];
        return AVAILABLE_PROVIDERS[String(providerId).toLowerCase().trim()];
    }
    static getAllProviders() {
        return Object.values(AVAILABLE_PROVIDERS);
    }
}
//# sourceMappingURL=DriverFactory.js.map