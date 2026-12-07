import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const PERPLEXITY_CONFIG = {
    id: ProviderType.PERPLEXITY,
    displayName: 'Perplexity AI',
    url: 'https://www.perplexity.ai',
    sessionDirName: 'perplexity',
    defaultTimeoutMs: 300000,
    selectors: {
        inputPrompt: [
            'textarea[placeholder*="Ask"]',
            'textarea[placeholder*="Pregunta"]',
            'textarea',
            'div[contenteditable="true"]',
        ],
        sendButton: [
            'button[aria-label*="Submit"]',
            'button[aria-label*="Send"]',
            'button[type="submit"]',
            'button:has(svg.lucide-arrow-right)',
        ],
        stopButton: [
            'button[aria-label*="Stop"]',
            'button:has(svg.lucide-square)',
            'div.animate-spin',
        ],
        responseContainer: [
            'div.prose',
            'div[class*="prose"]',
            'div[dir="auto"]',
            'div.markdown',
        ],
        chatTurns: [
            'div[class*="col-span-12"]',
            'div.prose',
        ],
    },
};
export class PerplexityDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...PERPLEXITY_CONFIG, ...customConfig });
    }
    async isStreaming() {
        if (!this.page)
            return false;
        for (const stopSel of this.config.selectors.stopButton) {
            try {
                const stopEl = this.page.locator(stopSel).first();
                if (await stopEl.isVisible({ timeout: 300 })) {
                    return true;
                }
            }
            catch {
                // Ignorar
            }
        }
        return false;
    }
    async sendMessage(prompt, onChunk) {
        if (!this.page)
            throw new Error('Driver Perplexity no está inicializado.');
        await this.ensureChatPage();
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de Perplexity. Inicia sesión con: barhel login perplexity');
        }
        await this.dismissModals();
        const previousCount = await this.countResponseBlocks();
        const previousText = await this.extractLatestResponseText();
        // 1. Inyectar prompt
        await this.injectPrompt(inputSelector, prompt);
        // 2. Disparar envío único confirmado
        await this.submitPrompt(inputSelector);
        // 3. Esperar respuesta nueva y estabilizada con streaming deltas
        return await this.waitForNewResponse(previousCount, previousText, onChunk);
    }
}
//# sourceMappingURL=PerplexityDriver.js.map