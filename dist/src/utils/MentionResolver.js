import fs from 'node:fs';
import path from 'node:path';
const IGNORED_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.barhel', '.next', 'coverage']);
export class MentionResolver {
    /**
     * Extrae menciones @ruta o @Simbolo evitando direcciones de email (requiere inicio o espacio previo)
     */
    static extractMentions(text) {
        if (!text)
            return [];
        const regex = /(?:^|[\s(])@([A-Za-z0-9_./\\-]+)/g;
        const found = [];
        const seen = new Set();
        let m;
        while ((m = regex.exec(text)) !== null) {
            const token = m[1].replace(/[.,;:!?)]+$/, '');
            if (token && !seen.has(token)) {
                seen.add(token);
                found.push(token);
            }
        }
        return found;
    }
    /**
     * Resuelve menciones @archivo o @símbolo de forma segura dentro del workdir
     */
    static async resolveMentions(workdir, text, codeGraph, maxTotalChars = 10000) {
        const mentions = this.extractMentions(text);
        if (mentions.length === 0)
            return { block: '', resolved: [] };
        const root = path.resolve(workdir);
        const sections = [];
        const resolved = [];
        let remaining = maxTotalChars;
        for (const token of mentions) {
            if (remaining <= 0)
                break;
            // 1. Intentar como archivo dentro del workspace
            const candidatePath = path.resolve(root, token);
            const rel = path.relative(root, candidatePath);
            const isInside = !rel.startsWith('..') && !path.isAbsolute(rel);
            if (isInside && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
                try {
                    const content = fs.readFileSync(candidatePath, 'utf-8');
                    const perFileCap = Math.min(4000, remaining);
                    const body = content.length > perFileCap
                        ? `${content.slice(0, perFileCap)}\n... [truncado a ${perFileCap} chars]`
                        : content;
                    const cleanRel = rel.replace(/\\/g, '/');
                    sections.push(`--- @${cleanRel} ---\n${body}`);
                    resolved.push(cleanRel);
                    remaining -= body.length;
                    continue;
                }
                catch {
                    // continuar a símbolo
                }
            }
            // 2. Intentar como símbolo en CodeGraph
            if (codeGraph) {
                try {
                    await codeGraph.ensureLoaded();
                    const matches = codeGraph.search(token);
                    if (matches.length > 0) {
                        const top = matches[0];
                        const info = codeGraph.inspectSymbol(top.name);
                        const snippet = info.slice(0, Math.min(2000, remaining));
                        sections.push(`--- @${top.name} (símbolo) ---\n${snippet}`);
                        resolved.push(top.name);
                        remaining -= snippet.length;
                    }
                }
                catch {
                    // silencioso
                }
            }
        }
        if (sections.length === 0)
            return { block: '', resolved: [] };
        return {
            block: `\n📎 CONTEXTO REFERENCIADO (@menciones):\n${sections.join('\n\n')}\n`,
            resolved,
        };
    }
    /**
     * Lista sugerencias de archivos y símbolos para el autocompletado '@' en la UI
     */
    static async searchCandidates(workdir, query, codeGraph, limit = 15) {
        const q = (query || '').trim().toLowerCase();
        const results = [];
        const root = path.resolve(workdir);
        const files = this.listWorkspaceFiles(root, 4, 400);
        for (const rel of files) {
            if (!q || rel.toLowerCase().includes(q)) {
                results.push({ type: 'file', label: rel });
                if (results.length >= limit)
                    return results;
            }
        }
        if (codeGraph && results.length < limit) {
            try {
                await codeGraph.ensureLoaded();
                const symbols = q ? codeGraph.search(q) : [];
                for (const s of symbols) {
                    results.push({
                        type: 'symbol',
                        label: s.name,
                        detail: `${s.kind} · ${s.file}:${s.line}`,
                    });
                    if (results.length >= limit)
                        break;
                }
            }
            catch {
                // silencioso
            }
        }
        return results;
    }
    static listWorkspaceFiles(root, maxDepth = 4, maxFiles = 400) {
        const out = [];
        const walk = (dir, depth) => {
            if (depth > maxDepth || out.length >= maxFiles)
                return;
            let entries;
            try {
                entries = fs.readdirSync(dir, { withFileTypes: true });
            }
            catch {
                return;
            }
            for (const entry of entries) {
                if (out.length >= maxFiles)
                    return;
                if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.'))
                    continue;
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    walk(full, depth + 1);
                }
                else {
                    out.push(path.relative(root, full).replace(/\\/g, '/'));
                }
            }
        };
        walk(root, 0);
        return out;
    }
}
//# sourceMappingURL=MentionResolver.js.map