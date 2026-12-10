// Lunarya – indító a Pterodactyl-panel NodeJS-szerveréhez (pl. panel.solaryn.hu).
//
// A panelen: Startup → MAIN_FILE (vagy „Main file”) = deploy/panel.js, a Git-cím a GitHub-repó.
// Minden indításkor (a panel előtte „git pull”-t futtat, ha az automatikus frissítés be van kapcsolva):
//   1. ha új verzió jött a GitHubról, telepíti a csomagokat és lefordítja a Központ felületét
//      és a nyilvános weboldalt (ez az első indításkor pár percig tart),
//   2. elindítja a Központot a panel által kiosztott porton (SERVER_PORT).
// A beállítások a kozpont/server/.env fájlban vannak (minta: kozpont/server/.env.example).
// Konzolparancsok a futó szerverhez: help, admin <név>, server-key, credits <név> <összeg>, seed, stats.
'use strict';

const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const marker = path.join(root, '.lunarya-build');

function log(msg) {
  console.log(`[lunarya] ${msg}`);
}

function run(cmd, dir, env = {}) {
  log(`${cmd}   (${path.relative(root, dir) || '.'})`);
  execSync(cmd, { cwd: dir, stdio: 'inherit', env: { ...process.env, ...env } });
}

function revision() {
  try {
    return execSync('git rev-parse HEAD', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    // nincs git: a csomagfájlok tartalma alapján
    return ['kozpont/server/package-lock.json', 'kozpont/web/package-lock.json', 'weboldal/package-lock.json']
      .map((f) => (fs.existsSync(path.join(root, f)) ? fs.statSync(path.join(root, f)).mtimeMs : 0))
      .join('-');
  }
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`[lunarya] Node.js ${process.versions.node} túl régi: legalább 22.13 kell (ajánlott: 24). A panel Startup fülén válts Docker-képet.`);
  process.exit(1);
}

const server = path.join(root, 'kozpont', 'server');
const web = path.join(root, 'kozpont', 'web');
const site = path.join(root, 'weboldal');
const rev = revision();
const built = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';
const missing =
  !fs.existsSync(path.join(server, 'node_modules')) ||
  !fs.existsSync(path.join(web, 'dist', 'index.html')) ||
  !fs.existsSync(path.join(site, 'dist', 'index.html'));

if (rev !== built || missing || process.env.LUNARYA_REBUILD === '1') {
  log(missing ? 'Első telepítés: csomagok és fordítás (pár perc)…' : `Új verzió (${rev.slice(0, 7)}): csomagok és fordítás…`);
  const dev = { NODE_ENV: 'development' };
  const quiet = '--no-audit --no-fund --loglevel=error';
  run(`npm ci --omit=dev ${quiet}`, server);
  run(`npm ci --include=dev ${quiet}`, web, dev);
  run('npm run build', web, dev);
  run(`npm ci --include=dev ${quiet}`, site, dev);
  run('npm run build', site, dev);
  // a fordítás után a fejlesztői csomagok nem kellenek: hely a panelen
  fs.rmSync(path.join(web, 'node_modules'), { recursive: true, force: true });
  fs.rmSync(path.join(site, 'node_modules'), { recursive: true, force: true });
  fs.writeFileSync(marker, rev);
  log('Fordítás kész.');
}

if (!fs.existsSync(path.join(server, '.env'))) {
  log('Nincs kozpont/server/.env – az alapbeállításokkal indulok. Másold le a .env.example-t .env néven, és töltsd ki!');
}

process.env.NODE_ENV ||= 'production';
process.chdir(server);
import(pathToFileURL(path.join(server, 'src', 'index.js')).href).catch((e) => {
  console.error(e);
  process.exit(1);
});
