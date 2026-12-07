import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const DEEPSEEK_CONFIG = {
    id: ProviderType.DEEPSEEK,
    displayName: 'DeepSeek Chat (Leader)',
    url: 'https://chat.deepseek.com',
    sessionDirName: 'deepseek',
    defaultTimeoutMs: 300000, // 5 minutos
    selectors: {
        inputPrompt: [
            '#chat-input',
            'textarea[id="chat-input"]',
            'textarea[placeholder*="DeepSeek"]',
            'textarea[placeholder*="Pregúnt"]',
            'textarea[placeholder*="Ask"]',
            'textarea[placeholder*="Message"]',
            'textarea.ds-input',
            'div[class*="chat-input"] textarea',
            'div[class*="input"] textarea',
            'textarea',
            'div[contenteditable="true"]',
            '[contenteditable="true"]',
        ],
        sendButton: [
            'div[role="button"][aria-label*="Send"]',
            'div[role="button"][aria-label*="Enviar"]',
            'button[aria-label*="Send"]',
            'button[aria-label*="Enviar"]',
            'div[class*="send-button"]',
            'div[class*="send-btn"]',
            'div[class*="send_button"]',
            'button[type="submit"]',
        ],
        stopButton: [
            'div[role="button"][aria-label*="Stop"]',
            'button[aria-label*="Stop"]',
            'button[aria-label*="Detener"]',
            'div[class*="stop"]',
            '.ds-loading-icon',
            'svg.ds-stop-icon',
            'div.ds-icon-button:has(rect)',
            'button:has(rect)',
            'button:has(svg.ds-stop-icon)',
            'div:has(svg.ds-stop-icon)',
        ],
        responseContainer: [
            '.ds-markdown',
            '.ds-markdown-html',
            'div[class*="ds-markdown"]',
            'div.ds-message-item:not(:has(.ds-message-user))',
            'div.ds-message-item',
            'div.chat-message:not(.chat-message-user)',
            'div[class*="message-assistant"]',
            'div[class*="message-content"]',
            'div.markdown-body',
            'div.markdown',
        ],
        chatTurns: [
            'div.ds-message-item',
            'div[class*="chat-message"]',
            'div[class*="message-content"]',
        ],
    },
};
export class DeepSeekDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...DEEPSEEK_CONFIG, ...customConfig });
    }
    async isStreaming() {
        if (!this.page)
            return false;
        for (const stopSel of this.config.selectors.stopButton) {
            try {
                const stopEl = this.page.locator(stopSel).first();
                if (await stopEl.isVisible({ timeout: 250 })) {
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
            throw new Error('Driver DeepSeek no está inicializado.');
        await this.ensureChatPage();
        // 1. Localizar input con polling y auto-healing semántico
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de DeepSeek. Si no has iniciado sesión, ejecuta primero: barhel login deepseek');
        }
        await this.dismissModals();
        // Capturar estado previo del DOM antes de enviar el nuevo turno
        const previousTurnCount = await this.countResponses();
        const previousText = await this.extractLatestResponse();
        // 2. Inyección universal y ultra-fiable del prompt (Clipboard/DataTransfer + fallback)
        await this.injectPrompt(inputSelector, prompt);
        // 3. Disparar envío único confirmado (evita envíos duplicados o clics accidentales)
        await this.submitPrompt(inputSelector);
        // 4. Esperar generación y streaming del NUEVO turno con detección de errores web en vivo
        return await this.waitForNewResponse(previousTurnCount, previousText, onChunk, () => this.extractLatestResponse(), () => this.countResponses());
    }
    async countResponses() {
        if (!this.page)
            return 0;
        try {
            return await this.page.evaluate(() => {
                const sel = '.ds-markdown, .ds-markdown-html, div[class*="ds-markdown"], div.ds-message-item:not(:has(.ds-message-user))';
                return document.querySelectorAll(sel).length;
            });
        }
        catch {
            return 0;
        }
    }
    async extractLatestResponse() {
        if (!this.page)
            return '';
        try {
            const text = await this.page.evaluate(() => {
                // 1. Probar selectores de bloques de respuesta de DeepSeek
                const candidateSelectors = [
                    '.ds-markdown',
                    '.ds-markdown-html',
                    'div[class*="ds-markdown"]',
                    'div.ds-message-item:not(:has(.ds-message-user))',
                    'div[class*="message-assistant"]',
                    'div[class*="chat-message"]:not([class*="user"])',
                    'div[class*="message-content"]',
                    'div.markdown-body',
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
                // 2. Fallback: buscar los turnos de conversación y tomar el último del asistente
                const allMessages = Array.from(document.querySelectorAll('div[class*="message"], div[class*="chat"], article'));
                for (let i = allMessages.length - 1; i >= 0; i--) {
                    const el = allMessages[i];
                    const cls = el.className || '';
                    if (typeof cls === 'string' && (cls.includes('user') || cls.includes('input') || cls.includes('prompt'))) {
                        continue;
                    }
                    const clone = el.cloneNode(true);
                    clone.querySelectorAll('button, svg').forEach((n) => n.remove());
                    const t = clone.innerText?.trim() || '';
                    if (t.length > 5 && !t.startsWith('barhel') && !t.includes('ERES BARHEL')) {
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
//# sourceMappingURL=DeepSeekDriver.js.map