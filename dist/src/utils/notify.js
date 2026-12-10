import { spawn } from 'node:child_process';
/**
 * Envía una notificación nativa de escritorio (Windows / macOS / Linux) sin bloquear el proceso.
 */
export function sendDesktopNotification(title, body) {
    const safeTitle = String(title || 'Barhel').replace(/[\r\n]+/g, ' ').slice(0, 80);
    const safeBody = String(body || 'Tarea completada.').replace(/[\r\n]+/g, ' ').slice(0, 220);
    try {
        if (process.platform === 'win32') {
            const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, "''");
            const psScript = `
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml('<toast><visual><binding template="ToastText02"><text id="1">${esc(safeTitle)}</text><text id="2">${esc(safeBody)}</text></binding></visual></toast>')
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Barhel').Show($toast)
`.trim();
            spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript], {
                detached: false,
                stdio: 'ignore',
                windowsHide: true,
            }).unref();
        }
        else if (process.platform === 'darwin') {
            const esc = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
            spawn('osascript', ['-e', `display notification "${esc(safeBody)}" with title "${esc(safeTitle)}"`], {
                detached: true,
                stdio: 'ignore',
            }).unref();
        }
        else {
            spawn('notify-send', [safeTitle, safeBody], {
                detached: true,
                stdio: 'ignore',
            }).unref();
        }
    }
    catch {
        // Best-effort: nunca romper la ejecución por una notificación
    }
}
//# sourceMappingURL=notify.js.map