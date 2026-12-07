import { BrowserContext, Page } from 'playwright';
import { ProviderConfig, ProviderType } from '../types/providers.js';
export declare class WebProviderError extends Error {
    readonly reason: string;
    constructor(message: string, reason: string);
}
export declare abstract class BaseDriver {
    protected config: ProviderConfig;
    protected context: BrowserContext | null;
    protected page: Page | null;
    protected isInitialized: boolean;
    constructor(config: ProviderConfig);
    get providerId(): ProviderType;
    get displayName(): string;
    protected currentChatUrl?: string;
    setChatUrl(url?: string): void;
    getChatUrl(): string | undefined;
    /**
     * Inicializa el contexto de navegador persistente con técnicas anti-detección avanzadas
     */
    init(headless?: boolean, initialChatUrl?: string): Promise<void>;
    /**
     * Abre la URL del proveedor y permite al usuario autenticarse manualmente.
     * En modo consola (waitForEnter=true) espera Enter en terminal antes de cerrar.
     * En modo web (waitForEnter=false) deja el navegador abierto para que el
     * controlador lo cierre más tarde (la sesión persiste en el perfil).
     */
    login(waitForEnter?: boolean): Promise<void>;
    /**
     * Navega a la página del chat (o a una URL de chat específica) y espera a que esté lista
     */
    ensureChatPage(targetChatUrl?: string, checkAuth?: boolean): Promise<void>;
    /**
     * Inyecta de forma universal y ultra-rápida prompts de cualquier longitud
     * compatible con editores ricos (Lexical, ProseMirror, React, Draft.js, Svelte).
     */
    injectPrompt(inputSelector: string, prompt: string): Promise<void>;
    /**
     * Detecta tempranamente errores de la web (Rate Limits, Cloudflare, saturación)
     */
    detectWebErrors(): Promise<string | null>;
    /**
     * Auto-healing: Encuentra semánticamente el campo de entrada si los selectores cambiaron
     */
    findSemanticInput(): Promise<string | null>;
    /**
     * Cierra automáticamente popups, banners o modales que bloqueen la interfaz
     */
    dismissModals(): Promise<void>;
    /**
     * Detiene en caliente la generación del LLM haciendo clic en el botón de stop o enviando Escape
     */
    stopGeneration(): Promise<boolean>;
    /**
     * Método abstracto para enviar prompt y esperar la respuesta completa del LLM con soporte de streaming opcional
     */
    abstract sendMessage(prompt: string, onChunk?: (chunk: string) => void): Promise<string>;
    /**
     * Método abstracto para verificar si la respuesta sigue en proceso (streaming)
     */
    abstract isStreaming(): Promise<boolean>;
    /**
     * Cierra el contexto del navegador y libera recursos
     */
    close(): Promise<void>;
    /**
     * Helper seguro para encontrar un elemento entre una lista de selectores alternativos.
     * El auto-healing semántico solo se activa cuando se busca explícitamente el input de prompt.
     */
    protected findFirstVisibleSelector(selectors: string[], timeoutMs?: number, allowSemanticInputFallback?: boolean): Promise<string | null>;
    /**
     * Verifica si el campo de entrada quedó vacío (útil para confirmar si el prompt ya se envió)
     */
    protected isInputEmpty(inputSelector: string): Promise<boolean>;
    /**
     * Envía el prompt de forma controlada (1 sola acción efectiva) verificando si el input se vació
     * para evitar envíos duplicados o clics en botones irrelevantes.
     */
    protected submitPrompt(inputSelector: string): Promise<void>;
    /**
     * Cuenta los bloques de respuesta actualmente presentes en el DOM
     */
    protected countResponseBlocks(selectors?: string[]): Promise<number>;
    /**
     * Extrae el texto limpio del último bloque de respuesta del asistente
     */
    protected extractLatestResponseText(selectors?: string[]): Promise<string>;
    /**
     * Espera a que aparezca una respuesta NUEVA (distinta al turno previo), emite deltas en streaming
     * y termina en cuanto el contenido se estabiliza y deja de hacer streaming.
     */
    protected waitForNewResponse(previousCount: number, previousText: string, onChunk?: (chunk: string) => void, extractFn?: () => Promise<string>, countFn?: () => Promise<number>): Promise<string>;
    /**
     * Diagnóstico exhaustivo de salud, autenticación y selectores de UI del proveedor
     */
    verifyHealth(testPing?: boolean): Promise<DriverHealthReport>;
    /**
     * Verifica que los selectores clave del proveedor sigan presentes en la página.
     */
    verifyUI(): Promise<{
        name: string;
        found: boolean;
        selector?: string;
    }[]>;
}
export interface DriverHealthReport {
    providerId: string;
    displayName: string;
    url: string;
    currentUrl?: string;
    authenticated: boolean;
    authReason?: string;
    cloudflareBlocked: boolean;
    inputSelectorFound: boolean;
    inputSelector?: string;
    sendButtonFound: boolean;
    sendButtonSelector?: string;
    responseContainerFound: boolean;
    latencyMs: number;
    pingSuccess?: boolean;
    pingResponse?: string;
    pingDurationMs?: number;
    error?: string;
}
