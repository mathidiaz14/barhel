// Barhel Web Client (Vanilla JS - Rich Interactive UI & Command Palette)

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const state = {
  currentSessionId: null,
  ws: null,
  connected: false,
  providers: [],
  authStatus: {},
  currentLogin: null,
  commands: [],
  selectedPaletteIndex: 0,
  activePaletteCategory: 'all',
  filteredCommands: [],
  skills: [],
  workersRecords: [],
  autonomous: false,
  planOnly: false,
  thinking: true,
  promptHistory: [],
  historyIndex: -1,
  tempPrompt: '',
};

// Default fallback commands if API is not loaded yet
const DEFAULT_COMMANDS = [
  { name: '/fix', desc: 'Analiza el código y corrige errores o bugs automáticamente', category: 'agent', categoryLabel: 'Agente', icon: '⚡', placeholder: 'descripción del error (opcional)' },
  { name: '/explain', desc: 'Explica en detalle un archivo, clase, función o símbolo', category: 'agent', categoryLabel: 'Agente', icon: '💡', placeholder: 'símbolo o archivo a explicar', requiresArg: true },
  { name: '/think', desc: 'Alterna entre razonamiento extendido y compacto (+ Thought)', category: 'agent', categoryLabel: 'Agente', icon: '🧠', aliases: ['/thinking'] },
  { name: '/auto', desc: 'Alterna entre modo Autónomo (sin confirmaciones) y Seguro', category: 'agent', categoryLabel: 'Agente', icon: '🤖' },
  { name: '/plan', desc: 'Alterna modo PLAN (simula cambios sin escribir en disco)', category: 'agent', categoryLabel: 'Agente', icon: '📋' },
  { name: '/test', desc: 'Ejecuta o genera pruebas unitarias automatizadas del proyecto', category: 'tools', categoryLabel: 'Testing & Tools', icon: '🧪', placeholder: 'archivo o filtro (opcional)' },
  { name: '/graph', desc: 'Mapa de arquitectura AST y búsqueda de símbolos en memoria', category: 'architecture', categoryLabel: 'Arquitectura', icon: '🌿', aliases: ['/codegraph'], placeholder: 'símbolo o consulta (opcional)' },
  { name: '/skills', desc: 'Lista todas las skills instaladas estilo Claude Code', category: 'tools', categoryLabel: 'Testing & Tools', icon: '✨' },
  { name: '/skill', desc: 'Inspecciona una skill o instala desde URL (/skill install <url>)', category: 'tools', categoryLabel: 'Testing & Tools', icon: '📦', placeholder: 'install <url> o <nombre-skill>', requiresArg: true },
  { name: '/progress', desc: 'Supervisión en vivo, estado de tareas y avance (%) de agentes', category: 'agent', categoryLabel: 'Agente', icon: '📊', aliases: ['/supervise'] },
  { name: '/workers', desc: 'Inspector de análisis y respuestas de agentes secundarios', category: 'agent', categoryLabel: 'Agente', icon: '👥', aliases: ['/analysis', '/inspect'] },
  { name: '/leader', desc: 'Cambia el modelo líder rápidamente (ej: deepseek, chatgpt)', category: 'settings', categoryLabel: 'Configuración', icon: '👑', placeholder: 'nombre del modelo', requiresArg: true },
  { name: '/config', desc: 'Configura modelos Líder y Workers de soporte', category: 'settings', categoryLabel: 'Configuración', icon: '⚙️', aliases: ['/models'] },
  { name: '/commit', desc: 'Realiza un commit git con todos los cambios del workspace', category: 'git', categoryLabel: 'Git', icon: '🐙', placeholder: 'mensaje del commit (opcional)' },
  { name: '/review', desc: 'Muestra git status y el diff detallado del workspace', category: 'git', categoryLabel: 'Git', icon: '🔍' },
  { name: '/new', desc: 'Inicia una nueva sesión limpia con chat nuevo en el LLM', category: 'session', categoryLabel: 'Sesión', icon: '➕', placeholder: 'título de la sesión (opcional)' },
  { name: '/title', desc: 'Cambia el título descriptivo de la sesión activa', category: 'session', categoryLabel: 'Sesión', icon: '🏷️', placeholder: 'nuevo título para la sesión', requiresArg: true },
  { name: '/sessions', desc: 'Lista el historial completo de sesiones guardadas', category: 'session', categoryLabel: 'Sesión', icon: '📜', aliases: ['/list'] },
  { name: '/summarize', desc: 'Genera y muestra el resumen de memoria de la sesión', category: 'session', categoryLabel: 'Sesión', icon: '📝' },
  { name: '/export', desc: 'Exporta la sesión actual a formato Markdown o JSON', category: 'session', categoryLabel: 'Sesión', icon: '💾', placeholder: 'md o json' },
  { name: '/backup', desc: 'Exporta copia de seguridad (.tar.gz) de sesiones e historial', category: 'session', categoryLabel: 'Sesión', icon: '🗄️', placeholder: 'ruta de archivo (opcional)' },
  { name: '/restore', desc: 'Importa sesiones e historial desde un archivo .tar.gz', category: 'session', categoryLabel: 'Sesión', icon: '📥', placeholder: 'ruta del archivo .tar.gz', requiresArg: true },
  { name: '/doctor', desc: 'Diagnóstico profundo de autenticación, Cloudflare y selectores', category: 'diagnosis', categoryLabel: 'Diagnóstico', icon: '🩺', placeholder: 'proveedor (opcional)' },
  { name: '/status', desc: 'Muestra el estado de autenticación y conexión de proveedores', category: 'diagnosis', categoryLabel: 'Diagnóstico', icon: '🔑' },
  { name: '/login', desc: 'Inicia sesión en la interfaz web de un proveedor', category: 'diagnosis', categoryLabel: 'Diagnóstico', icon: '🌐', placeholder: 'proveedor (ej: deepseek, chatgpt)' },
  { name: '/import-sessions', desc: 'Importa sesiones locales de Chrome/Edge a los perfiles de Barhel', category: 'diagnosis', categoryLabel: 'Diagnóstico', icon: '🔄', aliases: ['/import'] },
  { name: '/clear-sessions', desc: 'Borra cookies y sesiones almacenadas de los proveedores', category: 'diagnosis', categoryLabel: 'Diagnóstico', icon: '🗑️', placeholder: 'proveedor o all' },
  { name: '/telegram', desc: 'Configura o inicia el bot de Telegram en segundo plano', category: 'tools', categoryLabel: 'Testing & Tools', icon: '✈️', placeholder: 'token de Telegram (opcional)' },
  { name: '/daemon', desc: 'Inicia, detiene o revisa el estado del daemon (start/stop/status)', category: 'tools', categoryLabel: 'Testing & Tools', icon: '👾', placeholder: 'start | stop | status' },
  { name: '/clear', desc: 'Limpia los mensajes visuales en la pantalla del chat', category: 'tools', categoryLabel: 'Testing & Tools', icon: '🧹' },
  { name: '/help', desc: 'Muestra la guía completa de comandos y ayuda', category: 'tools', categoryLabel: 'Testing & Tools', icon: '❓' },
];

state.commands = [...DEFAULT_COMMANDS];

// ─────── API Helpers ───────
async function api(path, opts = {}) {
  try {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } catch (err) {
    return { status: 500, data: { ok: false, error: err.message } };
  }
}

// ─────── Navigation & Views ───────
const VIEW_ROUTES = ['sessions', 'graph', 'skills', 'workers', 'doctor', 'auth', 'settings'];

function getRouteFromUrl() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const chatMatch = path.match(/^\/chat\/([^/?#]+)$/);
  if (chatMatch) {
    return { view: 'chat', sessionId: decodeURIComponent(chatMatch[1]) };
  }
  const slug = path.replace(/^\/+/, '');
  if (VIEW_ROUTES.includes(slug)) {
    return { view: slug, sessionId: null };
  }
  return { view: 'chat', sessionId: null };
}

function switchView(view, updateUrl = true) {
  $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  if (updateUrl) {
    try {
      const target = view === 'chat'
        ? (state.currentSessionId ? `/chat/${encodeURIComponent(state.currentSessionId)}` : '/')
        : `/${view}`;
      if (window.location.pathname !== target) {
        window.history.pushState({ view, sessionId: state.currentSessionId }, '', target);
      }
    } catch {
      // ignorar
    }
  }
  if (view === 'sessions') loadSessions();
  if (view === 'graph') loadGraphView(false);
  if (view === 'skills') loadSkills();
  if (view === 'doctor') loadDoctor();
  if (view === 'workers') loadWorkers();
  if (view === 'auth') loadAuth();
  if (view === 'settings') loadSettings();
}

// ─────── WebSocket & Real-Time Events ───────
function connectWs() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);
  state.ws = ws;
  setConnStatus('Conectando...', 'offline');

  ws.onopen = () => {
    state.connected = true;
    setConnStatus('En línea', 'online');
  };

  ws.onclose = () => {
    state.connected = false;
    setConnStatus('Reconectando...', 'offline');
    setTimeout(connectWs, 2500);
  };

  ws.onerror = () => ws.close();

  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data);
      handleEvent(msg);
    } catch { }
  };
}

function setConnStatus(text, cls) {
  const pill = $('#conn-status');
  const txt = $('#conn-status-text');
  if (txt) txt.textContent = text;
  if (pill) {
    pill.className = 'conn-status-pill ' + (cls || '');
  }
}

function isDesktopNotifyEnabled() {
  try {
    return localStorage.getItem('barhel_desktop_notify') === '1';
  } catch {
    return false;
  }
}

async function setDesktopNotifyEnabled(enabled, persistServer = true) {
  if (enabled && 'Notification' in window) {
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        showToast('Permiso de notificaciones denegado por el navegador', 'warn');
        enabled = false;
      }
    } else if (Notification.permission === 'denied') {
      showToast('Las notificaciones están bloqueadas en la configuración del navegador', 'warn');
      enabled = false;
    }
  }
  try {
    localStorage.setItem('barhel_desktop_notify', enabled ? '1' : '0');
  } catch { }

  const btn = $('#btn-toggle-notify');
  if (btn) {
    btn.classList.toggle('active', enabled);
    btn.title = enabled ? 'Notificaciones de escritorio: ACTIVADAS' : 'Notificaciones de escritorio: DESACTIVADAS';
  }

  if (persistServer) {
    await api('/api/config', { method: 'POST', body: { desktopNotifications: enabled } });
  }
  return enabled;
}

function fireBrowserNotification(title, body, sessionId) {
  if (!isDesktopNotifyEnabled()) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const cleanBody = String(body || '').replace(/\s+/g, ' ').slice(0, 180);
    const n = new Notification(title, { body: cleanBody, tag: `barhel-${sessionId || 'global'}` });
    n.onclick = () => {
      window.focus();
      if (sessionId) {
        switchView('chat', false);
        void openSessionById(sessionId, true);
      }
      n.close();
    };
  } catch {
    // ignorar
  }
}

function handleEvent(msg) {
  if (!msg.sessionId) return;

  // Disparar notificación de escritorio para cualquier sesión (incluso si estás en otra pestaña)
  if (msg.type === 'finish') {
    fireBrowserNotification('Barhel · Tarea completada', msg.payload?.summary || 'El agente finalizó la tarea.', msg.sessionId);
  } else if (msg.type === 'confirm_request') {
    fireBrowserNotification('Barhel · Confirmación requerida', msg.payload?.message || 'El agente espera tu aprobación.', msg.sessionId);
  } else if (msg.type === 'error') {
    fireBrowserNotification('Barhel · Error en sesión', msg.payload?.message || 'Ocurrió un error.', msg.sessionId);
  }

  if (state.currentSessionId && msg.sessionId !== state.currentSessionId) return;

  const { type, payload } = msg;
  switch (type) {
    case 'stream': renderStream(payload); break;
    case 'thought': renderThought(payload); break;
    case 'action': renderAction(payload); break;
    case 'tool_result': renderToolResult(payload); break;
    case 'diff': renderDiff(payload); break;
    case 'todos': renderTodos(payload.todos); break;
    case 'worker': renderWorker(payload); break;
    case 'finish': renderFinish(payload); break;
    case 'interrupt': renderSystem('warn', '⏹ Turno interrumpido por el usuario'); break;
    case 'error': renderSystem('error', '✖ ' + (payload.message || 'Error en ejecución')); break;
    case 'clear': clearTranscript(); break;
    case 'system':
      if (payload.level === 'thinking') renderThinkingState(payload);
      else renderSystem(payload.level || 'info', payload.message || '');
      break;
    case 'turn_start':
      setRunning(true);
      renderUserTurn(payload.message || payload.summary || '');
      break;
    case 'turn_end':
      $('#current-stream-bubble')?.remove();
      setRunning(false);
      refreshSessionMeta();
      break;
    case 'model':
    case 'session_meta':
      if (payload.autonomous !== undefined || payload.planOnly !== undefined || payload.thinking !== undefined) {
        updateModeUI(
          payload.autonomous !== undefined ? payload.autonomous : state.autonomous,
          payload.planOnly !== undefined ? payload.planOnly : state.planOnly,
          payload.thinking !== undefined ? payload.thinking : state.thinking
        );
      }
      refreshSessionMeta();
      break;
    case 'progress':
      renderProgress(payload.snapshot);
      break;
    case 'confirm_request':
      renderConfirmRequest(msg.sessionId, payload);
      break;
    case 'confirm_resolved':
      markConfirmResolved(payload);
      break;
    default: break;
  }
}

// ─────── Transcript Rendering ───────
function isNearBottom(threshold = 160) {
  const t = $('#transcript');
  if (!t) return true;
  return t.scrollHeight - t.scrollTop - t.clientHeight <= threshold;
}

function updateScrollBottomBtn() {
  const btn = $('#btn-scroll-bottom');
  if (!btn) return;
  btn.classList.toggle('visible', !isNearBottom(120));
}

function addEntry(html, className = '') {
  const t = $('#transcript');
  const shouldStick = isNearBottom(160);
  const div = document.createElement('div');
  div.className = `chat-entry ${className}`.trim();
  div.innerHTML = html;
  t.appendChild(div);
  if (shouldStick) {
    scrollToBottom();
  } else {
    updateScrollBottomBtn();
  }
  return div;
}

function scrollToBottom(smooth = false) {
  const t = $('#transcript');
  if (!t) return;
  if (smooth) {
    t.scrollTo({ top: t.scrollHeight, behavior: 'smooth' });
  } else {
    t.scrollTop = t.scrollHeight;
  }
  updateScrollBottomBtn();
}

function clearTranscript() {
  $('#transcript').innerHTML = '<div class="empty-state-box"><div class="es-icon">✦</div><div class="es-title">Chat despejado</div><p class="es-desc">Escribe una instrucción para comenzar o usa / para comandos.</p></div>';
}

function renderUserTurn(prompt) {
  const esc = formatMarkdown(prompt);
  const entry = addEntry(`
    <div class="user-header">
      <div class="user-avatar">👤</div>
      <span>TÚ</span>
      <button class="btn-resend-msg" title="Volver a enviar este mensaje" aria-label="Volver a enviar">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg>
      </button>
    </div>
    <div class="user-text">${esc}</div>
  `, 'user');

  const resendBtn = entry.querySelector('.btn-resend-msg');
  if (resendBtn) {
    resendBtn.addEventListener('click', () => {
      if (!prompt || !String(prompt).trim()) return;
      sendTurn(String(prompt));
    });
  }
}

function renderSystem(level, message) {
  if (!message || !String(message).trim()) return;
  const icon = level === 'error' ? '✖' : (level === 'warn' ? '⚠' : (level === 'success' ? '✔' : 'ℹ'));
  addEntry(`<span>${icon} ${escapeHtml(message)}</span>`, `system ${level}`);
}

function renderThinkingState(payload) {
  const model = payload.modelName || state.leader || 'Barhel';
  const desc = payload.message || 'Pensando…';
  let streamEl = $('#current-stream-bubble');
  if (!streamEl) {
    streamEl = addEntry('', 'stream-bubble');
    streamEl.id = 'current-stream-bubble';
  }
  streamEl.innerHTML = `<span class="status-dot" style="display:inline-block;margin-right:8px;background:var(--accent);"></span><strong>${escapeHtml(model)}</strong> <span style="color:var(--text-muted)">${escapeHtml(desc)}</span>`;
}

let lastStreamText = '';
function renderStream(payload) {
  const preview = payload.preview;
  if (!preview || preview === lastStreamText) return;
  lastStreamText = preview;
  const chars = payload.chars || 0;
  const model = payload.modelName || 'Líder';

  let streamEl = $('#current-stream-bubble');
  if (!streamEl) {
    streamEl = addEntry('', 'stream-bubble');
    streamEl.id = 'current-stream-bubble';
  }
  streamEl.innerHTML = `<span style="color:var(--yellow)">✻</span> <strong>${escapeHtml(model)}</strong> analizando (${chars} chars) — <em style="color:var(--text-muted)">${escapeHtml(truncate(preview, 180))}</em>`;
}

function renderThought(payload) {
  const streamEl = $('#current-stream-bubble');
  if (streamEl) streamEl.remove();
  lastStreamText = '';

  if (!payload.thought || !payload.thought.trim()) return;
  const ms = payload.durationMs ? `${payload.durationMs}ms` : '';
  const linesCount = payload.thought.trim().split('\n').length;

  const entry = addEntry(`
    <div class="thought-header">
      <div class="thought-title">
        <span class="thought-icon">🧠</span>
        <span>Thought / Razonamiento</span>
        <span class="thought-time">${ms || `${linesCount} líneas`}</span>
      </div>
      <span class="thought-toggle-icon">▼</span>
    </div>
    <div class="thought-body">${escapeHtml(payload.thought)}</div>
  `, 'thought');

  const header = entry.querySelector('.thought-header');
  const body = entry.querySelector('.thought-body');
  const toggleIcon = entry.querySelector('.thought-toggle-icon');

  header.addEventListener('click', () => {
    body.classList.toggle('collapsed');
    toggleIcon.textContent = body.classList.contains('collapsed') ? '▶' : '▼';
  });
}

function renderAction(payload) {
  const streamEl = $('#current-stream-bubble');
  if (streamEl) streamEl.remove();

  const d = payload.details || {};
  const type = payload.type || '';
  let icon = '⚡';
  let label = type;
  let target = '';

  switch (type) {
    case 'read_file':
      icon = '📖'; label = 'Read'; target = d.path || ''; break;
    case 'write_file':
      icon = '✏️'; label = 'Write'; target = `${d.path || ''} (${(d.content || '').length} bytes)`; break;
    case 'edit_file':
      icon = '✂️'; label = 'Edit'; target = d.path || ''; break;
    case 'list_directory':
      icon = '📂'; label = 'Glob'; target = `"${d.path || '.'}/**/*"`; break;
    case 'run_command':
      icon = '💻'; label = 'Run'; target = `$ ${d.command || ''}`; break;
    case 'system_action':
      icon = '🛠️'; label = 'System'; target = `${d.command || ''}`; break;
    case 'delegate_task':
      icon = '👥'; label = `Delegate [${(d.agent || 'worker').toUpperCase()}]`; target = `"${(d.prompt || '').slice(0, 70)}..."`; break;
    case 'delegate_batch':
      icon = '👥'; label = 'Batch Delegation'; target = `${(d.tasks || []).length} workers`; break;
    case 'grep':
      icon = '🔍'; label = 'Grep'; target = d.pattern || ''; break;
    case 'finish':
      icon = '🎉'; label = 'Finish'; target = 'Tarea finalizada'; break;
    default:
      icon = '⚡'; label = type; target = JSON.stringify(d); break;
  }

  addEntry(`
    <span class="action-icon">${icon}</span>
    <span class="action-label">${escapeHtml(label)}</span>
    <span class="action-target">${escapeHtml(target)}</span>
  `, 'action');
}

function renderToolResult(payload) {
  if (!payload.output || !payload.output.trim()) return;
  const lines = payload.output.trim().split('\n');
  const preview = lines.slice(0, 50).join('\n');
  const isTruncated = lines.length > 50;

  const entry = addEntry(`
    <div class="tool-output-header">
      <span>Terminal / Salida (${lines.length} líneas)</span>
      <button class="btn-copy-code" title="Copiar salida">📋 Copiar</button>
    </div>
    <pre>${escapeHtml(preview + (isTruncated ? `\n... (${lines.length - 50} líneas más)` : ''))}</pre>
  `, 'tool-output');

  const copyBtn = entry.querySelector('.btn-copy-code');
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(payload.output);
    showToast('Salida copiada al portapapeles', 'success');
  });
}

function renderDiff(payload) {
  const { path, oldContent, newContent } = payload;
  const isNew = oldContent === null;
  const addedLines = isNew ? (newContent || '').split('\n').length : 0;

  let bodyHtml = '';
  if (isNew) {
    bodyHtml = `<div class="diff-line add">+ [Nuevo Archivo] ${addedLines} líneas creadas</div>`;
  } else {
    const a = (oldContent || '').split('\n');
    const b = (newContent || '').split('\n');
    bodyHtml = generateDiffHtml(a, b, 250);
  }

  addEntry(`
    <div class="diff-header">
      <span>Modificación: <code>${escapeHtml(path)}</code></span>
      <span style="font-size:10px;color:var(--text-muted)">Patch</span>
    </div>
    <div class="diff-body">${bodyHtml}</div>
  `, 'diff');
}

function generateDiffHtml(a, b, limit) {
  let out = '';
  let i = 0, j = 0, count = 0;
  while ((i < a.length || j < b.length) && count < limit) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out += `<div class="diff-line">${escapeHtml(a[i])}</div>`;
      i++; j++;
    } else if (i < a.length && (j >= b.length || a[i] !== b[j]) &&
      (i + 1 >= a.length || j >= b.length || a[i + 1] === b[j])) {
      out += `<div class="diff-line del">- ${escapeHtml(a[i])}</div>`;
      i++; count++;
    } else if (j < b.length) {
      out += `<div class="diff-line add">+ ${escapeHtml(b[j])}</div>`;
      j++; count++;
    } else {
      out += `<div class="diff-line del">- ${escapeHtml(a[i])}</div>`;
      i++;
    }
  }
  if (i < a.length || j < b.length) {
    out += `<div class="diff-line meta">... diff truncado por longitud</div>`;
  }
  return out;
}

function renderWorker(payload) {
  const name = payload.workerName || 'worker';
  const preview = (payload.fullResponse || '').trim().split('\n').slice(0, 10).join('\n');
  addEntry(`
    <div class="worker-header">
      <span>👥 Worker [${escapeHtml(name.toUpperCase())}]</span>
      <span style="font-size:10px;color:var(--text-muted)">Subtarea completada</span>
    </div>
    <div style="font-size:11.5px;color:var(--text-secondary);margin-top:4px;">"${escapeHtml(payload.subtaskPrompt || '')}"</div>
    <div class="worker-body"><pre>${escapeHtml(preview)}</pre></div>
  `, 'worker');
}

function renderFinish(payload) {
  $('#current-stream-bubble')?.remove();
  const raw = payload.summary || 'El agente ha finalizado todas las operaciones requeridas.';
  const entry = addEntry(`
    <div class="assistant-header">
      <span class="assistant-badge"><span class="assistant-dot"></span>Barhel</span>
      <button class="btn-copy-code" title="Copiar respuesta">Copiar</button>
    </div>
    <div class="md-content">${formatMarkdown(raw)}</div>
  `, 'finish');

  const copyBtn = entry.querySelector('.btn-copy-code');
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(raw);
      showToast('Respuesta copiada al portapapeles', 'success');
    });
  }
}

function renderConfirmRequest(sessionId, payload) {
  const confirmId = payload.confirmId;
  if (!confirmId) return;
  const isSys = payload.action === 'system_action';
  const heading = isSys ? '⚠ Permiso de sistema requerido' : '⚠ Confirmación requerida';
  const title = isSys
    ? (payload.reason ? `${payload.reason}` : 'Instalación o cambio en el equipo')
    : (payload.action === 'run_command'
      ? `¿Ejecutar comando: ${payload.command || ''}?`
      : (payload.action === 'edit_file'
        ? `¿Aplicar edición en ${payload.path || ''}?`
        : `¿Escribir archivo ${payload.path || ''}?`));

  const cmdHtml = isSys && payload.command
    ? `<pre style="margin-top:4px;padding:8px 10px;background:var(--bg-canvas);border:1px solid var(--border);border-radius:6px;font-size:12px;overflow:auto;"><code>${escapeHtml(payload.command)}</code></pre>`
    : '';

  const diffHtml = payload.diff
    ? `<pre style="margin-top:8px;max-height:220px;overflow:auto;font-size:11.5px;">${escapeHtml(payload.diff)}</pre>`
    : '';

  const entry = addEntry(`
    <div style="display:flex;flex-direction:column;gap:8px;width:100%;">
      <div style="font-weight:700;color:var(--yellow);">${heading}</div>
      <div style="font-size:13px;">${escapeHtml(title)}</div>
      ${cmdHtml}
      ${diffHtml}
      <div class="confirm-actions" style="display:flex;gap:8px;margin-top:4px;">
        <button class="btn-confirm-approve" style="padding:6px 12px;border-radius:6px;border:none;background:#16a34a;color:#fff;cursor:pointer;font-weight:600;">✓ Aprobar</button>
        <button class="btn-confirm-reject" style="padding:6px 12px;border-radius:6px;border:none;background:#dc2626;color:#fff;cursor:pointer;font-weight:600;">✖ Rechazar</button>
      </div>
    </div>
  `, 'system warn');
  entry.dataset.confirmId = confirmId;

  const sendDecision = async (approved) => {
    const actionsEl = entry.querySelector('.confirm-actions');
    if (actionsEl) {
      actionsEl.innerHTML = `<span style="font-size:12px;color:var(--text-muted);">${approved ? '✓ Aprobado' : '✖ Rechazado'}</span>`;
    }
    try {
      await fetch(`/api/session/${encodeURIComponent(sessionId)}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmId, approved }),
      });
    } catch {
      showToast('No se pudo enviar la confirmación al servidor', 'error');
    }
  };

  entry.querySelector('.btn-confirm-approve')?.addEventListener('click', () => sendDecision(true));
  entry.querySelector('.btn-confirm-reject')?.addEventListener('click', () => sendDecision(false));
}

function markConfirmResolved(payload) {
  if (!payload || !payload.confirmId) return;
  const entry = document.querySelector(`[data-confirm-id="${CSS.escape(payload.confirmId)}"]`);
  if (!entry) return;
  const actionsEl = entry.querySelector('.confirm-actions');
  if (actionsEl) {
    actionsEl.innerHTML = `<span style="font-size:12px;color:var(--text-muted);">${payload.approved ? '✓ Aprobado' : '✖ Rechazado'}</span>`;
  }
}

// ─────── Todos & Progress Panels ───────
function renderTodos(todos) {
  if (!todos || !todos.length) {
    $('#todos-body').innerHTML = '<div class="todos-empty">Sin tareas en ejecución.</div>';
    $('#todos-count').textContent = '0/0';
    return;
  }
  const done = todos.filter((t) => ['completed', 'done'].includes((t.status || '').toLowerCase())).length;
  $('#todos-count').textContent = `${done}/${todos.length}`;

  $('#todos-body').innerHTML = todos.map((t) => {
    const status = (t.status || 'pending').toLowerCase();
    const cls = ['completed', 'in_progress', 'failed'].includes(status) ? status : 'pending';
    const icon = status === 'completed' || status === 'done' ? '✔' : (status === 'in_progress' ? '▶' : (status === 'failed' ? '✖' : '○'));
    const assignee = t.assignedTo ? `<span class="todo-assignee">${escapeHtml(String(t.assignedTo).toUpperCase())}</span>` : '';
    return `
      <div class="todo-row ${cls}">
        <span class="todo-icon">${icon}</span>
        <span class="todo-text">${escapeHtml(t.task)}${assignee}</span>
      </div>
    `;
  }).join('');
}

function renderProgress(snapshot) {
  if (!snapshot) return;
  const pct = snapshot.overallPercentage || 0;
  $('#progress-pct').textContent = `${pct}%`;
  $('#progress-fill').style.width = `${pct}%`;

  const agents = snapshot.agents || {};
  const names = Object.keys(agents);
  if (!names.length) {
    $('#agents').innerHTML = '<div class="agent-empty">Esperando ejecución del agente...</div>';
    return;
  }

  $('#agents').innerHTML = names.map((id) => {
    const a = agents[id];
    const badge = a.role === 'leader' ? '👑 Líder' : '👥 Worker';
    return `
      <div class="agent-item">
        <div class="agent-name-row">
          <span>${escapeHtml(a.displayName)}</span>
          <span class="agent-role-pill">${badge} • ${a.percentage}%</span>
        </div>
        <div class="agent-bar-wrap">
          <div class="agent-bar-inner" style="width:${a.percentage}%"></div>
        </div>
        <div class="agent-status-text">${escapeHtml(a.status)} · ${a.durationSec}s · ${escapeHtml(a.currentTask)}</div>
      </div>
    `;
  }).join('');
}

function updateModeUI(autonomous, planOnly, thinking) {
  state.autonomous = Boolean(autonomous);
  state.planOnly = Boolean(planOnly);
  state.thinking = thinking !== false;

  // Modo Auto
  const autoTag = $('#tag-mode-auto');
  const autoVal = $('#btn-auto-val');
  const autoBtn = $('#btn-toggle-auto');
  const sysAuto = $('#sys-mode-auto');

  if (autoTag) {
    autoTag.className = 'tag-pill ' + (state.autonomous ? 'tag-mode-auto' : 'tag-mode-safe');
    autoTag.textContent = state.autonomous ? '⚡ Modo Autónomo' : '🛡️ Modo Seguro';
  }
  if (autoVal) autoVal.textContent = state.autonomous ? 'ON' : 'OFF';
  if (autoBtn) autoBtn.classList.toggle('active-auto', state.autonomous);
  if (sysAuto) {
    sysAuto.textContent = state.autonomous ? '⚡ Autónomo' : '🛡️ Seguro';
    sysAuto.style.color = state.autonomous ? 'var(--green)' : 'var(--yellow)';
  }

  // Modo Plan
  const planTag = $('#tag-mode-plan');
  const planVal = $('#btn-plan-val');
  const planBtn = $('#btn-toggle-plan');
  const sysPlan = $('#sys-mode-plan');

  if (planTag) {
    planTag.className = 'tag-pill ' + (state.planOnly ? 'tag-mode-plan' : 'tag-mode-write');
    planTag.textContent = state.planOnly ? '📋 Solo Plan (Simulación)' : '✏️ Modo Escritura';
  }
  if (planVal) planVal.textContent = state.planOnly ? 'ON' : 'OFF';
  if (planBtn) planBtn.classList.toggle('active-plan', state.planOnly);
  if (sysPlan) {
    sysPlan.textContent = state.planOnly ? '📋 Solo Plan' : '✏️ Escritura';
    sysPlan.style.color = state.planOnly ? 'var(--yellow)' : 'var(--cyan)';
  }

  // Modo Think
  const thinkTag = $('#tag-mode-think');
  const thinkVal = $('#btn-think-val');
  const thinkBtn = $('#btn-toggle-think');
  const sysThink = $('#sys-mode-think');

  if (thinkTag) {
    thinkTag.className = 'tag-pill ' + (state.thinking ? 'tag-mode-think' : 'tag-mode-safe');
    thinkTag.textContent = state.thinking ? '🧠 Razonamiento ON' : '🧠 Razonamiento OFF';
  }
  if (thinkVal) thinkVal.textContent = state.thinking ? 'ON' : 'OFF';
  if (thinkBtn) thinkBtn.classList.toggle('active-think', state.thinking);
  if (sysThink) {
    sysThink.textContent = state.thinking ? '🧠 ON' : '🧠 OFF';
    sysThink.style.color = state.thinking ? 'var(--purple)' : 'var(--text-muted)';
  }
}

// ─────── Session Metadata ───────
async function refreshSessionMeta() {
  if (!state.currentSessionId) return;
  const { data } = await api(`/api/session/${state.currentSessionId}`);
  if (data && data.session) {
    const s = data.session;
    const titleEl = $('#session-title');
    if (titleEl) titleEl.textContent = s.title || 'Sesión sin título';
    const tagId = $('#tag-session-id');
    if (tagId) tagId.textContent = `ID: #${s.id}`;
    const tagLeader = $('#tag-leader-name');
    if (tagLeader) tagLeader.textContent = `👑 ${s.leader || 'DeepSeek'}`;
    const tagWorkers = $('#tag-workers-count');
    if (tagWorkers) tagWorkers.textContent = `👥 ${s.workers ? s.workers.length : 0} Workers`;
    const sysLeader = $('#sys-active-leader');
    if (sysLeader) sysLeader.textContent = s.leader || 'DeepSeek';
    const sysWorkdir = $('#sys-workdir');
    if (sysWorkdir) {
      sysWorkdir.textContent = s.workdir || './';
      sysWorkdir.title = `${s.workdir || './'} (Clic para copiar ruta completa)`;
    }

    updateModeUI(
      s.autonomous !== undefined ? s.autonomous : state.autonomous,
      s.planOnly !== undefined ? s.planOnly : state.planOnly,
      s.thinking !== undefined ? s.thinking : state.thinking
    );

    if (data.snapshot && data.snapshot.todos) {
      renderTodos(data.snapshot.todos);
    } else if (s.todos) {
      renderTodos(s.todos);
    }

    if (s.turns && Array.isArray(s.turns)) {
      for (const t of s.turns) {
        if (t.prompt && !state.promptHistory.includes(t.prompt)) {
          state.promptHistory.push(t.prompt);
        }
      }
      renderTimeline(s.turns);
      renderMetrics(s.turns);
    }
  }
}

function pushPromptHistory(promptStr) {
  const clean = (promptStr || '').trim();
  if (!clean) return;
  if (state.promptHistory.length === 0 || state.promptHistory[state.promptHistory.length - 1] !== clean) {
    state.promptHistory.push(clean);
  }
  state.historyIndex = -1;
  state.tempPrompt = '';
}

function setRunning(running) {
  const btnInterrupt = $('#btn-interrupt');
  const btnSend = $('#btn-send');
  const input = $('#chat-input');

  if (btnInterrupt) btnInterrupt.disabled = !running;
  if (btnSend) btnSend.disabled = running;
  if (input) input.disabled = running;
  if (!running && input) input.focus();
}

// ─────── Sending Turns & Running Commands ───────
async function sendTurn(text) {
  if (!state.currentSessionId) {
    await ensureSession();
    if (!state.currentSessionId) {
      showToast('No se pudo inicializar la sesión', 'error');
      return;
    }
  }

  pushPromptHistory(text);

  // Si es un comando con '/'
  if (text.startsWith('/')) {
    await executeSlashCommand(text);
    return;
  }

  // Turno de usuario normal
  const { status, data } = await api(`/api/session/${state.currentSessionId}/turn`, {
    method: 'POST',
    body: { prompt: text },
  });

  if (status !== 200 && status !== 202) {
    renderSystem('error', data.error || data.message || 'Error al enviar instrucción.');
  }
}

async function executeSlashCommand(fullCommandStr) {
  const parts = fullCommandStr.trim().split(/\s+/);
  const command = parts[0].replace(/^\/+/, '').toLowerCase();
  const arg = parts.slice(1).join(' ');

  // Comandos especiales de interfaz directa
  if (command === 'clear') {
    clearTranscript();
    showToast('Chat limpiado', 'info');
    return;
  }

  if (command === 'export') {
    openModal('export-modal-overlay');
    return;
  }

  if (command === 'skills') {
    switchView('skills');
    return;
  }

  if (command === 'doctor') {
    switchView('doctor');
    runDoctorDiagnostic();
    return;
  }

  if (command === 'workers' || command === 'inspect' || command === 'analysis') {
    switchView('workers');
    return;
  }

  if (command === 'sessions' || command === 'list') {
    switchView('sessions');
    return;
  }

  if (command === 'config' || command === 'models') {
    switchView('settings');
    return;
  }

  if (command === 'login') {
    switchView('auth');
    return;
  }

  if (command === 'graph' || command === 'codegraph') {
    const trimmedArg = (arg || '').trim();
    const lowerArg = trimmedArg.toLowerCase();
    if (['visual', 'ui', 'view', 'map', 'open'].includes(lowerArg)) {
      switchView('graph');
      return;
    }
    if (lowerArg.startsWith('flow ') || lowerArg.startsWith('trace ') || lowerArg.startsWith('flujo ')) {
      const target = trimmedArg.replace(/^(flow|trace|flujo)\s+/i, '').trim();
      switchView('graph');
      setTimeout(() => {
        if ($('#graph-search-input')) $('#graph-search-input').value = target;
        traceGraphFlow(target);
      }, 120);
      return;
    }
  }

  // Ejecutar en backend
  renderSystem('info', `Ejecutando: /${command} ${arg}`);

  const { status, data } = await api(`/api/session/${state.currentSessionId}/command`, {
    method: 'POST',
    body: { command, arg },
  });

  if (data && data.output) {
    addEntry(`
      <div class="tool-output-header">
        <span>Resultado de /${escapeHtml(command)}</span>
        <button class="btn-copy-code" title="Copiar">📋 Copiar</button>
      </div>
      <pre>${escapeHtml(data.output)}</pre>
    `, 'tool-output');

    const copyBtn = $('#transcript .btn-copy-code:last-child');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(data.output);
        showToast('Copiado al portapapeles', 'success');
      });
    }
  }

  if (data && data.message && data.message !== data.output) {
    showToast(data.message, data.ok ? 'success' : 'warn');
  }

  if (status !== 200 && !data.ok) {
    renderSystem('error', data.error || data.message || 'Error al ejecutar comando');
  }

  await refreshSessionMeta();
}

function getSessionIdFromUrl() {
  const m = window.location.pathname.match(/^\/chat\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function syncUrlToSession(sessionId, push = false) {
  if (!sessionId) return;
  const target = `/chat/${encodeURIComponent(sessionId)}`;
  if (window.location.pathname === target) return;
  try {
    if (push) {
      window.history.pushState({ sessionId }, '', target);
    } else {
      window.history.replaceState({ sessionId }, '', target);
    }
  } catch {
    // ignorar si el entorno no permite history API
  }
}

async function openSessionById(sessionId, pushUrl = true, updateUrl = true) {
  if (!sessionId) return false;
  const snap = await sessionSnapshot(sessionId);
  if (!snap || !snap.ok || !snap.session) return false;

  state.currentSessionId = sessionId;
  try { localStorage.setItem('barhel_last_session', sessionId); } catch { }
  if (updateUrl) {
    syncUrlToSession(sessionId, pushUrl);
  }
  renderExistingTranscript(snap.session.turns, snap.snapshot);

  if (snap.snapshot) {
    setRunning(Boolean(snap.snapshot.turnRunning));
    if (snap.snapshot.todos) renderTodos(snap.snapshot.todos);
    if (snap.snapshot.progress) renderProgress(snap.snapshot.progress);
  } else {
    setRunning(false);
  }

  await refreshSessionMeta();
  return true;
}

async function ensureSession() {
  const route = getRouteFromUrl();
  const isChatRoute = route.view === 'chat';

  if (!isChatRoute) {
    switchView(route.view, false);
  }

  // 1. Si viene /chat/<id> en la URL, abrir exactamente esa sesión
  if (route.sessionId) {
    const opened = await openSessionById(route.sessionId, false, true);
    if (opened) return;
    showToast(`Sesión #${route.sessionId} no encontrada, cargando sesión reciente`, 'warn');
  }

  // 2. Si no hay /chat/<id>, intentar la última sesión usada en este navegador
  let lastLocalId = null;
  try { lastLocalId = localStorage.getItem('barhel_last_session'); } catch { }
  if (lastLocalId) {
    const opened = await openSessionById(lastLocalId, false, isChatRoute);
    if (opened) return;
  }

  // 3. Fallback: sesión por defecto del servidor
  const { data } = await api('/api/sessions', { method: 'POST', body: {} });
  if (data && data.ok) {
    await openSessionById(data.sessionId, false, isChatRoute);
  }
}

async function sessionSnapshot(id) {
  const { data } = await api(`/api/session/${encodeURIComponent(id)}`);
  return data;
}

function renderExistingTranscript(turns, liveSnapshot = null) {
  const hasTurns = Array.isArray(turns) && turns.length > 0;
  const liveEvents = (liveSnapshot && Array.isArray(liveSnapshot.liveEvents)) ? liveSnapshot.liveEvents : [];
  const hasLive = liveEvents.length > 0;

  if (!hasTurns && !hasLive) {
    return;
  }

  $('#transcript').innerHTML = '';
  if (hasTurns) {
    for (const t of turns) {
      if (t.prompt) renderUserTurn(t.prompt);
      if (t.thought) renderThought({ thought: t.thought });
      if (t.summary) renderFinish({ summary: t.summary });
    }
  }

  // Reproducir eventos del turno en curso (si la página se recargó mientras el agente trabajaba)
  if (hasLive) {
    for (const ev of liveEvents) {
      if (!ev || ev.type === 'session_meta' || ev.type === 'turn_end') continue;
      handleEvent(ev);
    }
  }
}

// ══════════════════ INTERACTIVE COMMAND PALETTE ══════════════════
async function loadCommands() {
  const { data } = await api('/api/commands');
  if (data && data.commands && data.commands.length) {
    state.commands = data.commands;
  }
}

function openCommandPalette(initialQuery = '') {
  const overlay = $('#command-palette-overlay');
  const input = $('#palette-search-input');
  overlay.hidden = false;
  input.value = initialQuery;
  state.selectedPaletteIndex = 0;
  state.activePaletteCategory = 'all';

  $$('#palette-categories .cat-pill').forEach((p) => p.classList.toggle('active', p.dataset.cat === 'all'));
  filterAndRenderPalette();

  setTimeout(() => input.focus(), 50);
}

function closeCommandPalette() {
  const overlay = $('#command-palette-overlay');
  overlay.hidden = true;
  $('#chat-input').focus();
}

function filterAndRenderPalette() {
  const query = $('#palette-search-input').value.trim().toLowerCase().replace(/^\/+/, '');
  const cat = state.activePaletteCategory;

  state.filteredCommands = state.commands.filter((cmd) => {
    // Filtro por categoría
    if (cat !== 'all' && cmd.category !== cat) return false;
    if (!query) return true;

    // Filtro por búsqueda de texto
    const nameMatch = cmd.name.toLowerCase().includes(query);
    const descMatch = cmd.desc.toLowerCase().includes(query);
    const aliasMatch = cmd.aliases?.some((a) => a.toLowerCase().includes(query));
    return nameMatch || descMatch || aliasMatch;
  });

  state.selectedPaletteIndex = Math.max(0, Math.min(state.selectedPaletteIndex, state.filteredCommands.length - 1));
  renderPaletteList();
}

function renderPaletteList() {
  const container = $('#palette-list');
  const countEl = $('#palette-count');

  if (countEl) countEl.textContent = `${state.filteredCommands.length} comando${state.filteredCommands.length === 1 ? '' : 's'}`;

  if (state.filteredCommands.length === 0) {
    container.innerHTML = `
      <div class="empty-state-box" style="padding:30px 10px;">
        <div class="es-icon">🔍</div>
        <div class="es-title">No se encontraron comandos</div>
        <p class="es-desc">Prueba escribiendo otra palabra clave o presiona Esc para cerrar.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = state.filteredCommands.map((cmd, idx) => {
    const isSelected = idx === state.selectedPaletteIndex;
    const aliases = cmd.aliases?.length ? `<span class="pi-aliases">Alias: ${cmd.aliases.join(', ')}</span>` : '';
    const placeholder = cmd.placeholder ? `<span class="pi-placeholder">&lt;${escapeHtml(cmd.placeholder)}&gt;</span>` : '';

    return `
      <div class="palette-item ${isSelected ? 'selected' : ''}" data-index="${idx}">
        <div class="pi-icon">${cmd.icon || '✦'}</div>
        <div class="pi-content">
          <div class="pi-header">
            <span class="pi-name">${escapeHtml(cmd.name)}</span>
            ${placeholder}
            <span class="pi-badge">${escapeHtml(cmd.categoryLabel || cmd.category)}</span>
          </div>
          <div class="pi-desc">${escapeHtml(cmd.desc)}</div>
          ${aliases}
        </div>
      </div>
    `;
  }).join('');

  // Auto-scroll al elemento seleccionado
  const selectedEl = container.querySelector('.palette-item.selected');
  if (selectedEl) {
    selectedEl.scrollIntoView({ block: 'nearest' });
  }
}

function selectCommandByIndex(index) {
  const cmd = state.filteredCommands[index];
  if (!cmd) return;

  closeCommandPalette();
  const chatInput = $('#chat-input');

  if (cmd.requiresArg || cmd.placeholder) {
    chatInput.value = `${cmd.name} `;
    chatInput.focus();
  } else {
    // Si no requiere argumentos, ejecutarlo inmediatamente
    sendTurn(cmd.name);
  }
}

// ══════════════════ OTHER VIEWS HANDLERS ══════════════════
// 1. Sessions View
async function loadSessions() {
  const panel = $('#sessions-list');
  panel.innerHTML = '<div class="loading-spinner">Cargando sesiones…</div>';
  const { data } = await api('/api/sessions');
  const active = data.active || [];
  const history = data.history || [];

  const uniqueCount = new Set([...active.map((a) => a.sessionId), ...history.map((h) => h.id)]).size;
  $('#badge-sessions-count').textContent = String(uniqueCount);

  const activeIds = new Set(active.map((a) => a.sessionId));
  const archivedHistory = history.filter((h) => !activeIds.has(h.id)).slice(0, 30);

  const renderCard = (s, isActive) => {
    const id = isActive ? s.sessionId : s.id;
    const isCurrent = id === state.currentSessionId;
    const running = Boolean(isActive && s.turnRunning);
    const dateStr = s.updatedAt ? new Date(s.updatedAt).toLocaleDateString() : (s.lastActive ? new Date(s.lastActive).toLocaleDateString() : '');
    const workdirShort = (s.workdir || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/') || s.workdir || './';

    return `
      <div class="session-card ${isCurrent ? 'active' : ''}">
        <div class="sc-head">
          <div class="sc-title" title="${escapeHtml(s.title || 'Sesión')}">${escapeHtml(s.title || 'Sesión sin título')}</div>
          ${running ? '<span class="sc-status running">Ejecutando</span>' : (isCurrent ? '<span class="sc-status current">Actual</span>' : '')}
        </div>
        <div class="sc-path" title="${escapeHtml(s.workdir || '')}">${escapeHtml(workdirShort)}</div>
        <div class="sc-meta-row">
          <span class="tag-pill">${escapeHtml(s.leader || 'deepseek')}</span>
          <span>${s.turnsCount ?? 0} turnos</span>
          ${dateStr ? `<span>· ${dateStr}</span>` : ''}
          <span class="sc-id">#${escapeHtml(id.slice(0, 8))}</span>
        </div>
        <div class="sc-actions">
          <button class="btn ${isCurrent ? 'ghost' : 'primary'}" data-act="open" data-id="${escapeHtml(id)}">${isActive ? 'Abrir' : 'Reanudar'}</button>
          ${isActive
        ? `<button class="btn ghost" data-act="close" data-id="${escapeHtml(id)}">Cerrar</button>`
        : `<button class="btn ghost" data-act="export-md" data-id="${escapeHtml(id)}">Exportar</button>`}
        </div>
      </div>
    `;
  };

  panel.innerHTML = `
    <div class="sessions-section">
      <div class="sessions-section-header">
        <span class="section-badge-title">Activas en memoria</span>
        <span class="insp-badge">${active.length}</span>
      </div>
      ${active.length
      ? `<div class="sessions-grid">${active.map((s) => renderCard(s, true)).join('')}</div>`
      : '<div class="empty-state-box"><p class="es-desc">No hay sesiones activas en memoria.</p></div>'}
    </div>

    <div class="sessions-section">
      <div class="sessions-section-header">
        <span class="section-badge-title">Historial guardado</span>
        <span class="insp-badge">${archivedHistory.length}</span>
      </div>
      ${archivedHistory.length
      ? `<div class="sessions-grid">${archivedHistory.map((s) => renderCard(s, false)).join('')}</div>`
      : '<div class="empty-state-box"><p class="es-desc">No hay otras sesiones guardadas en el historial.</p></div>'}
    </div>
  `;
}

// 2. Skills View
async function loadSkills() {
  const grid = $('#skills-list');
  grid.innerHTML = '<div class="loading-spinner">Cargando skills...</div>';
  const { data } = await api('/api/skills');
  const skills = data.skills || [];
  state.skills = skills;

  if (!skills.length) {
    grid.innerHTML = `
      <div class="empty-state-box" style="grid-column:1/-1;">
        <div class="es-icon">✨</div>
        <div class="es-title">No hay skills instaladas</div>
        <p class="es-desc">Haz clic en "Instalar Skill" o usa <code>/skill install &lt;url&gt;</code> para añadir habilidades estilo Claude Code.</p>
      </div>
    `;
    return;
  }

  grid.innerHTML = skills.map((s, idx) => `
    <div class="skill-card">
      <div class="sk-name">✨ ${escapeHtml(s.meta.name)}</div>
      <div class="sk-desc">${escapeHtml(s.meta.description || 'Sin descripción')}</div>
      <div class="sk-tags">
        ${(s.meta.tags || []).map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}
      </div>
      <div style="margin-top:auto;display:flex;gap:6px;">
        <button class="btn" data-skill-view="${idx}">Ver Instrucciones</button>
      </div>
    </div>
  `).join('');
}

// 3. Doctor View
async function loadDoctor() {
  runDoctorDiagnostic();
}

window.startLoginForProvider = async function (provider) {
  switchView('auth');
  const { data } = await api('/api/login', { method: 'POST', body: { provider } });
  if (data && data.loginActive) {
    state.currentLogin = provider;
    $('#login-confirm-area').hidden = false;
    $('#login-result').textContent = data.message || `Navegador abierto para iniciar sesión en ${provider}.`;
    showToast(`Iniciando login para ${provider}`, 'info');
  }
};

async function runDoctorDiagnostic() {
  const container = $('#doctor-results');
  if (!container) return;
  container.innerHTML = '<div class="loading-spinner">Inspeccionando estado de proveedores…</div>';

  const { data } = await api('/api/doctor');
  const status = data.status || {};
  const providers = data.providers || [];
  const connectedCount = data.connectedCount || 0;
  const total = data.total || Object.keys(status).length || providers.length;
  const hasConnected = data.hasConnected || connectedCount > 0;
  const allConnected = data.allConnected || (total > 0 && connectedCount === total);

  const apiProviders = new Set(['openrouter', 'freellmapi', 'ollama', 'api']);

  const list = providers.length > 0
    ? providers
    : Object.entries(status).map(([id, info]) => ({
      id,
      name: id.toUpperCase(),
      connected: Boolean(info.exists && info.fileCount > 0),
      fileCount: info.fileCount || 0,
      path: info.path || '',
    }));

  const cardsHtml = list.map((p) => {
    const ok = Boolean(p.connected);
    const isApi = apiProviders.has(p.id);
    const shortPath = (p.path || '').split(/[\\/]/).filter(Boolean).slice(-2).join('/') || '—';

    return `
      <div class="doctor-card ${ok ? 'ok' : 'err'}">
        <div class="doctor-header">
          <div class="doctor-title-wrap">
            <span class="doctor-name" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</span>
            <span class="doctor-id">${escapeHtml(p.id)}</span>
          </div>
          <span class="sc-status ${ok ? 'running' : 'offline'}">${ok ? 'Conectado' : 'Sin sesión'}</span>
        </div>

        <div class="doctor-meta">
          <div class="doctor-meta-row">
            <span>Tipo</span>
            <span>${isApi ? 'API directa' : 'Sesión web'}</span>
          </div>
          <div class="doctor-meta-row">
            <span>Archivos</span>
            <span class="mono">${p.fileCount || 0}</span>
          </div>
          <div class="doctor-meta-row">
            <span>Perfil</span>
            <span class="mono truncate" title="${escapeHtml(p.path || '')}">${escapeHtml(shortPath)}</span>
          </div>
        </div>

        ${!ok ? `
          <div class="doctor-card-footer">
            <button class="btn ${isApi ? 'ghost' : 'primary'}" onclick="${isApi ? "switchView('settings')" : `window.startLoginForProvider('${escapeHtml(p.id)}')`}">
              ${isApi ? 'Configurar en Ajustes' : 'Iniciar sesión'}
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  const bannerCls = allConnected ? 'ok' : (hasConnected ? 'partial' : 'err');
  const bannerText = allConnected
    ? `Todos los proveedores (${connectedCount}/${total}) están operativos.`
    : (hasConnected
      ? `${connectedCount} de ${total} proveedores conectados y listos para usar.`
      : 'Ningún proveedor tiene sesión activa todavía.');

  container.innerHTML = `
    <div class="doctor-summary-banner ${bannerCls}">
      <div class="doctor-summary-left">
        <span class="dot ${allConnected || hasConnected ? 'ok' : 'no'}"></span>
        <span>${bannerText}</span>
      </div>
      <button id="btn-re-doctor" class="btn ghost">Re-escanear</button>
    </div>
    <div class="doctor-cards-grid">${cardsHtml}</div>
  `;

  $('#btn-re-doctor')?.addEventListener('click', runDoctorDiagnostic);
}

// 4. Workers View
async function loadWorkers() {
  const container = $('#workers-list');
  const { data } = await api('/api/workers');
  const records = data.records || [];

  if (!records.length) {
    container.innerHTML = `
      <div class="empty-state-box" style="grid-column:1/-1;">
        <div class="es-icon">👥</div>
        <div class="es-title">Sin análisis de workers todavía</div>
        <p class="es-desc">Cuando el agente Líder delegue sub-tareas a workers (ChatGPT, Gemini, DeepSeek), aquí verás el detalle de sus respuestas.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = records.map((r, i) => `
    <div class="worker-card">
      <div class="worker-header">
        <span>#${i + 1} • Agent ${escapeHtml(r.workerName.toUpperCase())}</span>
        <span class="tag-pill">${r.durationMs || 0}ms</span>
      </div>
      <div style="font-size:12px;color:var(--text-muted);font-weight:600;">Tarea:</div>
      <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(r.subtaskPrompt)}</div>
      <div class="worker-body"><pre>${escapeHtml(r.fullResponse)}</pre></div>
    </div>
  `).join('');
}

// 5. Auth View
async function loadAuth() {
  const [{ data: prov }, { data: auth }] = await Promise.all([
    api('/api/providers'),
    api('/api/auth-status'),
  ]);
  state.providers = prov.providers || [];
  state.authStatus = auth.status || {};

  const grid = $('#auth-status');
  grid.innerHTML = Object.keys(state.authStatus).map((p) => {
    const info = state.authStatus[p];
    const ok = info.exists && info.fileCount > 0;
    return `
      <div class="auth-card">
        <div class="ac-name">${escapeHtml(p)}</div>
        <div class="ac-status"><span class="dot ${ok ? 'ok' : 'no'}"></span>${ok ? '✔ CONECTADO' : '✖ SIN SESIÓN'}</div>
        <div style="font-size:11px;color:var(--text-faint)">${info.fileCount} archivos de cookies/storage</div>
      </div>
    `;
  }).join('') || '<div class="empty-state-box">Sin datos de autenticación</div>';

  const loginGrid = $('#login-providers');
  loginGrid.innerHTML = state.providers.map((p) => {
    if (p.id === 'openrouter' || p.id === 'freellmapi') {
      const hasKey = Boolean(state.authStatus[p.id]?.exists);
      return `
        <div class="auth-card">
          <div class="ac-name">${escapeHtml(p.name)}</div>
          <div style="font-size:11px;color:var(--text-muted)">ID: ${escapeHtml(p.id)} · Autenticación por Gateway / API</div>
          <div style="display:flex;gap:6px;margin-top:auto;">
            <button class="btn primary" onclick="switchView('settings')">⚙️ Configurar</button>
          </div>
        </div>
      `;
    }
    return `
      <div class="auth-card">
        <div class="ac-name">${escapeHtml(p.name)}</div>
        <div style="font-size:11px;color:var(--text-muted)">ID: ${escapeHtml(p.id)}</div>
        <div style="display:flex;gap:6px;margin-top:auto;">
          <button class="btn primary" data-login="${escapeHtml(p.id)}">Iniciar Sesión</button>
          <button class="btn ghost" data-clear="${escapeHtml(p.id)}">Borrar</button>
        </div>
      </div>
    `;
  }).join('');
}

// 6. Settings View
async function loadSettings() {
  const [{ data: pd }, { data: cd }, { data: td }] = await Promise.all([
    api('/api/providers'),
    api('/api/config'),
    api('/api/telegram/status'),
  ]);
  const providers = pd.providers || [];
  const cfg = cd.config || { leader: 'deepseek', workers: [], autonomousDefault: false, maxIterations: 25 };
  const tg = (td && td.status) || { running: false, configured: false, enabled: true, provider: cfg.leader || 'deepseek', chatId: '' };

  const FREE_MODELS = [
    { id: 'deepseek/deepseek-r1:free', name: 'DeepSeek R1 (Free - Razonamiento)' },
    { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (Free)' },
    { id: 'qwen/qwen-2.5-coder-32b-instruct:free', name: 'Qwen 2.5 Coder 32B (Free - Código)' },
    { id: 'google/gemini-2.0-flash-exp:free', name: 'Gemini 2.0 Flash Exp (Free)' },
    { id: 'google/gemini-2.0-pro-exp-02-05:free', name: 'Gemini 2.0 Pro Exp (Free)' },
    { id: 'mistralai/mistral-small-24b-instruct-2501:free', name: 'Mistral Small 24B (Free)' },
    { id: 'deepseek/deepseek-chat:free', name: 'DeepSeek V3 Chat (Free)' },
  ];

  const currentModel = cfg.openrouterModel || 'deepseek/deepseek-r1:free';

  const form = $('#settings-form');
  form.innerHTML = `
    <!-- Tarjeta 1: Agente y Comportamiento -->
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <div class="settings-card-title">Agente y Comportamiento</div>
          <div class="settings-card-desc">Define el modelo principal, límite de pasos y preferencias de ejecución.</div>
        </div>
      </div>

      <div class="settings-row-2">
        <div class="settings-field">
          <label>Modelo Líder Principal</label>
          <select id="cfg-leader">
            ${providers.map((p) => `<option value="${p.id}" ${p.id === cfg.leader ? 'selected' : ''}>${escapeHtml(p.name)} (${p.id})</option>`).join('')}
          </select>
        </div>
        <div class="settings-field">
          <label>Máximo de iteraciones ReAct por turno</label>
          <input type="number" id="cfg-max" value="${cfg.maxIterations || 60}" min="1" max="200" />
        </div>
      </div>

      <div class="settings-row-2">
        <label class="settings-check-item">
          <input type="checkbox" id="cfg-auto" ${cfg.autonomousDefault ? 'checked' : ''} />
          <span>Modo autónomo por defecto (sin confirmaciones)</span>
        </label>
        <label class="settings-check-item">
          <input type="checkbox" id="cfg-desktop-notify" ${(cfg.desktopNotifications || isDesktopNotifyEnabled()) ? 'checked' : ''} />
          <span>Notificaciones de escritorio al terminar</span>
        </label>
      </div>

      <div class="settings-field">
        <label>Workers secundarios habilitados</label>
        <div class="settings-workers-grid">
          ${providers.filter((p) => p.id !== cfg.leader).map((p) => `
            <label class="settings-check-item">
              <input type="checkbox" class="cfg-worker-check" value="${p.id}" ${(cfg.workers || []).includes(p.id) ? 'checked' : ''} />
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(p.name)}</span>
            </label>
          `).join('')}
        </div>
      </div>
    </div>

    <!-- Tarjeta 2: Proveedores API -->
    <div class="settings-row-2">
      <div class="settings-card">
        <div class="settings-card-header">
          <div>
            <div class="settings-card-title">FreeLLMAPI</div>
            <div class="settings-card-desc">Gateway OpenAI-compatible local o remoto con rotación gratuita.</div>
          </div>
          <a href="https://github.com/tashfeenahmed/freellmapi" target="_blank" class="settings-card-link">GitHub ↗</a>
        </div>
        <div class="settings-field">
          <label>Endpoint Base URL</label>
          <input type="text" id="cfg-freellmapi-url" class="mono-input" placeholder="http://localhost:3001/v1" value="${escapeHtml(cfg.freellmapiBaseUrl || 'http://localhost:3001/v1')}" />
        </div>
        <div class="settings-row-2">
          <div class="settings-field">
            <label>API Key (opcional)</label>
            <input type="password" id="cfg-freellmapi-key" class="mono-input" placeholder="free o token…" value="${escapeHtml(cfg.freellmapiApiKey || '')}" />
          </div>
          <div class="settings-field">
            <label>Modelo / Alias</label>
            <input type="text" id="cfg-freellmapi-model" class="mono-input" placeholder="auto" value="${escapeHtml(cfg.freellmapiModel || 'auto')}" />
          </div>
        </div>
      </div>

      <div class="settings-card">
        <div class="settings-card-header">
          <div>
            <div class="settings-card-title">OpenRouter API</div>
            <div class="settings-card-desc">Modelos gratuitos vía API directa sin navegador Playwright.</div>
          </div>
          <a href="https://openrouter.ai/keys" target="_blank" class="settings-card-link">API Key ↗</a>
        </div>
        <div class="settings-field">
          <label>OpenRouter API Key</label>
          <input type="password" id="cfg-openrouter-key" class="mono-input" placeholder="sk-or-v1-…" value="${escapeHtml(cfg.openrouterApiKey || '')}" />
        </div>
        <div class="settings-field">
          <label>Modelo seleccionado</label>
          <select id="cfg-openrouter-model">
            ${FREE_MODELS.map((m) => `<option value="${m.id}" ${m.id === currentModel ? 'selected' : ''}>${m.name}</option>`).join('')}
            ${!FREE_MODELS.some(m => m.id === currentModel) && currentModel ? `<option value="${escapeHtml(currentModel)}" selected>${escapeHtml(currentModel)} (Personalizado)</option>` : ''}
          </select>
        </div>
      </div>
    </div>

    <div class="settings-actions-row">
      <button id="cfg-save-btn" class="btn primary">Guardar configuración</button>
      <span id="cfg-save-msg" style="font-size:12px;font-weight:500;"></span>
    </div>

    <!-- Tarjeta 3: Bot de Telegram -->
    <div class="settings-card">
      <div class="settings-card-header">
        <div>
          <div class="settings-card-title">Bot de Telegram (Asistente Único)</div>
          <div class="settings-card-desc">Conversación única con Barhel desde Telegram con acceso en vivo al estado y control de tus sesiones.</div>
        </div>
        <span id="tg-status-pill" class="meta-chip" style="color:${tg.running ? 'var(--green)' : 'var(--text-muted)'};border-color:${tg.running ? 'rgba(34,197,94,0.35)' : 'var(--border)'};">
          ${tg.running ? `Conectado${tg.botUsername ? ` (@${escapeHtml(tg.botUsername)})` : ''}` : 'Detenido'}
        </span>
      </div>

      ${tg.lastError ? `<div style="font-size:12px;color:#fca5a5;background:var(--red-soft);border:1px solid rgba(239,68,68,0.28);padding:8px 10px;border-radius:var(--radius-sm);">Error: ${escapeHtml(tg.lastError)}</div>` : ''}

      <div class="settings-field">
        <label>Bot Token (de @BotFather)</label>
        <input type="password" id="cfg-tg-token" class="mono-input" placeholder="123456789:ABCdefGHIjklMNOpqrSTUvwxYZ" value="${escapeHtml(cfg.telegramToken || '')}" />
      </div>

      <div class="settings-row-2">
        <div class="settings-field">
          <label>Proveedor LLM para Telegram</label>
          <select id="cfg-tg-provider">
            <option value="" ${!cfg.telegramProvider ? 'selected' : ''}>Usar Líder actual (${escapeHtml(cfg.leader || 'deepseek')})</option>
            ${providers.map((p) => `<option value="${p.id}" ${p.id === cfg.telegramProvider ? 'selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="settings-field">
          <label>Chat ID autorizado (opcional)</label>
          <input type="text" id="cfg-tg-chatid" class="mono-input" placeholder="Auto al escribir /start" value="${escapeHtml(cfg.telegramChatId || tg.chatId || '')}" />
        </div>
      </div>

      <label class="settings-check-item" style="width:fit-content;">
        <input type="checkbox" id="cfg-tg-enabled" ${cfg.telegramEnabled !== false ? 'checked' : ''} />
        <span>Iniciar automáticamente con Barhel Web</span>
      </label>

      <div class="settings-actions-row">
        <button id="btn-tg-save" class="btn primary">Guardar y conectar</button>
        <button id="btn-tg-test" class="btn ghost">Enviar prueba</button>
        ${tg.running ? '<button id="btn-tg-stop" class="btn ghost" style="color:var(--red);">Detener bot</button>' : ''}
        <span id="tg-save-msg" style="font-size:12px;color:var(--text-muted);"></span>
      </div>
    </div>
  `;

  // No recargar el formulario al cambiar el líder (antes borraba la selección sin guardar)

  $('#btn-tg-save')?.addEventListener('click', async () => {
    const telegramToken = $('#cfg-tg-token')?.value.trim() || '';
    const telegramProvider = $('#cfg-tg-provider')?.value.trim() || '';
    const telegramChatId = $('#cfg-tg-chatid')?.value.trim() || '';
    const telegramEnabled = $('#cfg-tg-enabled')?.checked ?? true;
    const msgEl = $('#tg-save-msg');
    if (msgEl) msgEl.textContent = 'Conectando…';

    try {
      const { data } = await api('/api/telegram/config', {
        method: 'POST',
        body: { telegramToken, telegramProvider, telegramChatId, telegramEnabled },
      });

      if (data && data.ok) {
        if (data.status?.running) {
          showToast(`Bot de Telegram conectado${data.status.botUsername ? ` (@${data.status.botUsername})` : ''}`, 'success');
        } else if (data.status?.lastError) {
          showToast(`Error Telegram: ${data.status.lastError}`, 'error');
        } else {
          showToast('Configuración de Telegram guardada', 'success');
        }
        loadSettings();
      } else {
        showToast('No se pudo guardar la configuración de Telegram', 'error');
      }
    } catch (err) {
      showToast('Error al guardar Telegram: ' + (err?.message || err), 'error');
    }
  });

  $('#btn-tg-stop')?.addEventListener('click', async () => {
    const { data } = await api('/api/telegram/stop', { method: 'POST' });
    if (data && data.ok) {
      showToast('Bot de Telegram detenido', 'info');
      loadSettings();
    }
  });

  $('#btn-tg-test')?.addEventListener('click', async () => {
    const chatId = $('#cfg-tg-chatid')?.value.trim() || '';
    const { data } = await api('/api/telegram/test', { method: 'POST', body: { chatId } });
    if (data && data.ok) {
      showToast('Mensaje de prueba enviado a Telegram', 'success');
    } else {
      showToast(data?.error || 'No se pudo enviar el mensaje de prueba', 'error');
    }
  });

  $('#cfg-save-btn')?.addEventListener('click', async () => {
    const btn = $('#cfg-save-btn');
    const msgEl = $('#cfg-save-msg');
    if (btn) btn.disabled = true;
    if (msgEl) { msgEl.textContent = 'Guardando…'; msgEl.style.color = 'var(--text-muted)'; }

    try {
      const leader = $('#cfg-leader')?.value || 'deepseek';
      const workers = $$('.cfg-worker-check:checked').map((c) => c.value).filter((w) => w !== leader);
      const maxIterations = parseInt($('#cfg-max')?.value || '60', 10) || 60;
      const autonomousDefault = Boolean($('#cfg-auto')?.checked);
      let desktopNotifications = Boolean($('#cfg-desktop-notify')?.checked);
      try {
        desktopNotifications = await setDesktopNotifyEnabled(desktopNotifications, false);
      } catch {
        // continuar guardando aunque el navegador bloquee Notification API
      }
      const openrouterApiKey = $('#cfg-openrouter-key')?.value.trim() || undefined;
      const openrouterModel = $('#cfg-openrouter-model')?.value.trim() || undefined;
      const freellmapiBaseUrl = $('#cfg-freellmapi-url')?.value.trim() || undefined;
      const freellmapiApiKey = $('#cfg-freellmapi-key')?.value.trim() || undefined;
      const freellmapiModel = $('#cfg-freellmapi-model')?.value.trim() || undefined;

      const { data } = await api('/api/config', {
        method: 'POST',
        body: { leader, workers, maxIterations, autonomousDefault, desktopNotifications, openrouterApiKey, openrouterModel, freellmapiBaseUrl, freellmapiApiKey, freellmapiModel },
      });

      if (data && data.ok) {
        // Aplicar también el cambio de líder a la sesión activa si corresponde
        if (state.currentSessionId && leader !== state.leader) {
          await api(`/api/session/${encodeURIComponent(state.currentSessionId)}/command`, {
            method: 'POST',
            body: { command: 'leader', arg: leader },
          }).catch(() => { });
        }
        showToast('Configuración guardada con éxito', 'success');
        if (msgEl) {
          msgEl.textContent = '✔ Guardado';
          msgEl.style.color = 'var(--green)';
        }
        refreshSessionMeta();
      } else {
        showToast(data?.error || 'Error al guardar configuración', 'error');
        if (msgEl) {
          msgEl.textContent = '✖ Error';
          msgEl.style.color = 'var(--red)';
        }
      }
    } catch (err) {
      showToast('Error al guardar configuración: ' + (err?.message || err), 'error');
      if (msgEl) {
        msgEl.textContent = '✖ Error';
        msgEl.style.color = 'var(--red)';
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

// ══════════════════ UTILITIES & MODAL HELPERS ══════════════════
function openModal(id) {
  const modal = $(`#${id}`);
  if (modal) modal.hidden = false;
}

function closeModal(id) {
  const modal = $(`#${id}`);
  if (modal) modal.hidden = true;
}

function showToast(message, type = 'info') {
  const container = $('#toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  const icon = type === 'success' ? '✔' : (type === 'warn' ? '⚠' : (type === 'error' ? '✖' : 'ℹ'));
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span style="font-size:15px;line-height:1;margin-right:2px;">${icon}</span> <span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px) scale(0.95)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 250);
  }, 4000);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMarkdown(text) {
  if (!text) return '';
  let src = String(text).replace(/\r\n/g, '\n').trim();

  // Si el modelo juntó encabezados ━━━ ... ━━━ o bullets • en una sola línea, separarlos limpiamente
  src = src.replace(/\s*(━{2,}\s*[^━\n]+?\s*━{2,})\s*/g, '\n\n$1\n');
  src = src.replace(/([^\n])\s+•\s+/g, '$1\n• ');

  // Extraer bloques de código ```lang ... ``` antes de procesar líneas
  const codeBlocks = [];
  src = src.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const langTag = lang ? `<span class="md-code-lang">${escapeHtml(lang)}</span>` : '';
    codeBlocks.push(`<div class="md-code-block">${langTag}<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre></div>`);
    return `\n@@CODEBLOCK_${idx}@@\n`;
  });

  const formatInline = (s) => {
    let out = escapeHtml(s);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
    out = out.replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    return out;
  };

  const lines = src.split('\n');
  const html = [];
  let listType = null; // 'ul' | 'ol'

  const closeList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      closeList();
      continue;
    }

    const cbMatch = line.match(/^@@CODEBLOCK_(\d+)@@$/);
    if (cbMatch) {
      closeList();
      html.push(codeBlocks[Number(cbMatch[1])]);
      continue;
    }

    // Separadores tipo ━━━ TÍTULO ━━━
    const decoHeading = line.match(/^━{2,}\s*(.+?)\s*━{2,}$/);
    if (decoHeading) {
      closeList();
      html.push(`<h3 class="md-h3">${formatInline(decoHeading[1])}</h3>`);
      continue;
    }

    // Encabezados Markdown # / ## / ###
    const mdHeading = line.match(/^(#{1,3})\s+(.+)$/);
    if (mdHeading) {
      closeList();
      const level = mdHeading[1].length;
      html.push(`<h${level + 1} class="md-h${level + 1}">${formatInline(mdHeading[2])}</h${level + 1}>`);
      continue;
    }

    if (/^[-*_]{3,}$/.test(line)) {
      closeList();
      html.push('<hr class="md-hr" />');
      continue;
    }

    // Listas con viñetas (-, *, •)
    const ulMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        html.push('<ul class="md-list">');
      }
      html.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }

    // Listas numeradas (1. / 1))
    const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        closeList();
        listType = 'ol';
        html.push('<ol class="md-list">');
      }
      html.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    html.push(`<p class="md-p">${formatInline(line)}</p>`);
  }

  closeList();
  return html.join('');
}

function truncate(str, n) {
  return str.length > n ? str.slice(0, n) + '…' : str;
}

// ══════════════════ EVENT LISTENERS & INIT ══════════════════
function init() {
  loadCommands();

  // Navigation tabs
  $$('.nav-item').forEach((n) => n.addEventListener('click', () => switchView(n.dataset.view)));

  // Input & Command Palette Triggering
  const chatInput = $('#chat-input');
  const sendBtn = $('#btn-send');

  sendBtn.addEventListener('click', () => {
    const text = chatInput.value.trim();
    if (!text) return;
    chatInput.value = '';
    chatInput.style.height = 'auto';
    sendTurn(text);
  });

  chatInput.addEventListener('keydown', (e) => {
    // Si presiona Enter sin Shift
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      chatInput.value = '';
      chatInput.style.height = 'auto';
      sendTurn(text);
      return;
    }

    // Si escribe '/' en un input vacío, abrir automáticamente el command palette modal interactivo
    if (e.key === '/' && chatInput.value === '') {
      e.preventDefault();
      openCommandPalette('/');
      return;
    }

    // Navegación con Flecha Arriba (ArrowUp) en el historial de prompts
    if (e.key === 'ArrowUp') {
      const isSingleLine = !chatInput.value.includes('\n');
      const atStart = chatInput.selectionStart === 0 && chatInput.selectionEnd === 0;

      if ((isSingleLine || atStart) && state.promptHistory.length > 0) {
        e.preventDefault();
        if (state.historyIndex === -1) {
          state.tempPrompt = chatInput.value;
        }
        if (state.historyIndex < state.promptHistory.length - 1) {
          state.historyIndex++;
          const targetPrompt = state.promptHistory[state.promptHistory.length - 1 - state.historyIndex];
          chatInput.value = targetPrompt;
          chatInput.style.height = 'auto';
          chatInput.style.height = `${chatInput.scrollHeight}px`;
          chatInput.setSelectionRange(targetPrompt.length, targetPrompt.length);
        }
        return;
      }
    }

    // Navegación con Flecha Abajo (ArrowDown) en el historial de prompts
    if (e.key === 'ArrowDown') {
      const isSingleLine = !chatInput.value.includes('\n');
      const atEnd = chatInput.selectionStart === chatInput.value.length;

      if ((isSingleLine || atEnd) && state.historyIndex >= 0) {
        e.preventDefault();
        state.historyIndex--;
        if (state.historyIndex === -1) {
          chatInput.value = state.tempPrompt;
        } else {
          const targetPrompt = state.promptHistory[state.promptHistory.length - 1 - state.historyIndex];
          chatInput.value = targetPrompt;
        }
        chatInput.style.height = 'auto';
        chatInput.style.height = `${chatInput.scrollHeight}px`;
        chatInput.setSelectionRange(chatInput.value.length, chatInput.value.length);
        return;
      }
    }
  });

  chatInput.addEventListener('input', () => {
    const val = chatInput.value;
    $('#char-counter').textContent = `${val.length} chars`;
    const clearBtn = $('#btn-clear-input');
    if (clearBtn) clearBtn.hidden = !val;

    // Si el usuario escribe '/' al inicio, abrir command palette
    if (val === '/') {
      chatInput.value = '';
      openCommandPalette('/');
    }
  });

  $('#btn-clear-input')?.addEventListener('click', () => {
    chatInput.value = '';
    chatInput.focus();
  });

  // Botón '/' al lado del input
  $('#btn-trigger-slash')?.addEventListener('click', () => openCommandPalette('/'));

  // Botón palette en header y sidebar
  $('#btn-open-palette')?.addEventListener('click', () => openCommandPalette());
  $('#btn-open-palette-side')?.addEventListener('click', () => openCommandPalette());
  $('#btn-chip-palette')?.addEventListener('click', () => openCommandPalette());

  // Global Keyboard Shortcuts (Ctrl+K o Cmd+K para Command Palette)
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    }
    if (e.key === 'Escape') {
      closeCommandPalette();
      $$('.modal-backdrop').forEach((m) => m.hidden = true);
    }
  });

  // Command Palette Search & Navigation
  const paletteInput = $('#palette-search-input');
  paletteInput.addEventListener('input', () => {
    state.selectedPaletteIndex = 0;
    filterAndRenderPalette();
  });

  paletteInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.selectedPaletteIndex = Math.min(state.filteredCommands.length - 1, state.selectedPaletteIndex + 1);
      renderPaletteList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.selectedPaletteIndex = Math.max(0, state.selectedPaletteIndex - 1);
      renderPaletteList();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectCommandByIndex(state.selectedPaletteIndex);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const cmd = state.filteredCommands[state.selectedPaletteIndex];
      if (cmd) {
        closeCommandPalette();
        chatInput.value = `${cmd.name} `;
        chatInput.focus();
      }
    }
  });

  $('#btn-palette-close')?.addEventListener('click', closeCommandPalette);

  // Category filter chips en Command Palette
  $('#palette-categories')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.cat-pill');
    if (!pill) return;
    $$('#palette-categories .cat-pill').forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    state.activePaletteCategory = pill.dataset.cat;
    state.selectedPaletteIndex = 0;
    filterAndRenderPalette();
  });

  // Click en item de Command Palette
  $('#palette-list')?.addEventListener('click', (e) => {
    const item = e.target.closest('.palette-item');
    if (!item) return;
    const index = parseInt(item.dataset.index, 10);
    selectCommandByIndex(index);
  });

  // Quick command chips bar
  $$('.command-chips-bar .chip-btn[data-insert]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ins = btn.dataset.insert;
      if (ins.endsWith(' ')) {
        chatInput.value = ins;
        chatInput.focus();
      } else {
        sendTurn(ins);
      }
    });
  });

  // Quick cards en welcome card
  $$('.quick-card[data-cmd]').forEach((card) => {
    card.addEventListener('click', () => {
      const cmd = card.dataset.cmd;
      sendTurn(cmd);
    });
  });

  // Quick Action Launcher en Dashboard
  $$('.qa-btn[data-run]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cmd = btn.dataset.run;
      sendTurn(cmd);
    });
  });

  // Interrupt button
  $('#btn-interrupt')?.addEventListener('click', async () => {
    if (!state.currentSessionId) return;
    await api(`/api/session/${state.currentSessionId}/interrupt`, { method: 'POST' });
    showToast('Turno interrumpido', 'warn');
  });

  // New session buttons
  $('#btn-new-session')?.addEventListener('click', async () => {
    const { data } = await api('/api/sessions', { method: 'POST', body: {} });
    if (data && data.ok) {
      state.currentSessionId = data.sessionId;
      syncUrlToSession(data.sessionId, true);
      clearTranscript();
      setRunning(false);
      await refreshSessionMeta();
      showToast('Nueva sesión iniciada', 'success');
    }
  });

  $('#btn-create-session-alt')?.addEventListener('click', async () => {
    const { data } = await api('/api/sessions', { method: 'POST', body: { resume: false } });
    if (data && data.ok) {
      state.currentSessionId = data.sessionId;
      syncUrlToSession(data.sessionId, true);
      switchView('chat');
      clearTranscript();
      setRunning(false);
      await refreshSessionMeta();
      showToast('Nueva sesión creada', 'success');
    }
  });

  // Toggle Autonomous / Safe Mode
  $('#btn-toggle-auto')?.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!state.currentSessionId) await ensureSession();
    const targetAuto = !state.autonomous;
    updateModeUI(targetAuto, state.planOnly, state.thinking);
    if (!state.currentSessionId) return;
    const { data } = await api(`/api/session/${state.currentSessionId}/command`, {
      method: 'POST',
      body: { command: 'auto', arg: '' },
    });
    const msg = data?.output || data?.message || (targetAuto ? 'Modo Autónomo ACTIVADO (sin confirmaciones)' : 'Modo Seguro ACTIVADO (con confirmación)');
    showToast(msg, data?.ok !== false ? 'success' : 'warn');
  });

  // Toggle Plan Mode
  $('#btn-toggle-plan')?.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!state.currentSessionId) await ensureSession();
    const targetPlan = !state.planOnly;
    updateModeUI(state.autonomous, targetPlan, state.thinking);
    if (!state.currentSessionId) return;
    const { data } = await api(`/api/session/${state.currentSessionId}/command`, {
      method: 'POST',
      body: { command: 'plan', arg: '' },
    });
    const msg = data?.output || data?.message || (targetPlan ? 'Modo Plan ACTIVADO (simulación)' : 'Modo Escritura ACTIVADO (cambios en disco)');
    showToast(msg, data?.ok !== false ? 'success' : 'warn');
  });

  // Toggle Think Mode
  $('#btn-toggle-think')?.addEventListener('click', async (e) => {
    e.preventDefault();
    if (!state.currentSessionId) await ensureSession();
    const targetThink = !state.thinking;
    updateModeUI(state.autonomous, state.planOnly, targetThink);
    if (!state.currentSessionId) return;
    const { data } = await api(`/api/session/${state.currentSessionId}/command`, {
      method: 'POST',
      body: { command: 'think', arg: '' },
    });
    const msg = data?.output || data?.message || (targetThink ? 'Razonamiento Extendido (+ Thought) ACTIVADO' : 'Razonamiento Compacto ACTIVADO');
    showToast(msg, data?.ok !== false ? 'success' : 'warn');
  });

  // Rename Session Title
  $('#btn-edit-title')?.addEventListener('click', async () => {
    if (!state.currentSessionId) return;
    const current = $('#session-title').textContent;
    const newTitle = prompt('Nuevo título para la sesión:', current);
    if (newTitle && newTitle.trim()) {
      await api(`/api/session/${state.currentSessionId}/command`, {
        method: 'POST',
        body: { command: 'title', arg: newTitle.trim() },
      });
      refreshSessionMeta();
    }
  });

  // Change Workdir Modal (Explorador visual de carpetas)
  const wbState = {
    current: '',
    parent: null,
    dirs: [],
    loading: false,
  };

  const renderWorkdirList = () => {
    const listEl = $('#wb-list');
    if (!listEl) return;
    const filter = ($('#wb-filter-input')?.value || '').trim().toLowerCase();
    const filtered = filter
      ? wbState.dirs.filter((d) => d.name.toLowerCase().includes(filter))
      : wbState.dirs;

    listEl.innerHTML = '';
    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'wb-empty';
      empty.textContent = filter
        ? `No hay carpetas que coincidan con "${filter}".`
        : 'No hay subcarpetas aquí. Puedes seleccionar esta carpeta directamente.';
      listEl.appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const dir of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-row';
      btn.title = dir.path;

      const left = document.createElement('span');
      left.className = 'wb-row-left';

      const icon = document.createElement('span');
      icon.className = 'wb-row-icon';
      icon.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>';

      const name = document.createElement('span');
      name.className = 'wb-row-name';
      name.textContent = dir.name;

      left.appendChild(icon);
      left.appendChild(name);

      const right = document.createElement('span');
      right.className = 'wb-row-right';

      if (dir.isGit) {
        const badge = document.createElement('span');
        badge.className = 'tag-pill';
        badge.textContent = 'git';
        right.appendChild(badge);
      }

      const arrow = document.createElement('span');
      arrow.className = 'wb-row-arrow';
      arrow.textContent = '›';
      right.appendChild(arrow);

      btn.appendChild(left);
      btn.appendChild(right);
      btn.addEventListener('click', () => browseWorkdir(dir.path));
      frag.appendChild(btn);
    }
    listEl.appendChild(frag);
  };

  const renderWorkdirBreadcrumbs = (fullPath) => {
    const el = $('#wb-breadcrumbs');
    if (!el) return;
    el.innerHTML = '';
    if (!fullPath) return;

    const isWindows = /^[A-Za-z]:/.test(fullPath) || fullPath.includes('\\');
    const sep = isWindows ? '\\' : '/';
    const rawParts = fullPath.split(/[\\/]+/).filter(Boolean);

    const crumbs = [];
    if (isWindows) {
      let acc = '';
      rawParts.forEach((part, idx) => {
        if (idx === 0) {
          acc = part.endsWith(':') ? `${part}\\` : part;
        } else {
          acc = acc.endsWith('\\') ? `${acc}${part}` : `${acc}\\${part}`;
        }
        crumbs.push({ label: part, path: acc });
      });
    } else {
      crumbs.push({ label: '/', path: '/' });
      let acc = '';
      for (const part of rawParts) {
        acc += `/${part}`;
        crumbs.push({ label: part, path: acc });
      }
    }

    crumbs.forEach((c, idx) => {
      if (idx > 0) {
        const sepEl = document.createElement('span');
        sepEl.className = 'wb-crumb-sep';
        sepEl.textContent = sep;
        el.appendChild(sepEl);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-crumb' + (idx === crumbs.length - 1 ? ' current' : '');
      btn.textContent = c.label;
      btn.title = c.path;
      btn.addEventListener('click', () => browseWorkdir(c.path));
      el.appendChild(btn);
    });
    el.scrollLeft = el.scrollWidth;
  };

  const renderWorkdirShortcuts = (shortcuts = [], drives = [], current = '') => {
    const el = $('#wb-shortcuts');
    if (!el) return;
    el.innerHTML = '';
    const norm = (p) => (p || '').replace(/[\\/]+$/, '').toLowerCase();
    const curNorm = norm(current);

    for (const s of shortcuts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-pill' + (norm(s.path) === curNorm ? ' active' : '');
      btn.textContent = s.label;
      btn.title = s.path;
      btn.addEventListener('click', () => browseWorkdir(s.path));
      el.appendChild(btn);
    }

    for (const d of drives) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-pill drive' + (norm(d) === curNorm ? ' active' : '');
      btn.textContent = d.replace(/[\\/]$/, '');
      btn.title = d;
      btn.addEventListener('click', () => browseWorkdir(d));
      el.appendChild(btn);
    }
  };

  const browseWorkdir = async (dirPath = '') => {
    const listEl = $('#wb-list');
    const statusBox = $('#workdir-status');
    if (statusBox) statusBox.hidden = true;
    wbState.loading = true;
    if (listEl) {
      listEl.innerHTML = '<div class="wb-empty">Cargando carpetas…</div>';
    }

    const qs = dirPath ? `?path=${encodeURIComponent(dirPath)}` : '';
    const { data } = await api(`/api/fs/dirs${qs}`);
    wbState.loading = false;

    if (!data || !data.ok) {
      if (listEl) {
        listEl.innerHTML = `<div class="wb-empty">No se pudo leer la carpeta: ${escapeHtml(data?.error || 'Error desconocido')}</div>`;
      }
      return;
    }

    wbState.current = data.current || '';
    wbState.parent = data.parent || null;
    wbState.dirs = Array.isArray(data.dirs) ? data.dirs : [];

    const upBtn = $('#wb-up-btn');
    if (upBtn) upBtn.disabled = !wbState.parent;

    const currentPathEl = $('#wb-current-path');
    if (currentPathEl) {
      currentPathEl.textContent = wbState.current;
      currentPathEl.title = wbState.current;
    }

    const gitBadge = $('#wb-git-badge');
    if (gitBadge) gitBadge.hidden = !data.isGitRepo;

    const filterInput = $('#wb-filter-input');
    if (filterInput) filterInput.value = '';

    renderWorkdirShortcuts(data.shortcuts, data.drives, wbState.current);
    renderWorkdirBreadcrumbs(wbState.current);
    renderWorkdirList();

    if (data.error && statusBox) {
      statusBox.hidden = false;
      statusBox.textContent = data.error;
      statusBox.style.color = 'var(--amber)';
    }
  };

  const openWorkdirModal = () => {
    const currentPath = $('#sys-workdir')?.textContent?.trim() || '';
    const statusBox = $('#workdir-status');
    if (statusBox) statusBox.hidden = true;
    openModal('workdir-modal-overlay');
    browseWorkdir(currentPath);
  };

  $('#sys-workdir')?.addEventListener('click', openWorkdirModal);
  $('#btn-change-workdir')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openWorkdirModal();
  });

  $('#wb-up-btn')?.addEventListener('click', () => {
    if (wbState.parent) browseWorkdir(wbState.parent);
  });

  $('#wb-filter-input')?.addEventListener('input', () => {
    renderWorkdirList();
  });

  const submitChangeWorkdir = async () => {
    if (!state.currentSessionId) return;
    const newPath = (wbState.current || '').trim();
    if (!newPath) return;

    const statusBox = $('#workdir-status');
    statusBox.hidden = false;
    statusBox.textContent = 'Actualizando carpeta de trabajo...';
    statusBox.style.color = 'var(--text-muted)';

    const { data } = await api(`/api/session/${state.currentSessionId}/workdir`, {
      method: 'POST',
      body: { workdir: newPath },
    });

    if (data && data.ok) {
      statusBox.textContent = `✔ Carpeta de trabajo cambiada a: ${data.workdir}`;
      statusBox.style.color = 'var(--green)';
      showToast(`Carpeta de trabajo cambiada a: ${data.workdir}`, 'success');
      setTimeout(() => {
        closeModal('workdir-modal-overlay');
        refreshSessionMeta();
        if (typeof refreshFileTree === 'function') refreshFileTree();
        if (typeof graphState !== 'undefined') graphState.loadedWorkdir = '';
      }, 450);
    } else {
      statusBox.textContent = `✖ Error: ${data?.error || 'No se pudo cambiar la carpeta'}`;
      statusBox.style.color = 'var(--red)';
    }
  };

  $('#btn-submit-change-workdir')?.addEventListener('click', submitChangeWorkdir);

  // Export Session Modal
  $('#btn-export-session')?.addEventListener('click', () => openModal('export-modal-overlay'));
  $('#btn-export-md')?.addEventListener('click', () => {
    if (!state.currentSessionId) return;
    window.open(`/api/session/${state.currentSessionId}/export?format=md`, '_blank');
    closeModal('export-modal-overlay');
  });
  $('#btn-export-json')?.addEventListener('click', () => {
    if (!state.currentSessionId) return;
    window.open(`/api/session/${state.currentSessionId}/export?format=json`, '_blank');
    closeModal('export-modal-overlay');
  });

  // Modal close buttons
  $$('.modal-close').forEach((btn) => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.modal;
      if (modalId) closeModal(modalId);
    });
  });

  // Skills Install modal
  $('#btn-install-skill-modal')?.addEventListener('click', () => openModal('install-skill-overlay'));
  $('#btn-submit-install-skill')?.addEventListener('click', async () => {
    const url = $('#skill-url-input').value.trim();
    if (!url) return;
    const statusBox = $('#skill-install-status');
    statusBox.hidden = false;
    statusBox.textContent = 'Descargando e instalando skill...';

    const { data } = await api('/api/skills/install', { method: 'POST', body: { url } });
    if (data && data.ok) {
      statusBox.textContent = `✔ Skill "${data.skill.meta.name}" instalada con éxito.`;
      statusBox.style.color = 'var(--green)';
      setTimeout(() => {
        closeModal('install-skill-overlay');
        loadSkills();
      }, 1500);
    } else {
      statusBox.textContent = `✖ Error: ${data.error || 'No se pudo instalar'}`;
      statusBox.style.color = 'var(--red)';
    }
  });

  // View Skill instructions modal
  $('#skills-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-skill-view]');
    if (!btn) return;
    const idx = parseInt(btn.dataset.skillView, 10);
    const skill = state.skills[idx];
    if (!skill) return;

    $('#modal-skill-title').textContent = `Skill: ${skill.meta.name}`;
    $('#modal-skill-meta').innerHTML = `
      <div><strong>Descripción:</strong> ${escapeHtml(skill.meta.description)}</div>
      <div><strong>Autor:</strong> ${escapeHtml(skill.meta.author || 'Desconocido')}</div>
    `;
    $('#modal-skill-instructions').textContent = skill.instructions;
    openModal('view-skill-overlay');
  });

  // Sessions list actions
  $('#sessions-list')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const { act, id } = btn.dataset;
    if (act === 'open') {
      switchView('chat');
      const opened = await openSessionById(id, true);
      if (opened) {
        showToast(`Sesión #${id} cargada`, 'success');
      }
    } else if (act === 'close') {
      await api(`/api/session/${id}/close`, { method: 'POST' });
      loadSessions();
      showToast(`Sesión #${id} cerrada`, 'info');
    } else if (act === 'export-md') {
      window.open(`/api/session/${id}/export?format=md`, '_blank');
    }
  });

  $('#btn-refresh-sessions')?.addEventListener('click', loadSessions);
  $('#btn-refresh-skills')?.addEventListener('click', loadSkills);
  $('#btn-run-doctor')?.addEventListener('click', runDoctorDiagnostic);
  $('#btn-refresh-workers')?.addEventListener('click', loadWorkers);

  // Auth / Login handlers
  $('#login-providers')?.addEventListener('click', async (e) => {
    const loginBtn = e.target.closest('button[data-login]');
    const clearBtn = e.target.closest('button[data-clear]');
    if (loginBtn) {
      const provider = loginBtn.dataset.login;
      const { data } = await api('/api/login', { method: 'POST', body: { provider } });
      if (data && data.loginActive) {
        state.currentLogin = provider;
        $('#login-confirm-area').hidden = false;
        $('#login-result').textContent = data.message || 'Navegador abierto para login.';
      }
    } else if (clearBtn) {
      const provider = clearBtn.dataset.clear;
      await api('/api/clear-sessions', { method: 'POST', body: { provider } });
      showToast(`Sesión de ${provider} borrada`, 'info');
      loadAuth();
    }
  });

  $('#login-save')?.addEventListener('click', async () => {
    if (!state.currentLogin) return;
    const { data } = await api('/api/login/confirm', { method: 'POST', body: { provider: state.currentLogin } });
    $('#login-result').textContent = data.message || (data.ok ? 'Sesión guardada' : data.error);
    $('#login-confirm-area').hidden = true;
    state.currentLogin = null;
    loadAuth();
    showToast('Sesión guardada con éxito', 'success');
  });

  $('#login-cancel')?.addEventListener('click', async () => {
    if (!state.currentLogin) return;
    await api('/api/login/close', { method: 'POST', body: { provider: state.currentLogin } });
    $('#login-confirm-area').hidden = true;
    state.currentLogin = null;
    loadAuth();
  });

  // Import browser cookies from Chrome
  $('#btn-import-browser-sessions')?.addEventListener('click', async () => {
    const { data } = await api(`/api/session/${state.currentSessionId || 'default'}/command`, {
      method: 'POST',
      body: { command: 'import-sessions', arg: '' },
    });
    showToast('Importación ejecutada', 'info');
    loadAuth();
  });

  // Connect WebSocket & Ensure default session
  connectWs();
  ensureSession().then(() => {
    chatInput.focus();
    if (typeof refreshFileTree === 'function') refreshFileTree();
  });
}

// ─────── F3.1: Explorador de Archivos ───────
async function refreshFileTree() {
  const container = $('#file-tree');
  if (!container) return;

  const { data } = await api('/api/files');
  if (data && data.tree) {
    container.innerHTML = renderTreeNodes(data.tree);
  } else {
    container.innerHTML = '<div class="agent-empty">No se pudo cargar el árbol</div>';
  }
}

function renderTreeNodes(nodes, depth = 0) {
  if (!nodes || !nodes.length) return '';
  return nodes.map(n => {
    if (n.type === 'dir') {
      const openCls = depth === 0 ? ' open' : '';
      return `
        <div class="tree-dir${openCls}">
          <div class="tree-node" onclick="this.parentElement.classList.toggle('open')" title="${escapeHtml(n.path)}">
            <span class="tree-chevron">▸</span>
            <span class="tree-name">${escapeHtml(n.name)}</span>
          </div>
          <div class="tree-children">
            ${renderTreeNodes(n.children, depth + 1)}
          </div>
        </div>
      `;
    } else {
      return `
        <div class="tree-file">
          <div class="tree-node" onclick="openFileViewer('${escapeHtml(n.path)}')" title="${escapeHtml(n.path)}">
            <span class="tree-file-dot"></span>
            <span class="tree-name">${escapeHtml(n.name)}</span>
          </div>
        </div>
      `;
    }
  }).join('');
}

async function openFileViewer(path) {
  const { data } = await api('/api/files/content?path=' + encodeURIComponent(path));
  if (data && data.content !== undefined) {
    addEntry(`
      <div class="tool-output-header">
        <span>Archivo: ${escapeHtml(path)}</span>
        <button class="btn-copy-code" title="Copiar">📋 Copiar</button>
      </div>
      <pre><code>${escapeHtml(data.content)}</code></pre>
    `, 'tool-output');

    const copyBtn = $('#transcript .btn-copy-code:last-child');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(data.content);
        showToast('Copiado al portapapeles', 'success');
      });
    }
  }
}

// ─────── F3.2: Timeline & Checkpoints ───────
async function renderTimeline(turns) {
  const container = $('#session-timeline');
  if (!container) return;

  let snapshots = [];
  if (state.currentSessionId) {
    try {
      const { data } = await api(`/api/session/${encodeURIComponent(state.currentSessionId)}/snapshots`);
      if (data && Array.isArray(data.snapshots)) snapshots = data.snapshots;
    } catch {
      // silencioso
    }
  }

  if (snapshots.length > 0) {
    container.innerHTML = snapshots.map((s) => `
      <div class="checkpoint-item">
        <div class="checkpoint-top">
          <span class="checkpoint-time">${new Date(s.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          <div class="checkpoint-btns">
            ${s.hasPatch ? `<button class="btn-text-tiny" onclick="previewCheckpointDiff('${escapeHtml(s.id)}')">Diff</button>` : ''}
            <button class="btn-text-tiny" style="color:var(--yellow)" onclick="restoreCheckpoint('${escapeHtml(s.id)}')">Deshacer</button>
          </div>
        </div>
        <div class="checkpoint-prompt">${escapeHtml(s.prompt || 'Checkpoint de turno')}</div>
      </div>
    `).join('');
    return;
  }

  if (!turns || !turns.length) {
    container.innerHTML = 'Sin eventos.';
    return;
  }
  container.innerHTML = turns.map((t, i) => `
    <div style="font-size: 11.5px; margin-bottom: 8px; border-left: 2px solid var(--accent); padding-left: 8px;">
      <div style="color: var(--text-muted)">Turno ${i + 1}</div>
      <div style="font-weight: 500; color: var(--text-secondary)">${escapeHtml(t.prompt || 'Autónomo')}</div>
    </div>
  `).join('');
}

async function previewCheckpointDiff(snapId) {
  if (!state.currentSessionId) return;
  const { data } = await api(`/api/session/${encodeURIComponent(state.currentSessionId)}/snapshots/${encodeURIComponent(snapId)}/diff`);
  if (data && data.diff) {
    addEntry(`
      <div class="tool-output-header">
        <span>Diff del checkpoint ${escapeHtml(snapId)}</span>
      </div>
      <pre>${escapeHtml(data.diff)}</pre>
    `, 'tool-output');
  } else {
    showToast('Este checkpoint no tiene diff guardado', 'info');
  }
}

async function restoreCheckpoint(snapId) {
  if (!state.currentSessionId) return;
  if (!confirm('¿Restaurar los archivos modificados al estado de este checkpoint?')) return;
  const { data } = await api(`/api/session/${encodeURIComponent(state.currentSessionId)}/snapshots/${encodeURIComponent(snapId)}/restore`, { method: 'POST' });
  if (data && data.ok) {
    showToast('Checkpoint restaurado', 'success');
    refreshFileTree();
  } else {
    showToast(data?.message || 'No se pudo restaurar el checkpoint', 'error');
  }
}

// ─────── Autocompletado @archivo / @símbolo ───────
function initMentionAutocomplete() {
  const input = $('#chat-input');
  const wrap = $('#input-container');
  if (!input || !wrap) return;

  const pop = document.createElement('div');
  pop.id = 'mention-popover';
  pop.className = 'mention-popover';
  pop.hidden = true;
  wrap.parentElement.style.position = 'relative';
  wrap.parentElement.insertBefore(pop, wrap);

  let items = [];
  let selectedIdx = 0;
  let activeRange = null;

  const hide = () => { pop.hidden = true; items = []; activeRange = null; };

  const applySelection = (item) => {
    if (!activeRange || !item) return;
    const val = input.value;
    const before = val.slice(0, activeRange.start);
    const after = val.slice(activeRange.end);
    input.value = `${before}@${item.label} ${after}`;
    const pos = before.length + item.label.length + 2;
    input.setSelectionRange(pos, pos);
    input.focus();
    hide();
  };

  const render = () => {
    if (!items.length) return hide();
    pop.innerHTML = items.map((it, i) => `
      <div class="mention-item ${i === selectedIdx ? 'selected' : ''}" data-idx="${i}">
        <span class="mention-kind">${it.type === 'symbol' ? 'ƒ' : '·'}</span>
        <span class="mention-label">${escapeHtml(it.label)}</span>
        ${it.detail ? `<span class="mention-detail">${escapeHtml(it.detail)}</span>` : ''}
      </div>
    `).join('');
    pop.hidden = false;
    pop.querySelectorAll('.mention-item').forEach((el) => {
      el.addEventListener('mousedown', (e) => {
        e.preventDefault();
        applySelection(items[Number(el.dataset.idx)]);
      });
    });
  };

  input.addEventListener('input', async () => {
    const pos = input.selectionStart || 0;
    const before = input.value.slice(0, pos);
    const match = before.match(/(?:^|\s)@([A-Za-z0-9_./\\-]*)$/);
    if (!match) return hide();
    const query = match[1];
    activeRange = { start: pos - query.length - 1, end: pos };
    const { data } = await api(`/api/mentions?q=${encodeURIComponent(query)}`);
    items = (data && Array.isArray(data.items)) ? data.items : [];
    selectedIdx = 0;
    render();
  });

  input.addEventListener('keydown', (e) => {
    if (pop.hidden || !items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIdx = (selectedIdx + 1) % items.length;
      render();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIdx = (selectedIdx - 1 + items.length) % items.length;
      render();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      e.stopImmediatePropagation();
      applySelection(items[selectedIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      hide();
    }
  }, true);

  input.addEventListener('blur', () => setTimeout(hide, 150));
}

// ─────── F3.3: Metrics ───────
function renderMetrics(turns) {
  if (!turns) return;
  let fileEdits = 0;
  let tokens = turns.length * 1500;

  turns.forEach(t => {
    if (t.thought && t.thought.toolCalls) {
      t.thought.toolCalls.forEach(tc => {
        if (tc.name === 'replace_file_content' || tc.name === 'write_to_file' || tc.name === 'multi_replace_file_content') fileEdits++;
      });
    }
  });

  const mTurns = $('#met-turns');
  const mTokens = $('#met-tokens');
  const mFiles = $('#met-cmds');

  if (mTurns) mTurns.textContent = turns.length;
  if (mTokens) mTokens.textContent = '~' + (tokens / 1000).toFixed(1) + 'k';
  if (mFiles) mFiles.textContent = fileEdits;
}

function initLayoutToggles() {
  const inspector = $('#dashboard');
  const btnInspector = $('#btn-toggle-inspector');
  const sidebar = $('#sidebar');
  const btnSidebar = $('#btn-toggle-sidebar');

  if (inspector && btnInspector) {
    if (window.innerWidth <= 1180) {
      inspector.classList.add('collapsed');
      btnInspector.classList.remove('active');
    }
    btnInspector.addEventListener('click', () => {
      const isCollapsed = inspector.classList.toggle('collapsed');
      btnInspector.classList.toggle('active', !isCollapsed);
    });
  }

  if (sidebar && btnSidebar) {
    btnSidebar.addEventListener('click', () => {
      sidebar.classList.toggle('open');
    });
    $$('.nav-item').forEach((item) => {
      item.addEventListener('click', () => {
        if (window.innerWidth <= 820) {
          sidebar.classList.remove('open');
        }
      });
    });
  }
  const transcriptEl = $('#transcript');
  const scrollBtn = $('#btn-scroll-bottom');
  if (transcriptEl && scrollBtn) {
    transcriptEl.addEventListener('scroll', updateScrollBottomBtn, { passive: true });
    scrollBtn.addEventListener('click', () => scrollToBottom(true));
  }

  const btnNotify = $('#btn-toggle-notify');
  if (btnNotify) {
    const syncNotifyBtn = (on) => {
      btnNotify.classList.toggle('active', on);
      btnNotify.title = on ? 'Notificaciones de escritorio: ACTIVADAS' : 'Notificaciones de escritorio: DESACTIVADAS';
    };
    syncNotifyBtn(isDesktopNotifyEnabled());
    btnNotify.addEventListener('click', async () => {
      const next = await setDesktopNotifyEnabled(!isDesktopNotifyEnabled(), true);
      if (next) {
        showToast('Notificaciones de escritorio activadas', 'success');
        fireBrowserNotification('Barhel', 'Las notificaciones de escritorio están activas.', state.currentSessionId);
      } else {
        showToast('Notificaciones de escritorio desactivadas', 'info');
      }
    });
  }
}

window.addEventListener('popstate', () => {
  const route = getRouteFromUrl();
  if (route.view === 'chat') {
    switchView('chat', false);
    if (route.sessionId && route.sessionId !== state.currentSessionId) {
      void openSessionById(route.sessionId, false, false);
    }
  } else {
    switchView(route.view, false);
  }
});

// ═══════ CODEGRAPH VISUAL EXPLORER ═══════
const graphState = {
  payload: null,
  loadedWorkdir: '',
  mode: 'files', // 'files' | 'symbols' | 'flow'
  trace: null,
  selectedId: null,
  nodes: [],
  edges: [],
  nodeMap: new Map(),
  transform: { x: 40, y: 40, k: 1 },
  initialized: false,
};

const GRAPH_PALETTE = [
  '#818cf8', '#34d399', '#fbbf24', '#38bdf8',
  '#f472b6', '#a78bfa', '#2dd4bf', '#fb923c',
];

function graphColorForKey(key) {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) - hash + key.charCodeAt(i)) | 0;
  return GRAPH_PALETTE[Math.abs(hash) % GRAPH_PALETTE.length];
}

function setGraphOverlay(msg) {
  const el = $('#graph-overlay');
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
  } else {
    el.hidden = false;
    el.textContent = msg;
  }
}

function applyGraphTransform() {
  const vp = $('#graph-viewport');
  if (!vp) return;
  const { x, y, k } = graphState.transform;
  vp.setAttribute('transform', `translate(${x}, ${y}) scale(${k})`);
}

function fitGraphToView() {
  const svg = $('#graph-svg');
  if (!svg || !graphState.nodes.length) return;
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of graphState.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  const gw = Math.max(1, maxX - minX);
  const gh = Math.max(1, maxY - minY);
  const pad = 48;
  const scale = Math.min(1.15, Math.max(0.2, Math.min((rect.width - pad * 2) / gw, (rect.height - pad * 2) / gh)));
  const tx = (rect.width - gw * scale) / 2 - minX * scale;
  const ty = (rect.height - gh * scale) / 2 - minY * scale;
  graphState.transform = { x: tx, y: ty, k: scale };
  applyGraphTransform();
}

function buildFilesLayout(payload) {
  const files = payload.files || [];
  const edges = payload.fileEdges || [];
  const groups = new Map();
  for (const f of files) {
    const topDir = f.dir === '(raíz)' ? '(raíz)' : f.dir.split('/').slice(0, 2).join('/');
    if (!groups.has(topDir)) groups.set(topDir, []);
    groups.get(topDir).push(f);
  }

  const sortedGroups = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  const nodes = [];
  const colW = 240;
  const rowH = 58;
  const colsPerBand = Math.max(1, Math.min(5, Math.ceil(Math.sqrt(sortedGroups.length))));
  let colIdx = 0;
  let bandY = 20;
  let maxBandH = 0;

  for (const [dir, list] of sortedGroups) {
    const color = graphColorForKey(dir);
    const x = 20 + colIdx * (colW + 44);
    let y = bandY;
    for (const f of list) {
      const base = f.path.split('/').pop() || f.path;
      nodes.push({
        id: f.path,
        title: base.length > 26 ? base.slice(0, 25) + '…' : base,
        sub: `${dir} · ${f.symbolCount} símb.`,
        color,
        kind: 'file',
        data: f,
        x,
        y,
        w: colW,
        h: 44,
      });
      y += rowH;
    }
    maxBandH = Math.max(maxBandH, list.length * rowH);
    colIdx++;
    if (colIdx >= colsPerBand) {
      colIdx = 0;
      bandY += maxBandH + 54;
      maxBandH = 0;
    }
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const validEdges = edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));
  return { nodes, edges: validEdges };
}

function buildSymbolsLayout(payload) {
  const allSyms = (payload.symbols || []).slice();
  allSyms.sort((a, b) => (b.callers.length + b.callees.length) - (a.callers.length + a.callees.length));
  const topSyms = allSyms.slice(0, 84);
  const symIds = new Set(topSyms.map((s) => s.name));
  const edges = (payload.callEdges || []).filter((e) => symIds.has(e.source) && symIds.has(e.target));

  // Agrupar en columnas: Entrada (sin callers), Conectores (callers y callees), Hojas (solo callers), Sueltos
  const buckets = {
    entry: [],
    bridge: [],
    leaf: [],
    isolated: [],
  };
  for (const s of topSyms) {
    const hasIn = s.callers.some((c) => symIds.has(c));
    const hasOut = s.callees.some((c) => symIds.has(c));
    if (!hasIn && hasOut) buckets.entry.push(s);
    else if (hasIn && hasOut) buckets.bridge.push(s);
    else if (hasIn && !hasOut) buckets.leaf.push(s);
    else buckets.isolated.push(s);
  }

  const kindColor = {
    class: '#fbbf24',
    function: '#818cf8',
    method: '#34d399',
    interface: '#38bdf8',
    type: '#a78bfa',
    variable: '#94a3b8',
  };

  const columns = [buckets.entry, buckets.bridge, buckets.leaf, buckets.isolated].filter((c) => c.length > 0);
  const nodes = [];
  const colW = 220;
  const rowH = 56;

  columns.forEach((col, cIdx) => {
    const subCols = col.length > 16 ? 2 : 1;
    col.forEach((s, idx) => {
      const sc = idx % subCols;
      const sr = Math.floor(idx / subCols);
      const x = 20 + (cIdx * (subCols > 1 ? 2 : 1) + sc) * (colW + 46);
      const y = 20 + sr * rowH;
      const shortFile = s.file.split('/').pop() || s.file;
      nodes.push({
        id: s.name,
        title: s.name.length > 24 ? s.name.slice(0, 23) + '…' : s.name,
        sub: `${s.kind} · ${shortFile}:${s.line}`,
        color: kindColor[s.kind] || '#818cf8',
        kind: 'symbol',
        data: s,
        x,
        y,
        w: colW,
        h: 44,
      });
    });
  });

  return { nodes, edges };
}

function buildFlowLayout(trace) {
  if (!trace || !trace.nodes || !trace.nodes.length) return { nodes: [], edges: [] };
  const roleColor = {
    upstream: '#38bdf8',
    match: '#818cf8',
    downstream: '#34d399',
  };

  const byDepth = new Map();
  for (const n of trace.nodes) {
    if (!byDepth.has(n.depth)) byDepth.set(n.depth, []);
    byDepth.get(n.depth).push(n);
  }

  const depths = Array.from(byDepth.keys()).sort((a, b) => a - b);
  const nodes = [];
  const colW = 230;
  const colGap = 90;
  const rowH = 62;

  const maxColHeight = Math.max(...depths.map((d) => byDepth.get(d).length * rowH));

  depths.forEach((d, cIdx) => {
    const col = byDepth.get(d);
    const colH = col.length * rowH;
    const startY = Math.max(20, (maxColHeight - colH) / 2 + 20);
    col.forEach((n, rIdx) => {
      const shortFile = n.file.split('/').pop() || n.file;
      nodes.push({
        id: n.id,
        title: n.name.length > 24 ? n.name.slice(0, 23) + '…' : n.name,
        sub: `${shortFile}:${n.line}`,
        color: roleColor[n.role] || '#818cf8',
        kind: 'symbol',
        role: n.role,
        data: n,
        x: 30 + cIdx * (colW + colGap),
        y: startY + rIdx * rowH,
        w: colW,
        h: 46,
      });
    });
  });

  return { nodes, edges: trace.edges || [] };
}

function computeEdgePath(src, tgt) {
  const sx = src.x + src.w;
  const sy = src.y + src.h / 2;
  const tx = tgt.x;
  const ty = tgt.y + tgt.h / 2;

  if (tx >= sx - 10) {
    const dx = Math.max(36, Math.abs(tx - sx) * 0.45);
    return `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
  }
  // Si el destino está a la izquierda, conectar desde lado izquierdo a derecho o con curva suave
  const sx2 = src.x;
  const tx2 = tgt.x + tgt.w;
  if (sx2 >= tx2 - 10) {
    const dx = Math.max(36, Math.abs(sx2 - tx2) * 0.45);
    return `M ${sx2} ${sy} C ${sx2 - dx} ${sy}, ${tx2 + dx} ${ty}, ${tx2} ${ty}`;
  }
  const midX = (src.x + tgt.x) / 2 + src.w / 2;
  return `M ${src.x + src.w / 2} ${src.y + src.h} Q ${midX} ${(sy + ty) / 2}, ${tgt.x + tgt.w / 2} ${tgt.y}`;
}

function updateGraphLegend() {
  const el = $('#graph-legend');
  if (!el) return;
  if (graphState.mode === 'flow') {
    el.innerHTML = `
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#38bdf8"></span>Quien llama (Upstream)</span>
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#818cf8"></span>Coincidencia / Punto clave</span>
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#34d399"></span>A qué llama (Downstream)</span>
    `;
  } else if (graphState.mode === 'symbols') {
    el.innerHTML = `
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#fbbf24"></span>Class</span>
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#818cf8"></span>Function</span>
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#34d399"></span>Method</span>
      <span class="graph-legend-item"><span class="graph-legend-dot" style="background:#38bdf8"></span>Interface</span>
    `;
  } else {
    el.innerHTML = `<span class="graph-legend-item">Color agrupado por carpeta · Flechas = imports entre archivos · Arrastra nodos o haz zoom con la rueda</span>`;
  }
}

function highlightGraphSelection(focusId) {
  const connected = new Set();
  if (focusId) {
    connected.add(focusId);
    for (const e of graphState.edges) {
      if (e.source === focusId) connected.add(e.target);
      if (e.target === focusId) connected.add(e.source);
    }
  }

  $$('#graph-nodes-layer .graph-node').forEach((el) => {
    const id = el.dataset.id;
    el.classList.toggle('selected', id === graphState.selectedId);
    el.classList.toggle('dim', Boolean(focusId) && !connected.has(id));
  });

  $$('#graph-edges-layer .graph-edge').forEach((el) => {
    const s = el.dataset.source;
    const t = el.dataset.target;
    const isRel = Boolean(focusId) && (s === focusId || t === focusId);
    el.classList.toggle('active', isRel);
    el.classList.toggle('dim', Boolean(focusId) && !isRel);
    el.setAttribute('marker-end', isRel ? 'url(#graph-arrow-active)' : 'url(#graph-arrow)');
  });
}

function renderGraphCanvas() {
  const edgesLayer = $('#graph-edges-layer');
  const nodesLayer = $('#graph-nodes-layer');
  if (!edgesLayer || !nodesLayer) return;

  edgesLayer.innerHTML = '';
  nodesLayer.innerHTML = '';
  graphState.nodeMap = new Map(graphState.nodes.map((n) => [n.id, n]));

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const edgeEls = [];
  for (const e of graphState.edges) {
    const src = graphState.nodeMap.get(e.source);
    const tgt = graphState.nodeMap.get(e.target);
    if (!src || !tgt) continue;
    const pathEl = document.createElementNS(SVG_NS, 'path');
    pathEl.setAttribute('class', 'graph-edge');
    pathEl.dataset.source = e.source;
    pathEl.dataset.target = e.target;
    pathEl.setAttribute('d', computeEdgePath(src, tgt));
    pathEl.setAttribute('marker-end', 'url(#graph-arrow)');
    edgesLayer.appendChild(pathEl);
    edgeEls.push({ el: pathEl, source: e.source, target: e.target });
  }

  for (const n of graphState.nodes) {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'graph-node');
    g.dataset.id = n.id;
    g.setAttribute('transform', `translate(${n.x}, ${n.y})`);

    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('class', 'graph-node-rect');
    rect.setAttribute('width', String(n.w));
    rect.setAttribute('height', String(n.h));

    const bar = document.createElementNS(SVG_NS, 'rect');
    bar.setAttribute('x', '0');
    bar.setAttribute('y', '0');
    bar.setAttribute('width', '4');
    bar.setAttribute('height', String(n.h));
    bar.setAttribute('rx', '2');
    bar.setAttribute('fill', n.color);

    const title = document.createElementNS(SVG_NS, 'text');
    title.setAttribute('class', 'graph-node-title');
    title.setAttribute('x', '12');
    title.setAttribute('y', '19');
    title.textContent = n.title;

    const sub = document.createElementNS(SVG_NS, 'text');
    sub.setAttribute('class', 'graph-node-sub');
    sub.setAttribute('x', '12');
    sub.setAttribute('y', '34');
    sub.textContent = n.sub.length > 32 ? n.sub.slice(0, 31) + '…' : n.sub;

    g.appendChild(rect);
    g.appendChild(bar);
    g.appendChild(title);
    g.appendChild(sub);

    g.addEventListener('mouseenter', () => {
      if (!graphState.selectedId) highlightGraphSelection(n.id);
    });
    g.addEventListener('mouseleave', () => {
      highlightGraphSelection(graphState.selectedId);
    });

    // Arrastrar nodo o seleccionarlo con clic
    g.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      const startX = ev.clientX;
      const startY = ev.clientY;
      const origX = n.x;
      const origY = n.y;
      let moved = false;

      const onMove = (mev) => {
        const dx = (mev.clientX - startX) / graphState.transform.k;
        const dy = (mev.clientY - startY) / graphState.transform.k;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        if (!moved) return;
        n.x = origX + dx;
        n.y = origY + dy;
        g.setAttribute('transform', `translate(${n.x}, ${n.y})`);
        for (const ee of edgeEls) {
          if (ee.source === n.id || ee.target === n.id) {
            const s = graphState.nodeMap.get(ee.source);
            const t = graphState.nodeMap.get(ee.target);
            if (s && t) ee.el.setAttribute('d', computeEdgePath(s, t));
          }
        }
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (!moved) {
          selectGraphNode(n.id);
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    nodesLayer.appendChild(g);
  }

  updateGraphLegend();
  fitGraphToView();
  if (graphState.selectedId && graphState.nodeMap.has(graphState.selectedId)) {
    highlightGraphSelection(graphState.selectedId);
  }
}

function askAgentAboutGraph(promptText) {
  switchView('chat');
  const input = $('#chat-input');
  if (input) {
    input.value = promptText;
    input.focus();
  }
}

function renderGraphInspectorForNode(nodeId) {
  const panel = $('#graph-inspector');
  if (!panel || !graphState.payload) return;

  const fileObj = (graphState.payload.files || []).find((f) => f.path === nodeId);
  if (fileObj) {
    const importedBy = (graphState.payload.fileEdges || [])
      .filter((e) => e.target === fileObj.path)
      .map((e) => e.source);

    panel.innerHTML = '';
    const hdr = document.createElement('div');
    hdr.className = 'gi-header';
    hdr.innerHTML = `
      <span class="gi-kind">Archivo</span>
      <div class="gi-title">${escapeHtml(fileObj.path.split('/').pop() || fileObj.path)}</div>
      <div class="gi-path">${escapeHtml(fileObj.path)}</div>
    `;
    panel.appendChild(hdr);

    const actions = document.createElement('div');
    actions.className = 'gi-actions';
    const askBtn = document.createElement('button');
    askBtn.className = 'btn ghost btn-sm';
    askBtn.textContent = 'Explicar en chat';
    askBtn.addEventListener('click', () =>
      askAgentAboutGraph(`Explícame qué hace el archivo @${fileObj.path} y cómo se conecta con el resto del proyecto.`)
    );
    actions.appendChild(askBtn);
    panel.appendChild(actions);

    const addChipSection = (title, items, onClickItem) => {
      const sec = document.createElement('div');
      sec.className = 'gi-section';
      const t = document.createElement('div');
      t.className = 'gi-section-title';
      t.textContent = `${title} (${items.length})`;
      sec.appendChild(t);
      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'gi-path';
        empty.textContent = 'Ninguno';
        sec.appendChild(empty);
      } else {
        const wrap = document.createElement('div');
        wrap.className = 'gi-chip-list';
        for (const item of items) {
          const btn = document.createElement('button');
          btn.className = 'gi-chip';
          btn.textContent = typeof item === 'string' ? item : item.label;
          btn.title = typeof item === 'string' ? item : item.title || item.label;
          btn.addEventListener('click', () => onClickItem(typeof item === 'string' ? item : item.value));
          wrap.appendChild(btn);
        }
        sec.appendChild(wrap);
      }
      panel.appendChild(sec);
    };

    addChipSection('Importado por', importedBy, (p) => selectGraphNode(p));
    addChipSection('Importa a', fileObj.resolvedImports || [], (p) => selectGraphNode(p));
    addChipSection(
      'Símbolos definidos',
      (fileObj.symbols || []).map((s) => ({ label: `${s.name} :${s.line}`, value: s.name, title: `${s.kind} ${s.name}` })),
      (symName) => {
        if ($('#graph-search-input')) $('#graph-search-input').value = symName;
        traceGraphFlow(symName);
      }
    );
    return;
  }

  const symObj = (graphState.payload.symbols || []).find((s) => s.name === nodeId);
  if (symObj) {
    panel.innerHTML = '';
    const hdr = document.createElement('div');
    hdr.className = 'gi-header';
    hdr.innerHTML = `
      <span class="gi-kind">${escapeHtml(symObj.kind)}</span>
      <div class="gi-title">${escapeHtml(symObj.name)}${symObj.params ? `(${escapeHtml(symObj.params.join(', '))})` : ''}</div>
      <div class="gi-path">${escapeHtml(symObj.file)}:${symObj.line}</div>
    `;
    panel.appendChild(hdr);

    const actions = document.createElement('div');
    actions.className = 'gi-actions';

    const traceBtn = document.createElement('button');
    traceBtn.className = 'btn primary btn-sm';
    traceBtn.textContent = 'Trazar flujo';
    traceBtn.addEventListener('click', () => {
      if ($('#graph-search-input')) $('#graph-search-input').value = symObj.name;
      traceGraphFlow(symObj.name);
    });

    const askBtn = document.createElement('button');
    askBtn.className = 'btn ghost btn-sm';
    askBtn.textContent = 'Explicar en chat';
    askBtn.addEventListener('click', () =>
      askAgentAboutGraph(`Explícame paso a paso cómo funciona "${symObj.name}" (${symObj.file}:${symObj.line}) y por dónde pasa su flujo.`)
    );

    actions.appendChild(traceBtn);
    actions.appendChild(askBtn);
    panel.appendChild(actions);

    const addSymSection = (title, list) => {
      const sec = document.createElement('div');
      sec.className = 'gi-section';
      const t = document.createElement('div');
      t.className = 'gi-section-title';
      t.textContent = `${title} (${list.length})`;
      sec.appendChild(t);
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'gi-path';
        empty.textContent = 'Ninguno detectado';
        sec.appendChild(empty);
      } else {
        const wrap = document.createElement('div');
        wrap.className = 'gi-chip-list';
        for (const name of list) {
          const btn = document.createElement('button');
          btn.className = 'gi-chip';
          btn.textContent = name;
          btn.addEventListener('click', () => {
            if (graphState.nodeMap.has(name)) {
              selectGraphNode(name);
            } else {
              if ($('#graph-search-input')) $('#graph-search-input').value = name;
              traceGraphFlow(name);
            }
          });
          wrap.appendChild(btn);
        }
        sec.appendChild(wrap);
      }
      panel.appendChild(sec);
    };

    addSymSection('Quién la llama (Callers)', symObj.callers || []);
    addSymSection('A quién llama (Callees)', symObj.callees || []);
  }
}

function renderGraphInspectorForTrace(trace) {
  const panel = $('#graph-inspector');
  if (!panel) return;
  panel.innerHTML = '';

  const hdr = document.createElement('div');
  hdr.className = 'gi-header';
  hdr.innerHTML = `
    <span class="gi-kind">Traza de flujo</span>
    <div class="gi-title">"${escapeHtml(trace.query)}"</div>
    <div class="gi-path">${trace.nodes.length} nodos · ${trace.edges.length} conexiones · ${trace.involvedFiles.length} archivos</div>
  `;
  panel.appendChild(hdr);

  const actions = document.createElement('div');
  actions.className = 'gi-actions';
  const askBtn = document.createElement('button');
  askBtn.className = 'btn ghost btn-sm';
  askBtn.textContent = 'Explicar este flujo en chat';
  askBtn.addEventListener('click', () =>
    askAgentAboutGraph(
      `Explícame en detalle el flujo de "${trace.query}" en este proyecto. Archivos involucrados: ${trace.involvedFiles.slice(0, 8).join(', ')}.`
    )
  );
  actions.appendChild(askBtn);
  panel.appendChild(actions);

  // Archivos involucrados
  const filesSec = document.createElement('div');
  filesSec.className = 'gi-section';
  const ft = document.createElement('div');
  ft.className = 'gi-section-title';
  ft.textContent = `Archivos por donde pasa (${trace.involvedFiles.length})`;
  filesSec.appendChild(ft);
  const fWrap = document.createElement('div');
  fWrap.className = 'gi-chip-list';
  for (const f of trace.involvedFiles) {
    const btn = document.createElement('button');
    btn.className = 'gi-chip';
    btn.textContent = f;
    btn.title = f;
    btn.addEventListener('click', () => {
      setGraphMode('files');
      setTimeout(() => selectGraphNode(f), 50);
    });
    fWrap.appendChild(btn);
  }
  filesSec.appendChild(fWrap);
  panel.appendChild(filesSec);

  // Rutas paso a paso
  const pathSec = document.createElement('div');
  pathSec.className = 'gi-section';
  const pt = document.createElement('div');
  pt.className = 'gi-section-title';
  pt.textContent = `Rutas de ejecución (${trace.paths.length})`;
  pathSec.appendChild(pt);

  if (!trace.paths.length) {
    const empty = document.createElement('div');
    empty.className = 'gi-path';
    empty.textContent = 'No se detectaron cadenas de llamadas para este término.';
    pathSec.appendChild(empty);
  } else {
    for (const chain of trace.paths.slice(0, 12)) {
      const box = document.createElement('div');
      box.className = 'gi-chain';
      chain.forEach((step, idx) => {
        if (idx > 0) {
          const arr = document.createElement('span');
          arr.className = 'gi-chain-arrow';
          arr.textContent = '→';
          box.appendChild(arr);
        }
        const sp = document.createElement('span');
        sp.className = 'gi-chain-step';
        sp.textContent = step;
        sp.addEventListener('click', () => selectGraphNode(step));
        box.appendChild(sp);
      });
      pathSec.appendChild(box);
    }
  }
  panel.appendChild(pathSec);
}

function selectGraphNode(nodeId) {
  graphState.selectedId = nodeId;
  highlightGraphSelection(nodeId);
  renderGraphInspectorForNode(nodeId);
}

function setGraphMode(mode) {
  graphState.mode = mode;
  graphState.selectedId = null;
  $$('.graph-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.graphMode === mode));

  if (!graphState.payload) return;

  if (mode === 'files') {
    const { nodes, edges } = buildFilesLayout(graphState.payload);
    graphState.nodes = nodes;
    graphState.edges = edges;
    setGraphOverlay(nodes.length ? '' : 'No hay archivos indexados. Pulsa "Sincronizar".');
    renderGraphCanvas();
  } else if (mode === 'symbols') {
    const { nodes, edges } = buildSymbolsLayout(graphState.payload);
    graphState.nodes = nodes;
    graphState.edges = edges;
    setGraphOverlay(nodes.length ? '' : 'No se encontraron funciones o clases indexadas.');
    renderGraphCanvas();
  } else if (mode === 'flow') {
    if (graphState.trace && graphState.trace.nodes.length) {
      const { nodes, edges } = buildFlowLayout(graphState.trace);
      graphState.nodes = nodes;
      graphState.edges = edges;
      setGraphOverlay('');
      renderGraphCanvas();
      renderGraphInspectorForTrace(graphState.trace);
    } else {
      graphState.nodes = [];
      graphState.edges = [];
      renderGraphCanvas();
      setGraphOverlay('Escribe una función o proceso (ej: login, auth, sendPrompt) y pulsa "Trazar flujo".');
    }
  }
}

async function traceGraphFlow(query) {
  const q = (query || $('#graph-search-input')?.value || '').trim();
  if (!q) {
    showToast('Escribe una función o tema para trazar (ej: login)', 'warn');
    return;
  }
  const dd = $('#graph-search-results');
  if (dd) dd.hidden = true;

  if (!graphState.payload) {
    await loadGraphView(false);
  }

  const depth = $('#graph-depth-select')?.value || '4';
  const sid = state.currentSessionId ? `&sessionId=${encodeURIComponent(state.currentSessionId)}` : '';
  setGraphOverlay(`Trazando flujo para "${q}"…`);

  const { data } = await api(`/api/graph/trace?q=${encodeURIComponent(q)}&depth=${encodeURIComponent(depth)}${sid}`);
  if (!data || !data.ok) {
    setGraphOverlay(`Error al trazar: ${data?.error || 'desconocido'}`);
    return;
  }

  graphState.trace = data;
  graphState.mode = 'flow';
  graphState.selectedId = null;
  $$('.graph-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.graphMode === 'flow'));

  if (!data.nodes || !data.nodes.length) {
    graphState.nodes = [];
    graphState.edges = [];
    renderGraphCanvas();
    setGraphOverlay(`No se encontraron símbolos relacionados con "${q}". Prueba pulsar "↻ Sincronizar" o buscar otro nombre.`);
    renderGraphInspectorForTrace(data);
    return;
  }

  const { nodes, edges } = buildFlowLayout(data);
  graphState.nodes = nodes;
  graphState.edges = edges;
  setGraphOverlay('');
  renderGraphCanvas();
  renderGraphInspectorForTrace(data);
}

async function loadGraphView(forceSync = false) {
  const currentWorkdir = $('#sys-workdir')?.textContent?.trim() || '';
  if (!forceSync && graphState.payload && graphState.loadedWorkdir === currentWorkdir) {
    return;
  }

  const statsEl = $('#graph-stats');
  if (statsEl) statsEl.textContent = forceSync ? 'Sincronizando proyecto…' : 'Cargando grafo…';
  setGraphOverlay(forceSync ? 'Re-escaneando todos los archivos del proyecto…' : 'Cargando CodeGraph…');

  const params = new URLSearchParams();
  if (state.currentSessionId) params.set('sessionId', state.currentSessionId);
  if (forceSync) params.set('sync', '1');

  const { data } = await api(`/api/graph?${params.toString()}`);
  if (!data || !data.ok) {
    setGraphOverlay(`No se pudo cargar el grafo: ${data?.error || 'Error interno'}`);
    if (statsEl) statsEl.textContent = 'Error';
    return;
  }

  graphState.payload = data;
  graphState.loadedWorkdir = currentWorkdir;

  if (statsEl) {
    const s = data.stats || {};
    statsEl.textContent = `${data.projectName || 'Proyecto'} · ${s.files || 0} archivos · ${s.symbols || 0} símbolos · ${(s.fileEdges || 0) + (s.callEdges || 0)} conexiones`;
  }

  if (forceSync) {
    showToast('CodeGraph sincronizado con los archivos actuales', 'success');
  }

  setGraphMode(graphState.mode === 'flow' && !graphState.trace ? 'files' : graphState.mode);
}

function initGraphView() {
  if (graphState.initialized) return;
  graphState.initialized = true;

  $$('.graph-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setGraphMode(btn.dataset.graphMode));
  });

  $('#btn-graph-sync')?.addEventListener('click', () => loadGraphView(true));
  $('#btn-graph-trace')?.addEventListener('click', () => traceGraphFlow());

  $('#btn-graph-zoom-in')?.addEventListener('click', () => {
    graphState.transform.k = Math.min(2.4, graphState.transform.k * 1.2);
    applyGraphTransform();
  });
  $('#btn-graph-zoom-out')?.addEventListener('click', () => {
    graphState.transform.k = Math.max(0.18, graphState.transform.k / 1.2);
    applyGraphTransform();
  });
  $('#btn-graph-fit')?.addEventListener('click', () => fitGraphToView());

  // Pan & Wheel zoom sobre el lienzo SVG
  const stage = $('#graph-stage-wrap');
  if (stage) {
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const rect = stage.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const oldK = graphState.transform.k;
      const newK = Math.min(2.5, Math.max(0.18, oldK * factor));
      graphState.transform.x = mx - (mx - graphState.transform.x) * (newK / oldK);
      graphState.transform.y = my - (my - graphState.transform.y) * (newK / oldK);
      graphState.transform.k = newK;
      applyGraphTransform();
    }, { passive: false });

    stage.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('.graph-node')) return;
      stage.classList.add('panning');
      const startX = e.clientX;
      const startY = e.clientY;
      const origX = graphState.transform.x;
      const origY = graphState.transform.y;
      let moved = false;

      const onMove = (mev) => {
        const dx = mev.clientX - startX;
        const dy = mev.clientY - startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        graphState.transform.x = origX + dx;
        graphState.transform.y = origY + dy;
        applyGraphTransform();
      };
      const onUp = () => {
        stage.classList.remove('panning');
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (!moved) {
          graphState.selectedId = null;
          highlightGraphSelection(null);
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  // Buscador con autocompletado de archivos y funciones
  const searchInput = $('#graph-search-input');
  const dropdown = $('#graph-search-results');
  if (searchInput && dropdown) {
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      if (!q || !graphState.payload) {
        dropdown.hidden = true;
        return;
      }

      const symMatches = (graphState.payload.symbols || [])
        .filter((s) => s.name.toLowerCase().includes(q))
        .slice(0, 10)
        .map((s) => ({ type: 'symbol', kind: s.kind, name: s.name, detail: `${s.file}:${s.line}` }));

      const fileMatches = (graphState.payload.files || [])
        .filter((f) => f.path.toLowerCase().includes(q))
        .slice(0, 6)
        .map((f) => ({ type: 'file', kind: 'file', name: f.path.split('/').pop() || f.path, fullPath: f.path, detail: f.path }));

      const combined = [...symMatches, ...fileMatches];
      if (!combined.length) {
        dropdown.hidden = true;
        return;
      }

      dropdown.innerHTML = '';
      for (const item of combined) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'graph-search-item';
        btn.innerHTML = `
          <span class="graph-search-item-left">
            <span class="graph-search-kind">${escapeHtml(item.kind)}</span>
            <span class="graph-search-name">${escapeHtml(item.name)}</span>
          </span>
          <span class="graph-search-file">${escapeHtml(item.detail)}</span>
        `;
        btn.addEventListener('click', () => {
          dropdown.hidden = true;
          if (item.type === 'file') {
            setGraphMode('files');
            setTimeout(() => selectGraphNode(item.fullPath), 40);
          } else {
            searchInput.value = item.name;
            traceGraphFlow(item.name);
          }
        });
        dropdown.appendChild(btn);
      }
      dropdown.hidden = false;
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        dropdown.hidden = true;
        traceGraphFlow(searchInput.value);
      } else if (e.key === 'Escape') {
        dropdown.hidden = true;
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.graph-search-box')) dropdown.hidden = true;
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  initLayoutToggles();
  initMentionAutocomplete();
  initGraphView();
  init();
});
