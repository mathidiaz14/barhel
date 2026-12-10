import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { logger } from '../utils/logger.js';
export class SnapshotManager {
    static getSnapshotsDir(workdir) {
        const dir = path.join(workdir, '.barhel', 'snapshots');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        return dir;
    }
    static async takeSnapshot(workdir, sessionId, prompt = '') {
        try {
            if (!fs.existsSync(path.join(workdir, '.git'))) {
                return null;
            }
            const timestamp = new Date().toISOString();
            const safeTs = timestamp.replace(/[:.]/g, '-');
            const snapId = `${sessionId}-${safeTs}`;
            const snapsDir = this.getSnapshotsDir(workdir);
            const snapDir = path.join(snapsDir, snapId);
            let diff = '';
            try {
                diff = execFileSync('git', ['--no-pager', 'diff', '--binary', 'HEAD'], {
                    cwd: workdir,
                    encoding: 'utf-8',
                    stdio: ['ignore', 'pipe', 'ignore'],
                    windowsHide: true,
                });
            }
            catch {
                diff = '';
            }
            const filesChanged = diff
                .split('\n')
                .filter((l) => l.startsWith('+++ b/'))
                .map((l) => l.slice(6).trim());
            fs.mkdirSync(snapDir, { recursive: true });
            const hasPatch = diff.trim().length > 0;
            if (hasPatch) {
                const patchContent = diff.endsWith('\n') ? diff : `${diff}\n`;
                fs.writeFileSync(path.join(snapDir, 'changes.patch'), patchContent, 'utf-8');
            }
            const meta = {
                id: snapId,
                sessionId,
                timestamp,
                prompt: prompt.slice(0, 140),
                hasPatch,
                filesChanged,
            };
            fs.writeFileSync(path.join(snapDir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf-8');
            // Mantener solo los últimos 15 snapshots
            const allSnaps = fs
                .readdirSync(snapsDir)
                .map((name) => ({ name, time: fs.statSync(path.join(snapsDir, name)).mtime.getTime() }))
                .sort((a, b) => b.time - a.time);
            if (allSnaps.length > 15) {
                for (const snap of allSnaps.slice(15)) {
                    fs.rmSync(path.join(snapsDir, snap.name), { recursive: true, force: true });
                }
            }
            return meta;
        }
        catch (err) {
            logger.warn(`No se pudo tomar snapshot automático: ${err}`);
            return null;
        }
    }
    static listSnapshots(workdir, sessionId) {
        try {
            const snapsDir = this.getSnapshotsDir(workdir);
            const entries = fs.readdirSync(snapsDir);
            const out = [];
            for (const name of entries) {
                if (sessionId && !name.startsWith(`${sessionId}-`))
                    continue;
                const dir = path.join(snapsDir, name);
                if (!fs.statSync(dir).isDirectory())
                    continue;
                const metaPath = path.join(dir, 'meta.json');
                const patchPath = path.join(dir, 'changes.patch');
                if (fs.existsSync(metaPath)) {
                    try {
                        out.push(JSON.parse(fs.readFileSync(metaPath, 'utf-8')));
                        continue;
                    }
                    catch {
                        // fallback sin meta.json
                    }
                }
                const stat = fs.statSync(dir);
                out.push({
                    id: name,
                    sessionId: sessionId || name.split('-')[0],
                    timestamp: stat.mtime.toISOString(),
                    prompt: '',
                    hasPatch: fs.existsSync(patchPath),
                    filesChanged: [],
                });
            }
            return out.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        }
        catch {
            return [];
        }
    }
    static getSnapshotDiff(workdir, snapId) {
        const safeId = path.basename(snapId);
        const patchPath = path.join(this.getSnapshotsDir(workdir), safeId, 'changes.patch');
        if (!fs.existsSync(patchPath))
            return '';
        return fs.readFileSync(patchPath, 'utf-8');
    }
    static restoreById(workdir, snapId) {
        try {
            const safeId = path.basename(snapId);
            const snapDir = path.join(this.getSnapshotsDir(workdir), safeId);
            if (!fs.existsSync(snapDir))
                return false;
            logger.info(`Restaurando checkpoint ${safeId}...`);
            execFileSync('git', ['checkout', '--', '.'], { cwd: workdir, stdio: 'ignore', windowsHide: true });
            const patchPath = path.join(snapDir, 'changes.patch');
            if (fs.existsSync(patchPath)) {
                execFileSync('git', ['apply', '--ignore-whitespace', '--whitespace=nowarn', patchPath], {
                    cwd: workdir,
                    stdio: 'ignore',
                    windowsHide: true,
                });
            }
            logger.success(`Checkpoint ${safeId} restaurado correctamente.`);
            return true;
        }
        catch (err) {
            logger.warn(`Fallo al restaurar checkpoint ${snapId}: ${err}`);
            return false;
        }
    }
    static restoreSnapshot(workdir, sessionId) {
        const list = this.listSnapshots(workdir, sessionId);
        if (list.length > 0) {
            return this.restoreById(workdir, list[0].id);
        }
        try {
            execFileSync('git', ['checkout', '--', '.'], { cwd: workdir, stdio: 'ignore', windowsHide: true });
            logger.success('Rollback completado. Archivos modificados revertidos al último commit.');
            return true;
        }
        catch (err) {
            logger.warn(`Fallo al hacer rollback: ${err}`);
            return false;
        }
    }
}
//# sourceMappingURL=SnapshotManager.js.map