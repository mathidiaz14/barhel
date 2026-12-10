import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export class CodeGraphEngine {
    workdir;
    cachePath;
    graph;
    isLoaded = false;
    static IGNORED_DIRS = new Set([
        'node_modules',
        '.git',
        'dist',
        'build',
        'out',
        'vendor',
        '.dev-agent-sessions',
        '.barhel',
        'coverage',
        '.cache',
        '.temp',
        '.next',
        '.nuxt',
    ]);
    static SUPPORTED_EXTENSIONS = new Set([
        '.ts',
        '.tsx',
        '.js',
        '.jsx',
        '.mjs',
        '.cjs',
        '.py',
        '.php',
        '.go',
        '.rs',
        '.java',
        '.json',
    ]);
    constructor(workdir = process.cwd()) {
        this.workdir = path.resolve(workdir);
        const barhelDir = path.join(this.workdir, '.barhel');
        if (!fs.existsSync(barhelDir)) {
            try {
                fs.mkdirSync(barhelDir, { recursive: true });
            }
            catch {
                // Silencioso
            }
        }
        this.cachePath = path.join(barhelDir, 'codegraph.json');
        this.graph = {
            version: 1,
            workdir: this.workdir,
            updatedAt: new Date().toISOString(),
            files: {},
            symbols: {},
            callGraph: {},
            callerGraph: {},
        };
    }
    /**
     * Carga el grafo desde disco o realiza un escaneo completo inicial
     */
    async ensureLoaded(forceRescan = false) {
        if (this.isLoaded && !forceRescan) {
            return this.graph;
        }
        if (!forceRescan && fs.existsSync(this.cachePath)) {
            try {
                const raw = fs.readFileSync(this.cachePath, 'utf-8');
                this.graph = JSON.parse(raw);
                this.isLoaded = true;
                return this.graph;
            }
            catch {
                // Si el archivo está corrupto, re-escanear
            }
        }
        await this.scan();
        return this.graph;
    }
    /**
     * Escanea todo el repositorio e indexa símbolos y dependencias
     */
    async scan() {
        const filePaths = this.collectSourceFiles(this.workdir);
        const filesMap = {};
        const symbolsMap = {};
        const callGraph = {};
        const callerGraph = {};
        for (const fullPath of filePaths) {
            const relPath = path.relative(this.workdir, fullPath).replace(/\\/g, '/');
            try {
                const content = fs.readFileSync(fullPath, 'utf-8');
                const hash = crypto.createHash('md5').update(content).digest('hex');
                const fileNode = this.parseFile(relPath, content, hash);
                filesMap[relPath] = fileNode;
                for (const sym of fileNode.symbols) {
                    if (!symbolsMap[sym.name]) {
                        symbolsMap[sym.name] = [];
                    }
                    symbolsMap[sym.name].push(sym);
                    if (sym.calls && sym.calls.length > 0) {
                        callGraph[sym.name] = sym.calls;
                        for (const called of sym.calls) {
                            if (!callerGraph[called]) {
                                callerGraph[called] = [];
                            }
                            if (!callerGraph[called].includes(sym.name)) {
                                callerGraph[called].push(sym.name);
                            }
                        }
                    }
                }
            }
            catch {
                // Ignorar archivos no legibles
            }
        }
        this.graph = {
            version: 1,
            workdir: this.workdir,
            updatedAt: new Date().toISOString(),
            files: filesMap,
            symbols: symbolsMap,
            callGraph,
            callerGraph,
        };
        this.saveCache();
        this.isLoaded = true;
        return this.graph;
    }
    /**
     * Parsea un archivo individual extrayendo símbolos, imports, exports y llamadas
     */
    parseFile(relPath, content, hash) {
        const lines = content.split('\n');
        const imports = [];
        const exports = [];
        const symbols = [];
        const ext = path.extname(relPath).toLowerCase();
        // Parseo para TypeScript / JavaScript
        if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(ext)) {
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const lineNum = i + 1;
                // 1. Imports
                const importMatch = line.match(/(?:import|require)\s*\(?['"]([^'"]+)['"]\)?/);
                if (importMatch) {
                    imports.push(importMatch[1]);
                }
                // 2. Classes
                const classMatch = line.match(/(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/);
                if (classMatch) {
                    const name = classMatch[1];
                    symbols.push({ name, kind: 'class', file: relPath, line: lineNum });
                    if (line.includes('export '))
                        exports.push(name);
                }
                // 3. Interfaces
                const interfaceMatch = line.match(/(?:export\s+)?interface\s+([A-Za-z0-9_$]+)/);
                if (interfaceMatch) {
                    const name = interfaceMatch[1];
                    symbols.push({ name, kind: 'interface', file: relPath, line: lineNum });
                    if (line.includes('export '))
                        exports.push(name);
                }
                // 4. Type Aliases
                const typeMatch = line.match(/(?:export\s+)?type\s+([A-Za-z0-9_$]+)\s*=/);
                if (typeMatch) {
                    const name = typeMatch[1];
                    symbols.push({ name, kind: 'type', file: relPath, line: lineNum });
                    if (line.includes('export '))
                        exports.push(name);
                }
                // 5. Functions & Methods
                const fnMatch = line.match(/(?:export\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)/);
                const arrowFnMatch = line.match(/(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/);
                const methodMatch = line.match(/(?:public|private|protected|static|async)*\s*([A-Za-z0-9_$]+)\s*\(([^)]*)\)\s*(?::\s*[^{]+)?\s*\{/);
                let fnName = null;
                let params = [];
                if (fnMatch) {
                    fnName = fnMatch[1];
                    params = fnMatch[2].split(',').map((p) => p.trim()).filter(Boolean);
                }
                else if (arrowFnMatch) {
                    fnName = arrowFnMatch[1];
                    params = arrowFnMatch[2].split(',').map((p) => p.trim()).filter(Boolean);
                }
                else if (methodMatch && !['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(methodMatch[1])) {
                    fnName = methodMatch[1];
                    params = methodMatch[2].split(',').map((p) => p.trim()).filter(Boolean);
                }
                if (fnName && fnName.length > 1) {
                    const calls = this.extractCalls(lines.slice(i, Math.min(lines.length, i + 50)).join('\n'));
                    symbols.push({
                        name: fnName,
                        kind: 'function',
                        file: relPath,
                        line: lineNum,
                        params,
                        calls,
                    });
                    if (line.includes('export '))
                        exports.push(fnName);
                }
            }
        }
        else if (ext === '.py') {
            // Parseo para Python
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const lineNum = i + 1;
                const fromImport = line.match(/^\s*from\s+([A-Za-z0-9_.]+)\s+import/);
                const rawImport = line.match(/^\s*import\s+([A-Za-z0-9_.]+)/);
                if (fromImport)
                    imports.push(fromImport[1]);
                else if (rawImport)
                    imports.push(rawImport[1]);
                const classMatch = line.match(/^class\s+([A-Za-z0-9_]+)/);
                if (classMatch) {
                    symbols.push({ name: classMatch[1], kind: 'class', file: relPath, line: lineNum });
                    exports.push(classMatch[1]);
                }
                const defMatch = line.match(/^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)/);
                if (defMatch) {
                    const calls = this.extractCalls(lines.slice(i + 1, Math.min(lines.length, i + 45)).join('\n'));
                    symbols.push({
                        name: defMatch[1],
                        kind: 'function',
                        file: relPath,
                        line: lineNum,
                        params: defMatch[2].split(',').map((p) => p.trim()).filter(Boolean),
                        calls,
                    });
                }
            }
        }
        else if (ext === '.php') {
            // Parseo para PHP / Laravel
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const lineNum = i + 1;
                const useMatch = line.match(/^\s*use\s+([A-Za-z0-9_\\]+)/);
                if (useMatch) {
                    imports.push(useMatch[1]);
                }
                const classMatch = line.match(/^\s*(?:final\s+|abstract\s+)?(?:class|trait|interface)\s+([A-Za-z0-9_]+)/);
                if (classMatch) {
                    const kind = line.includes('interface ') ? 'interface' : 'class';
                    symbols.push({ name: classMatch[1], kind, file: relPath, line: lineNum });
                    exports.push(classMatch[1]);
                }
                const fnMatch = line.match(/^\s*(?:public|private|protected|static|\s)*function\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)/);
                if (fnMatch && fnMatch[1] !== '__construct') {
                    const calls = this.extractCalls(lines.slice(i + 1, Math.min(lines.length, i + 50)).join('\n'));
                    symbols.push({
                        name: fnMatch[1],
                        kind: line.match(/^\s*(?:public|private|protected)/) ? 'method' : 'function',
                        file: relPath,
                        line: lineNum,
                        params: fnMatch[2].split(',').map((p) => p.trim()).filter(Boolean),
                        calls,
                    });
                }
            }
        }
        return {
            path: relPath,
            hash,
            size: content.length,
            imports,
            exports,
            symbols,
        };
    }
    /**
     * Extrae llamadas a funciones potenciales dentro de un bloque de código
     */
    extractCalls(block) {
        const callRegex = /([A-Za-z0-9_$]+)\s*\(/g;
        const calls = new Set();
        const reserved = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'import', 'require', 'typeof', 'console']);
        let match;
        while ((match = callRegex.exec(block)) !== null) {
            const sym = match[1];
            if (!reserved.has(sym) && sym.length > 2) {
                calls.add(sym);
            }
        }
        return Array.from(calls).slice(0, 15);
    }
    /**
     * Busca archivos recursivamente respetando exclusiones
     */
    collectSourceFiles(dir) {
        const results = [];
        try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
                if (CodeGraphEngine.IGNORED_DIRS.has(entry.name))
                    continue;
                if (entry.name.startsWith('.'))
                    continue;
                const fullPath = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    results.push(...this.collectSourceFiles(fullPath));
                }
                else if (entry.isFile()) {
                    const ext = path.extname(entry.name).toLowerCase();
                    if (CodeGraphEngine.SUPPORTED_EXTENSIONS.has(ext)) {
                        results.push(fullPath);
                    }
                }
            }
        }
        catch {
            // Ignorar errores de lectura
        }
        return results;
    }
    saveCache() {
        try {
            fs.writeFileSync(this.cachePath, JSON.stringify(this.graph, null, 2), 'utf-8');
        }
        catch {
            // Silencioso
        }
    }
    /**
     * CONSULTAS DE GRAFO
     */
    /**
     * Busca cualquier símbolo por nombre exacto o parcial
     */
    search(query) {
        const q = query.toLowerCase();
        const results = [];
        for (const [name, syms] of Object.entries(this.graph.symbols)) {
            if (name.toLowerCase().includes(q)) {
                results.push(...syms);
            }
        }
        return results;
    }
    /**
     * Obtiene la lista de quién llama a este símbolo (Callers)
     */
    getCallers(symbolName) {
        return this.graph.callerGraph[symbolName] || [];
    }
    /**
     * Obtiene la lista de qué símbolos son llamados por este símbolo (Callees)
     */
    getCallees(symbolName) {
        return this.graph.callGraph[symbolName] || [];
    }
    /**
     * Resumen ejecutivo del mapa de arquitectura del repositorio
     */
    getHierarchy() {
        const lines = [];
        lines.push(`# CodeGraph Architecture Map: ${path.basename(this.workdir)}`);
        lines.push(`Total de archivos indexados: ${Object.keys(this.graph.files).length}`);
        lines.push(`Total de símbolos: ${Object.keys(this.graph.symbols).length}\n`);
        for (const [file, node] of Object.entries(this.graph.files)) {
            if (node.symbols.length === 0)
                continue;
            lines.push(`📄 ${file}`);
            for (const sym of node.symbols) {
                const paramStr = sym.params ? `(${sym.params.join(', ')})` : '';
                lines.push(`   └─ [${sym.kind}] ${sym.name}${paramStr} (línea ${sym.line})`);
            }
        }
        return lines.join('\n');
    }
    /**
     * Información completa de un símbolo para el agente
     */
    inspectSymbol(symbolName) {
        const syms = this.graph.symbols[symbolName];
        if (!syms || syms.length === 0) {
            return `Símbolo "${symbolName}" no encontrado en CodeGraph.`;
        }
        const callers = this.getCallers(symbolName);
        const callees = this.getCallees(symbolName);
        const lines = [];
        lines.push(`[CODEGRAPH SYMBOL: ${symbolName}]`);
        for (const s of syms) {
            lines.push(`• Archivo: ${s.file}:${s.line} (${s.kind})`);
            if (s.params)
                lines.push(`  Parámetros: (${s.params.join(', ')})`);
        }
        if (callers.length > 0) {
            lines.push(`• Invocado por (${callers.length}): ${callers.join(', ')}`);
        }
        if (callees.length > 0) {
            lines.push(`• Invoca a (${callees.length}): ${callees.join(', ')}`);
        }
        return lines.join('\n');
    }
    /**
     * Resuelve un import relativo o namespace a un archivo indexado en el grafo
     */
    resolveImportPath(fromFile, rawImport, fileSet, lowerMap) {
        if (!rawImport)
            return null;
        // 1. Imports relativos JS/TS (./foo, ../bar/baz.js)
        if (rawImport.startsWith('.')) {
            const fromDir = path.posix.dirname(fromFile);
            const joined = path.posix.normalize(path.posix.join(fromDir, rawImport));
            const withoutJsExt = joined.replace(/\.(js|mjs|cjs)$/i, '');
            const candidates = [
                joined,
                `${withoutJsExt}.ts`,
                `${withoutJsExt}.tsx`,
                `${withoutJsExt}.js`,
                `${withoutJsExt}.jsx`,
                `${withoutJsExt}.mjs`,
                `${withoutJsExt}/index.ts`,
                `${withoutJsExt}/index.tsx`,
                `${withoutJsExt}/index.js`,
            ];
            for (const c of candidates) {
                if (fileSet.has(c))
                    return c;
                const ci = lowerMap.get(c.toLowerCase());
                if (ci)
                    return ci;
            }
            return null;
        }
        // 2. Imports PHP (App\Http\Controllers\AuthController -> app/Http/Controllers/AuthController.php)
        if (rawImport.includes('\\')) {
            const asPath = rawImport.replace(/\\/g, '/') + '.php';
            const ci = lowerMap.get(asPath.toLowerCase());
            if (ci)
                return ci;
            // Fallback: buscar por nombre de archivo al final
            const base = asPath.split('/').pop()?.toLowerCase();
            if (base) {
                for (const f of fileSet) {
                    if (f.toLowerCase().endsWith('/' + base) || f.toLowerCase() === base)
                        return f;
                }
            }
        }
        // 3. Imports Python (pkg.mod -> pkg/mod.py)
        if (rawImport.includes('.')) {
            const asPy = rawImport.replace(/\./g, '/') + '.py';
            const ci = lowerMap.get(asPy.toLowerCase());
            if (ci)
                return ci;
        }
        return null;
    }
    /**
     * Devuelve el payload estructurado para el visualizador interactivo de CodeGraph
     */
    getGraphPayload() {
        const fileKeys = Object.keys(this.graph.files);
        const fileSet = new Set(fileKeys);
        const lowerMap = new Map();
        for (const f of fileKeys)
            lowerMap.set(f.toLowerCase(), f);
        const fileEdges = [];
        const fileEdgeSeen = new Set();
        const files = [];
        for (const [relPath, node] of Object.entries(this.graph.files)) {
            const resolvedImports = [];
            for (const imp of node.imports) {
                const target = this.resolveImportPath(relPath, imp, fileSet, lowerMap);
                if (target && target !== relPath) {
                    if (!resolvedImports.includes(target))
                        resolvedImports.push(target);
                    const key = `${relPath}→${target}`;
                    if (!fileEdgeSeen.has(key)) {
                        fileEdgeSeen.add(key);
                        fileEdges.push({ source: relPath, target, kind: 'import' });
                    }
                }
            }
            const dir = path.posix.dirname(relPath);
            files.push({
                path: relPath,
                dir: dir === '.' ? '(raíz)' : dir,
                ext: path.posix.extname(relPath).toLowerCase(),
                size: node.size,
                imports: node.imports,
                resolvedImports,
                exports: node.exports,
                symbolCount: node.symbols.length,
                symbols: node.symbols.map((s) => ({
                    name: s.name,
                    kind: s.kind,
                    line: s.line,
                    params: s.params,
                })),
            });
        }
        const knownSymbols = new Set(Object.keys(this.graph.symbols));
        const symbols = [];
        const callEdges = [];
        const callEdgeSeen = new Set();
        for (const [name, list] of Object.entries(this.graph.symbols)) {
            const primary = list[0];
            const rawCallees = this.graph.callGraph[name] || [];
            const rawCallers = this.graph.callerGraph[name] || [];
            const internalCallees = rawCallees.filter((c) => knownSymbols.has(c) && c !== name);
            const internalCallers = rawCallers.filter((c) => knownSymbols.has(c) && c !== name);
            symbols.push({
                name,
                kind: primary.kind,
                file: primary.file,
                line: primary.line,
                params: primary.params,
                callers: internalCallers,
                callees: internalCallees,
            });
            for (const target of internalCallees) {
                const key = `${name}→${target}`;
                if (!callEdgeSeen.has(key)) {
                    callEdgeSeen.add(key);
                    callEdges.push({ source: name, target, kind: 'call' });
                }
            }
        }
        return {
            workdir: this.workdir,
            projectName: path.basename(this.workdir),
            updatedAt: this.graph.updatedAt,
            stats: {
                files: files.length,
                symbols: symbols.length,
                fileEdges: fileEdges.length,
                callEdges: callEdges.length,
            },
            files,
            symbols,
            fileEdges,
            callEdges,
        };
    }
    /**
     * Traza un flujo completo (upstream callers + downstream callees) a partir de una función o concepto (ej: "login")
     */
    traceFlow(query, maxDepth = 4) {
        const q = (query || '').trim().toLowerCase();
        const depthLimit = Math.max(1, Math.min(6, Number(maxDepth) || 4));
        const knownSymbols = new Set(Object.keys(this.graph.symbols));
        if (!q) {
            return { query: '', entryPoints: [], involvedFiles: [], nodes: [], edges: [], paths: [] };
        }
        // 1. Encontrar símbolos coincidentes por nombre o por ruta de archivo
        const exact = [];
        const byName = [];
        const byFile = [];
        for (const [name, list] of Object.entries(this.graph.symbols)) {
            const lower = name.toLowerCase();
            if (lower === q) {
                exact.push(name);
            }
            else if (lower.includes(q)) {
                byName.push(name);
            }
            else if (list.some((s) => s.file.toLowerCase().includes(q))) {
                byFile.push(name);
            }
        }
        const seedNames = (exact.length > 0 ? exact : [...byName, ...byFile]).slice(0, 12);
        const nodeMap = new Map();
        const edgeSet = new Set();
        const edges = [];
        const addNode = (name, role, depth) => {
            if (nodeMap.has(name))
                return;
            const sym = this.graph.symbols[name]?.[0];
            if (!sym)
                return;
            nodeMap.set(name, {
                id: name,
                name,
                kind: sym.kind,
                file: sym.file,
                line: sym.line,
                role,
                depth,
            });
        };
        const addEdge = (source, target) => {
            if (source === target)
                return;
            const key = `${source}→${target}`;
            if (!edgeSet.has(key)) {
                edgeSet.add(key);
                edges.push({ source, target });
            }
        };
        for (const seed of seedNames) {
            addNode(seed, 'match', 0);
        }
        // 2. BFS Upstream (quién llama a los puntos de entrada)
        const upQueue = seedNames.map((name) => ({ name, depth: 0 }));
        const upVisited = new Set(seedNames);
        while (upQueue.length > 0 && nodeMap.size < 65) {
            const { name, depth } = upQueue.shift();
            if (depth >= depthLimit)
                continue;
            const callers = (this.graph.callerGraph[name] || []).filter((c) => knownSymbols.has(c) && c !== name);
            for (const caller of callers.slice(0, 8)) {
                addNode(caller, 'upstream', -(depth + 1));
                addEdge(caller, name);
                if (!upVisited.has(caller)) {
                    upVisited.add(caller);
                    upQueue.push({ name: caller, depth: depth + 1 });
                }
            }
        }
        // 3. BFS Downstream (qué llaman los puntos de entrada)
        const downQueue = seedNames.map((name) => ({ name, depth: 0 }));
        const downVisited = new Set(seedNames);
        while (downQueue.length > 0 && nodeMap.size < 90) {
            const { name, depth } = downQueue.shift();
            if (depth >= depthLimit)
                continue;
            const callees = (this.graph.callGraph[name] || []).filter((c) => knownSymbols.has(c) && c !== name);
            for (const callee of callees.slice(0, 10)) {
                addNode(callee, 'downstream', depth + 1);
                addEdge(name, callee);
                if (!downVisited.has(callee)) {
                    downVisited.add(callee);
                    downQueue.push({ name: callee, depth: depth + 1 });
                }
            }
        }
        // 4. Construir cadenas de ejecución legibles (roots -> hojas dentro del subgrafo)
        const adj = new Map();
        const inDeg = new Map();
        for (const id of nodeMap.keys()) {
            adj.set(id, []);
            inDeg.set(id, 0);
        }
        for (const e of edges) {
            if (nodeMap.has(e.source) && nodeMap.has(e.target)) {
                adj.get(e.source).push(e.target);
                inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1);
            }
        }
        const roots = Array.from(nodeMap.keys()).filter((id) => (inDeg.get(id) || 0) === 0);
        const startNodes = roots.length > 0 ? roots : seedNames;
        const paths = [];
        const dfs = (curr, chain) => {
            if (paths.length >= 18)
                return;
            const nexts = (adj.get(curr) || []).filter((n) => !chain.includes(n));
            if (nexts.length === 0 || chain.length >= depthLimit + 2) {
                if (chain.length >= 1)
                    paths.push([...chain]);
                return;
            }
            for (const nxt of nexts.slice(0, 4)) {
                dfs(nxt, [...chain, nxt]);
            }
        };
        for (const r of startNodes.slice(0, 8)) {
            dfs(r, [r]);
        }
        const involvedFiles = Array.from(new Set(Array.from(nodeMap.values()).map((n) => n.file))).sort();
        return {
            query,
            entryPoints: seedNames,
            involvedFiles,
            nodes: Array.from(nodeMap.values()),
            edges,
            paths,
        };
    }
}
//# sourceMappingURL=CodeGraphEngine.js.map