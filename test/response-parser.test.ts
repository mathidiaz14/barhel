import test from 'node:test';
import assert from 'node:assert/strict';
import { ResponseParser } from '../src/engine/ResponseParser.js';

test('parsea un bloque JSON en markdown', () => {
  const raw = '```json\n{"thought":"ok","action":{"type":"run_command","command":"ls"}}\n```';
  const res = ResponseParser.parse(raw);
  assert.equal(res.success, true);
  assert.equal(res.data?.action.type, 'run_command');
  assert.equal(res.data?.thought, 'ok');
});

test('parsea JSON crudo con rutas Windows sin escapar', () => {
  const raw =
    '{"thought": "lee el archivo", "action": {"type": "read_file", "path": "src\\\\engine\\\\ToolEngine.ts"}}';
  const res = ResponseParser.parse(raw);
  assert.equal(res.success, true);
  assert.equal(res.data?.action.type, 'read_file');
  assert.equal(res.data?.action.path, 'src\\engine\\ToolEngine.ts');
});

test('rechaza respuestas vacías', () => {
  const res = ResponseParser.parse('');
  assert.equal(res.success, false);
  assert.ok(res.correctionPrompt, 'debe ofrecer prompt de autocorrección');
});

test('valida acciones desconocidas', () => {
  const raw = '{"thought":"x","action":{"type":"hack"}}';
  const res = ResponseParser.parse(raw);
  assert.equal(res.success, false);
  assert.match(res.error ?? '', /no reconocido/);
});

test('repara comas finales sin corromper escapes legitimos (\\n)', () => {
  const raw = '{"thought":"a\\nb","action":{"type":"finish","summary":"listo",},}';
  const res = ResponseParser.parse(raw);
  assert.equal(res.success, true);
  assert.equal(res.data?.thought, 'a\nb');
  assert.equal(res.data?.action.summary, 'listo');
});

test('no corrompe secuencias \\uXXXX en el camino de reparación', () => {
  const raw = '{"thought":"x\\u0041\\u0042","action":{"type":"finish","summary":"s",},}';
  const res = ResponseParser.parse(raw);
  assert.equal(res.success, true);
  assert.equal(res.data?.thought, 'xAB');
});

test('repara rutas Windows con backslashes dentro de JSON malformado', () => {
  const raw =
    '{"thought":"lee","action":{"type":"read_file","path":"src\\\\engine\\\\ToolEngine.ts",},}';
  const res = ResponseParser.parse(raw);
  assert.equal(res.success, true);
  assert.equal(res.data?.action.path, 'src\\engine\\ToolEngine.ts');
});

test('valida grep obliga a pattern', () => {
  const ok = ResponseParser.parse('{"thought":"x","action":{"type":"grep","pattern":"TODO"}}');
  assert.equal(ok.success, true);
  const bad = ResponseParser.parse('{"thought":"x","action":{"type":"grep","path":"src"}}');
  assert.equal(bad.success, false);
  assert.match(bad.error ?? '', /pattern/i);
});

test('valida glob obliga a pattern', () => {
  const ok = ResponseParser.parse('{"thought":"x","action":{"type":"glob","pattern":"**/*.ts"}}');
  assert.equal(ok.success, true);
  const bad = ResponseParser.parse('{"thought":"x","action":{"type":"glob"}}');
  assert.equal(bad.success, false);
});

test('valida check sin campos requeridos', () => {
  const res = ResponseParser.parse('{"thought":"x","action":{"type":"check"}}');
  assert.equal(res.success, true);
});

test('valida delegate_batch con tasks array', () => {
  const ok = ResponseParser.parse(
    '{"thought":"x","action":{"type":"delegate_batch","tasks":[{"agent":"chatgpt","prompt":"busca"},{"agent":"gemini","prompt":"analiza"}]}}'
  );
  assert.equal(ok.success, true);
  assert.equal(ok.data?.action.tasks?.length, 2);

  const empty = ResponseParser.parse('{"thought":"x","action":{"type":"delegate_batch","tasks":[]}}');
  assert.equal(empty.success, false);
  assert.match(empty.error ?? '', /tasks/i);

  const noAgent = ResponseParser.parse('{"thought":"x","action":{"type":"delegate_batch","tasks":[{"prompt":"sin agent"}]}}');
  assert.equal(noAgent.success, false);
  assert.match(noAgent.error ?? '', /agent/i);
});

test('valida edit_file obliga a path, oldText y newText', () => {
  const ok = ResponseParser.parse(
    JSON.stringify({
      thought: 'editando',
      action: { type: 'edit_file', path: 'src/a.ts', oldText: 'const x = 1;', newText: 'const x = 2;' },
    })
  );
  assert.equal(ok.success, true);
  assert.equal(ok.data?.action.type, 'edit_file');

  const missingOld = ResponseParser.parse(
    JSON.stringify({
      thought: 'editando',
      action: { type: 'edit_file', path: 'src/a.ts', newText: 'const x = 2;' },
    })
  );
  assert.equal(missingOld.success, false);
  assert.match(missingOld.error ?? '', /oldText/i);
});

test('soporta actions[] en lote, normaliza action[0] y valida cada paso', () => {
  const ok = ResponseParser.parse(
    JSON.stringify({
      thought: 'creando app en lote',
      actions: [
        { type: 'write_file', path: 'src/a.ts', content: 'export const a = 1;' },
        { type: 'write_file', path: 'src/b.ts', content: 'export const b = 2;' },
        { type: 'check' },
      ],
    })
  );
  assert.equal(ok.success, true);
  assert.equal(ok.data?.actions?.length, 3);
  assert.equal(ok.data?.action.path, 'src/a.ts');

  const empty = ResponseParser.parse(JSON.stringify({ thought: 'vacio', actions: [] }));
  assert.equal(empty.success, false);

  const badItem = ResponseParser.parse(
    JSON.stringify({
      thought: 'lote invalido',
      actions: [
        { type: 'check' },
        { type: 'write_file', path: 'src/c.ts' }, // falta content
      ],
    })
  );
  assert.equal(badItem.success, false);
  assert.match(badItem.error ?? '', /content/i);
});

test('normaliza alias comunes de LLMs (tool -> type, cmd -> command, file_path -> path, args anidados)', () => {
  const fromTool = ResponseParser.parse(
    JSON.stringify({
      thought: 'ejecutando script',
      action: { tool: 'run_command', cmd: 'npm test' },
    })
  );
  assert.equal(fromTool.success, true);
  assert.equal(fromTool.data?.action.type, 'run_command');
  assert.equal(fromTool.data?.action.command, 'npm test');

  const fromNested = ResponseParser.parse(
    JSON.stringify({
      thought: 'editando archivo',
      action: { name: 'edit_file', args: { file_path: 'src/a.ts', old_text: 'a', new_text: 'b' } },
    })
  );
  assert.equal(fromNested.success, true);
  assert.equal(fromNested.data?.action.type, 'edit_file');
  assert.equal(fromNested.data?.action.path, 'src/a.ts');
  assert.equal(fromNested.data?.action.oldText, 'a');
  assert.equal(fromNested.data?.action.newText, 'b');
});

test('extrae el objeto JSON final aunque haya llaves previas en prosa y normaliza type "run" / filtra "comment"', () => {
  const messy = `We can provide "actions": [{"type":"run","command":"python a.py"}]. Let's do.{ "thought": "Ejecutando script fuzzy", "actions": [ { "type": "run", "command": "python scripts/fuzzy_download.py" }, { "type": "comment", "message": "nota" } ] }`;
  const res = ResponseParser.parse(messy);
  assert.equal(res.success, true);
  assert.equal(res.data?.actions?.length, 1);
  assert.equal(res.data?.action.type, 'run_command');
  assert.equal(res.data?.action.command, 'python scripts/fuzzy_download.py');
});