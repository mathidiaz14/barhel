import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const GEMINI_CONFIG = {
    id: ProviderType.GEMINI,
    displayName: 'Gemini (Flash 2.0 / Pro)',
    url: 'https://gemini.google.com/app',
    sessionDirName: 'gemini',
    defaultTimeoutMs: 300000,
    selectors: {
        inputPrompt: [
            'rich-textarea .ql-editor',
            'div.ql-editor',
            'rich-textarea p',
            'div[contenteditable="true"]',
            'rich-textarea div[role="textbox"]',
            'textarea[placeholder*="Ask"]',
            'textarea',
        ],
        sendButton: [
            'button[aria-label*="Send message"]',
            'button[aria-label*="Enviar mensaje"]',
            'button[aria-label*="Send prompt"]',
            'button[aria-label*="Enviar instrucción"]',
            'button.send-button',
            'button:has(mat-icon[data-mat-icon-name="send"])',
            'button.send-button-container',
            'button[aria-label*="Send"]',
        ],
        stopButton: [
            'button[aria-label*="Stop response"]',
            'button[aria-label*="Detener respuesta"]',
            'button.stop-button',
            'mat-progress-spinner',
            'div.loading-indicator',
        ],
        responseContainer: [
            'message-content .model-response-text',
            'message-content',
            'model-response',
            'div.model-response-text',
            'div.response-container',
            'div.markdown',
            '.response-text',
        ],
        chatTurns: [
            'conversation-turn',
            'div.conversation-turn',
            'model-response',
            'message-content',
        ],
    },
};
export class GeminiDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...GEMINI_CONFIG, ...customConfig });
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
            throw new Error('Driver Gemini no está inicializado.');
        await this.ensureChatPage();
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de Gemini. Inicia sesión con: barhel login gemini');
        }
        await this.dismissModals();
        const previousCount = await this.countResponseBlocks();
        const previousText = await this.extractLatestResponse();
        // 1. Inyectar prompt con soporte para Quill rich-editor
        await this.injectPrompt(inputSelector, prompt);
        // 2. Disparar envío único confirmado
        await this.submitPrompt(inputSelector);
        // 3. Esperar respuesta nueva y estabilizada
        return await this.waitForNewResponse(previousCount, previousText, onChunk, () => this.extractLatestResponse());
    }
    async extractLatestResponse() {
        if (!this.page)
            return '';
        try {
            const text = await this.page.evaluate(() => {
                const candidateSelectors = [
                    'message-content .model-response-text',
                    'message-content',
                    'div.model-response-text',
                    'div.response-container',
                    'div.markdown',
                ];
                for (const sel of candidateSelectors) {
                    const els = Array.from(document.querySelectorAll(sel));
                    if (els.length > 0) {
                        const last = els[els.length - 1];
                        const clone = last.cloneNode(true);
                        clone.querySelectorAll('button, mat-icon, [class*="action"], [class*="button"]').forEach((n) => n.remove());
                        const t = clone.innerText?.trim() || clone.textContent?.trim() || '';
                        if (t.length > 0)
                            return t;
                    }
                }
                return '';
            });
            return text ? text.trim() : '';
        }
        catch {
            return '';
        }
    }
}
//# sourceMappingURL=GeminiDriver.js.map