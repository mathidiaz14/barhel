import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ToolEngine } from '../src/engine/ToolEngine.js';

function makeWorkdir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'barhel-test-'));
}

test('crea archivos dentro del workspace respeando directorios anidados', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'write_file', path: 'src/foo.ts', content: 'export {}' });
    assert.equal(res.success, true);
    assert.ok(fs.existsSync(path.join(wd, 'src', 'foo.ts')));
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('lee archivos válidos dentro del workspace', async () => {
  const wd = makeWorkdir();
  try {
    fs.writeFileSync(path.join(wd, 'app.txt'), 'hola');
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'read_file', path: 'app.txt' });
    assert.equal(res.success, true);
    assert.equal(res.output.trim(), 'hola');
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('bloquea path traversal en read_file', async () => {
  const wd = makeWorkdir();
  const outside = path.join(os.tmpdir(), 'barhel-outside.txt');
  fs.writeFileSync(outside, 'secreto');
  try {
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'read_file', path: '../barhel-outside.txt' });
    assert.equal(res.success, false);
    assert.match(res.error ?? '', /workspace/i);
  } finally {
    fs.rmSync(outside, { force: true });
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('bloquea path traversal en write_file (ruta absoluta y ..)', async () => {
  const wd = makeWorkdir();
  const evilOutside = path.join(os.tmpdir(), 'barhel-evil.txt');
  try {
    const engine = new ToolEngine(wd, true);
    const rel = await engine.execute({ type: 'write_file', path: '..\\barhel-evil.txt', content: 'x' });
    assert.equal(rel.success, false);
    const abs = await engine.execute({ type: 'write_file', path: evilOutside, content: 'x' });
    assert.equal(abs.success, false);
    assert.ok(!fs.existsSync(evilOutside));
  } finally {
    fs.rmSync(evilOutside, { force: true });
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('bloquea escape via junction/symlink', async (t) => {
  const wd = makeWorkdir();
  const linkPath = path.join(wd, 'escape');
  try {
    try {
      fs.symlinkSync(os.tmpdir(), linkPath, 'junction');
    } catch {
      t.skip('No se pueden crear symlinks/junctions en este sistema');
      return;
    }
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'list_directory', path: 'escape' });
    assert.equal(res.success, false);
    assert.match(res.error ?? '', /symlink|workspace/i);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('grep encuentra coincidencias y respeta el workspace', async () => {
  const wd = makeWorkdir();
  try {
    fs.mkdirSync(path.join(wd, 'src'));
    fs.writeFileSync(path.join(wd, 'src', 'app.ts'), 'export const total = 42;\n// TODO comentario');
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'grep', pattern: 'TODO' });
    assert.equal(res.success, true);
    assert.match(res.output, /app\.ts:2/);
    const noMatch = await engine.execute({ type: 'grep', pattern: 'noexiste_xyz' });
    assert.equal(noMatch.success, true);
    assert.match(noMatch.output, /Sin coincidencias/);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('grep con patrón inválido devuelve error controlado', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'grep', pattern: '([a-z' });
    assert.equal(res.success, false);
    assert.match(res.error ?? '', /Regex|regex/i);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('glob lista archivos por patrón dentro del workspace', async () => {
  const wd = makeWorkdir();
  try {
    fs.mkdirSync(path.join(wd, 'src'));
    fs.writeFileSync(path.join(wd, 'src', 'a.ts'), '');
    fs.writeFileSync(path.join(wd, 'src', 'b.ts'), '');
    fs.writeFileSync(path.join(wd, 'src', 'c.js'), '');
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'glob', pattern: 'src/*.ts' });
    assert.equal(res.success, true);
    assert.match(res.output, /a\.ts/);
    assert.match(res.output, /b\.ts/);
    assert.ok(!res.output.includes('c.js'));
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('glob impide escapes fuera del workspace', async () => {
  const wd = makeWorkdir();
  try {
    fs.writeFileSync(path.join(wd, 'f.txt'), '');
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'glob', pattern: '../barhel-*' });
    assert.equal(res.success, true);
    assert.ok(!/\n\.\./.test(`\n${res.output}`), 'ninguna línea de resultados debe escapar con ".."');
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('check falla de forma controlada si no hay package.json', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'check' });
    assert.equal(res.success, false);
    assert.match(res.error ?? '', /package\.json/i);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('planOnly simula write_file y run_command sin efectos reales', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, true);
    engine.setPlanOnly(true);
    const write = await engine.execute({ type: 'write_file', path: 'a.txt', content: 'contenido' });
    assert.ok(write.output.startsWith('[PLAN]'));
    assert.ok(!fs.existsSync(path.join(wd, 'a.txt')));
    const run = await engine.execute({ type: 'run_command', command: 'npm version' });
    assert.ok(run.output.startsWith('[PLAN]'));
    engine.setPlanOnly(false);
    const real = await engine.execute({ type: 'write_file', path: 'b.txt', content: 'x' });
    assert.equal(real.success, true);
    assert.ok(fs.existsSync(path.join(wd, 'b.txt')));
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('denylist bloquea comandos peligrosos incluso en modo autónomo', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'run_command', command: 'rm -rf src' });
    assert.equal(res.success, false);
    assert.match(res.error ?? '', /denegado|política|bloqueado/i);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('allowlist ejecuta sin confirmación en modo seguro', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, false, { allow: ['^npm version$'] });
    const res = await engine.execute({ type: 'run_command', command: 'npm version' });
    assert.equal(res.success, true);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('overwrite con diff preview: contenido nuevo aplicado en modo autónomo', async () => {
  const wd = makeWorkdir();
  try {
    fs.writeFileSync(path.join(wd, 'a.txt'), 'linea vieja');
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'write_file', path: 'a.txt', content: 'linea nueva' });
    assert.equal(res.success, true);
    assert.equal(fs.readFileSync(path.join(wd, 'a.txt'), 'utf-8'), 'linea nueva');
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('edit_file reemplaza bloque exacto único y preserva el resto del archivo', async () => {
  const wd = makeWorkdir();
  try {
    fs.writeFileSync(path.join(wd, 'code.ts'), 'const a = 1;\nconst b = 2;\nconst c = 3;\n');
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({
      type: 'edit_file',
      path: 'code.ts',
      oldText: 'const b = 2;',
      newText: 'const b = 42;',
    });
    assert.equal(res.success, true);
    assert.equal(fs.readFileSync(path.join(wd, 'code.ts'), 'utf-8'), 'const a = 1;\nconst b = 42;\nconst c = 3;\n');
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('edit_file falla si oldText es ambiguo (múltiples coincidencias) o inexistente', async () => {
  const wd = makeWorkdir();
  try {
    fs.writeFileSync(path.join(wd, 'dup.ts'), 'foo();\nbar();\nfoo();\n');
    const engine = new ToolEngine(wd, true);
    const dupRes = await engine.execute({
      type: 'edit_file',
      path: 'dup.ts',
      oldText: 'foo();',
      newText: 'baz();',
    });
    assert.equal(dupRes.success, false);
    assert.match(dupRes.error ?? '', /múltiples/i);

    const missingRes = await engine.execute({
      type: 'edit_file',
      path: 'dup.ts',
      oldText: 'noExiste();',
      newText: 'baz();',
    });
    assert.equal(missingRes.success, false);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('read_file soporta startLine y endLine con numeración', async () => {
  const wd = makeWorkdir();
  try {
    fs.writeFileSync(path.join(wd, 'lines.txt'), ['uno', 'dos', 'tres', 'cuatro', 'cinco'].join('\n'));
    const engine = new ToolEngine(wd, true);
    const res = await engine.execute({ type: 'read_file', path: 'lines.txt', startLine: 2, endLine: 4 });
    assert.equal(res.success, true);
    assert.match(res.output, /2: dos/);
    assert.match(res.output, /4: cuatro/);
    assert.ok(!res.output.includes('5: cinco'));
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('confirmHandler personalizado permite aprobar o rechazar sin stdin', async () => {
  const wd = makeWorkdir();
  try {
    const engine = new ToolEngine(wd, false);
    engine.setConfirmHandler(async () => false);
    const rejected = await engine.execute({ type: 'write_file', path: 'blocked.txt', content: 'hola' });
    assert.equal(rejected.success, false);
    assert.ok(!fs.existsSync(path.join(wd, 'blocked.txt')));

    engine.setConfirmHandler(async () => true);
    const approved = await engine.execute({ type: 'write_file', path: 'allowed.txt', content: 'hola' });
    assert.equal(approved.success, true);
    assert.equal(fs.readFileSync(path.join(wd, 'allowed.txt'), 'utf-8'), 'hola');
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('system_action solicita permiso SIEMPRE incluso en modo autónomo y respeta denylist', async () => {
  const wd = makeWorkdir();
  try {
    // autonomous = true, pero system_action DEBE pedir confirmación
    const engine = new ToolEngine(wd, true);
    let asked = false;
    let capturedAction = '';
    engine.setConfirmHandler(async (_q, ctx) => {
      asked = true;
      capturedAction = ctx.action;
      return false;
    });

    const denied = await engine.execute({
      type: 'system_action',
      command: 'echo instalando',
      reason: 'Instalar Python 3.13',
    });
    assert.equal(asked, true);
    assert.equal(capturedAction, 'system_action');
    assert.equal(denied.success, false);

    // Si el usuario aprueba, se ejecuta normalmente
    engine.setConfirmHandler(async () => true);
    const ok = await engine.execute({
      type: 'system_action',
      command: 'echo ok_sistema',
      reason: 'Prueba aprobada',
    });
    assert.equal(ok.success, true);
    assert.match(ok.output, /ok_sistema/);

    // Comandos destructivos siguen bloqueados por denylist
    const blocked = await engine.execute({
      type: 'system_action',
      command: 'rm -rf /',
    });
    assert.equal(blocked.success, false);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});