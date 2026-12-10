// A Központ beállításai környezeti változókból (a server/.env fájlból is).
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const envFile = process.env.LUNARYA_ENV_FILE || path.join(root, '.env');
if (fs.existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
const env = process.env;

function bool(v, def) {
  if (v === undefined || v === '') return def;
  return ['1', 'true', 'yes', 'igen', 'on'].includes(String(v).toLowerCase());
}

function list(v) {
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** TEBEX_PACKAGES: "csomagazonosító:kredit,csomagazonosító:kredit" */
function packages(v) {
  const out = new Map();
  for (const item of list(v)) {
    const [id, credits] = item.split(':').map((s) => s.trim());
    if (/^\d+$/.test(id) && /^\d+$/.test(credits)) out.set(Number(id), Number(credits));
  }
  return out;
}

const publicUrl = (env.PUBLIC_URL || 'http://localhost:8080').replace(/\/+$/, '');
// A különálló nyilvános weboldal (lunarya.hu) – onnan a hírek, a szerverállapot és a bolt kínálata
// is lekérhető (CORS), és ha a játékos be van lépve a Központba, a weboldal fejléce is mutatja.
const websiteUrl = (env.WEBSITE_URL || '').replace(/\/+$/, '');

function origins(v, fallback) {
  const out = new Set();
  for (const item of [...list(v), ...(fallback ? [fallback] : [])]) {
    try {
      out.add(new URL(item).origin);
    } catch {
      /* hibás cím: kihagyjuk */
    }
  }
  return [...out];
}

function hosts(originList, exclude) {
  const skip = new URL(exclude).hostname;
  return [...new Set(originList.map((o) => new URL(o).hostname))].filter((h) => h !== skip);
}

export const config = {
  root,
  // A Pterodactyl-panel a kiosztott portot SERVER_PORT-ban adja át
  port: Number(env.SERVER_PORT || env.PORT || 8080),
  host: env.HOST || '0.0.0.0',
  publicUrl,
  websiteUrl,
  corsOrigins: origins(env.CORS_ORIGINS, websiteUrl),
  dataDir: path.resolve(root, env.DATA_DIR || 'data'),
  webDist: path.resolve(root, env.WEB_DIST || '../web/dist'),
  // A nyilvános weboldalt (weboldal/dist) is kiszolgálhatja ugyanez a folyamat a weboldal
  // címein (WEBSITE_URL, CORS_ORIGINS) – így nem kell külön webszerver (pl. a panelen).
  websiteDist: path.resolve(root, env.WEBSITE_DIST || '../../weboldal/dist'),
  websiteHosts: bool(env.SERVE_WEBSITE, true) ? hosts(origins(env.CORS_ORIGINS, websiteUrl), publicUrl) : [],
  cookieSecure: bool(env.COOKIE_SECURE, publicUrl.startsWith('https://')),
  trustProxy: env.TRUST_PROXY || 'loopback',
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT || 587),
    secure: bool(env.SMTP_SECURE, false),
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
  },
  mailFrom: env.MAIL_FROM || 'Lunarya <noreply@lunarya.hu>',
  requireEmailVerification: bool(env.REQUIRE_EMAIL_VERIFICATION, Boolean(env.SMTP_HOST)),
  // A Minecraft-szerver pluginjainak kulcsai (X-Server-Key fejléc).
  serverKeys: list(env.SERVER_API_KEYS),
  tebex: {
    publicToken: env.TEBEX_PUBLIC_TOKEN || '',
    webhookSecret: env.TEBEX_WEBHOOK_SECRET || '',
    packages: packages(env.TEBEX_PACKAGES),
    api: (env.TEBEX_API || 'https://headless.tebex.io').replace(/\/+$/, ''),
  },
  launcher: {
    // Ha nincs kiadás feltöltve a Központba, a GitHub legfrissebb kiadását ajánlja.
    githubRepo: env.GITHUB_REPO || '',
    asset: env.LAUNCHER_ASSET || 'LunaryaLauncher.exe',
  },
  site: {
    // A telepítő (LunaryaSetup.exe) letöltési címe a Letöltés oldalon
    downloadUrl: env.DOWNLOAD_URL || (env.GITHUB_REPO ? `https://github.com/${env.GITHUB_REPO}/releases/latest/download/LunaryaSetup.exe` : ''),
    discordUrl: env.DISCORD_INVITE || '',
  },
  minecraft: {
    host: env.MC_HOST || 'node.solaryn.hu',
    port: Number(env.MC_PORT || 25590),
  },
  sessionDays: { web: 30, launcher: 90 },
  renameCooldownDays: Number(env.RENAME_COOLDOWN_DAYS || 30),
};

export function isProduction() {
  return env.NODE_ENV === 'production';
}
