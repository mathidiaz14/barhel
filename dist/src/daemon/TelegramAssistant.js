import fs from 'node:fs';
import path from 'node:path';
import { DriverFactory } from '../drivers/DriverFactory.js';
import { ProgressSupervisor } from '../engine/ProgressSupervisor.js';
import { HistoryManager } from '../utils/history.js';
import { ConfigManager } from '../utils/config.js';
import { getSessionBasePath } from '../utils/session.js';
import { MemoryStore } from '../utils/MemoryStore.js';
import { logger } from '../utils/logger.js';
import { EventBus } from '../web/EventBus.js';
const MAX_HISTORY = 30;
const TELEGRAM_MSG_LIMIT = 3900;
export class TelegramAssistant {
    sessionManager;
    driver = null;
    driverProviderId = '';
    isPolling = false;
    pollAbort = null;
    lastUpdateId = 0;
    token = '';
    allowedChatIds = new Set();
    providerId = '';
    botUsername;
    lastError;
    history = [];
    unsubscribeBus = null;
    busy = false;
    constructor(sessionManager) {
        this.sessionManager = sessionManager;
        this.history = this.loadHistory();
    }
    getHistoryFile() {
        const dir = getSessionBasePath();
        if (!fs.existsSync(dir))
            fs.mkdirSync(dir, { recursive: true });
        return path.join(dir, 'telegram-history.json');
    }
    loadHistory() {
        try {
            const p = this.getHistoryFile();
            if (fs.existsSync(p)) {
                const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
                if (Array.isArray(parsed))
                    return parsed.slice(-MAX_HISTORY);
            }
        }
        catch {
            // ignorar
        }
        return [];
    }
    saveHistory() {
        try {
            fs.writeFileSync(this.getHistoryFile(), JSON.stringify(this.history.slice(-MAX_HISTORY), null, 2), 'utf-8');
        }
        catch {
            // ignorar
        }
    }
    getStatus() {
        const cfg = ConfigManager.loadConfig();
        const token = (this.token || cfg?.telegramToken || '').trim();
        const provider = this.providerId || cfg?.telegramProvider || cfg?.leader || 'deepseek';
        const chatId = cfg?.telegramChatId || [...this.allowedChatIds][0]?.toString() || '';
        return {
            running: this.isPolling,
            configured: token.length > 0,
            enabled: cfg?.telegramEnabled ?? true,
            provider,
            chatId,
            botUsername: this.botUsername,
            lastError: this.lastError,
            historyCount: this.history.length,
        };
    }
    async startFromConfig() {
        const cfg = ConfigManager.loadConfig();
        if (!cfg?.telegramToken || !cfg.telegramToken.trim()) {
            return this.getStatus();
        }
        if (cfg.telegramEnabled === false) {
            return this.getStatus();
        }
        const allowed = [];
        if (cfg.telegramChatId && !isNaN(Number(cfg.telegramChatId))) {
            allowed.push(Number(cfg.telegramChatId));
        }
        if (Array.isArray(cfg.allowedChatIds)) {
            for (const id of cfg.allowedChatIds) {
                if (typeof id === 'number' && !allowed.includes(id))
                    allowed.push(id);
            }
        }
        const provider = cfg.telegramProvider || cfg.leader || 'deepseek';
        await this.start(cfg.telegramToken.trim(), provider, allowed);
        return this.getStatus();
    }
    async start(token, providerId, allowedChatIds = []) {
        if (this.isPolling) {
            await this.stop();
        }
        this.token = token.trim();
        this.providerId = providerId.trim() || 'deepseek';
        this.allowedChatIds = new Set(allowedChatIds);
        this.lastError = undefined;
        // Validar token con getMe antes de arrancar polling
        try {
            const meRes = await fetch(`https://api.telegram.org/bot${this.token}/getMe`, {
                signal: AbortSignal.timeout(8000),
            });
            const meData = (await meRes.json());
            if (!meData.ok) {
                this.lastError = meData.description || `Token inválido (HTTP ${meRes.status})`;
                throw new Error(this.lastError);
            }
            this.botUsername = meData.result?.username;
        }
        catch (err) {
            this.lastError = err?.message || String(err);
            logger.warn(`No se pudo iniciar bot de Telegram: ${this.lastError}`);
            return;
        }
        this.isPolling = true;
        this.pollAbort = new AbortController();
        // Notificar finalizaciones/errores relevantes de sesiones en curso
        this.unsubscribeBus = EventBus.subscribe((msg) => {
            if (!this.isPolling || this.allowedChatIds.size === 0)
                return;
            if (msg.type === 'finish' && msg.payload.summary) {
                const sess = HistoryManager.getSession(msg.sessionId);
                const title = sess?.title || msg.sessionId;
                const preview = String(msg.payload.summary).slice(0, 700);
                void this.broadcast(`✅ Sesión "${title}" finalizó:\n\n${preview}`);
            }
            else if (msg.type === 'error' && msg.payload.message) {
                const sess = HistoryManager.getSession(msg.sessionId);
                const title = sess?.title || msg.sessionId;
                void this.broadcast(`⚠️ Error en sesión "${title}": ${msg.payload.message}`);
            }
        });
        logger.success(`Telegram Assistant activo (@${this.botUsername || 'bot'}) usando [${this.providerId}].`);
        // Bucle de polling en segundo plano sin bloquear el arranque del servidor
        void this.pollLoop();
    }
    async stop() {
        this.isPolling = false;
        if (this.pollAbort) {
            this.pollAbort.abort();
            this.pollAbort = null;
        }
        if (this.unsubscribeBus) {
            this.unsubscribeBus();
            this.unsubscribeBus = null;
        }
        if (this.driver) {
            await this.driver.close().catch(() => { });
            this.driver = null;
            this.driverProviderId = '';
        }
    }
    async sendTestMessage(targetChatId) {
        const cfg = ConfigManager.loadConfig();
        const token = (this.token || cfg?.telegramToken || '').trim();
        const rawId = targetChatId || cfg?.telegramChatId || [...this.allowedChatIds][0]?.toString() || '';
        if (!token)
            return { ok: false, error: 'Configura primero el Bot Token.' };
        if (!rawId || isNaN(Number(rawId))) {
            return { ok: false, error: 'Falta Chat ID. Escribe /start a tu bot en Telegram para vincularlo automáticamente.' };
        }
        const sent = await this.sendMessage(Number(rawId), `✅ Conexión verificada con Barhel (${this.providerId || cfg?.telegramProvider || cfg?.leader || 'deepseek'}). Ya puedes preguntarme sobre tus sesiones o darme instrucciones desde aquí.`);
        return sent ? { ok: true } : { ok: false, error: 'Telegram API rechazó el envío.' };
    }
    async pollLoop() {
        while (this.isPolling) {
            try {
                await this.pollOnce();
            }
            catch (err) {
                if (!this.isPolling)
                    break;
                const msg = err?.message || String(err);
                if (!msg.includes('abort')) {
                    this.lastError = msg;
                    logger.warn(`Error en Telegram polling: ${msg}. Reintentando en 5s...`);
                    await new Promise((r) => setTimeout(r, 5000));
                }
            }
        }
    }
    async pollOnce() {
        const url = `https://api.telegram.org/bot${this.token}/getUpdates?offset=${this.lastUpdateId + 1}&timeout=25`;
        const res = await fetch(url, { signal: this.pollAbort?.signal });
        if (!res.ok)
            throw new Error(`HTTP ${res.status}`);
        const data = (await res.json());
        if (!data.ok || !Array.isArray(data.result))
            return;
        this.lastError = undefined;
        for (const update of data.result) {
            this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
            if (update.message?.text) {
                await this.handleIncomingMessage(update.message.chat.id, update.message.text.trim());
            }
        }
    }
    /**
     * Construye un snapshot compacto con el estado vivo de todas las sesiones, tareas y progreso de Barhel
     */
    buildLiveContextSnapshot() {
        const activeSessions = this.sessionManager.getActiveSessions();
        const recentHistory = HistoryManager.listSessions().slice(0, 8);
        const prog = ProgressSupervisor.getSnapshot();
        const activeLines = activeSessions.length > 0
            ? activeSessions.map((s) => {
                const snap = EventBus.getSnapshot(s.sessionId);
                const todos = snap?.todos || [];
                const done = todos.filter((t) => t.status === 'completed').length;
                const inProg = todos.find((t) => t.status === 'in_progress')?.task;
                return `- [${s.sessionId}] "${s.title}" | workdir: ${s.workdir} | líder: ${s.leader} | estado: ${s.turnRunning ? 'EJECUTANDO' : 'INACTIVA'} | turnos: ${s.turnsCount} | tareas: ${done}/${todos.length}${inProg ? ` (actual: "${inProg}")` : ''}`;
            })
            : ['(Ninguna sesión activa en memoria)'];
        const recentLines = recentHistory.length > 0
            ? recentHistory.map((s) => {
                const lastTurn = s.turns[s.turns.length - 1];
                const lastSummary = (lastTurn?.summary || s.summary || '').replace(/\s+/g, ' ').slice(0, 220);
                const lastPrompt = (lastTurn?.prompt || '').replace(/\s+/g, ' ').slice(0, 100);
                const todos = s.todos || [];
                const done = todos.filter((t) => t.status === 'completed').length;
                return `- [${s.id}] "${s.title}" (${s.workdir}) | turnos: ${s.turns.length} | tareas: ${done}/${todos.length} | actualizado: ${s.updatedAt}\n  Último pedido: "${lastPrompt}"\n  Último resultado: ${lastSummary || '(sin resumen)'}`;
            })
            : ['(Sin sesiones guardadas todavía)'];
        const activeWorkdir = activeSessions[0]?.workdir || recentHistory[0]?.workdir;
        const memories = activeWorkdir ? MemoryStore.list(activeWorkdir).slice(-5) : [];
        const memLines = memories.length > 0 ? memories.map((m) => `- ${m.fact}`).join('\n') : '(ninguna)';
        return [
            `=== ESTADO EN VIVO DE BARHEL (${new Date().toISOString()}) ===`,
            `PROGRESO GLOBAL: ${prog.overallPercentage}% (${prog.completedTodos}/${prog.totalTodos} tareas)`,
            '',
            'SESIONES ACTIVAS EN MEMORIA:',
            ...activeLines,
            '',
            'SESIONES RECIENTES EN DISCO:',
            ...recentLines,
            '',
            'MEMORIA RECIENTE DEL PROYECTO:',
            memLines,
            '==========================================',
        ].join('\n');
    }
    async handleIncomingMessage(chatId, text) {
        // Autorización
        if (this.allowedChatIds.size > 0 && !this.allowedChatIds.has(chatId)) {
            const denied = '⛔ Acceso denegado. Agrega tu Chat ID en Ajustes → Telegram de Barhel.';
            await this.sendMessage(chatId, denied);
            return denied;
        }
        // Auto-vincular primer chat si no había ninguno configurado
        if (this.allowedChatIds.size === 0) {
            this.allowedChatIds.add(chatId);
            const cfg = ConfigManager.loadConfig() || { leader: 'deepseek', workers: [] };
            cfg.telegramChatId = String(chatId);
            ConfigManager.saveConfig(cfg);
            await this.sendMessage(chatId, `🔐 Chat vinculado automáticamente (ID: ${chatId}).`);
        }
        // Comandos rápidos sin LLM
        if (text === '/start' || text === '/help') {
            const help = [
                `🤖 Barhel Assistant (@${this.botUsername || 'telegram'})`,
                `Modelo activo: ${this.providerId}`,
                '',
                'Puedes hablarme de forma natural para preguntar por cualquier sesión, avance o pedir que ejecute algo.',
                '',
                'Comandos rápidos:',
                '/status — Estado actual y sesiones activas',
                '/sessions — Últimas sesiones guardadas',
                '/send <id> <mensaje> — Enviar tarea a una sesión',
                '/stop [id] — Detener sesión en ejecución',
                '/reset — Limpiar conversación de Telegram',
            ].join('\n');
            await this.sendMessage(chatId, help);
            return help;
        }
        if (text === '/status') {
            const snap = this.buildLiveContextSnapshot();
            await this.sendMessage(chatId, snap);
            return snap;
        }
        if (text === '/sessions') {
            const list = HistoryManager.listSessions().slice(0, 10);
            const out = list.length > 0
                ? list
                    .map((s, i) => `${i + 1}. [${s.id}] ${s.title}\n   ${s.workdir} · ${s.turns.length} turnos`)
                    .join('\n\n')
                : 'No hay sesiones guardadas.';
            await this.sendMessage(chatId, out);
            return out;
        }
        if (text === '/reset') {
            this.history = [];
            this.saveHistory();
            const msg = '🧹 Conversación de Telegram reiniciada.';
            await this.sendMessage(chatId, msg);
            return msg;
        }
        if (text.startsWith('/stop')) {
            const targetId = text.slice(5).trim() || this.sessionManager.getActiveSessions().find((s) => s.turnRunning)?.sessionId;
            if (!targetId) {
                const msg = 'No hay ninguna sesión ejecutándose en este momento.';
                await this.sendMessage(chatId, msg);
                return msg;
            }
            const res = await this.sessionManager.interrupt(targetId);
            const msg = res.ok ? `⏹ Sesión ${targetId} detenida.` : `No se pudo detener: ${res.message}`;
            await this.sendMessage(chatId, msg);
            return msg;
        }
        if (text.startsWith('/send ')) {
            const rest = text.slice(6).trim();
            const firstSpace = rest.indexOf(' ');
            if (firstSpace === -1) {
                const msg = 'Uso: /send <sessionId> <instrucción>';
                await this.sendMessage(chatId, msg);
                return msg;
            }
            const sessionId = rest.slice(0, firstSpace).trim();
            const prompt = rest.slice(firstSpace + 1).trim();
            const orch = this.sessionManager.getSession(sessionId);
            if (!orch) {
                const msg = `Sesión "${sessionId}" no encontrada.`;
                await this.sendMessage(chatId, msg);
                return msg;
            }
            void this.sessionManager.runTurn(sessionId, prompt);
            const msg = `🚀 Instrucción enviada a [${sessionId}] "${orch.getSessionTitle()}". Te avisaré cuando termine.`;
            await this.sendMessage(chatId, msg);
            return msg;
        }
        // Conversación libre con la LLM única de Telegram
        return await this.replyWithLLM(chatId, text);
    }
    async ensureDriver() {
        const cfg = ConfigManager.loadConfig();
        const desired = cfg?.telegramProvider || this.providerId || cfg?.leader || 'deepseek';
        if (!this.driver || this.driverProviderId !== desired) {
            if (this.driver) {
                await this.driver.close().catch(() => { });
            }
            this.driver = DriverFactory.createDriver(desired);
            this.driverProviderId = desired;
            await this.driver.init(true);
        }
        return this.driver;
    }
    buildAssistantPrompt(userMessage) {
        const liveContext = this.buildLiveContextSnapshot();
        const recentChat = this.history
            .slice(-12)
            .map((h) => `${h.role === 'user' ? 'USUARIO' : 'BARHEL'}: ${h.text}`)
            .join('\n');
        return `Eres Barhel, el asistente personal del usuario conectado por Telegram.
Tienes una conversación única y continua con el usuario y acceso en tiempo real al estado de todas sus sesiones de programación en Barhel.

${liveContext}

HISTORIAL RECIENTE DE ESTA CONVERSACIÓN EN TELEGRAM:
${recentChat || '(Inicio de conversación)'}

INSTRUCCIONES:
- Responde de forma clara, directa y natural en español (formato legible para Telegram, sin JSON crudo).
- Usa los datos reales del estado en vivo de arriba para responder sobre progreso, sesiones, tareas pendientes, errores o resultados.
- Si el usuario te pide EXPLÍCITAMENTE enviar una orden a una sesión, crear una nueva sesión o detener una sesión, responde normalmente y al final añade UNA sola línea con este marcador exacto:
  [[BARHEL_ACTION:{"type":"send_to_session","sessionId":"ID","prompt":"instrucción"}]]
  o [[BARHEL_ACTION:{"type":"interrupt_session","sessionId":"ID"}]]
  o [[BARHEL_ACTION:{"type":"create_session","workdir":"RUTA","prompt":"instrucción opcional"}]]
- Si solo está preguntando o conversando, NO incluyas ningún marcador [[BARHEL_ACTION:...]].

MENSAJE ACTUAL DEL USUARIO:
${userMessage}`;
    }
    async replyWithLLM(chatId, userMessage) {
        if (this.busy) {
            const waitMsg = '⏳ Todavía estoy respondiendo tu mensaje anterior, dame un segundo…';
            await this.sendMessage(chatId, waitMsg);
            return waitMsg;
        }
        this.busy = true;
        try {
            await this.sendTyping(chatId);
            const driver = await this.ensureDriver();
            const prompt = this.buildAssistantPrompt(userMessage);
            const rawReply = await driver.sendMessage(prompt);
            const { cleanReply, action } = this.extractControlAction(rawReply);
            let finalReply = cleanReply || 'Listo.';
            if (action) {
                const actionNote = await this.executeControlAction(action);
                if (actionNote) {
                    finalReply = `${finalReply}\n\n${actionNote}`;
                }
            }
            const now = new Date().toISOString();
            this.history.push({ role: 'user', text: userMessage, ts: now });
            this.history.push({ role: 'assistant', text: finalReply, ts: now });
            this.saveHistory();
            await this.sendMessage(chatId, finalReply);
            return finalReply;
        }
        catch (err) {
            const errMsg = `❌ No pude responder desde ${this.driverProviderId || this.providerId}: ${err?.message || err}`;
            await this.sendMessage(chatId, errMsg);
            return errMsg;
        }
        finally {
            this.busy = false;
        }
    }
    extractControlAction(raw) {
        const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        const match = withoutThink.match(/\[\[BARHEL_ACTION:(\{[\s\S]*?\})\]\]/);
        if (!match) {
            return { cleanReply: withoutThink, action: null };
        }
        const cleanReply = withoutThink.replace(match[0], '').trim();
        try {
            const parsed = JSON.parse(match[1]);
            return { cleanReply, action: parsed };
        }
        catch {
            return { cleanReply, action: null };
        }
    }
    async executeControlAction(action) {
        try {
            if (action.type === 'send_to_session' && action.sessionId && action.prompt) {
                const orch = this.sessionManager.getSession(action.sessionId);
                if (!orch)
                    return `⚠️ No encontré la sesión ${action.sessionId}.`;
                void this.sessionManager.runTurn(action.sessionId, action.prompt);
                return `🚀 Enviado a sesión [${action.sessionId}] ("${orch.getSessionTitle()}"). Te avisaré cuando termine.`;
            }
            if (action.type === 'interrupt_session' && action.sessionId) {
                const res = await this.sessionManager.interrupt(action.sessionId);
                return res.ok ? `⏹ Sesión ${action.sessionId} detenida.` : `⚠️ ${res.message}`;
            }
            if (action.type === 'create_session') {
                const created = await this.sessionManager.createSession({
                    workdir: action.workdir || process.cwd(),
                    resume: false,
                });
                if (created.error || !created.sessionId)
                    return `⚠️ ${created.error || 'No se pudo crear la sesión.'}`;
                if (action.prompt) {
                    void this.sessionManager.runTurn(created.sessionId, action.prompt);
                    return `🚀 Nueva sesión [${created.sessionId}] creada y ejecutando tu pedido.`;
                }
                return `✅ Nueva sesión [${created.sessionId}] creada.`;
            }
        }
        catch (err) {
            return `⚠️ Error ejecutando acción: ${err?.message || err}`;
        }
        return '';
    }
    async sendTyping(chatId) {
        if (!this.token)
            return;
        try {
            await fetch(`https://api.telegram.org/bot${this.token}/sendChatAction`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, action: 'typing' }),
            });
        }
        catch {
            // silencioso
        }
    }
    async sendMessage(chatId, text) {
        if (!this.token || !text)
            return false;
        const chunks = this.splitMessage(text, TELEGRAM_MSG_LIMIT);
        let allOk = true;
        for (const chunk of chunks) {
            try {
                const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: chatId, text: chunk }),
                });
                if (!res.ok)
                    allOk = false;
            }
            catch {
                allOk = false;
            }
        }
        return allOk;
    }
    async broadcast(text) {
        for (const chatId of this.allowedChatIds) {
            await this.sendMessage(chatId, text);
        }
    }
    splitMessage(text, limit) {
        if (text.length <= limit)
            return [text];
        const parts = [];
        let rest = text;
        while (rest.length > limit) {
            let cut = rest.lastIndexOf('\n', limit);
            if (cut < limit * 0.5)
                cut = limit;
            parts.push(rest.slice(0, cut));
            rest = rest.slice(cut).trimStart();
        }
        if (rest)
            parts.push(rest);
        return parts;
    }
}
//# sourceMappingURL=TelegramAssistant.js.map