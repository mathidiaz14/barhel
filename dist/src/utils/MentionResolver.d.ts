import type { CodeGraphEngine } from '../codegraph/CodeGraphEngine.js';
export interface MentionCandidate {
    type: 'file' | 'symbol';
    label: string;
    detail?: string;
}
export declare class MentionResolver {
    /**
     * Extrae menciones @ruta o @Simbolo evitando direcciones de email (requiere inicio o espacio previo)
     */
    static extractMentions(text: string): string[];
    /**
     * Resuelve menciones @archivo o @símbolo de forma segura dentro del workdir
     */
    static resolveMentions(workdir: string, text: string, codeGraph?: CodeGraphEngine, maxTotalChars?: number): Promise<{
        block: string;
        resolved: string[];
    }>;
    /**
     * Lista sugerencias de archivos y símbolos para el autocompletado '@' en la UI
     */
    static searchCandidates(workdir: string, query: string, codeGraph?: CodeGraphEngine, limit?: number): Promise<MentionCandidate[]>;
    private static listWorkspaceFiles;
}
