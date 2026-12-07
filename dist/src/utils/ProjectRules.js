import fs from 'node:fs';
import path from 'node:path';
const CANDIDATE_FILES = [
    'BARHEL.md',
    path.join('.barhel', 'rules.md'),
    'AGENTS.md',
];
export class ProjectRules {
    static findRulesFile(workdir) {
        const root = path.resolve(workdir);
        for (const rel of CANDIDATE_FILES) {
            const candidate = path.join(root, rel);
            if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
                return candidate;
            }
        }
        return null;
    }
    static loadRules(workdir, maxChars = 6000) {
        const filePath = this.findRulesFile(workdir);
        if (!filePath)
            return null;
        try {
            const raw = fs.readFileSync(filePath, 'utf-8').trim();
            if (!raw)
                return null;
            const truncated = raw.length > maxChars;
            const content = truncated
                ? `${raw.slice(0, maxChars)}\n... [reglas truncadas a ${maxChars} chars]`
                : raw;
            return {
                filePath,
                fileName: path.relative(path.resolve(workdir), filePath).replace(/\\/g, '/'),
                content,
                truncated,
            };
        }
        catch {
            return null;
        }
    }
    static getContextBlock(workdir, maxChars = 6000) {
        const info = this.loadRules(workdir, maxChars);
        if (!info)
            return '';
        return `\n📜 REGLAS DEL PROYECTO (${info.fileName}):\n${info.content}\n`;
    }
    static initTemplate(workdir) {
        const root = path.resolve(workdir);
        const targetPath = path.join(root, 'BARHEL.md');
        if (fs.existsSync(targetPath)) {
            return { filePath: targetPath, created: false };
        }
        const scriptsDetected = [];
        const pkgPath = path.join(root, 'package.json');
        if (fs.existsSync(pkgPath)) {
            try {
                const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
                if (pkg.scripts) {
                    for (const key of ['build', 'test', 'lint', 'typecheck', 'dev']) {
                        if (pkg.scripts[key]) {
                            scriptsDetected.push(`- \`npm run ${key}\` — ${pkg.scripts[key]}`);
                        }
                    }
                }
            }
            catch {
                // ignorar
            }
        }
        const commandsSection = scriptsDetected.length > 0
            ? scriptsDetected.join('\n')
            : '- Compilación: (indica el comando de build)\n- Pruebas: (indica el comando de test)';
        const template = `# Reglas del Proyecto (BARHEL.md)

## Comandos clave
${commandsSection}

## Convenciones
- Prefiere \`edit_file\` sobre \`write_file\` para modificar archivos existentes.
- Ejecuta pruebas o build antes de finalizar cambios importantes.
- No modifiques archivos de configuración sensible (\`.env\`, credenciales).
`;
        fs.writeFileSync(targetPath, template, 'utf-8');
        return { filePath: targetPath, created: true };
    }
}
//# sourceMappingURL=ProjectRules.js.map