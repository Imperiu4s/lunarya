// A Lunarya Központ indítása.
import { config, isProduction } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';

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

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
