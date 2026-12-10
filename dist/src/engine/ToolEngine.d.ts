import { ActionPayload, ToolResult } from '../types/actions.js';
import { CodeGraphEngine } from '../codegraph/CodeGraphEngine.js';
import { TestSandbox } from '../testing/TestSandbox.js';
import { McpClientManager } from '../mcp/McpClientManager.js';
export interface CommandPolicy {
    deny: string[];
    allow: string[];
}
export interface ConfirmContext {
    action: 'write_file' | 'edit_file' | 'run_command' | 'system_action';
    path?: string;
    command?: string;
    reason?: string;
    diff?: string | null;
}
export type ConfirmHandler = (question: string, context: ConfirmContext) => Promise<boolean>;
export declare class ToolEngine {
    private workdir;
    private autonomous;
    private planOnly;
    private policies;
    private codegraphEngine;
    private testSandbox;
    private mcpManager;
    private readonly IGNORED_DIRS;
    private workdirReal;
    private confirmHandler?;
    constructor(workdir?: string, autonomous?: boolean, policies?: Partial<CommandPolicy>);
    getMcpManager(): McpClientManager;
    getCodeGraph(): CodeGraphEngine;
    getTestSandbox(): TestSandbox;
    getWorkdir(): string;
    setWorkdir(newWorkdir: string): void;
    setAutonomous(autonomous: boolean): void;
    setPlanOnly(planOnly: boolean): void;
    isPlanOnly(): boolean;
    setConfirmHandler(handler?: ConfirmHandler): void;
    /**
     * Ejecuta una acción ReAct solicitada por el modelo
     */
    execute(action: ActionPayload): Promise<ToolResult>;
    /**
     * Lee el contenido de un archivo en texto plano UTF-8, con soporte opcional de rango de líneas
     */
    private readFile;
    /**
     * Edita parcialmente un archivo reemplazando un bloque exacto (oldText -> newText)
     */
    private editFileWithConfirmation;
    /**
     * Escribe un archivo solicitando confirmación si no está en modo autónomo
     */
    private writeFileWithConfirmation;
    /**
     * Genera un preview de diff unificado old→new para mostrar en la confirmación de sobrescritura
     */
    private createDiffPreview;
    /**
     * Ejecuta un comando en terminal solicitando confirmación si no está en modo autónomo.
     * Orden de seguridad: DENYLIST (bloqueo siempre) → ALLOWLIST (sin confirmación) → confirmación.
     */
    private runCommandWithConfirmation;
    private isSystemModifyingCommand;
    /**
     * Ejecuta instalaciones o cambios en el sistema solicitando SIEMPRE permiso explícito al usuario
     * (incluso cuando el modo autónomo está activado).
     */
    private runSystemAction;
    private matchesPolicy;
    /**
     * Lista archivos del directorio excluyendo carpetas pesadas
     */
    private listDirectory;
    private scanDirRecursive;
    /**
     * Busca coincidencias de un patrón regex en el contenido de archivos dentro del workspace
     */
    private grep;
    /**
     * Lista archivos/entradas que coinciden con un patrón glob dentro del workspace
     */
    private glob;
    /**
     * Ejecuta el primer script del proyecto en prioridad typecheck → lint → build
     */
    private check;
    /**
     * Pregunta interactiva: usa confirmHandler inyectado (ej. Web UI) o readline [y/N] en CLI
     */
    private requestUserConfirmation;
    private resolveSafePath;
    private resolveRealPath;
    /**
     * Verifica que una ruta resuelta quede dentro del workspace, incluso a través
     * de symlinks/junctions. Lanza un error si intenta escapar.
     */
    private assertInsideWorkdir;
    /**
     * Ejecuta consultas rápidas en el grafo de código (CodeGraph)
     */
    private executeCodeGraph;
    /**
     * Carga y activa las instrucciones de una Skill instalada
     */
    private executeSkill;
    /**
     * Ejecuta un fragmento de prueba en sandbox aislado
     */
    private executeEvalCode;
    /**
     * Ejecuta el runner de pruebas del proyecto
     */
    private executeAutoTest;
    /**
     * Ejecuta una herramienta en un servidor MCP configurado (respeta confirmaciones en modo seguro)
     */
    private executeMcpCall;
    /**
     * Ejecuta una petición HTTP webhook externa
     */
    private executeWebhook;
}
