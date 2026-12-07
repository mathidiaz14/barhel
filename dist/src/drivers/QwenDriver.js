import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const QWEN_CONFIG = {
    id: ProviderType.QWEN,
    displayName: 'Qwen Chat (Alibaba)',
    url: 'https://chat.qwen.ai',
    sessionDirName: 'qwen',
    defaultTimeoutMs: 300000,
    selectors: {
        inputPrompt: [
            '#chat-input',
            'textarea[placeholder*="Qwen"]',
            'textarea[placeholder*="Ask"]',
            'textarea',
            'div[contenteditable="true"]',
        ],
        sendButton: [
            'button[type="submit"]',
            'button[aria-label*="Send"]',
            'div.send-button',
        ],
        stopButton: [
            'button[aria-label*="Stop"]',
            'button:has(.anticon-pause)',
            'button:has(svg.stop-icon)',
        ],
        responseContainer: [
            'div.qwen-markdown',
            'div.markdown-body',
            'div[class*="message-assistant"]',
            'div[class*="message-content"]',
            'div.markdown',
        ],
        chatTurns: [
            'div[class*="chat-message"]',
            'div[class*="message-item"]',
            'div.markdown-body',
        ],
    },
};
export class QwenDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...QWEN_CONFIG, ...customConfig });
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
            throw new Error('Driver Qwen no está inicializado.');
        await this.ensureChatPage();
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de Qwen. Inicia sesión con: barhel login qwen');
        }
        await this.dismissModals();
        const previousCount = await this.countResponseBlocks();
        const previousText = await this.extractLatestResponseText();
        // 1. Inyección universal
        await this.injectPrompt(inputSelector, prompt);
        // 2. Disparar envío único confirmado
        await this.submitPrompt(inputSelector);
        // 3. Esperar respuesta nueva y estabilizada con streaming deltas
        return await this.waitForNewResponse(previousCount, previousText, onChunk);
    }
}
//# sourceMappingURL=QwenDriver.js.map