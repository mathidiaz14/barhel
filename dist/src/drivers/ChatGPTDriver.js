import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const CHATGPT_CONFIG = {
    id: ProviderType.CHATGPT,
    displayName: 'ChatGPT (GPT-4o / o1)',
    url: 'https://chatgpt.com',
    sessionDirName: 'chatgpt',
    defaultTimeoutMs: 300000,
    selectors: {
        inputPrompt: [
            '#prompt-textarea',
            'div#prompt-textarea[contenteditable="true"]',
            'div#prompt-textarea',
            'div[contenteditable="true"]',
            'p[data-placeholder]',
            'textarea[placeholder*="Message"]',
            'textarea',
        ],
        sendButton: [
            'button[data-testid="send-button"]',
            'button[data-testid="fruitjuice-send-button"]',
            'button[aria-label*="Send prompt"]',
            'button[aria-label*="Send message"]',
            'button[aria-label*="Enviar mensaje"]',
        ],
        stopButton: [
            'button[data-testid="stop-button"]',
            'button[aria-label*="Stop streaming"]',
            'button[aria-label*="Stop generating"]',
            'button.stop-button',
        ],
        responseContainer: [
            '[data-message-author-role="assistant"] .markdown',
            '[data-message-author-role="assistant"]',
            'article[data-testid^="conversation-turn"] .markdown',
            'article .markdown',
            'div.markdown',
        ],
        chatTurns: [
            'article[data-testid^="conversation-turn"]',
            'article',
            'div[data-message-author-role="assistant"]',
        ],
    },
};
export class ChatGPTDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...CHATGPT_CONFIG, ...customConfig });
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
            throw new Error('Driver ChatGPT no está inicializado.');
        await this.ensureChatPage();
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de ChatGPT. Inicia sesión con: barhel login chatgpt');
        }
        await this.dismissModals();
        const previousCount = await this.countResponseBlocks();
        const previousText = await this.extractLatestResponse();
        // 1. Inyectar prompt con soporte para ProseMirror y ContentEditable de ChatGPT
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
                    '[data-message-author-role="assistant"] .markdown',
                    '[data-message-author-role="assistant"]',
                    'article[data-testid^="conversation-turn"] .markdown',
                    'div.markdown',
                ];
                for (const sel of candidateSelectors) {
                    const els = Array.from(document.querySelectorAll(sel));
                    if (els.length > 0) {
                        const last = els[els.length - 1];
                        const clone = last.cloneNode(true);
                        clone.querySelectorAll('button, svg, [class*="action"], [class*="button"]').forEach((n) => n.remove());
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
//# sourceMappingURL=ChatGPTDriver.js.map