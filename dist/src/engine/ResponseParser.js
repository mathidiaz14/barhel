export class ResponseParser {
    static VALID_ACTIONS = [
        'read_file',
        'write_file',
        'edit_file',
        'run_command',
        'system_action',
        'list_directory',
        'grep',
        'glob',
        'check',
        'eval_code',
        'auto_test',
        'codegraph',
        'use_skill',
        'save_memory',
        'mcp_call',
        'delegate_task',
        'delegate_batch',
        'finish',
    ];
    /**
     * Extrae y valida la respuesta del agente con alta tolerancia a fallos
     */
    static parse(rawText) {
        if (!rawText || rawText.trim().length === 0) {
            return {
                success: false,
                raw: rawText,
                error: 'Respuesta vacía recibida del modelo.',
                correctionPrompt: this.generateCorrectionPrompt('Respuesta vacía. Debes responder con un objeto JSON válido.'),
            };
        }
        // 1. Intentar extraer JSON de bloques de código markdown ```json ... ```
        const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/i;
        const match = rawText.match(jsonBlockRegex);
        let candidateJson = match ? match[1].trim() : '';
        // 2. Si no hay bloque markdown, extraer el último objeto JSON balanceado (prefiriendo uno con "thought"/"action")
        if (!candidateJson) {
            candidateJson = this.extractBestJsonObject(rawText) || rawText.trim();
        }
        // 3. Limpiar caracteres invisibles o artefactos comunes
        candidateJson = candidateJson.replace(/^\uFEFF/, '').trim();
        // 4. Intentar parsear aplicando primero sanitización de caracteres de escape
        try {
            const sanitized = this.sanitizeJsonString(candidateJson);
            const parsed = JSON.parse(sanitized);
            const validationError = this.validateSchema(parsed);
            if (validationError) {
                return {
                    success: false,
                    raw: rawText,
                    error: `Esquema JSON no válido: ${validationError}`,
                    correctionPrompt: this.generateCorrectionPrompt(validationError),
                };
            }
            return {
                success: true,
                data: parsed,
                raw: rawText,
            };
        }
        catch (parseErr) {
            // 5. Intentar heurísticas avanzadas de reparación para errores JSON
            const repaired = this.tryRepairJson(candidateJson);
            if (repaired) {
                const validationError = this.validateSchema(repaired);
                if (!validationError) {
                    return {
                        success: true,
                        data: repaired,
                        raw: rawText,
                    };
                }
            }
            const errMsg = parseErr instanceof Error ? parseErr.message : String(parseErr);
            return {
                success: false,
                raw: rawText,
                error: `Error de sintaxis JSON: ${errMsg}`,
                correctionPrompt: this.generateCorrectionPrompt(`Tu respuesta anterior no era un JSON válido (${errMsg}). Asegúrate de escapar las comillas y barras invertidas correctamente.`),
            };
        }
    }
    /**
     * Extrae objetos JSON balanceados de un texto libre (evita fallar si hay `{...}` previos en prosa o razonamiento)
     */
    static extractBestJsonObject(text) {
        const candidates = [];
        let depth = 0;
        let start = -1;
        let inString = false;
        let escape = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text[i];
            if (inString) {
                if (escape) {
                    escape = false;
                }
                else if (ch === '\\') {
                    escape = true;
                }
                else if (ch === '"') {
                    inString = false;
                }
                continue;
            }
            if (ch === '"') {
                inString = true;
            }
            else if (ch === '{') {
                if (depth === 0)
                    start = i;
                depth++;
            }
            else if (ch === '}') {
                if (depth > 0) {
                    depth--;
                    if (depth === 0 && start !== -1) {
                        candidates.push(text.slice(start, i + 1).trim());
                        start = -1;
                    }
                }
            }
        }
        if (candidates.length === 0)
            return null;
        // Preferir el último objeto que contenga "thought" y ("action" o "actions")
        for (let i = candidates.length - 1; i >= 0; i--) {
            const c = candidates[i];
            if (c.includes('"thought"') && (c.includes('"action"') || c.includes('"actions"'))) {
                return c;
            }
        }
        return candidates[candidates.length - 1];
    }
    /**
     * Sanitiza barras invertidas no escapadas (comunes en rutas de Windows como C:\laragon\...).
     * El lookbehind negativo evita tocar escapes JSON ya válidos (\\, \n, \t, \uXXXX, ...).
     */
    static sanitizeJsonString(jsonStr) {
        return jsonStr.replace(/(?<!\\)\\(?!["\\/bfnrt]|u[0-9a-fA-F]{4})/g, '\\\\');
    }
    /**
     * Valida la estructura requerida del protocolo ReAct
     */
    static validateSchema(obj) {
        if (!obj || typeof obj !== 'object') {
            return 'La respuesta raíz debe ser un objeto JSON.';
        }
        const res = obj;
        if (typeof res.thought !== 'string' || res.thought.trim().length === 0) {
            return 'El campo "thought" es obligatorio y debe ser un string con tu razonamiento.';
        }
        if (Array.isArray(res.todos)) {
            res.todos = res.todos.map((item) => {
                if (typeof item === 'object' && item !== null) {
                    const t = item;
                    const rawStatus = String(t.status || 'pending').toLowerCase().trim();
                    let normStatus = 'pending';
                    if (rawStatus === 'completed' || rawStatus === 'done' || rawStatus === 'finished') {
                        normStatus = 'completed';
                    }
                    else if (rawStatus === 'in_progress' || rawStatus === 'active' || rawStatus === 'running') {
                        normStatus = 'in_progress';
                    }
                    else if (rawStatus === 'failed' || rawStatus === 'error') {
                        normStatus = 'failed';
                    }
                    return {
                        task: String(t.task || t.title || t.description || 'Tarea'),
                        status: normStatus,
                        assignedTo: t.assignedTo ? String(t.assignedTo) : undefined,
                    };
                }
                return {
                    task: String(item),
                    status: 'pending',
                };
            });
        }
        const hasActionsArray = Array.isArray(res.actions);
        if (hasActionsArray) {
            // Filtrar notas/comentarios inocuos que algunos LLMs añaden dentro de actions[]
            const rawList = res.actions.filter((item) => {
                if (item && typeof item === 'object') {
                    const t = String(item.type || '').toLowerCase();
                    if (t === 'comment' || t === 'note' || t === 'log')
                        return false;
                }
                return true;
            });
            res.actions = rawList;
            if (rawList.length === 0) {
                return 'El campo "actions" no puede estar vacío; incluye al menos una acción.';
            }
            if (rawList.length > 10) {
                return 'El campo "actions" admite como máximo 10 acciones por turno.';
            }
            for (let i = 0; i < rawList.length; i++) {
                const err = this.validateSingleAction(rawList[i], `actions[${i}]`);
                if (err)
                    return err;
            }
            if (!res.action) {
                res.action = rawList[0];
            }
            return null;
        }
        if (!res.action || typeof res.action !== 'object') {
            return 'El campo "action" (o "actions") es obligatorio y debe ser un objeto o array de acciones.';
        }
        return this.validateSingleAction(res.action, 'action');
    }
    static normalizeActionObject(action) {
        // 1. Normalizar alias comunes para action.type (ej. "tool": "run_command", "type": "run")
        const TYPE_ALIASES = {
            run: 'run_command',
            shell: 'run_command',
            bash: 'run_command',
            exec: 'run_command',
            execute: 'run_command',
            terminal: 'run_command',
            run_script: 'run_command',
            read: 'read_file',
            open_file: 'read_file',
            cat: 'read_file',
            write: 'write_file',
            create_file: 'write_file',
            save_file: 'write_file',
            edit: 'edit_file',
            patch: 'edit_file',
            patch_file: 'edit_file',
            replace: 'edit_file',
            replace_in_file: 'edit_file',
            ls: 'list_directory',
            list_dir: 'list_directory',
            list_files: 'list_directory',
            search: 'grep',
            done: 'finish',
            complete: 'finish',
            final: 'finish',
            reply: 'finish',
        };
        const resolveActionType = (val) => {
            if (typeof val !== 'string')
                return null;
            const norm = val.toLowerCase().trim();
            if (this.VALID_ACTIONS.includes(norm))
                return norm;
            if (TYPE_ALIASES[norm])
                return TYPE_ALIASES[norm];
            // Soportar prefijos con punto (ej. "wsd.glob" -> "glob", "cmd.exec" -> "run_command")
            if (norm.includes('.')) {
                const tail = norm.split('.').pop() || '';
                if (this.VALID_ACTIONS.includes(tail))
                    return tail;
                if (TYPE_ALIASES[tail])
                    return TYPE_ALIASES[tail];
            }
            return null;
        };
        if (!action.type || typeof action.type !== 'string') {
            const candidates = [action.tool, action.name, action.action, action.kind];
            for (const c of candidates) {
                const resolved = resolveActionType(c);
                if (resolved) {
                    action.type = resolved;
                    break;
                }
            }
        }
        else {
            const resolved = resolveActionType(action.type);
            if (resolved) {
                action.type = resolved;
            }
        }
        // 2. Aplanar parámetros anidados en args/arguments/input/parameters (salvo para mcp_call donde args es legítimo)
        if (action.type !== 'mcp_call') {
            for (const nestedKey of ['args', 'arguments', 'input', 'parameters', 'params']) {
                const nested = action[nestedKey];
                if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
                    for (const [k, v] of Object.entries(nested)) {
                        if (action[k] === undefined) {
                            action[k] = v;
                        }
                    }
                }
            }
        }
        // 3. Normalizar alias comunes de parámetros
        if (action.path === undefined) {
            const p = action.file_path ?? action.filePath ?? action.file ?? action.filepath;
            if (typeof p === 'string')
                action.path = p;
        }
        if (action.command === undefined && typeof action.cmd === 'string') {
            action.command = action.cmd;
        }
        if (action.oldText === undefined) {
            const o = action.old_text ?? action.old_string ?? action.oldString ?? action.search;
            if (typeof o === 'string')
                action.oldText = o;
        }
        if (action.newText === undefined) {
            const n = action.new_text ?? action.new_string ?? action.newString ?? action.replace;
            if (typeof n === 'string')
                action.newText = n;
        }
        if (action.startLine === undefined && typeof action.start_line === 'number') {
            action.startLine = action.start_line;
        }
        if (action.endLine === undefined && typeof action.end_line === 'number') {
            action.endLine = action.end_line;
        }
        if (action.type === 'finish' && !action.summary) {
            const s = action.message ?? action.response ?? action.result ?? action.text;
            if (typeof s === 'string')
                action.summary = s;
        }
    }
    static validateSingleAction(rawAction, label) {
        if (!rawAction || typeof rawAction !== 'object') {
            return `El campo "${label}" debe ser un objeto.`;
        }
        const action = rawAction;
        this.normalizeActionObject(action);
        if (!action.type || typeof action.type !== 'string') {
            return `El campo "${label}.type" es obligatorio.`;
        }
        if (!this.VALID_ACTIONS.includes(action.type)) {
            return `Tipo de acción "${action.type}" no reconocido en ${label}. Valores permitidos: ${this.VALID_ACTIONS.join(', ')}`;
        }
        // Validar campos requeridos según la acción
        switch (action.type) {
            case 'read_file':
                if (!action.path || typeof action.path !== 'string') {
                    return 'Para "read_file", el campo "action.path" es obligatorio.';
                }
                if (action.startLine !== undefined && (typeof action.startLine !== 'number' || action.startLine < 1)) {
                    return 'Para "read_file", "action.startLine" debe ser un número >= 1.';
                }
                if (action.endLine !== undefined && (typeof action.endLine !== 'number' || action.endLine < 1)) {
                    return 'Para "read_file", "action.endLine" debe ser un número >= 1.';
                }
                break;
            case 'write_file':
                if (!action.path || typeof action.path !== 'string') {
                    return 'Para "write_file", el campo "action.path" es obligatorio.';
                }
                if (action.content === undefined || typeof action.content !== 'string') {
                    return 'Para "write_file", el campo "action.content" es obligatorio.';
                }
                break;
            case 'edit_file':
                if (!action.path || typeof action.path !== 'string') {
                    return 'Para "edit_file", el campo "action.path" es obligatorio.';
                }
                if (typeof action.oldText !== 'string' || action.oldText.length === 0) {
                    return 'Para "edit_file", el campo "action.oldText" es obligatorio y no puede estar vacío.';
                }
                if (action.newText === undefined || typeof action.newText !== 'string') {
                    return 'Para "edit_file", el campo "action.newText" es obligatorio (puede ser "" para eliminar).';
                }
                break;
            case 'run_command':
                if (!action.command || typeof action.command !== 'string') {
                    return 'Para "run_command", el campo "action.command" es obligatorio.';
                }
                break;
            case 'system_action':
                if (!action.command || typeof action.command !== 'string') {
                    return 'Para "system_action", el campo "action.command" es obligatorio.';
                }
                break;
            case 'list_directory':
                if (action.path !== undefined && typeof action.path !== 'string') {
                    return 'Para "list_directory", el campo "action.path" debe ser un string.';
                }
                break;
            case 'grep':
                if (!action.pattern || typeof action.pattern !== 'string') {
                    return 'Para "grep", el campo "action.pattern" es obligatorio.';
                }
                if (action.path !== undefined && typeof action.path !== 'string') {
                    return 'Para "grep", el campo "action.path" debe ser un string.';
                }
                break;
            case 'glob':
                if (!action.pattern || typeof action.pattern !== 'string') {
                    return 'Para "glob", el campo "action.pattern" es obligatorio.';
                }
                if (action.path !== undefined && typeof action.path !== 'string') {
                    return 'Para "glob", el campo "action.path" debe ser un string.';
                }
                break;
            case 'check':
                break;
            case 'save_memory':
                if (!action.fact || typeof action.fact !== 'string' || action.fact.trim().length === 0) {
                    return 'Para "save_memory", el campo "action.fact" es obligatorio.';
                }
                break;
            case 'mcp_call':
                if (!action.server || typeof action.server !== 'string') {
                    return 'Para "mcp_call", el campo "action.server" es obligatorio.';
                }
                if (!action.tool || typeof action.tool !== 'string') {
                    return 'Para "mcp_call", el campo "action.tool" es obligatorio.';
                }
                break;
            case 'delegate_task':
                if (!action.agent || typeof action.agent !== 'string') {
                    return 'Para "delegate_task", "action.agent" es obligatorio.';
                }
                if (!action.prompt || typeof action.prompt !== 'string') {
                    return 'Para "delegate_task", el campo "action.prompt" es obligatorio.';
                }
                break;
            case 'delegate_batch':
                if (!Array.isArray(action.tasks) || action.tasks.length === 0) {
                    return 'Para "delegate_batch", el campo "action.tasks" es obligatorio y debe contener al menos una tarea.';
                }
                for (const task of action.tasks) {
                    if (!task || typeof task !== 'object') {
                        return 'Cada tarea de "delegate_batch" debe ser un objeto.';
                    }
                    if (!task.agent || typeof task.agent !== 'string') {
                        return 'Cada tarea de "delegate_batch" debe incluir "agent".';
                    }
                    if (!task.prompt || typeof task.prompt !== 'string') {
                        return 'Cada tarea de "delegate_batch" debe incluir "prompt".';
                    }
                }
                break;
            case 'finish':
                if (!action.summary || typeof action.summary !== 'string') {
                    return 'Para "finish", el campo "action.summary" es obligatorio.';
                }
                break;
        }
        return null;
    }
    /**
     * Intenta reparar problemas comunes de formato JSON generados por LLMs
     */
    static tryRepairJson(jsonStr) {
        try {
            // 1. Arreglar barras invertidas ilegales (Windows paths) sin tocar escapes válidos
            let cleaned = this.sanitizeJsonString(jsonStr);
            // 2. Eliminar comas finales en arrays u objetos
            cleaned = cleaned.replace(/,\s*([\]}])/g, '$1');
            return JSON.parse(cleaned);
        }
        catch {
            return null;
        }
    }
    /**
     * Genera el prompt de autocorrección que se inyecta de vuelta al modelo si falla
     */
    static generateCorrectionPrompt(errorMessage) {
        return `[ERROR DE PROTOCOLO JSON]: ${errorMessage}
Responde ÚNICAMENTE con un objeto JSON válido que SIEMPRE incluya "thought" y "action" (con "type" y sus campos en el mismo nivel, SIN omitir "action"):
\`\`\`json
{
  "thought": "Breve explicación de tu siguiente paso",
  "action": {
    "type": "run_command",
    "command": "ejemplo de comando"
  }
}
\`\`\`
Tipos permitidos en "action.type": read_file, edit_file, write_file, run_command, system_action, list_directory, grep, glob, check, eval_code, auto_test, codegraph, use_skill, save_memory, mcp_call, delegate_task, delegate_batch, finish.
Si la tarea ya terminó, usa: {"thought": "...", "action": {"type": "finish", "summary": "Resumen final"}}.`;
    }
    /**
     * Extrae un preview en vivo de lo que el modelo está pensando o planeando hacer mientras transmite
     */
    static extractStreamingPreview(accumulatedText) {
        if (!accumulatedText)
            return null;
        // 1. Detectar acciones concretas inminentes o en progreso
        if (accumulatedText.includes('"write_file"')) {
            const pathMatch = accumulatedText.match(/"path"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (pathMatch && pathMatch[1]) {
                return `Escribiendo archivo: ${pathMatch[1].replace(/\\\\/g, '/')}`;
            }
            return 'Preparando escritura de archivo...';
        }
        if (accumulatedText.includes('"run_command"')) {
            const cmdMatch = accumulatedText.match(/"command"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (cmdMatch && cmdMatch[1]) {
                const cmd = cmdMatch[1].replace(/\\"/g, '"');
                return `Ejecutando en terminal: ${cmd.length > 40 ? cmd.slice(0, 37) + '...' : cmd}`;
            }
            return 'Preparando comando de terminal...';
        }
        if (accumulatedText.includes('"read_file"')) {
            const pathMatch = accumulatedText.match(/"path"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (pathMatch && pathMatch[1]) {
                return `Leyendo archivo: ${pathMatch[1].replace(/\\\\/g, '/')}`;
            }
            return 'Leyendo archivo de código...';
        }
        if (accumulatedText.includes('"codegraph"')) {
            const symMatch = accumulatedText.match(/"symbol"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (symMatch && symMatch[1]) {
                return `Consultando CodeGraph para: ${symMatch[1]}`;
            }
            return 'Consultando mapa CodeGraph AST...';
        }
        if (accumulatedText.includes('"delegate_batch"') || accumulatedText.includes('"delegate_task"')) {
            const agentMatch = accumulatedText.match(/"agent"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (agentMatch && agentMatch[1]) {
                return `Delegando subtarea a: ${agentMatch[1].toUpperCase()}`;
            }
            return 'Delegando tareas a subagentes...';
        }
        if (accumulatedText.includes('"grep"') || accumulatedText.includes('"glob"')) {
            const patMatch = accumulatedText.match(/"pattern"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (patMatch && patMatch[1]) {
                return `Buscando coincidencias: "${patMatch[1]}"`;
            }
            return 'Buscando en el repositorio...';
        }
        if (accumulatedText.includes('"check"')) {
            return 'Ejecutando verificación de tipos y compilación...';
        }
        if (accumulatedText.includes('"eval_code"')) {
            return '🧪 Ejecutando prueba aislada en sandbox (eval_code)...';
        }
        if (accumulatedText.includes('"auto_test"')) {
            const fileMatch = accumulatedText.match(/"targetFile"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
            if (fileMatch && fileMatch[1]) {
                return `🧪 Ejecutando suite de pruebas para: ${fileMatch[1]}`;
            }
            return '🧪 Ejecutando pruebas unitarias del proyecto...';
        }
        if (accumulatedText.includes('"finish"')) {
            return 'Concluyendo tarea y resumiendo cambios...';
        }
        // 2. Buscar bloques de pensamiento <think> (DeepSeek R1 / Qwen)
        const thinkMatch = accumulatedText.match(/<think>([\s\S]*?)(?:<\/think>|$)/i);
        if (thinkMatch && thinkMatch[1]) {
            const thinkLines = thinkMatch[1].trim().split('\n').map((l) => l.trim()).filter(Boolean);
            if (thinkLines.length > 0) {
                const lastLine = thinkLines[thinkLines.length - 1];
                if (lastLine.length > 3) {
                    return lastLine.length > 70 ? lastLine.slice(0, 67) + '...' : lastLine;
                }
            }
        }
        // 3. Buscar campo "thought": "..." parcial
        const thoughtMatch = accumulatedText.match(/"thought"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
        if (thoughtMatch && thoughtMatch[1]) {
            const clean = thoughtMatch[1].replace(/\\n/g, ' ').replace(/\\"/g, '"').trim();
            if (clean.length > 3) {
                return clean.length > 70 ? clean.slice(0, 67) + '...' : clean;
            }
        }
        // 4. Buscar campo "summary": "..."
        const summaryMatch = accumulatedText.match(/"summary"\s*:\s*"([^"\\]*(?:\\.[^"\\]*)*)/i);
        if (summaryMatch && summaryMatch[1]) {
            const clean = summaryMatch[1].replace(/\\n/g, ' ').replace(/\\"/g, '"').trim();
            if (clean.length > 3) {
                return clean.length > 70 ? clean.slice(0, 67) + '...' : clean;
            }
        }
        return null;
    }
}
//# sourceMappingURL=ResponseParser.js.map