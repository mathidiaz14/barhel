import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { ProjectRules } from '../src/utils/ProjectRules.js';
import { MentionResolver } from '../src/utils/MentionResolver.js';
import { SnapshotManager } from '../src/engine/SnapshotManager.js';
import { OpenAICompatibleDriver, OLLAMA_CONFIG } from '../src/drivers/OpenAICompatibleDriver.js';
import { McpClientManager } from '../src/mcp/McpClientManager.js';
import { ResponseParser } from '../src/engine/ResponseParser.js';
import { TelegramAssistant } from '../src/daemon/TelegramAssistant.js';
import { SessionManager } from '../src/web/SessionManager.js';
import { EventBus } from '../src/web/EventBus.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Hito 1: ProjectRules carga BARHEL.md con prioridad, trunca y genera plantilla', () => {
  const wd = makeTempDir('barhel-rules-');
  try {
    fs.writeFileSync(path.join(wd, 'package.json'), JSON.stringify({ name: 'demo', scripts: { test: 'node --test' } }));
    const initRes = ProjectRules.initTemplate(wd);
    assert.equal(initRes.created, true);
    assert.ok(fs.existsSync(path.join(wd, 'BARHEL.md')));

    const block = ProjectRules.getContextBlock(wd, 80);
    assert.match(block, /REGLAS DEL PROYECTO \(BARHEL\.md\)/);
    assert.match(block, /truncadas/);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('Hito 2: MentionResolver extrae @menciones, ignora emails y bloquea path traversal', async () => {
  const wd = makeTempDir('barhel-mentions-');
  try {
    fs.mkdirSync(path.join(wd, 'src'), { recursive: true });
    fs.writeFileSync(path.join(wd, 'src', 'app.ts'), 'export const hello = "world";');

    const extracted = MentionResolver.extractMentions('revisa @src/app.ts y escribe a dev@example.com o @../secret.txt');
    assert.deepEqual(extracted, ['src/app.ts', '../secret.txt']);

    const { block, resolved } = await MentionResolver.resolveMentions(wd, 'mira @src/app.ts y @../secret.txt');
    assert.deepEqual(resolved, ['src/app.ts']);
    assert.match(block, /export const hello = "world"/);
    assert.ok(!block.includes('secret.txt'));
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('Hito 3: SnapshotManager guarda checkpoint con diff y restaura por ID', async () => {
  const wd = makeTempDir('barhel-snap-');
  try {
    execFileSync('git', ['init'], { cwd: wd, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@barhel.local'], { cwd: wd, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Barhel Test'], { cwd: wd, stdio: 'ignore' });
    fs.writeFileSync(path.join(wd, 'file.txt'), 'v1\n');
    execFileSync('git', ['add', 'file.txt'], { cwd: wd, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: wd, stdio: 'ignore' });

    // Estado antes del turno: v2 sin commitear
    fs.writeFileSync(path.join(wd, 'file.txt'), 'v2\n');
    const meta = await SnapshotManager.takeSnapshot(wd, 'sess1', 'modificar archivo');
    assert.ok(meta);
    assert.equal(meta!.hasPatch, true);

    const list = SnapshotManager.listSnapshots(wd, 'sess1');
    assert.equal(list.length, 1);

    // Agente sobrescribe con v3 y luego hacemos rollback al checkpoint
    fs.writeFileSync(path.join(wd, 'file.txt'), 'v3 roto\n');
    const restored = SnapshotManager.restoreById(wd, meta!.id);
    assert.equal(restored, true);
    assert.equal(fs.readFileSync(path.join(wd, 'file.txt'), 'utf-8').trim(), 'v2');
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('Hito 4: OpenAICompatibleDriver hace streaming SSE y health check contra mock HTTP', async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'mock-model' }] }));
      return;
    }
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Hola ' } }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Barhel' } }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.writeHead(404).end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const driver = new OpenAICompatibleDriver(OLLAMA_CONFIG, {
    baseUrl: `http://127.0.0.1:${addr.port}/v1`,
    model: 'mock-model',
  });

  try {
    await driver.init();
    const health = await driver.verifyHealth();
    assert.equal(health.authenticated, true);

    const chunks: string[] = [];
    const reply = await driver.sendMessage('saluda', (c) => chunks.push(c));
    assert.equal(reply, 'Hola Barhel');
    assert.deepEqual(chunks, ['Hola ', 'Barhel']);
  } finally {
    await driver.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Hito 5: McpClientManager conecta por stdio JSON-RPC, lista y ejecuta tools', async () => {
  const wd = makeTempDir('barhel-mcp-');
  try {
    const mockServerScript = path.join(wd, 'mock-mcp.mjs');
    fs.writeFileSync(
      mockServerScript,
      `
      import readline from 'node:readline';
      const rl = readline.createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const msg = JSON.parse(line);
        if (msg.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { protocolVersion: '2024-11-05', capabilities: {} } }) + '\\n');
        } else if (msg.method === 'tools/list') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { tools: [{ name: 'echo', description: 'Eco de prueba' }] } }) + '\\n');
        } else if (msg.method === 'tools/call') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: 'ECHO:' + (msg.params?.arguments?.msg || '') }] } }) + '\\n');
        }
      });
      `,
      'utf-8'
    );

    fs.mkdirSync(path.join(wd, '.barhel'), { recursive: true });
    fs.writeFileSync(
      path.join(wd, '.barhel', 'mcp.json'),
      JSON.stringify({
        mcpServers: {
          demo: { command: process.execPath, args: [mockServerScript] },
        },
      }),
      'utf-8'
    );

    const mgr = new McpClientManager(wd);
    try {
      await mgr.ensureConnected();
      const status = mgr.listStatus();
      assert.equal(status.length, 1);
      assert.equal(status[0].connected, true);
      assert.equal(status[0].tools[0].name, 'echo');

      const out = await mgr.callTool('demo', 'echo', { msg: 'ok' });
      assert.equal(out, 'ECHO:ok');
      assert.match(mgr.getPromptCatalog(), /server="demo", tool="echo"/);
    } finally {
      mgr.closeAll();
    }

    // Validar también el esquema en ResponseParser para save_memory y mcp_call
    const memOk = ResponseParser.parse(JSON.stringify({ thought: 'guardando', action: { type: 'save_memory', fact: 'usar vitest' } }));
    assert.equal(memOk.success, true);
    const mcpOk = ResponseParser.parse(JSON.stringify({ thought: 'llamando mcp', action: { type: 'mcp_call', server: 'demo', tool: 'echo', args: { msg: 'hi' } } }));
    assert.equal(mcpOk.success, true);
  } finally {
    fs.rmSync(wd, { recursive: true, force: true });
  }
});

test('TelegramAssistant genera snapshot vivo y extrae acciones de control', () => {
  const sm = new SessionManager();
  const assistant = new TelegramAssistant(sm);

  const snap = assistant.buildLiveContextSnapshot();
  assert.match(snap, /ESTADO EN VIVO DE BARHEL/);
  assert.match(snap, /PROGRESO GLOBAL:/);
  assert.match(snap, /SESIONES ACTIVAS EN MEMORIA:/);

  const parsed = assistant.extractControlAction(
    'Claro, ya le mando a correr los tests a esa sesión.\n[[BARHEL_ACTION:{"type":"send_to_session","sessionId":"abc123","prompt":"corre npm test"}]]'
  );
  assert.equal(parsed.cleanReply, 'Claro, ya le mando a correr los tests a esa sesión.');
  assert.equal(parsed.action?.type, 'send_to_session');
  assert.equal(parsed.action?.sessionId, 'abc123');
  assert.equal(parsed.action?.prompt, 'corre npm test');
});

test('EventBus guarda liveEvents durante el turno activo y los limpia al terminar', () => {
  const sid = 'live-test-session';
  EventBus.register(sid, { message: 'Demo' });
  EventBus.emit(sid, 'turn_start', { message: 'hola' });
  EventBus.emit(sid, 'thought', { thought: 'analizando...' });
  EventBus.emit(sid, 'stream', { chars: 10, preview: 'paso 1' });
  EventBus.emit(sid, 'stream', { chars: 25, preview: 'paso 2' });
  EventBus.emit(sid, 'action', { type: 'read_file', details: { path: 'a.ts' } });

  const mid = EventBus.getSnapshot(sid);
  assert.ok(mid);
  assert.equal(mid!.turnRunning, true);
  // turn_start + thought + 1 stream (reemplazado) + action = 4 eventos
  assert.equal(mid!.liveEvents.length, 4);
  assert.equal(mid!.liveEvents[2].payload.preview, 'paso 2');

  EventBus.emit(sid, 'turn_end', { summary: 'hecho' });
  const end = EventBus.getSnapshot(sid);
  assert.equal(end!.turnRunning, false);
  assert.equal(end!.liveEvents.length, 0);
  EventBus.clear(sid);
});
