import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import fg from 'fast-glob';
import { createTwoFilesPatch } from 'diff';
import pc from 'picocolors';
import { logger } from '../utils/logger.js';
import { execAsync } from '../utils/exec.js';
import { CodeGraphEngine } from '../codegraph/CodeGraphEngine.js';
import { SkillManager } from '../skills/SkillManager.js';
import { TestSandbox } from '../testing/TestSandbox.js';
import { MemoryStore } from '../utils/MemoryStore.js';
import { McpClientManager } from '../mcp/McpClientManager.js';
const DEFAULT_DENY_PATTERNS = [
    'rm\\s+-(?:rf|r\\s+f|f\\s+r|fr)\\b',
    'mkfs(?:\\.\\w+)?\\b',
    '>\\s*/dev/(?:sd|nvm|hd)[a-z]',
    '\\b(?:shutdown|poweroff|halt|reboot)\\b',
    'curl\\b[^|]*\\|\\s*(?:ba|da)?sh\\b',
    'git\\s+push\\s+--force(?:\\b|$)',
    ':\\s*\\(\\s*\\)\\s*\\{',
];
export class ToolEngine {
    workdir;
    autonomous;
    planOnly;
    policies;
    codegraphEngine;
    testSandbox;
    mcpManager;
    IGNORED_DIRS = new Set([
        'node_modules',
        '.git',
        'dist',
        'build',
        '.next',
        '.dev-agent-sessions',
        '.vscode',
        '.idea',
        'coverage',
    ]);
    workdirReal;
    confirmHandler;
    constructor(workdir = process.cwd(), autonomous = false, policies) {
        this.workdir = path.resolve(workdir);
        this.workdirReal = this.resolveRealPath(this.workdir);
        this.autonomous = autonomous;
        this.planOnly = false;
        this.policies = {
            deny: [...DEFAULT_DENY_PATTERNS, ...(policies?.deny ?? [])],
            allow: policies?.allow ?? [],
        };
        this.codegraphEngine = new CodeGraphEngine(this.workdir);
        this.testSandbox = new TestSandbox(this.workdir);
        this.mcpManager = new McpClientManager(this.workdir);
    }
    getMcpManager() {
        return this.mcpManager;
    }
    getCodeGraph() {
        return this.codegraphEngine;
    }
    getTestSandbox() {
        return this.testSandbox;
    }
    getWorkdir() {
        return this.workdir;
    }
    setWorkdir(newWorkdir) {
        const resolved = path.resolve(newWorkdir);
        if (!fs.existsSync(resolved)) {
            throw new Error(`El directorio "${newWorkdir}" no existe.`);
        }
        const stat = fs.statSync(resolved);
        if (!stat.isDirectory()) {
            throw new Error(`La ruta "${newWorkdir}" no es un directorio válido.`);
        }
        this.workdir = resolved;
        this.workdirReal = this.resolveRealPath(this.workdir);
        this.codegraphEngine = new CodeGraphEngine(this.workdir);
        this.testSandbox = new TestSandbox(this.workdir);
        this.mcpManager.setWorkdir(this.workdir);
    }
    setAutonomous(autonomous) {
        this.autonomous = autonomous;
    }
    setPlanOnly(planOnly) {
        this.planOnly = planOnly;
    }
    isPlanOnly() {
        return this.planOnly;
    }
    setConfirmHandler(handler) {
        this.confirmHandler = handler;
    }
    /**
     * Ejecuta una acción ReAct solicitada por el modelo
     */
    async execute(action) {
        try {
            switch (action.type) {
                case 'read_file':
                    return await this.readFile(action.path, action.startLine, action.endLine);
                case 'write_file':
                    return await this.writeFileWithConfirmation(action.path, action.content ?? '');
                case 'edit_file':
                    return await this.editFileWithConfirmation(action.path, action.oldText ?? '', action.newText ?? '');
                case 'run_command':
                    return await this.runCommandWithConfirmation(action.command);
                case 'system_action':
                    return await this.runSystemAction(action.command, action.reason);
                case 'list_directory':
                    return await this.listDirectory(action.path || '.');
                case 'grep':
                    return await this.grep(action.pattern, action.path);
                case 'glob':
                    return await this.glob(action.pattern, action.path);
                case 'check':
                    return await this.check();
                case 'eval_code':
                    return await this.executeEvalCode(action.code || '', action.language || 'typescript');
                case 'auto_test':
                    return await this.executeAutoTest(action.targetFile);
                case 'codegraph':
                    return await this.executeCodeGraph(action.symbol, action.query);
                case 'use_skill':
                    return await this.executeSkill(action.skill);
                case 'save_memory': {
                    const fact = (action.fact || '').trim();
                    if (!fact) {
                        return { success: false, output: 'Se requiere "fact" para guardar en memoria.', error: 'fact vacío' };
                    }
                    MemoryStore.add(this.workdir, fact);
                    return { success: true, output: `Memoria persistente guardada: "${fact}"` };
                }
                case 'mcp_call':
                    return await this.executeMcpCall(action.server, action.tool, action.args || {});
                case 'webhook':
                    return await this.executeWebhook(action.url, action.method, action.headers, action.body);
                case 'finish':
                    return {
                        success: true,
                        output: `Tarea finalizada con éxito. Resumen:\n${action.summary}`,
                        isFinish: true,
                    };
                case 'delegate_task':
                    // El orquestador maneja la delegación a través de los drivers
                    return {
                        success: true,
                        output: 'Delegación en curso...',
                    };
                case 'delegate_batch':
                    // El orquestador maneja la delegación paralela a través de los drivers
                    return {
                        success: true,
                        output: 'Delegación paralela en curso...',
                    };
                default:
                    return {
                        success: false,
                        error: `Acción desconocida: ${action.type}`,
                        output: '',
                    };
            }
        }
        catch (err) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            return {
                success: false,
                error: errorMsg,
                output: `Error al ejecutar ${action.type}: ${errorMsg}`,
            };
        }
    }
    /**
     * Lee el contenido de un archivo en texto plano UTF-8, con soporte opcional de rango de líneas
     */
    async readFile(relPath, startLine, endLine) {
        const fullPath = this.resolveSafePath(relPath);
        if (!fs.existsSync(fullPath)) {
            return {
                success: false,
                error: `El archivo no existe: ${relPath}`,
                output: `Error: El archivo "${relPath}" no fue encontrado en el workspace.`,
            };
        }
        const stat = fs.statSync(fullPath);
        if (stat.isDirectory()) {
            return {
                success: false,
                error: `La ruta es un directorio, no un archivo: ${relPath}`,
                output: `Error: "${relPath}" es un directorio. Usa list_directory para explorar.`,
            };
        }
        const content = fs.readFileSync(fullPath, 'utf-8');
        const lines = content.split(/\r?\n/);
        const totalLines = lines.length;
        if (startLine !== undefined || endLine !== undefined) {
            const from = Math.max(1, Math.floor(startLine ?? 1));
            const to = Math.min(totalLines, Math.floor(endLine ?? Math.min(totalLines, from + 200)));
            if (from > totalLines) {
                return {
                    success: false,
                    error: `startLine (${from}) excede el total de líneas (${totalLines}).`,
                    output: `Error: "${relPath}" tiene solo ${totalLines} líneas.`,
                };
            }
            const slice = lines
                .slice(from - 1, to)
                .map((line, i) => `${from + i}: ${line}`)
                .join('\n');
            return {
                success: true,
                output: `[${relPath} líneas ${from}-${to} de ${totalLines}]\n${slice}`,
            };
        }
        // Para archivos grandes (> 300 líneas), devolver numerado y acotado sugiriendo startLine/endLine
        const MAX_DEFAULT_LINES = 300;
        if (totalLines > MAX_DEFAULT_LINES) {
            const head = lines
                .slice(0, MAX_DEFAULT_LINES)
                .map((line, i) => `${i + 1}: ${line}`)
                .join('\n');
            return {
                success: true,
                output: `[${relPath} líneas 1-${MAX_DEFAULT_LINES} de ${totalLines} (truncado; usa startLine/endLine para leer el resto)]\n${head}`,
            };
        }
        return {
            success: true,
            output: content,
        };
    }
    /**
     * Edita parcialmente un archivo reemplazando un bloque exacto (oldText -> newText)
     */
    async editFileWithConfirmation(relPath, oldText, newText) {
        const fullPath = this.resolveSafePath(relPath);
        if (!fs.existsSync(fullPath)) {
            return {
                success: false,
                error: `El archivo no existe: ${relPath}`,
                output: `Error: No se puede editar "${relPath}" porque no existe. Usa write_file para crearlo.`,
            };
        }
        const originalContent = fs.readFileSync(fullPath, 'utf-8');
        // Normalizar CRLF si el archivo tiene \r\n pero el LLM envió \n
        const usesCRLF = originalContent.includes('\r\n') && !oldText.includes('\r\n');
        const normalizedOld = usesCRLF ? oldText.replace(/\n/g, '\r\n') : oldText;
        const normalizedNew = usesCRLF ? newText.replace(/\n/g, '\r\n') : newText;
        const firstIdx = originalContent.indexOf(normalizedOld);
        if (firstIdx === -1) {
            return {
                success: false,
                error: `No se encontró el bloque oldText en ${relPath}`,
                output: `Error: No se encontró coincidencia exacta de "oldText" en "${relPath}". Lee el archivo con read_file (usando startLine/endLine) y copia el fragmento exacto incluyendo indentación.`,
            };
        }
        const secondIdx = originalContent.indexOf(normalizedOld, firstIdx + normalizedOld.length);
        if (secondIdx !== -1) {
            return {
                success: false,
                error: `Múltiples coincidencias de oldText en ${relPath}`,
                output: `Error: "oldText" aparece más de una vez en "${relPath}". Incluye 2-3 líneas de contexto alrededor para que la coincidencia sea única.`,
            };
        }
        const updatedContent = originalContent.slice(0, firstIdx) + normalizedNew + originalContent.slice(firstIdx + normalizedOld.length);
        if (this.planOnly) {
            const diffPreview = this.createDiffPreview(fullPath, updatedContent);
            return {
                success: true,
                output: `[PLAN] Editaría "${relPath}":\n${diffPreview || '(cambios aplicados)'}`,
            };
        }
        const diffPreview = this.createDiffPreview(fullPath, updatedContent);
        if (!this.autonomous) {
            const promptLines = [`¿Aplicar edición en [${pc.yellow(relPath)}]?`];
            if (diffPreview) {
                promptLines.push(diffPreview);
            }
            const allowed = await this.requestUserConfirmation(promptLines.join('\n'), {
                action: 'edit_file',
                path: relPath,
                diff: diffPreview,
            });
            if (!allowed) {
                return {
                    success: false,
                    output: `El usuario rechazó la edición del archivo: ${relPath}`,
                    error: 'Operación cancelada por el usuario.',
                };
            }
        }
        fs.writeFileSync(fullPath, updatedContent, 'utf-8');
        return {
            success: true,
            output: `Archivo "${relPath}" editado correctamente (${originalContent.length} → ${updatedContent.length} bytes).`,
        };
    }
    /**
     * Escribe un archivo solicitando confirmación si no está en modo autónomo
     */
    async writeFileWithConfirmation(relPath, content) {
        const fullPath = this.resolveSafePath(relPath);
        if (this.planOnly) {
            const previewLines = content.split('\n').slice(0, 15).join('\n  ');
            const head = `[PLAN] Escribiría "${relPath}" (${content.length} chars).\n  --- previsualización ---\n  ${previewLines}\n  --- fin previsualización ---`;
            return {
                success: true,
                output: head,
            };
        }
        const exists = fs.existsSync(fullPath);
        const diffPreview = exists ? this.createDiffPreview(fullPath, content) : null;
        if (!this.autonomous) {
            const promptLines = [];
            if (exists) {
                promptLines.push(`¿Sobrescribir archivo [${pc.yellow(relPath)}] (${content.length} caracteres)?`);
            }
            else {
                promptLines.push(`¿Crear nuevo archivo [${pc.green(relPath)}] (${content.length} caracteres)?`);
            }
            if (diffPreview) {
                promptLines.push(diffPreview);
            }
            const allowed = await this.requestUserConfirmation(promptLines.join('\n'), {
                action: 'write_file',
                path: relPath,
                diff: diffPreview,
            });
            if (!allowed) {
                return {
                    success: false,
                    output: `El usuario rechazó la escritura del archivo: ${relPath}`,
                    error: 'Operación cancelada por el usuario.',
                };
            }
        }
        const parentDir = path.dirname(fullPath);
        if (!fs.existsSync(parentDir)) {
            fs.mkdirSync(parentDir, { recursive: true });
        }
        fs.writeFileSync(fullPath, content, 'utf-8');
        return {
            success: true,
            output: `Archivo "${relPath}" escrito correctamente (${content.length} bytes).`,
        };
    }
    /**
     * Genera un preview de diff unificado old→new para mostrar en la confirmación de sobrescritura
     */
    createDiffPreview(relPath, newContent) {
        try {
            const oldContent = fs.readFileSync(relPath, 'utf-8');
            const patch = createTwoFilesPatch('a/' + relPath, 'b/' + relPath, oldContent, newContent, 'anterior', 'nuevo');
            const lines = patch.split('\n');
            const preview = lines.filter((l) => /^[\+\-!]/.test(l) && !l.startsWith('+++') && !l.startsWith('---')).slice(0, 30);
            if (preview.length === 0)
                return `  (sin cambios detectados)`;
            const addCount = lines.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length;
            const delCount = lines.filter((l) => l.startsWith('-') && !l.startsWith('---')).length;
            return [`  ${pc.dim('Preview del diff (+' + addCount + '/-' + delCount + ' líneas):')}`, ...preview.map((l) => '  ' + (l.startsWith('+') ? pc.green(l) : l.startsWith('-') ? pc.red(l) : pc.dim(l)))].join('\n');
        }
        catch {
            return null;
        }
    }
    /**
     * Ejecuta un comando en terminal solicitando confirmación si no está en modo autónomo.
     * Orden de seguridad: DENYLIST (bloqueo siempre) → ALLOWLIST (sin confirmación) → confirmación.
     */
    async runCommandWithConfirmation(command) {
        if (this.planOnly) {
            return {
                success: true,
                output: `[PLAN] Ejecutaría: ${command}`,
            };
        }
        const deniedPattern = this.policies.deny.find((p) => this.matchesPolicy(command, p));
        if (deniedPattern) {
            logger.warn(`Comando bloqueado por política de seguridad: "${command}" (coincide con "${deniedPattern}")`);
            return {
                success: false,
                output: `Comando bloqueado por la política de seguridad de Barhel: "${command}"`,
                error: `Comando denegado por política (patrón "${deniedPattern}")`,
            };
        }
        const isSystemChange = this.isSystemModifyingCommand(command);
        const allowPattern = this.policies.allow.find((p) => this.matchesPolicy(command, p));
        const needsConfirm = isSystemChange || (!this.autonomous && !allowPattern);
        if (needsConfirm) {
            const promptText = isSystemChange
                ? `⚠️ Cambio en el sistema / instalación [${pc.yellow(command)}]. ¿Autorizas ejecutarlo?`
                : `¿Ejecutar comando en terminal [${pc.cyan(command)}]?`;
            const allowed = await this.requestUserConfirmation(promptText, {
                action: isSystemChange ? 'system_action' : 'run_command',
                command,
            });
            if (!allowed) {
                return {
                    success: false,
                    output: `El usuario canceló la ejecución del comando: "${command}".`,
                    error: 'Comando rechazado por el usuario.',
                };
            }
        }
        console.log(pc.gray(`  ┌─ Ejecutando: ${command} ──────────────────────────────────────`));
        let hasOutput = false;
        const result = await execAsync(command, {
            cwd: this.workdir,
            onChunk: (chunk) => {
                hasOutput = true;
                const lines = chunk.split('\n');
                for (const line of lines) {
                    if (line.trim().length > 0) {
                        console.log(`  ${pc.gray('│')} ${pc.dim(line)}`);
                    }
                }
            },
        });
        if (!hasOutput) {
            console.log(`  ${pc.gray('│')} ${pc.dim('(completado sin salida)')}`);
        }
        console.log(pc.gray(`  └───────────────────────────────────────────────────────────────\n`));
        return {
            success: result.ok,
            output: result.combined || (result.ok ? '(Comando ejecutado con salida vacía)' : '(Sin salida)'),
            error: result.ok ? undefined : result.raw,
        };
    }
    isSystemModifyingCommand(command) {
        const patterns = [
            /\bwinget\s+(?:install|uninstall|upgrade)\b/i,
            /\bchoco\s+(?:install|uninstall|upgrade)\b/i,
            /\bscoop\s+(?:install|uninstall|update)\b/i,
            /\bnpm\s+(?:install|i|uninstall)\s+.*(?:-g|--global)\b/i,
            /\bpip3?\s+(?:install|uninstall)\b/i,
            /\b(?:apt|apt-get|dnf|yum|pacman|brew)\s+(?:install|remove|upgrade)\b/i,
            /\bsetx\b/i,
            /SetEnvironmentVariable/i,
            /\bmsiexec\b/i,
        ];
        return patterns.some((re) => re.test(command));
    }
    /**
     * Ejecuta instalaciones o cambios en el sistema solicitando SIEMPRE permiso explícito al usuario
     * (incluso cuando el modo autónomo está activado).
     */
    async runSystemAction(command, reason) {
        if (this.planOnly) {
            return {
                success: true,
                output: `[PLAN] Solicitaría permiso para acción de sistema: ${command}${reason ? ` (${reason})` : ''}`,
            };
        }
        const deniedPattern = this.policies.deny.find((p) => this.matchesPolicy(command, p));
        if (deniedPattern) {
            logger.warn(`Acción de sistema bloqueada por política de seguridad: "${command}"`);
            return {
                success: false,
                output: `Acción bloqueada por la política de seguridad de Barhel: "${command}"`,
                error: `Comando denegado por política (patrón "${deniedPattern}")`,
            };
        }
        const header = reason
            ? `⚠️ Acción en el equipo (${reason})\nComando: ${pc.yellow(command)}\n¿Autorizas ejecutarlo?`
            : `⚠️ Acción en el equipo: [${pc.yellow(command)}]\n¿Autorizas ejecutarlo?`;
        const allowed = await this.requestUserConfirmation(header, {
            action: 'system_action',
            command,
            reason,
        });
        if (!allowed) {
            return {
                success: false,
                output: `El usuario denegó el permiso para la acción de sistema: "${command}".`,
                error: 'Permiso denegado por el usuario.',
            };
        }
        console.log(pc.yellow(`  ┌─ Acción de sistema aprobada: ${command} ─────────────────────`));
        const result = await execAsync(command, {
            cwd: this.workdir,
            timeoutMs: 300000, // 5 minutos para instaladores (winget, pip, npm -g)
            onChunk: (chunk) => {
                for (const line of chunk.split('\n')) {
                    if (line.trim().length > 0) {
                        console.log(`  ${pc.gray('│')} ${pc.dim(line)}`);
                    }
                }
            },
        });
        console.log(pc.yellow(`  └───────────────────────────────────────────────────────────────\n`));
        return {
            success: result.ok,
            output: result.combined || (result.ok ? '(Acción de sistema completada)' : '(Sin salida)'),
            error: result.ok ? undefined : result.raw,
        };
    }
    matchesPolicy(command, pattern) {
        try {
            return new RegExp(pattern).test(command);
        }
        catch {
            return command.toLowerCase().includes(pattern.toLowerCase());
        }
    }
    /**
     * Lista archivos del directorio excluyendo carpetas pesadas
     */
    async listDirectory(relPath) {
        const fullPath = this.resolveSafePath(relPath);
        if (!fs.existsSync(fullPath)) {
            return {
                success: false,
                error: `Directorio no encontrado: ${relPath}`,
                output: `Error: Directorio "${relPath}" no existe.`,
            };
        }
        const files = this.scanDirRecursive(fullPath, 0, 3);
        return {
            success: true,
            output: `Contenido de "${relPath}":\n${files.join('\n') || '(Directorio vacío)'}`,
        };
    }
    scanDirRecursive(dir, depth, maxDepth) {
        if (depth > maxDepth)
            return [];
        const results = [];
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (this.IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) {
                    continue;
                }
                const relativeToWorkdir = path.relative(this.workdir, path.join(dir, entry.name));
                const indent = '  '.repeat(depth);
                if (entry.isDirectory()) {
                    results.push(`${indent}📁 ${relativeToWorkdir}/`);
                    results.push(...this.scanDirRecursive(path.join(dir, entry.name), depth + 1, maxDepth));
                }
                else {
                    results.push(`${indent}📄 ${relativeToWorkdir}`);
                }
            }
        }
        catch (err) {
            results.push(`[Error al leer directorio: ${err}]`);
        }
        return results;
    }
    /**
     * Busca coincidencias de un patrón regex en el contenido de archivos dentro del workspace
     */
    async grep(patternStr, relPath) {
        let regex;
        try {
            regex = new RegExp(patternStr, 'i');
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            return {
                success: false,
                output: `Patrón regex inválido para grep: ${msg}`,
                error: `Regex inválido: ${msg}`,
            };
        }
        const baseDir = relPath && relPath.trim() ? this.resolveSafePath(relPath) : this.workdir;
        if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
            return {
                success: false,
                output: `Directorio raíz inválido para grep: ${relPath || '.'}`,
                error: `Directorio no encontrado: ${relPath || '.'}`,
            };
        }
        const MAX_MATCHES = 200;
        const MAX_FILE_BYTES = 1024 * 1024;
        const results = [];
        try {
            const files = await fg('**/*', {
                cwd: baseDir,
                onlyFiles: true,
                dot: false,
                followSymbolicLinks: false,
                ignore: [...this.IGNORED_DIRS, '**/node_modules/**', '**/.git/**'],
                absolute: true,
            });
            for (const file of files.slice(0, 20000)) {
                if (results.length >= MAX_MATCHES)
                    break;
                let stat;
                try {
                    stat = fs.statSync(file);
                    if (stat.size > MAX_FILE_BYTES)
                        continue;
                }
                catch {
                    continue;
                }
                let content;
                try {
                    content = fs.readFileSync(file, 'utf-8');
                }
                catch {
                    continue;
                }
                if (content.includes('\u0000'))
                    continue;
                const rel = path.relative(this.workdir, file);
                const contentLines = content.split('\n');
                for (let i = 0; i < contentLines.length && results.length < MAX_MATCHES; i++) {
                    if (regex.test(contentLines[i])) {
                        regex.lastIndex = 0;
                        results.push(`${rel}:${i + 1}: ${contentLines[i].trim().slice(0, 300)}`);
                    }
                }
            }
        }
        catch (err) {
            return {
                success: false,
                output: `Error al ejecutar grep: ${err}`,
                error: String(err),
            };
        }
        if (results.length === 0) {
            return {
                success: true,
                output: `Sin coincidencias para /${patternStr}/ en ${relPath || '.'}`,
            };
        }
        let output = `Coincidencias de /${patternStr}/ (${results.length}):\n` + results.join('\n');
        if (results.length >= MAX_MATCHES)
            output += '\n[Se alcanzó el límite de coincidencias]';
        return { success: true, output };
    }
    /**
     * Lista archivos/entradas que coinciden con un patrón glob dentro del workspace
     */
    async glob(pattern, relPath) {
        const baseDir = relPath && relPath.trim() ? this.resolveSafePath(relPath) : this.workdir;
        if (!fs.existsSync(baseDir) || !fs.statSync(baseDir).isDirectory()) {
            return {
                success: false,
                output: `Directorio raíz inválido para glob: ${relPath || '.'}`,
                error: `Directorio no encontrado: ${relPath || '.'}`,
            };
        }
        const MAX_ENTRIES = 200;
        try {
            const matches = await fg([pattern], {
                cwd: baseDir,
                onlyFiles: false,
                dot: false,
                followSymbolicLinks: false,
                ignore: [...this.IGNORED_DIRS, '**/node_modules/**', '**/.git/**'],
            });
            const safeMatches = [];
            for (const m of matches.slice(0, 5000)) {
                let candidate;
                try {
                    candidate = path.resolve(baseDir, m);
                    this.assertInsideWorkdir(candidate, m);
                }
                catch {
                    continue;
                }
                const rel = path.relative(this.workdir, candidate).replace(/\\/g, '/');
                safeMatches.push(rel);
            }
            if (safeMatches.length === 0) {
                return {
                    success: true,
                    output: `Sin coincidencias para glob "${pattern}" en ${relPath || '.'}`,
                };
            }
            let output = `Coincidencias de glob "${pattern}" (${safeMatches.length}):\n` + safeMatches.slice(0, MAX_ENTRIES).join('\n');
            if (safeMatches.length > MAX_ENTRIES)
                output += '\n[Se alcanzó el límite de entradas]';
            return { success: true, output };
        }
        catch (err) {
            return {
                success: false,
                output: `Error al ejecutar glob "${pattern}": ${err}`,
                error: String(err),
            };
        }
    }
    /**
     * Ejecuta el primer script del proyecto en prioridad typecheck → lint → build
     */
    async check() {
        const pkgPath = path.join(this.workdir, 'package.json');
        if (!fs.existsSync(pkgPath)) {
            return {
                success: false,
                output: 'No se encontró package.json en el workspace para ejecutar "check".',
                error: 'No existe package.json en el directorio de trabajo.',
            };
        }
        let scripts;
        try {
            scripts = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).scripts ?? {};
        }
        catch (err) {
            return {
                success: false,
                output: `package.json inválido: ${err}`,
                error: String(err),
            };
        }
        const ordered = ['typecheck', 'lint', 'build'];
        const script = ordered.find((s) => typeof scripts[s] === 'string' && scripts[s].trim().length > 0);
        if (!script) {
            return {
                success: false,
                output: 'No hay scripts "typecheck", "lint" ni "build" definidos en package.json.',
                error: 'Ninguno de los scripts esperados (typecheck/lint/build) existe.',
            };
        }
        const command = `npm run ${script} --no-audit --no-fund`;
        const result = await execAsync(command, { cwd: this.workdir });
        return {
            success: result.ok,
            output: `[check: ${script}] ${result.combined}`.trim(),
            error: result.ok ? undefined : result.raw,
        };
    }
    /**
     * Pregunta interactiva: usa confirmHandler inyectado (ej. Web UI) o readline [y/N] en CLI
     */
    async requestUserConfirmation(question, context) {
        if (this.confirmHandler) {
            return await this.confirmHandler(question, context);
        }
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout,
        });
        return new Promise((resolve) => {
            rl.question(`${question} ${pc.bold('[y/N]')}: `, (answer) => {
                rl.close();
                const normalized = answer.trim().toLowerCase();
                resolve(normalized === 'y' || normalized === 'yes' || normalized === 's' || normalized === 'si');
            });
        });
    }
    resolveSafePath(targetPath) {
        const resolved = path.resolve(this.workdir, targetPath);
        this.assertInsideWorkdir(resolved, targetPath);
        return resolved;
    }
    resolveRealPath(p) {
        try {
            return fs.realpathSync(p);
        }
        catch {
            return p;
        }
    }
    /**
     * Verifica que una ruta resuelta quede dentro del workspace, incluso a través
     * de symlinks/junctions. Lanza un error si intenta escapar.
     */
    assertInsideWorkdir(resolved, original) {
        const relCheck = (base, target) => {
            const rel = path.relative(base, target);
            return rel.startsWith('..') || path.isAbsolute(rel);
        };
        if (relCheck(this.workdir, resolved)) {
            throw new Error(`Acceso fuera del workspace denegado: "${original || resolved}"`);
        }
        let real;
        try {
            real = fs.realpathSync(resolved);
        }
        catch {
            // La ruta aún no existe (ej: archivo a escribir); verificar el dirname real
            try {
                real = path.join(this.resolveRealPath(path.dirname(resolved)), path.basename(resolved));
            }
            catch {
                return;
            }
        }
        if (relCheck(this.workdirReal, real)) {
            throw new Error(`Ruta fuera del workspace vía symlink: "${original || resolved}"`);
        }
    }
    /**
     * Ejecuta consultas rápidas en el grafo de código (CodeGraph)
     */
    async executeCodeGraph(symbol, query) {
        try {
            await this.codegraphEngine.ensureLoaded();
            if (symbol) {
                const info = this.codegraphEngine.inspectSymbol(symbol);
                return {
                    success: true,
                    output: info,
                };
            }
            if (query) {
                const results = this.codegraphEngine.search(query);
                if (results.length === 0) {
                    return {
                        success: true,
                        output: `No se encontraron símbolos para la búsqueda "${query}".`,
                    };
                }
                const lines = results.slice(0, 30).map((s) => `• [${s.kind}] ${s.name} (${s.file}:${s.line})`);
                return {
                    success: true,
                    output: `Resultados en CodeGraph (${results.length}):\n${lines.join('\n')}`,
                };
            }
            const hierarchy = this.codegraphEngine.getHierarchy();
            return {
                success: true,
                output: hierarchy,
            };
        }
        catch (err) {
            return {
                success: false,
                error: `Error en CodeGraph: ${err?.message || err}`,
                output: `Error al consultar CodeGraph: ${err?.message || err}`,
            };
        }
    }
    /**
     * Carga y activa las instrucciones de una Skill instalada
     */
    async executeSkill(skillName) {
        if (!skillName) {
            const skills = SkillManager.listSkills();
            if (skills.length === 0) {
                return {
                    success: true,
                    output: 'No hay skills instaladas actualmente. Instala una con: /skill install <url>',
                };
            }
            const list = skills.map((s) => `• ${s.meta.name}: ${s.meta.description}`).join('\n');
            return {
                success: true,
                output: `Skills disponibles:\n${list}`,
            };
        }
        const skill = SkillManager.getSkill(skillName);
        if (!skill) {
            return {
                success: false,
                error: `Skill "${skillName}" no encontrada.`,
                output: `Skill "${skillName}" no está instalada. Usa: /skill install <url>`,
            };
        }
        return {
            success: true,
            output: `[SKILL ACTIVADA: ${skill.meta.name}]\n${skill.instructions}`,
        };
    }
    /**
     * Ejecuta un fragmento de prueba en sandbox aislado
     */
    async executeEvalCode(code, language) {
        if (!code || code.trim().length === 0) {
            return {
                success: false,
                error: 'El parámetro "code" no puede estar vacío para eval_code.',
                output: 'Error: Debes proporcionar el código a evaluar en el parámetro "code".',
            };
        }
        console.log(pc.gray(`  ┌─ Ejecutando Sandbox de Prueba (${language}) ──────────────`));
        const result = await this.testSandbox.evalCode(code, language);
        const lines = result.output.split('\n');
        for (const l of lines) {
            if (l.trim()) {
                const isErr = !result.success || l.includes('Error') || l.includes('FAIL');
                console.log(`  ${pc.gray('│')} ${isErr ? pc.red(l) : pc.dim(l)}`);
            }
        }
        const badge = result.success ? pc.green(`✓ PASÓ (${result.durationMs}ms)`) : pc.red(`✖ FALLÓ (${result.durationMs}ms)`);
        console.log(pc.gray(`  └─ ${badge} ───────────────────────────────────────────\n`));
        return {
            success: result.success,
            output: `[RESULTADO PRUEBA SANDBOX (${result.success ? 'PASÓ ✓' : 'FALLÓ ✖'} - ${result.durationMs}ms)]:\n${result.output}`,
            error: result.error,
        };
    }
    /**
     * Ejecuta el runner de pruebas del proyecto
     */
    async executeAutoTest(targetFile) {
        console.log(pc.gray(`  ┌─ Ejecutando Pruebas Unitarias ${targetFile ? `(${targetFile})` : ''} ──────────────`));
        const result = await this.testSandbox.runProjectTests(targetFile);
        const lines = result.output.split('\n');
        for (const l of lines) {
            if (l.trim()) {
                const isErr = !result.success || l.includes('FAIL') || l.includes('ERR');
                console.log(`  ${pc.gray('│')} ${isErr ? pc.red(l) : pc.dim(l)}`);
            }
        }
        return {
            success: result.success,
            output: `[RESULTADO PRUEBAS DEL PROYECTO (${result.success ? 'PASARON ✓' : 'FALLARON ✖'} - ${result.durationMs}ms)]:\n${result.output}`,
            error: result.error,
        };
    }
    /**
     * Ejecuta una herramienta en un servidor MCP configurado (respeta confirmaciones en modo seguro)
     */
    async executeMcpCall(server, tool, args) {
        if (this.planOnly) {
            return {
                success: true,
                output: `[PLAN] Llamaría a MCP ${server}/${tool} con args: ${JSON.stringify(args)}`,
            };
        }
        if (!this.autonomous) {
            const allowed = await this.requestUserConfirmation(`¿Ejecutar herramienta MCP [${pc.cyan(`${server}/${tool}`)}]?`, { action: 'run_command', command: `mcp:${server}/${tool}` });
            if (!allowed) {
                return {
                    success: false,
                    output: `El usuario rechazó la llamada MCP: ${server}/${tool}`,
                    error: 'Operación MCP cancelada por el usuario.',
                };
            }
        }
        const output = await this.mcpManager.callTool(server, tool, args);
        return { success: true, output };
    }
    /**
     * Ejecuta una petición HTTP webhook externa
     */
    async executeWebhook(url, method = 'POST', headers, body) {
        if (!url) {
            return { success: false, output: 'Se requiere el parámetro "url".' };
        }
        try {
            const fetchOpts = {
                method: method.toUpperCase(),
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': 'Barhel-Agent/1.0',
                    ...(headers || {})
                }
            };
            if (['POST', 'PUT', 'PATCH'].includes(fetchOpts.method) && body) {
                fetchOpts.body = typeof body === 'string' ? body : JSON.stringify(body);
            }
            const response = await fetch(url, fetchOpts);
            const resText = await response.text();
            return {
                success: response.ok,
                output: `Status: ${response.status} ${response.statusText}\nBody:\n${resText.substring(0, 1500)}${resText.length > 1500 ? '...(truncado)' : ''}`
            };
        }
        catch (err) {
            return { success: false, output: `Fallo al enviar webhook: ${err.message}` };
        }
    }
}
//# sourceMappingURL=ToolEngine.js.map