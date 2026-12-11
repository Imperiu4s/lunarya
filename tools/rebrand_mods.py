"""A OneConfig- és PolyPlus-fork Lunarya-arculatra hozása.

    python tools/gen_mod_brand.py   # előbb a logók
    python tools/rebrand_mods.py

A `mods/oneconfig` és a `mods/polyplus` a Polyfrost forrása (LGPL-3.0 +
kiegészítő feltételek, ill. GPL-3.0). Ez a szkript:

- a látható „OneConfig”, „OneClient”, „PolyPlus” és „Polyfrost” feliratokat
  Lunaryára cseréli (a Credits képernyő eredeti névsorát meghagyja),
- a Polyfrost logóit a Lunarya logóira cseréli,
- a Polyfrost szolgáltatásait (Sentry, plus-backend, státuszoldal, blog,
  fordítások, adatfájlok) kikapcsolja vagy a Lunarya saját adataira állítja.

Többször is lefuttatható: ami már Lunarya, azt nem bántja. Ha egy csere nem
talál semmit (mert az upstream kód megváltozott), hibával megáll.
"""

from __future__ import annotations

import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODS = ROOT / "mods"
BRAND = MODS / "branding"
DATA_RAW = "https://raw.githubusercontent.com/Imperiu4s/lunarya/main/data/lunarya"
WEBSITE = "https://lunarya.hu"

problems: list[str] = []


def read(path: Path) -> str:
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def write(path: Path, text: str) -> None:
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def edit(path: Path, pairs: list[tuple[str, str]]) -> None:
    """Pontos szövegcserék; ami már ki van cserélve, azt átugorja."""
    text = read(path)
    changed = text
    for old, new in pairs:
        if old in changed:
            changed = changed.replace(old, new)
        elif new not in changed:
            problems.append(f"{path.relative_to(ROOT)}: nem található: {old[:80]!r}")
    if changed != text:
        write(path, changed)


def copy(src: Path, dst: Path) -> None:
    if not dst.parent.is_dir():
        problems.append(f"hiányzó mappa: {dst.parent.relative_to(ROOT)}")
        return
    shutil.copyfile(src, dst)


BRANDED = re.compile(r"OneConfig|OneClient|PolyPlus|Poly\+|Polyfrost")


def rebrand_text(value: str) -> str:
    value = value.replace("OneClient's", "Lunarya's").replace("OneConfig's", "Lunarya's")
    value = value.replace("PolyPlus's", "Lunarya's")
    value = value.replace("OneClient", "Lunarya").replace("OneConfig", "Lunarya")
    value = value.replace("PolyPlus", "Lunarya").replace("Poly+", "Lunarya")
    value = value.replace("the Polyfrost blog", "the Lunarya news")
    value = value.replace("Polyfrosted", "Lunarya")
    value = value.replace("Polyfrost", "Lunarya")
    return value


LANG_LINE = re.compile(r'^(\s*"((?:[^"\\]|\\.)*)"\s*:\s*")((?:[^"\\]|\\.)*)(".*)$')


def rebrand_lang(path: Path, keep_prefixes: tuple[str, ...] = ()) -> None:
    """Soronként cseréli az értékeket, a fájl tagolása (üres sorok) marad."""
    raw = read(path)
    lines = raw.splitlines(keepends=True)
    for i, line in enumerate(lines):
        m = LANG_LINE.match(line.rstrip("\r\n"))
        if not m or m.group(2).startswith(keep_prefixes) or not BRANDED.search(m.group(3)):
            continue
        ending = line[len(line.rstrip("\r\n")):]
        lines[i] = m.group(1) + rebrand_text(m.group(3)) + m.group(4) + ending
    text = "".join(lines)
    json.loads(text)
    if text != raw:
        write(path, text)


# --- OneConfig ---------------------------------------------------------------

def oneconfig() -> None:
    oc = MODS / "oneconfig"
    brand = oc / "modules/internal/src/main/resources/assets/oneconfig/brand"
    copy(BRAND / "lunarya-icon.svg", brand / "oneconfig-icon.svg")
    copy(BRAND / "lunarya-word.svg", brand / "oneconfig.svg")
    copy(BRAND / "lunarya-word-white.svg", brand / "oneconfig-white.svg")
    copy(BRAND / "lunarya-word-light.svg", brand / "oneconfig-light.svg")
    copy(BRAND / "lunarya-word-mc.svg", brand / "oneconfig-mc.svg")
    copy(BRAND / "lunarya-word-mc-light.svg", brand / "oneconfig-mc-light.svg")
    copy(ROOT / "assets/logo.png", oc / "minecraft/src/main/resources/oneconfig-icon.png")
    copy(BRAND / "png/mark_16.png", oc / "minecraft/src/main/resources/assets/oneconfig/textures/gui/sprites/pause_menu.png")

    rebrand_lang(
        oc / "minecraft/src/main/resources/assets/oneconfig/lang/en_us.json",
        keep_prefixes=("oneconfig.credits.",),
    )

    mc = oc / "minecraft/src/main"
    internal = oc / "modules/internal/src/main"
    edit(mc / "resources/fabric.mod.json", [
        ('"name": "OneConfig"', '"name": "Lunarya"'),
        ('"description": "Access all your mod settings in one place, with a sleek and intuitive interface."',
         '"description": "A Lunarya kliens modulmenüje (Jobb Shift). A Polyfrost OneConfig alapján, GPL-3.0 alatt."'),
        ('''  "authors": [
    "Polyfrost"
  ],''', '''  "authors": [
    "Imperiu4s",
    "Noemi"
  ],
  "contributors": [
    "Polyfrost (OneConfig)"
  ],'''),
        ('"homepage": "https://polyfrost.org"', f'"homepage": "{WEBSITE}"'),
        ('"sources": "https://github.com/Polyfrost/OneConfig"', '"sources": "https://github.com/Imperiu4s/lunarya"'),
        ('"issues": "https://inv.wtf/polyfrost"', '"issues": "https://github.com/Imperiu4s/lunarya/issues"'),
        # Az LGPL-3.0 kiegészítő engedélyei elhagyhatók (GPL-3.0 7. §): a fork GPL-3.0 alatt terjed,
        # a LICENSE fájl és a „Additional Terms” változatlanul a forrásban marad
        ('"license": "LGPL-3.0"', '"license": "GPL-3.0"'),
    ])
    keybind = mc / "java/org/polyfrost/oneconfig/api/ui/v1/keybind/internal/MinecraftKeybindBridgeImpl.java"
    text = read(keybind)
    if '? "OneConfig" : name' in text:
        write(keybind, text.replace('? "OneConfig" : name', '? "Lunarya" : name'))
    sounds = mc / "java/org/polyfrost/oneconfig/internal/ui/sound/OneConfigSoundPackSource.java"
    text = read(sounds)
    if '"OneConfig Sounds"' in text:
        write(sounds, text.replace('"OneConfig Sounds"', '"Lunarya Sounds"'))
    edit(mc / "kotlin/org/polyfrost/oneconfig/internal/ui/compose/impls/OneConfigUIScreen.kt", [
        ('updateVersionLabel("OneConfig")', 'updateVersionLabel("Lunarya")'),
    ])
    edit(mc / "kotlin/org/polyfrost/oneconfig/internal/ui/sound/ExternalSounds.kt", [
        ('"description":"OneConfig downloaded sounds"', '"description":"Lunarya downloaded sounds"'),
    ])
    edit(mc / "kotlin/org/polyfrost/oneconfig/internal/l10n/CommunityTranslations.kt", [
        ('''    private fun refresh(languages: List<String>, namespaces: Set<String>): Boolean {
        val previous = readManifest()''', '''    private fun refresh(languages: List<String>, namespaces: Set<String>): Boolean {
        // Lunarya: a Polyfrost fordítási szerverét nem hívjuk
        if (DISTRIBUTION_URL.isEmpty()) return false
        val previous = readManifest()'''),
        ('private const val DISTRIBUTION_URL = "https://translations.r2.polyfrost.org/v1"',
         'private const val DISTRIBUTION_URL = ""'),
    ])
    edit(mc / "kotlin/org/polyfrost/oneconfig/internal/compat/DandelionCompat.kt", [
        ('.append("\\nPlease report this to the Polyfrost Discord: https://discord.gg/polyfrost")',
         f'.append("\\nPlease report this to Lunarya: {WEBSITE}")'),
    ])
    edit(internal / "java/org/polyfrost/oneconfig/internal/OneConfigConfig.java", [
        ('"assets/oneconfig/brand/oneconfig-icon.svg", "OneConfig", Category.QOL',
         '"assets/oneconfig/brand/oneconfig-icon.svg", "Lunarya", Category.QOL'),
    ])
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/api/ModrinthChangelogs.kt", [
        ('"Polyfrost/OneConfig (polyfrost.org)"', '"Lunarya/Client (lunarya.hu)"'),
    ])
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/api/ThirdPartyModCategories.kt", [
        ('"https://data-v2.polyfrost.org/oneconfig/third-party-mod-categories.json"',
         f'"{DATA_RAW}/oneconfig/third-party-mod-categories.json"'),
    ])
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/components/Sidebar.kt", [
        ('session.versionLabel.ifBlank { "OneConfig" }', 'session.versionLabel.ifBlank { "Lunarya" }'),
    ])
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/hud/BuiltinHudConfig.kt", [
        ('override val title = "OneConfig"', 'override val title = "Lunarya"'),
    ])
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/screens/Themes.kt", [
        ('"oneconfig", "OneConfig", "Soft, modern interface sounds"', '"oneconfig", "Lunarya", "Soft, modern interface sounds"'),
        # A „Polyfrosted” téma a Lunarya alaptémája: a neve marad (a beállítások erre hivatkoznak), csak a kiírás változik
        ('        title = family,\n', '        title = family.replace("Polyfrosted", "Lunarya"),\n'),
    ])
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/screens/CustomThemeEditor.kt", [
        ('translated("oneconfig.themes.custom.base.polyfrosted", "Polyfrosted")',
         'translated("oneconfig.themes.custom.base.polyfrosted", "Lunarya")'),
    ])
    edit(oc / "modules/ui/src/main/kotlin/org/polyfrost/oneconfig/api/ui/v1/page/PageGroup.kt", [
        ('PageText.translatable("oneconfig.pagegroup.oneconfig", "OneConfig")',
         'PageText.translatable("oneconfig.pagegroup.oneconfig", "Lunarya")'),
    ])
    # Készítők: elöl a Lunarya, alatta a OneConfig eredeti készítői változatlanul
    edit(internal / "kotlin/org/polyfrost/oneconfig/internal/ui/screens/Credits.kt", [
        ('private val people = listOf(\n', '''// Lunarya: a Lunarya készítői; a OneConfig készítői alább, változatlanul
private val lunaryaPeople = listOf(
    Person("Imperiu4s", role("lunarya", "Lunarya"), null),
    Person("Noemi", role("lunarya", "Lunarya"), null),
)

private val people = listOf(
'''),
        ('    val shownPeople = remember(query) {',
         '    val shownLunarya = remember(query) { if (query.isEmpty()) lunaryaPeople else lunaryaPeople.filter { searchMatches("${it.name} ${it.role}", query) } }\n'
         '    val shownPeople = remember(query) {'),
        ('''            if (shownPeople.isNotEmpty()) {
                GroupHeading(translated("oneconfig.credits.people", "People"))''', '''            if (shownLunarya.isNotEmpty()) {
                GroupHeading("Lunarya")
                PeopleGrid(shownLunarya)
            }
            if (shownPeople.isNotEmpty()) {
                GroupHeading("OneConfig (Polyfrost)")'''),
        ('if (shownPeople.isEmpty() && shownThankedPeople.isEmpty()',
         'if (shownLunarya.isEmpty() && shownPeople.isEmpty() && shownThankedPeople.isEmpty()'),
        ('''            rememberSvgResourcePainter("assets/oneconfig/brand/by-polyfrost.svg")?.let { poly ->
                Image(painter = poly, contentDescription = "Polyfrost", modifier = Modifier.size(104.dp, 18.dp))
            }''', '''            Text("Imperiu4s és Noemi", color = theme.textColor, fontSize = theme.typography.small.fontSize)'''),
    ])
    # A többi, a felületen megjelenő angol szöveg
    for path in list((oc / "minecraft/src/main").rglob("*.kt")) + list((oc / "minecraft/src/main").rglob("*.java")) \
            + list((oc / "modules").rglob("src/main/**/*.kt")) + list((oc / "modules").rglob("src/main/**/*.java")):
        if path.name == "Credits.kt":
            continue
        text = read(path)
        new = text
        for old, rep in (
            ('"Welcome to OneConfig!"', '"Welcome to Lunarya!"'),
            ('"The accent color of the OneConfig Interface"', '"The accent color of the Lunarya menu"'),
            ('"Turns every animation in OneConfig on or off"', '"Turns every animation in Lunarya on or off"'),
            ('"Option currently not supported by OneConfig"', '"Option currently not supported by Lunarya"'),
            ('"\\nThe Polyfrost team will be working on adding support for this option soon!"',
             '"\\nSupport for this option is coming soon."'),
            ('"Pick a .zip file exported from OneConfig."', '"Pick a .zip file exported from Lunarya."'),
            ('"That file isn\'t a OneConfig profile."', '"That file isn\'t a Lunarya profile."'),
        ):
            new = new.replace(old, rep)
        if new != text:
            write(path, new)


# --- PolyPlus ----------------------------------------------------------------

KOTLIN_BRAND = re.compile(r"OneClient|PolyPlus|Poly\+|Polyfrost|OneConfig|ONECLIENT")


def kotlin_literals(text: str):
    """A Kotlin/Java szövegliterálok: (szöveges részek, a teljes literál).

    A `${...}` és `$név` sablonrészeket kihagyja, a kommenteket átugorja."""
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if text.startswith("//", i):
            i = text.find("\n", i)
            i = n if i < 0 else i
        elif text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
        elif c == "'":
            j = i + 1
            while j < n and text[j] != "'":
                j += 2 if text[j] == "\\" else 1
            i = j + 1
        elif c == '"':
            raw = text.startswith('"""', i)
            j = i + (3 if raw else 1)
            seg = j
            parts = []
            while j < n:
                if raw and text.startswith('"""', j):
                    while text.startswith('""""', j):
                        j += 1
                    parts.append((seg, j))
                    j += 3
                    break
                if not raw and text[j] == '"':
                    parts.append((seg, j))
                    j += 1
                    break
                if not raw and text[j] == "\\":
                    j += 2
                    continue
                if text.startswith("${", j):
                    parts.append((seg, j))
                    depth, j = 1, j + 2
                    while j < n and depth:
                        depth += {"{": 1, "}": -1}.get(text[j], 0)
                        j += 1
                    seg = j
                    continue
                if text[j] == "$" and j + 1 < n and (text[j + 1].isalpha() or text[j + 1] == "_"):
                    parts.append((seg, j))
                    j += 1
                    while j < n and (text[j].isalnum() or text[j] == "_"):
                        j += 1
                    seg = j
                    continue
                j += 1
            yield parts, text[i:j]
            i = j
        else:
            i += 1


def rebrand_ui_text(value: str) -> str:
    value = value.replace("ONECLIENT", "LUNARYA")
    return rebrand_text(value)


def rebrand_kotlin_strings(path: Path) -> None:
    text = read(path)
    if not KOTLIN_BRAND.search(text):
        return
    edits = []
    for parts, literal in kotlin_literals(text):
        if not KOTLIN_BRAND.search(literal):
            continue
        body = literal.strip('"')
        # azonosítók, kulcsok, útvonalak, naplónevek: ezek maradnak
        if not re.search(r"\s", body) and (
            re.search(r"[./:\\$-]", body) or body[:1].islower() or re.search(r"(?:OneClient|PolyPlus|Polyfrost)[A-Za-z]", body)
        ):
            continue
        for a, b in parts:
            chunk = text[a:b]
            new = rebrand_ui_text(chunk)
            if new != chunk:
                edits.append((a, b, new))
    for a, b, new in sorted(edits, reverse=True):
        text = text[:a] + new + text[b:]
    if edits:
        write(path, text)


def svg_size(path: Path) -> tuple[float, float]:
    head = read(path)[:300]
    return float(re.search(r'width="([\d.]+)"', head).group(1)), float(re.search(r'height="([\d.]+)"', head).group(1))


# Ezekben a fájlokban a „PolyPlus”/„OneClient” azonosító (mappa- vagy terméknév), nem felirat
POLYPLUS_SKIP = ("LauncherAccountStore.kt", "EosConstants.kt", "PolyPlusConstants.kt")


def polyplus() -> None:
    pp = MODS / "polyplus"
    res = pp / "src/main/resources"
    assets = res / "assets/polyplus"
    kt = pp / "src/main/kotlin/org/polyfrost/polyplus"
    copy(BRAND / "lunarya-word.svg", assets / "brand/oneclient.svg")
    copy(BRAND / "lunarya-icon-square.svg", assets / "mainmenu/logo.svg")
    copy(BRAND / "lunarya-icon-square.svg", assets / "mainmenu/footer-logo.svg")
    copy(BRAND / "lunarya-icon.svg", assets / "mainmenu/oneconfig-icon.svg")
    for size in (64, 128, 256):
        copy(BRAND / f"png/mark_{size}.png", assets / f"startup/mark_{size}.png")
    for height in (54, 108, 216):
        copy(BRAND / f"png/word_{height}.png", assets / f"startup/word_{height}.png")
    copy(ROOT / "assets/logo.png", res / "icon.png")
    rebrand_lang(assets / "lang/en_us.json")

    # A felirat arányai (a „LUNARYA” más arányú, mint a „ONECLIENT”)
    w, h = svg_size(BRAND / "lunarya-word.svg")
    ratio = f"({w:g}f / {h:g}f)"
    edit(kt / "client/gui/ClientWatermark.kt", [("(159f / 19f)", ratio)])
    edit(kt / "client/gui/PolyPlusOnboardingScreen.kt", [("(159f / 19f)", ratio)])
    edit(kt / "client/lobby/StartupOverlay.kt", [("WORD_ASPECT = 5.3307f", f"WORD_ASPECT = {w / h:.4f}f")])
    word = ", ".join(
        f'StartupArt("word_{height}", {height}, {int(-(-w / h * height // 1))})' for height in (54, 108, 216)
    )
    edit(kt / "client/lobby/StartupCanvas.kt", [(
        'StartupArt("word_54", 54, 289), StartupArt("word_108", 108, 577), StartupArt("word_216", 216, 1154)', word,
    )])

    # Szövegek
    for path in list((pp / "src/main/kotlin").rglob("*.kt")) + list((pp / "src/main/java").rglob("*.java")):
        if path.name not in POLYPLUS_SKIP:
            rebrand_kotlin_strings(path)

    edit(pp / "build.gradle.kts", [(
        '"mod_description" to "Various expansions for the OneClient \'modpack\'"',
        '"mod_description" to "A Lunarya kliens felülete: főmenü, beállítások, betöltőképernyő. '
        'A Polyfrost PolyPlus (OneClient) alapján, GPL-3.0 alatt."',
    )])
    edit(pp / "stonecutter.properties.toml", [('mod.name = "PolyPlus"', 'mod.name = "Lunarya"')])
    edit(res / "fabric.mod.json", [(
        '    "authors": [\n        "Polyfrost"\n    ],',
        '    "authors": [\n        "Imperiu4s",\n        "Noemi"\n    ],\n'
        '    "contributors": [\n        "Polyfrost (PolyPlus, OneClient)"\n    ],\n'
        '    "contact": {\n        "homepage": "https://lunarya.hu",\n        "sources": "https://github.com/Imperiu4s/lunarya"\n    },\n'
        '    "license": "GPL-3.0",',
    )])

    # Linkek és adatok: a Lunarya saját helyei
    edit(kt / "PolyPlusConstants.kt", [('DISCORD_URL = "https://polyfrost.org/discord"', f'DISCORD_URL = "{WEBSITE}"')])
    edit(pp / "src/main/java/org/polyfrost/polyplus/mixin/MixinCrashReport.java", [
        ('"Should you believe this crash is due to a Lunarya mod, or " + PolyPlusConstants.NAME + " specifically, '
         'please reach out to our support team or community for assistance. "',
         '"Should you believe this crash is due to Lunarya, please reach out to the Lunarya team. "'),
        ('"Our Discord server: " + PolyPlusConstants.DISCORD_URL', '"Lunarya: " + PolyPlusConstants.DISCORD_URL'),
        ("the invite link below to our Discord server where", "the link below where"),
    ])
    edit(kt / "client/featured/FeaturedServers.kt", [
        ('PRODUCTION_URL = "https://data-v2.polyfrost.org/oneclient/servers.json"', f'PRODUCTION_URL = "{DATA_RAW}/servers.json"'),
    ])
    edit(kt / "client/features/BadMods.kt", [
        ('DATA_URL = "https://data-v2.polyfrost.org"', f'DATA_URL = "{DATA_RAW}"'),
        ('"$DATA_URL/oneclient/bad-mods.json"', '"$DATA_URL/bad-mods.json"'),
    ])
    edit(kt / "client/gui/ModpackChangelog.kt", [(
        'URL = "https://raw.githubusercontent.com/Polyfrost/DataStorageV2/main/data/oneclient/MODPACK_CHANGELOG.md"',
        f'URL = "{DATA_RAW}/MODPACK_CHANGELOG.md"',
    )])
    edit(kt / "client/featured/FeaturedServers.kt", [
        ("PrivacyConsent.allowsOnlineServices()", "org.polyfrost.polyplus.LunaryaOnline.allowsLunaryaData()"),
    ])
    edit(kt / "client/features/BadMods.kt", [
        ("!PolyPlusConfig.badModWarnings || !PrivacyConsent.allowsOnlineServices()",
         "!PolyPlusConfig.badModWarnings || !org.polyfrost.polyplus.LunaryaOnline.allowsLunaryaData()"),
    ])
    edit(kt / "client/legal/LegalDocuments.kt", [
        ('TERMS_URL = "https://polyfrost.org/legal/terms"', f'TERMS_URL = "{WEBSITE}/szabalyzat"'),
        ('PRIVACY_URL = "https://polyfrost.org/legal/privacy"', f'PRIVACY_URL = "{WEBSITE}/szabalyzat"'),
        ('DOCUMENT_URL = "https://data-v2.polyfrost.org/oneclient/tos.json"', f'DOCUMENT_URL = "{DATA_RAW}/tos.json"'),
    ])
    edit(kt / "client/network/p2p/P2PSessionManager.kt", [
        ("please report it at https://polyfrost.org/discord.", f"please report it at {WEBSITE}."),
    ])
    edit(kt / "client/privacy/PrivacyGate.kt", [('POLYFROST_DOMAIN = "polyfrost.org"', 'POLYFROST_DOMAIN = "plus.lunarya.hu"')])
    edit(kt / "client/status/StatusPage.kt", [
        ('PAGE_URL = "https://status.polyfrost.org"', f'PAGE_URL = "{WEBSITE}"'),
        ('FEED_URL = "https://status.polyfrost.org/index.json"',
         'FEED_URL = "${org.polyfrost.polyplus.LunaryaOnline.PLUS_URL}/status/index.json"'),
        ('" Updates at status.polyfrost.org."', '""'),
        ("    fun start() {\n        if (poller?.isActive == true) return",
         "    fun start() {\n        if (!org.polyfrost.polyplus.LunaryaOnline.ENABLED) return\n"
         "        if (poller?.isActive == true) return"),
    ])
    edit(kt / "client/gui/news/NewsPage.kt", [('text = "Open blog"', 'text = "Open website"')])
    edit(kt / "client/PolyPlusConfig.kt", [
        ('"${PolyPlusConstants.NAME} (Lunarya)"', '"Lunarya Client"'),
        ('title = "Lunarya Section in Lunarya"', 'title = "Lunarya Client Section in the Menu"'),
        ('"Show the Lunarya pages in the Lunarya sidebar.', '"Show the Lunarya Client pages in the menu sidebar.'),
    ])
    # A Lunaryának még nincs nyilvános Discordja: a gomb a weboldalt nyitja
    edit(kt / "client/gui/lobbyshell/LobbyChrome.kt", [(
        'NavIconButton(SOCIAL_ASSETS + "discord.svg", "Join our Discord", { ClientPlatform.openUri(PolyPlusConstants.DISCORD_URL) })',
        'NavIconButton(SOCIAL_ASSETS + "globe-01.svg", "Open the Lunarya website", { ClientPlatform.openUri(PolyPlusConstants.DISCORD_URL) })',
    )])
    edit(kt / "privacy/LauncherEnvironment.kt", [('private const val BRAND = "OneClient"', 'private const val BRAND = "Lunarya"')])

    # A fiókokat a Lunarya launcher kezeli (Központ): a OneClient fiókváltója nem nyúlhat az auth.json-höz
    edit(kt / "client/launcher/LauncherAccountStore.kt", [
        ("    private fun authFile(): File? {\n",
         "    private fun authFile(): File? {\n"
         "        // Lunarya: a launcher auth.json-je Központ-fiókokat tárol, ahhoz a játék nem nyúl\n"
         "        if (!org.polyfrost.polyplus.LunaryaOnline.ENABLED) return null\n"),
        ("    private fun authFileForWrite(): File? =\n        authFile() ?: platformLauncherDirs()",
         "    private fun authFileForWrite(): File? =\n"
         "        if (!org.polyfrost.polyplus.LunaryaOnline.ENABLED) null else authFile() ?: platformLauncherDirs()"),
    ])
    edit(kt / "client/gui/PolyPlusMainMenuScreen.kt", [
        ("onAccounts = { accountsOpen = true },", "onAccounts = { /* Lunarya: a fiókot a launcher kezeli */ },"),
        ('        trailing = { Icon(ASSETS + "chevron-up.svg", chevronTint, Modifier.size(16.dp).rotate(180f)) },\n',
         '        trailing = { if (hover.hovered && false) Icon(ASSETS + "chevron-up.svg", chevronTint, Modifier.size(16.dp).rotate(180f)) },\n'),
    ])


def main() -> None:
    if not (BRAND / "lunarya-icon.svg").exists():
        sys.exit("Hiányoznak a logók: futtasd előbb: python tools/gen_mod_brand.py")
    oneconfig()
    polyplus()
    if problems:
        print("Nem minden csere sikerült:")
        for line in problems:
            print("  -", line)
        sys.exit(1)
    print("A OneConfig és a PolyPlus Lunarya-arculatra hozva")


if __name__ == "__main__":
    main()
