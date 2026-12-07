import { BaseDriver } from './BaseDriver.js';
import { ProviderType } from '../types/providers.js';
export const CLAUDE_CONFIG = {
    id: ProviderType.CLAUDE,
    displayName: 'Claude (Anthropic)',
    url: 'https://claude.ai/new',
    sessionDirName: 'claude',
    defaultTimeoutMs: 300000,
    selectors: {
        inputPrompt: [
            'div[contenteditable="true"].ProseMirror',
            'div[contenteditable="true"]',
            'p[data-placeholder]',
            'div.ProseMirror',
            'textarea',
        ],
        sendButton: [
            'button[aria-label*="Send Message"]',
            'button[aria-label*="Send"]',
            'button[aria-label*="Enviar"]',
            'button:has(svg.lucide-arrow-up)',
        ],
        stopButton: [
            'button[aria-label*="Stop response"]',
            'button[aria-label*="Stop"]',
            'button[aria-label*="Detener"]',
            'button:has(svg.lucide-square)',
            'div.loading-indicator',
        ],
        responseContainer: [
            'div.font-claude-message',
            'div[data-is-streaming]',
            'div.standard-markdown',
            'div[class*="font-claude"]',
            'div.markdown',
        ],
        chatTurns: [
            'div[data-test-render-count]',
            'div.font-claude-message',
            'div[class*="font-claude"]',
        ],
    },
};
export class ClaudeDriver extends BaseDriver {
    constructor(customConfig) {
        super({ ...CLAUDE_CONFIG, ...customConfig });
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
            throw new Error('Driver Claude no está inicializado.');
        await this.ensureChatPage();
        const inputSelector = await this.findFirstVisibleSelector(this.config.selectors.inputPrompt, 10000, true);
        if (!inputSelector) {
            throw new Error('No se encontró el campo de entrada de Claude. Inicia sesión con: barhel login claude');
        }
        await this.dismissModals();
        const previousCount = await this.countResponseBlocks();
        const previousText = await this.extractLatestResponseText();
        // 1. Inyectar prompt con soporte para ProseMirror rico
        await this.injectPrompt(inputSelector, prompt);
        // 2. Disparar envío único confirmado
        await this.submitPrompt(inputSelector);
        // 3. Esperar respuesta nueva y estabilizada con streaming deltas
        return await this.waitForNewResponse(previousCount, previousText, onChunk);
    }
}
//# sourceMappingURL=ClaudeDriver.js.map