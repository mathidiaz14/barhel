export interface McpServerConfig {
    command: string;
    args?: string[];
    env?: Record<string, string>;
}
export interface McpToolInfo {
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
}
export interface McpServerStatus {
    name: string;
    connected: boolean;
    tools: McpToolInfo[];
    error?: string;
}
export declare class McpClientManager {
    private workdir;
    private clients;
    private loaded;
    constructor(workdir: string);
    setWorkdir(newWorkdir: string): void;
    loadConfig(): Record<string, McpServerConfig>;
    ensureConnected(): Promise<void>;
    callTool(serverName: string, toolName: string, args?: Record<string, unknown>): Promise<string>;
    listStatus(): McpServerStatus[];
    getPromptCatalog(): string;
    closeAll(): void;
}
