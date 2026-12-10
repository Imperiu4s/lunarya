# Lunarya a VPS-en

Egy gépen fut minden: a Minecraft-szerver, a **Lunarya Központ** és a nyilvános **weboldal**.
Készítők: **Imperiu4s** és **Noemi**

```
                    ┌──────────────────────────── VPS ────────────────────────────┐
lunarya.hu ────────▶│ nginx ─▶ /opt/lunarya/weboldal/dist   (statikus weboldal)    │
kozpont.lunarya.hu ▶│ nginx ─▶ 127.0.0.1:8080               (Központ, Node.js)     │
MC-cím:port ───────▶│ Velocity / Paper  ── pluginok ─▶ https://kozpont.lunarya.hu  │
                    └─────────────────────────────────────────────────────────────┘
```

| Fájl | Mire való |
|---|---|
| `panel.js` | indító a Pterodactyl-panel NodeJS-szerveréhez (letöltés, fordítás, indítás) |
| `nginx/lunarya-panel.conf` | HTTPS a panelszerver elé (a node gépén) |
| `nginx/lunarya.conf` | a két oldal nginx-beállítása saját gépen (weboldal + Központ) |
| `systemd/lunarya-kozpont.service` | a Központ szolgáltatásként, memóriakorláttal a Minecraft mellett |
| `update.sh` | frissítés a GitHubról (letöltés + mindkét oldal fordítása) |
| `backup.sh` | napi mentés a Központ adatbázisáról és a feltöltött skinekről |

Két mód van: **(A) Pterodactyl-panelen** (a Lunarya jelenleg így fut, a Solaryn-panelen) vagy
**(B) saját Linux-gépen** nginx-szel és systemd-vel.

## (A) Telepítés a Pterodactyl-panelre (Solaryn)

| Panelszerver | Mi fut rajta |
|---|---|
| **Lunarya NodeJS** (`node.solaryn.hu:25600`) | a Központ **és** a weboldal, egy Node.js-folyamatban (a kért cím alapján válaszol) |
| **Lunarya Velocity** (`node.solaryn.hu:25590`) | a Velocity-plugin (`LunaryaVelocity-*.jar`) |
| **Lunarya Lobby** és a többi Paper-szerver | a Paper-plugin (`LunaryaPaper-*.jar`) – a bolti vásárlások kiosztásához |

**NodeJS-szerver**

1. *Startup*: Docker image **Nodejs 24**, `MAIN FILE` = `bootstrap.js`, `AUTO UPDATE` bekapcsolva.
2. *Fájlok → Új fájl* `bootstrap.js` néven, ezzel a tartalommal (csak egyszer kell):
   ```js
   const { execSync } = require('node:child_process');
   const fs = require('node:fs');
   if (!fs.existsSync('.git')) {
     const git = (c) => execSync(`git ${c}`, { stdio: 'inherit' });
     git('init -q');
     git('remote add origin https://github.com/Imperiu4s/lunarya.git');
     git('fetch -q origin main');
     git('checkout -q -f -B main origin/main');
     git('branch -q --set-upstream-to=origin/main main');
   }
   require('./deploy/panel.js');
   ```
3. Indítsd el. Az első indítás letölti a kódot a GitHubról, lefordítja a Központ felületét és a
   weboldalt (pár perc), majd elindul. Minden újraindításkor a panel `git pull`-t futtat, és ha
   jött új verzió, a [`panel.js`](panel.js) újrafordít.
4. A beállítások a `kozpont/server/.env` fájlban vannak (minta: `.env.example`). A portot nem kell
   megadni: a panel a kiosztott portot (`SERVER_PORT`) adja át.
5. A *Konzol* fülön parancsokat adhatsz a Központnak: `help`, `admin <játékosnév>`,
   `server-key`, `credits <név> <összeg>`, `seed`, `stats`.

**HTTPS a domainekhez**: a node gépén (ahol a panel nginx-e is fut) a
[`nginx/lunarya-panel.conf`](nginx/lunarya-panel.conf) továbbítja a `lunarya.hu`, `www.lunarya.hu`
és `kozpont.lunarya.hu` címet a 25600-as portra, a `certbot` pedig HTTPS-t ad hozzájuk. Ezután a
`.env`-ben: `PUBLIC_URL=https://kozpont.lunarya.hu`, `TRUST_PROXY=loopback,77.221.56.71`.
A konténer az nginx kéréseit a gép saját nyilvános címéről (77.221.56.71) látja, ezért ezt kell
megbízhatónak jelölni – különben mindenki ugyanazzal az IP-vel jelenne meg (közös belépési korlát).

**Velocity**: a `LunaryaVelocity-*.jar`-t töltsd fel a *Fájlok → plugins* mappába, indítsd újra,
majd a `plugins/lunarya/config.properties`-ben add meg a `server-key`-t (a Központ konzolján a
`server-key` paranccsal kapod, és a Központ `.env`-jének `SERVER_API_KEYS` sorába is ugyanez kerül).
**Figyelem:** amint a plugin fut, a proxyra csak Lunarya klienssel és Központ-fiókkal lehet belépni.

## (B) Saját Linux-gép (nginx + systemd)

A lépések Ubuntu 22.04/24.04-re és Debian 12-re szólnak, `sudo` joggal.

## 1. DNS

A domainszolgáltatónál három **A-rekord** mutasson a VPS IP-címére:

| Név | Típus | Érték |
|---|---|---|
| `lunarya.hu` | A | a VPS IP-címe |
| `www.lunarya.hu` | A | a VPS IP-címe |
| `kozpont.lunarya.hu` | A | a VPS IP-címe |

(Ha a Minecraft-szervernek is saját nevet adnál, pl. `play.lunarya.hu`, az is mehet ugyanide.)

## 2. Csomagok

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo bash -
sudo apt install -y nodejs git nginx certbot python3-certbot-nginx
node -v   # v24.x
```

## 3. Felhasználó és a kód

A Központ külön, jogosultság nélküli felhasználóként fut (nem a Minecraft-szerver felhasználójaként):

```bash
sudo useradd -r -m -d /var/lib/lunarya -s /usr/sbin/nologin lunarya
sudo mkdir -p /opt/lunarya && sudo chown lunarya:lunarya /opt/lunarya
sudo -u lunarya git clone https://github.com/Imperiu4s/lunarya.git /opt/lunarya
```

Privát repónál: `sudo -u lunarya ssh-keygen -t ed25519 -N "" -f /var/lib/lunarya/.ssh/id_ed25519`,
a `.pub` tartalmát add hozzá a GitHubon *Settings → Deploy keys* alatt (csak olvasás), és
`git@github.com:Imperiu4s/lunarya.git` címmel klónozz. (A `lunarya` repó jelenleg nyilvános, így kulcs nélkül is klónozható.)

## 4. A Központ beállítása

```bash
cd /opt/lunarya/kozpont/server
sudo -u lunarya cp .env.example .env
sudo -u lunarya chmod 600 .env
sudo -u lunarya nano .env
```

Fontos sorok az `.env`-ben:

| Kulcs | Érték |
|---|---|
| `PUBLIC_URL` | `https://kozpont.lunarya.hu` |
| `WEBSITE_URL` | `https://lunarya.hu` |
| `CORS_ORIGINS` | `https://lunarya.hu,https://www.lunarya.hu` |
| `SERVER_API_KEYS` | szerverkulcs a pluginokhoz (lásd 8. pont) |
| `MC_HOST`, `MC_PORT` | a Minecraft-szerver nyilvános címe és portja |
| `SMTP_*`, `MAIL_FROM` | levelezés (regisztráció megerősítése, új jelszó, ticket-válasz) |
| `TEBEX_*` | kreditfeltöltés (lásd [kozpont/README.md](../kozpont/README.md#tebex-kreditfeltöltés)) |
| `GITHUB_REPO` | `Imperiu4s/lunarya`: innen jön a launcher letöltése és frissítése |
| `DISCORD_INVITE` | Discord-meghívó (a weboldalon és a Központban jelenik meg) |

**Az `.env`-et soha ne töltsd fel GitHubra** (a `.gitignore` kizárja).

## 5. Fordítás

```bash
sudo -u lunarya bash /opt/lunarya/deploy/update.sh
```

Ez lefordítja a Központ felületét (`kozpont/web/dist`), telepíti a szerver csomagjait, és
elkészíti a weboldalt (`weboldal/dist`). A weboldal alapból a `https://kozpont.lunarya.hu`
Központot használja; ha más a cím, írd egy `weboldal/.env` fájlba: `VITE_KOZPONT_URL=https://...`.

## 6. A Központ szolgáltatásként

```bash
sudo cp /opt/lunarya/deploy/systemd/lunarya-kozpont.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now lunarya-kozpont
curl -s http://127.0.0.1:8080/api/status     # válaszol?
```

Első admin: regisztrálj a `https://kozpont.lunarya.hu` oldalon, majd

```bash
cd /opt/lunarya/kozpont/server && sudo -u lunarya npm run cli -- admin <játékosnév>
```

A szolgáltatás legfeljebb 512 MB memóriát és alacsonyabb processzor-prioritást kap, hogy a
Minecraft-szervertől ne vegyen el. (A Minecraft `-Xmx` értékét úgy állítsd, hogy maradjon kb.
1 GB a rendszernek, az nginxnek és a Központnak.)

## 7. nginx és HTTPS

```bash
sudo cp /opt/lunarya/deploy/nginx/lunarya.conf /etc/nginx/sites-available/lunarya
sudo ln -s /etc/nginx/sites-available/lunarya /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d lunarya.hu -d www.lunarya.hu -d kozpont.lunarya.hu
```

A certbot ingyenes Let's Encrypt tanúsítványt kér, beírja a HTTPS-beállítást, és magától megújítja.

## 8. A Minecraft-pluginok ugyanezen a gépen

```bash
cd /opt/lunarya/kozpont/server && sudo -u lunarya npm run cli -- server-key
```

A kapott kulcsot írd be:

- a Központ `.env` fájljában a `SERVER_API_KEYS` sorba (majd `sudo systemctl restart lunarya-kozpont`),
- a Velocity-plugin `plugins/lunarya/config.properties` fájljába: `server-key=…`,
- a Paper-plugin `plugins/Lunarya/config.yml` fájljába: `server-key: "…"`.

A `center-url` alapból `https://kozpont.lunarya.hu`; ez jelenik meg a kirúgási üzenetekben is
(„regisztrálj itt: …”), ezért maradjon a nyilvános cím. Részletek: [plugins/README.md](../plugins/README.md).

## 9. Tűzfal

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'          # 80 és 443
sudo ufw allow 25590/tcp             # a Minecraft (Velocity) portja – a sajátodat írd
sudo ufw enable
```

A `8080`-as portot (Központ) és a Paper-szerverek belső portjait **ne** nyisd ki: a Központot az
nginx éri el a gépen belül, a Paper-szervereket csak a Velocity.

## 10. Mentés

```bash
sudo mkdir -p /var/backups/lunarya && sudo chown lunarya:lunarya /var/backups/lunarya
sudo crontab -u lunarya -e
# és írd bele:
30 4 * * * /opt/lunarya/deploy/backup.sh >/dev/null 2>&1
```

Naponta 4:30-kor menti az adatbázist és a feltöltött skineket/köpenyeket, 14 napig megtartja.
A mentéseket érdemes egy másik gépre is átmásolni.

## Frissítés

```bash
sudo -u lunarya bash /opt/lunarya/deploy/update.sh
sudo systemctl restart lunarya-kozpont
```

A weboldal változásai újraindítás nélkül élnek (statikus fájlok); a Központé az újraindítás után.

## Hibakeresés

| Mit nézz | Parancs |
|---|---|
| Központ naplója | `journalctl -u lunarya-kozpont -f` |
| Fut-e a Központ? | `curl -s http://127.0.0.1:8080/api/site` |
| nginx beállítás | `sudo nginx -t`, `sudo tail -f /var/log/nginx/error.log` |
| A weboldal nem lát híreket | a Központ `.env`-jében `WEBSITE_URL`/`CORS_ORIGINS` egyezzen a weboldal címével |
| Tanúsítvány | `sudo certbot renew --dry-run` |
