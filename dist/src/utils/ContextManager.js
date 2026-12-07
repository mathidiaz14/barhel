import fs from 'node:fs';
import path from 'node:path';
export class ContextManager {
    static getContextFile(workdir) {
        const dir = path.join(workdir, '.barhel');
        if (!fs.existsSync(dir))
            fs.mkdirSync(dir, { recursive: true });
        return path.join(dir, 'context.json');
    }
    static addFile(workdir, relPath) {
        try {
            const files = this.list(workdir);
            if (!files.includes(relPath)) {
                files.push(relPath);
                fs.writeFileSync(this.getContextFile(workdir), JSON.stringify(files, null, 2));
            }
            return true;
        }
        catch {
            return false;
        }
    }
    static removeFile(workdir, relPath) {
        try {
            const files = this.list(workdir);
            const filtered = files.filter(f => f !== relPath);
            fs.writeFileSync(this.getContextFile(workdir), JSON.stringify(filtered, null, 2));
            return true;
        }
        catch {
            return false;
        }
    }
    static list(workdir) {
        try {
            const p = this.getContextFile(workdir);
            if (!fs.existsSync(p))
                return [];
            const data = JSON.parse(fs.readFileSync(p, 'utf-8'));
            return Array.isArray(data) ? data : [];
        }
        catch {
            return [];
        }
    }
    static getContextString(workdir, maxTotalChars = 16000) {
        const files = this.list(workdir);
        if (files.length === 0)
            return '';
        let ctx = '--- CONTEXTO FIJO ADJUNTO ---\n';
        let remaining = maxTotalChars;
        for (const file of files) {
            if (remaining <= 0) {
                ctx += `\nArchivo: ${file} (omitido por límite de contexto de ${maxTotalChars} chars)\n`;
                continue;
            }
            try {
                const full = path.resolve(workdir, file);
                const rel = path.relative(path.resolve(workdir), full);
                if (rel.startsWith('..') || path.isAbsolute(rel)) {
                    ctx += `\nArchivo: ${file} (ruta fuera del workspace omitida)\n`;
                    continue;
                }
                if (fs.existsSync(full)) {
                    const content = fs.readFileSync(full, 'utf-8');
                    if (content.length > remaining) {
                        ctx += `\nArchivo: ${file} (truncado a ${remaining} chars)\n${content.slice(0, remaining)}\n`;
                        remaining = 0;
                    }
                    else {
                        ctx += `\nArchivo: ${file}\n${content}\n`;
                        remaining -= content.length;
                    }
                }
            }
            catch {
                ctx += `\nArchivo: ${file} (No se pudo leer)\n`;
            }
        }
        return ctx + '\n-----------------------------';
    }
}
//# sourceMappingURL=ContextManager.js.map