// A Lunarya Központ indítása.
import { config, isProduction } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { runCommand } from './commands.js';
import { attachPlusSockets } from './plus.js';
import readline from 'node:readline';

openDb();
if (isProduction() && !config.publicUrl.startsWith('https://')) {
  console.warn('[figyelem] Élesben a PUBLIC_URL legyen https:// (a sütik csak így biztonságosak).');
}
if (!config.serverKeys.length) {
  console.warn('[figyelem] Nincs SERVER_API_KEYS: a Minecraft-szerver pluginjai nem tudnak csatlakozni.');
}

const app = createApp();
const server = app.listen(config.port, config.host, () => {
  console.log(`Lunarya Központ fut: ${config.publicUrl} (port ${config.port})`);
});
// a kliens barát- és partirendszerének élő értesítései
attachPlusSockets(server);

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, shutdown);

// Konzolparancsok (pl. a Pterodactyl-panel Console fülén): admin <név>, server-key, help …
if (!process.stdin.destroyed) {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    const [cmd, ...args] = line.trim().split(/\s+/);
    if (!cmd) return;
    if (['stop', 'exit', 'end'].includes(cmd.toLowerCase())) {
      console.log('Leállítás…');
      shutdown();
      return;
    }
    try {
      console.log(runCommand(cmd, args));
    } catch (e) {
      console.log(`[hiba] ${e.message}`);
    }
  });
  rl.on('error', () => {});
}
