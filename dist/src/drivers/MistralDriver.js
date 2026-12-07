import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const MISTRAL_CONFIG = {
    id: ProviderType.MISTRAL,
    displayName: 'Mistral Le Chat',
    url: 'https://chat.mistral.ai/chat',
    sessionDirName: 'mistral',
    defaultTimeoutMs: 300000,
    selectors: {
        inputPrompt: [
            'textarea[placeholder*="Ask"]',
            'textarea[placeholder*="message"]',
            'textarea',
            'div[contenteditable="true"]',
        ],
        sendButton: [
            'button[type="submit"]',
            'button[aria-label*="Send"]',
            'button:has(svg.lucide-arrow-up)',
        ],
        stopButton: [
            'button[aria-label*="Stop"]',
            'button:has(svg.lucide-square)',
            'button.stop-button',
        ],
        responseContainer: [
            'div[class*="prose"]',
            'div.markdown',
            'div[class*="message-assistant"]',
        ],
        chatTurns: [
            'div[class*="message"]',
            'div[class*="prose"]',
        ],
    },
};
export class MistralDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...MISTRAL_CONFIG, ...customConfig });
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
            throw new Error('Driver Mistral no está inicializado.');
        await this.ensureChatPage();
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de Mistral. Inicia sesión con: barhel login mistral');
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
//# sourceMappingURL=MistralDriver.js.map