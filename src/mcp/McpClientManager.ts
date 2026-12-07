import fs from 'node:fs';
import path from 'node:path';
import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import { getSessionBasePath } from '../utils/session.js';
import { logger } from '../utils/logger.js';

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

interface PendingRpc {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class StdioMcpClient {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buffer = '';
  private nextId = 1;
  private pending = new Map<number, PendingRpc>();
  public tools: McpToolInfo[] = [];
  public connected = false;
  public lastError?: string;

  constructor(
    public readonly name: string,
    private readonly config: McpServerConfig
  ) {}

  public async connect(timeoutMs = 10000): Promise<void> {
    if (this.connected && this.proc) return;

    this.proc = spawn(this.config.command, this.config.args || [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...(this.config.env || {}) },
      windowsHide: true,
    });

    this.proc.stdout.setEncoding('utf-8');
    this.proc.stdout.on('data', (chunk: string) => this.handleData(chunk));
    this.proc.stderr.setEncoding('utf-8');
    this.proc.stderr.on('data', () => {
      // stderr de servidores MCP suele ser logging informativo
    });

    this.proc.on('exit', (code) => {
      this.connected = false;
      for (const [, p] of this.pending.entries()) {
        clearTimeout(p.timer);
        p.reject(new Error(`Servidor MCP "${this.name}" finalizó (código ${code ?? 'null'}).`));
      }
      this.pending.clear();
    });

    try {
      await this.request(
        'initialize',
        {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'barhel', version: '1.0.0' },
        },
        timeoutMs
      );
      this.notify('notifications/initialized', {});

      const listRes = (await this.request('tools/list', {}, timeoutMs)) as { tools?: McpToolInfo[] };
      this.tools = Array.isArray(listRes?.tools) ? listRes.tools : [];
      this.connected = true;
      this.lastError = undefined;
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.close();
      throw err;
    }
  }

  public async callTool(toolName: string, args: Record<string, unknown> = {}, timeoutMs = 30000): Promise<string> {
    if (!this.connected) {
      await this.connect();
    }
    const res = (await this.request(
      'tools/call',
      { name: toolName, arguments: args },
      timeoutMs
    )) as { content?: { type?: string; text?: string }[]; isError?: boolean };

    const texts = Array.isArray(res?.content)
      ? res.content.map((c) => c.text ?? JSON.stringify(c)).join('\n')
      : JSON.stringify(res);

    if (res?.isError) {
      throw new Error(texts || `Error en herramienta MCP ${this.name}/${toolName}`);
    }
    return texts || '(sin salida)';
  }

  public close(): void {
    this.connected = false;
    for (const [, p] of this.pending.entries()) {
      clearTimeout(p.timer);
      p.reject(new Error(`Cliente MCP "${this.name}" cerrado.`));
    }
    this.pending.clear();
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // ignorar
      }
      this.proc = null;
    }
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (!this.proc) return;
    const payload = JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n';
    this.proc.stdin.write(payload);
  }

  private request(method: string, params: Record<string, unknown>, timeoutMs: number): Promise<unknown> {
    if (!this.proc) return Promise.reject(new Error(`Proceso MCP "${this.name}" no iniciado.`));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout (${timeoutMs}ms) esperando "${method}" en MCP "${this.name}".`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
      this.proc!.stdin.write(payload);
    });
  }

  private handleData(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      try {
        const msg = JSON.parse(line) as {
          id?: number;
          result?: unknown;
          error?: { message?: string };
        };
        if (typeof msg.id === 'number' && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          clearTimeout(p.timer);
          if (msg.error) {
            p.reject(new Error(msg.error.message || 'Error JSON-RPC MCP'));
          } else {
            p.resolve(msg.result);
          }
        }
      } catch {
        // ignorar líneas no JSON
      }
    }
  }
}

export class McpClientManager {
  private clients = new Map<string, StdioMcpClient>();
  private loaded = false;

  constructor(private workdir: string) {}

  public setWorkdir(newWorkdir: string): void {
    this.closeAll();
    this.workdir = newWorkdir;
    this.loaded = false;
  }

  public loadConfig(): Record<string, McpServerConfig> {
    const merged: Record<string, McpServerConfig> = {};
    const paths = [
      path.join(getSessionBasePath(), 'mcp.json'),
      path.join(path.resolve(this.workdir), '.barhel', 'mcp.json'),
    ];
    for (const p of paths) {
      if (!fs.existsSync(p)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(p, 'utf-8')) as {
          mcpServers?: Record<string, McpServerConfig>;
        };
        if (raw?.mcpServers && typeof raw.mcpServers === 'object') {
          Object.assign(merged, raw.mcpServers);
        }
      } catch (err) {
        logger.warn(`mcp.json inválido en ${p}: ${err}`);
      }
    }
    return merged;
  }

  public async ensureConnected(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    const servers = this.loadConfig();
    for (const [name, cfg] of Object.entries(servers)) {
      if (!cfg?.command) continue;
      const client = new StdioMcpClient(name, cfg);
      this.clients.set(name, client);
      try {
        await client.connect(8000);
      } catch (err) {
        logger.warn(`No se pudo conectar servidor MCP "${name}": ${err}`);
      }
    }
  }

  public async callTool(serverName: string, toolName: string, args: Record<string, unknown> = {}): Promise<string> {
    await this.ensureConnected();
    const client = this.clients.get(serverName);
    if (!client) {
      const available = [...this.clients.keys()].join(', ') || '(ninguno configurado en mcp.json)';
      throw new Error(`Servidor MCP "${serverName}" no encontrado. Disponibles: ${available}`);
    }
    return await client.callTool(toolName, args);
  }

  public listStatus(): McpServerStatus[] {
    const out: McpServerStatus[] = [];
    for (const [name, client] of this.clients.entries()) {
      out.push({
        name,
        connected: client.connected,
        tools: client.tools,
        error: client.lastError,
      });
    }
    return out;
  }

  public getPromptCatalog(): string {
    const lines: string[] = [];
    for (const [name, client] of this.clients.entries()) {
      if (!client.connected || client.tools.length === 0) continue;
      for (const t of client.tools.slice(0, 20)) {
        lines.push(`- server="${name}", tool="${t.name}": ${t.description || 'Herramienta MCP'}`);
      }
    }
    if (lines.length === 0) return '';
    return `\n🔌 HERRAMIENTAS MCP CONECTADAS (usa action.type="mcp_call" con "server", "tool", "args"):\n${lines.join('\n')}\n`;
  }

  public closeAll(): void {
    for (const client of this.clients.values()) {
      client.close();
    }
    this.clients.clear();
    this.loaded = false;
  }
}
