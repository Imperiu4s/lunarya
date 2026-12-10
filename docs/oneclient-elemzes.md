# OneClient elemzés és a Lunarya terve

Forrás: KasaiSora „The OneClient Might Actually Be The BEST Client EVER” (2026-11-27, 28:58).
Fejezetek: 0:00 bevezető, 1:29 a launcher, 13:09 a modpack (a játékon belüli kliens), 26:40 vélemény.
A videó teljes feliratát és kb. 60 képkockáját néztem végig.

A OneClient két részből áll:

- **Launcher**: önálló asztali alkalmazás, webes felülettel. Példányokat kezel, modot, textúrát
  és shadert tölt le, és kozmetikumokat árul.
- **Modpack**: Fabric modcsomag a saját mod-keretrendszerükkel (OneConfig, PolyPlus). Ez cseréli le
  a játék összes menüjét.

Nyílt forráskódú, nincs benne prémium valuta, és a felületen sehol nem reklámoz.

A Lunarya a **saját nevével, logójával és lila színvilágával** veszi át ugyanezt a felépítést és
funkciókészletet. A OneClient nevét, logóját és grafikáit nem másoljuk.

---

## 1. Launcher

### 1.1 Ablak és navigáció

- Saját ablakkeret, nincs rendszer-címsor.
- Bal fent nagy logó és felirat.
- Középen vízszintes fülek: **Home, Versions, Browse, Wardrobe**. Az aktív fül halvány, kitöltött pirula.
- Jobb fent, balról jobbra:
  - **Social** ikon (tooltip: „Social”);
  - **értesítés-harang** piros számlálóval;
  - a **fiók skinfeje** (online pötty a sarkában);
  - kis méret, teljes méret, bezárás.
- Betű: Poppins jellegű geometrikus sans.
- Háttér: sötét (#101218 körüli), kártyák #161a22, kék kiemelés (#3b5bff).
- Minden panel lekerekített, 1 px halvány szegéllyel.

### 1.2 Kezdőlap (Home)

- Teljes szélességű **hős-kép**: az aktuális példány borítója. A kép parallaxban mozdul az egérrel,
  ez kikapcsolható.
- A hős-kép bal oldalán:
  - nagy cím, például „26.3 Fabric”;
  - alcím („OneClient · Wilderness Bound”);
  - kék **Launch** gomb és egy beállítás-ikon.
- Alul **példánykártyák** vízszintes sorban: kép, rajta a név. A kiválasztott kártyának kék
  kerete van. A sor végén egy „rács” gomb (az összes példány).

### 1.3 Közösség panel (Social)

Jobbról becsúszó panel.

- Fejléc: saját skinfej, név, állapot-legördülő (Online), „kiemelés külön ablakba” és bezárás.
- Két fül:
  - **Friends and chat**:
    - keresőmező („Search friends and chats”);
    - alfülek: **Chats / Friends (számláló) / Groups**;
    - beszélgetéslista (avatar, név, utolsó üzenet, idő);
    - csevegőablak: dátumelválasztó, üzenetbuborékok névvel és idővel.
  - **Party**:
    - üres állapot: „You're not in a party”;
    - „Create party” gomb, legfeljebb 8 fő.
- Barátkérések elfogadása, csoportok.

### 1.4 Értesítések

Harang alatti legördülő panel.

- Kártyák ikonnal, címmel, alcímmel és idővel (például „Account added · Signed in as …, 5m ago”).
- Alul „Clear all”.

### 1.5 Fiók menü (Control center)

A skinfejre kattintva nyílik.

- Fiók: név, típus, **Switch** (fiókváltás).
- **Stats** és **Settings** sorok nyíllal.
- **Quick settings**: két nagy kék csempe (**Dark mode**, **Discord RPC**), be/ki.
- Alul: **Open launcher folder** és **Sign out**.

### 1.6 Statisztika

- „← Back to Home”, cím: „Statistics – How, when, and how much you play.”
- Üres állapotban: „No playtime recorded yet…”.
- Csempék:
  - Total playtime;
  - Sessions;
  - Avg / session;
  - Longest session;
  - Day streak;
  - Best streak;
  - Days played.
- **Daily playtime** oszlopdiagram, időszakváltóval (2W, 1M, 3M), „Pick dates”.

### 1.7 Beállítások

Felépítés:

- Bal oldali menü:
  - Launcher settings: Launcher settings, Java, Storage, Appearance, APIs, Language;
  - Game settings: Minecraft settings, Accounts;
  - About: Developer options, Changelog.
- A menü alján rendszerinfó: verzió, Windows build, CPU, RAM.
- Jobb fent kereső: „Search settings…”.
- Minden sor: ikon, cím, leírás, vezérlő és egy „visszaállítás” ikon.

**Launcher settings**

- Discord RPC.
- Crash reporting.
- Start maximized.
- Terms & Privacy (Review).
- While playing: Keep visible / Hide / Close.
- Open game log on launch.
- Run in background (tálcán marad).

**Java**

- Install manager (letöltés), Add from folder, Refresh.
- A telepített futtatókörnyezetek listája.

**Storage**

- Összes méret, Refresh.
- Takarítás: „Unreferenced cache files”, „Leftover cluster content”.
- „What's using space” sávdiagram: image cache, bundles.
- Példányonkénti méret, mappanyitás.

**Appearance**

- Témák két stílusban, mindkettő System / Dark / Light változattal:
  - **modern** stílus;
  - **Minecraft** stílus: pixelbetű, pixel-ikonok.
- **Accent color** színválasztóval.
- **Custom theme** szerkesztő, élő előnézettel:
  - név;
  - színek: Background, Surface, Cards, Controls, Text, Secondary text, Accent;
  - Border color, Border opacity;
  - Corners: Square / Subtle / Default / Round;
  - Font: alap / JetBrains Mono / Minecraft / Poppins;
  - Pixel icons.
- **Parallax background**.
- **Animations**.

**APIs**: saját Modrinth / CurseForge kulcs.

**Language**: nyelvválasztó.

**Accounts**: fiókkezelés.

**Developer options**, **Changelog**.

### 1.8 Versions (példányok)

- „Launch one of your own instances”, zöld „+ New instance”.
- Szűrők: All / OneClient / Custom / Modpacks.
- Keresés, rendezés, rács- és listanézet.
- Kártyák: borítókép, név, „26.2 · Fabric”.
- Jobb oldalt a kiválasztott példány adatai: típus, mappa, verzió, csomagok, Launch.

**Új példány varázsló**

1. Típus:
   - OneClient (ajánlott: közös beállítások és világok);
   - Start from scratch;
   - Modpack (Modrinth / CurseForge / fájl);
   - Import (OneClient-export vagy más launcher).
2. Verzió: kereshető lista, loader és Java-verzió címkével.
3. Mod loader: Fabric / Forge / NeoForge / Vanilla, a loader verziójával.
4. Név, borítókép, Create.

### 1.9 Példány oldal

- Fejléc: név, mappa- és megosztás-gomb, zöld Launch.
- Fülek:
  - Overview, Logs, Screenshots;
  - Mods, Shaders, Textures, Worlds, Data packs („+ content” gombbal);
  - Settings.
- **Settings**:
  - Instance details (szerkesztés, törlés);
  - Check for updates;
  - Game directory (saját vagy közös);
  - Sync to cloud;
  - Share instance (exportálás kóddal vagy fájlba);
  - Browser package updates.

### 1.10 Browse (tartalomböngésző)

- Fejléc: „Browse Mods”, céldoboz (melyik példányba), Overrides.
- Forrásváltó: **Modrinth / CurseForge**.
- Fülek: Mods / Textures / Shaders / Data packs / Modpacks.
- Bal oldalt kategóriák: Adventure, Cursed, Decoration, Economy, Equipment, Food, Game-mechanics,
  Library, Magic, Management, Minigame, Mobs, Optimization, Social, Storage, Technology…
- Találatszám („6.1K results · page 1 of 255”), Any side, rendezés (Relevance), rács- és listanézet.
- Kártya: kép, név, szerző, letöltésszám, leírás, zöld „+” (telepítés).
- Lapozó.

### 1.11 Wardrobe (gardrób)

- Fülek: Featured / Outfits / Skins / Emotes / Cosmetics.
- Kosár („Cart (0)”), outfitválasztó (Outfit #1, előző/következő, +).
- Jobb oldalt nagy **3D karakter-előnézet**.
- **Featured**: kozmetikum-kártyák (név, ár vagy FREE, változatok, „Add to cart”).
- **Skins**: mentett skinek („Add skin”, „Wearing”).
- **Cosmetics**:
  - kategóriák: Cape, Back, Wings, Gloves, Hat, Face, Aura, Pets…;
  - „Equipped”, felvétel, a vanilla köpeny cseréje.
- Ár valós pénzben, prémium valuta nélkül.

### 1.12 Indítás

- Ha nincs megfelelő Java: „Java required” ablak (Cancel / Choose folder / Download), majd automatikus letöltés.

---

## 2. Kliens (a játékon belül)

### 2.1 Első indítási varázsló

A kezdő képernyőn a karakter követi az egeret. Lépésjelző pöttyök, Back / Skip setup / Next.

1. **Welcome**: Narrator, Music & Sounds, Accessibility, Language, Reduced motion.
2. **Look & Feel**:
   - Dark / Light;
   - UI stílus: Polyfrosted (matt üveg), PolyGlass (átlátszó üveg), Minecraft (vanilla blokkos);
   - GUI Scale.
3. **Screens**: OneClient- vagy vanilla-kinézet képernyőnként:
   - Settings, Create and edit world, Connecting, Realms, Pause, Loading;
   - Use all / Use none.
4. **Mod Sorting**: Recommended vagy Alphabetical.
5. **Mods**, előnézettel:
   - Toggle Sprint;
   - Better Grass (Off / Fastest / Fast / Fancy);
   - Fire Overlay (magasság, áttetszőség);
   - Shield height;
   - mount fade;
   - Wavy Capes;
   - 3D Skin Layers;
   - Fullbright;
   - Dynamic Lights.
6. **Block Highlight**:
   - forgatható kocka-előnézet;
   - presetek: Classic / Fancy / Sweat / Trans / Custom;
   - körvonal színe, áttetszőség és vastagság;
   - kitöltés;
   - rainbow, see-through.
7. **Watermark**: logó a leltárban és a menükben (Show / Hide).
8. **Motion blur**.
9. „Where to change this later”: megmutatja, hol érhető el később az adott beállítás.

### 2.2 Főmenü

- **Lobby** főmenü:
  - élő 3D jelenet a játékos karakterével, amit egérrel arrébb lehet húzni;
  - választható helyszínek: Snowy village, Desert village, Cherry grove, Lush cave, saját világból
    rögzített jelenet, szerverjelenetek;
  - napszak: As captured / Match theme / Real time / Day / Sunset / Night;
  - lobbyzene hangerővel.
- **Felső sáv**:
  - logó;
  - fülek: Play, Wardrobe, Marketplace, Social, Stats, News;
  - Discord, értesítések, Mod menu, Mods, Settings;
  - fiók.
- **Bal lent**:
  - médialejátszó (a Windowsban éppen szóló zene vagy videó, vezérlőkkel);
  - FPS és frame-idő;
  - „Press Enter to open Social”;
  - fiók.
- **Jobb lent**:
  - Singleplayer / Multiplayer fülek;
  - utoljára használt szerverek, „Choose a server”, „All servers”.
- Első alkalommal **túra** („Tour 1 of 4 – Play from here”).
- „Prefer vanilla Minecraft?” kártya: Keep / Use vanilla.
- A **régi (v1) főmenü** is választható:
  - középen logó; Singleplayer, Multiplayer, Realms, Settings, Mods;
  - bal oldalt Quickplay;
  - jobb oldalt fiók, Host World, Social, Wardrobe.
- **Vanilla** főmenü is választható.

### 2.3 Saját képernyők

**Settings**

- Bal oldali menü:
  - Game: Video, Sound, Controls, Skin, Accessibility, Language, Chat, Online, Resource packs;
  - OneClient: General, Cosmetics, Lobby, Main menu, Party.
- A videóbeállításokban a Sodium fülei: General, Quality, Performance, Culling, Shaders stb.
- Csúszkák és kapcsolók a saját stílusukban.
- **Globális keresés** minden beállításban, a modokéban is („Sprint → Controls › Keybinds › Controls”).

**Create world**

- Lépések: World / Generation / Advanced.
- Név, ikon, Game mode (Survival / Hardcore / Creative), Difficulty, Options.

**Loading, Connecting, Pause**: saját kinézet.

**Servers**

- All / Recent fülek.
- Realms-szakasz.
- Szerverkártyák: ikon, MOTD, ping, online szám, INCOMPATIBLE címke.
- Húzással átrendezhető.
- „Add server” ablak: név, cím, élő előnézet, resource pack, mappa.
- Direct connect.

**Host World**: a világ megosztása barátokkal (relay) vagy LAN-on; játékmód, csalások, resource pack.

### 2.4 Right Shift menü

Bal oldali menü:

- Mods & options: Mods, Profiles, Keybinds, Screenshots;
- OneClient: General, Cosmetics, Lobby, Main menu, Party;
- Edit HUD;
- fiók.

Felül:

- vissza / előre nyíl;
- cím;
- kereső;
- kategóriacsipek: All, Favorites, Performance, Visuals, HUD, Utility, Quality of life, Other;
- rendezés, kedvencek.

**Modkártya-rács**: ikon, név, kék sáv, ha be van kapcsolva, és szürke, ha nincs. A kártyán csillag
(kedvenc) és beállítás-pötty.

A látott modok:

- Screens, Screenshots, Chat Visuals, Overlays, Shake Tweaks;
- Block Highlight, Better Screens, Freelook, Snaplook, Auto Text;
- Custom Crosshair, Scroll Tweaks, Waypoints, Better Grass;
- Main Menu, Lobby, Party, Pause Screen, PolyPlus, Cosmetics.

**Modbeállítás-ablak**:

- fülek: Settings / Style / Layout;
- kapcsolók, csúszkák, szöveges mezők (prefix, suffix).

**HUD**: új HUD-elem bekapcsolásakor rögtön megnyílik a szerkesztő. Látott elemek:

- Block Above, Biome (biomszínnel), Direction (iránytű), koordináták, játékosmodell;
- Time Played, Clock, médialejátszó, Sprint állapot;
- Keystrokes (LMB/RMB-vel), Tab List, Boss Bar, Title/Subtitle;
- Inventory, Effects, Armor;
- Coins / Kills / K/D (szerver-statok);
- Sound subtitles (hangfeliratok);
- Field of view.

**Screenshots**:

- galéria;
- nagy nézet, nagyítással;
- Copy, Edit, Open, Folder, Rename, Delete;
- feltöltés (Imgur);
- címkék, albumok, jegyzet.

**General**:

- Startup Time Notification;
- Resource Pack Version Warnings;
- PolyPlus User Indicators (jelvény más kliensfelhasználókon);
- Chat Emoji;
- Disable Narrator While Muted;
- Automatically Refresh Session.

**Cosmetics**: kinek a kozmetikumait lásd (Capes, Wings, Gloves, Head, Feet, Back, Shoulders): Everyone / Friends only / Self / No one.

**Lobby**: jelenet (Random…), napszak, zene és hangerő.

**Main menu**: Lobby, régi vagy vanilla főmenü.

---

## 3. Összevetés a mostani Lunaryával

| Terület | OneClient | Lunarya most | Teendő |
|---|---|---|---|
| Launcher-keret | felső fülsor, ikonok jobbra | bal oldali sáv, 3 oldal | **átépítés felső fülsorra** |
| Kezdőlap | hős-kép, példánykártyák | hős-panel, hírek, JÁTÉK sáv | **átépítés** |
| Fiók menü | Control center | fiókablak | **új** |
| Értesítések | harang + előzmények | rövid értesítő (toast) | **új** |
| Statisztika | játékidő, sorozatok, diagram | a Központban van játékidő | **új (launcher méri)** |
| Beállítások | almenüs, kereshető | egy oldal | **átépítés** |
| Témák | sötét/világos/Minecraft, kiemelőszín, saját téma | egy lila téma | **új** |
| Java-kezelő | letöltés, mappa, lista | automatikus Java | **bővítés** |
| Tárhely | méret, takarítás | – | **új** |
| Példányok | bármely verzió és loader | egy Lunarya-példány | **új (Lunarya + egyéni példányok)** |
| Tartalomböngésző | Modrinth + CurseForge | – | **új (Modrinth; CurseForge saját kulccsal)** |
| Gardrób, piactér | kozmetikumok pénzért | Központ-skinek | **új (Központ kreditért)** |
| Barátok, chat, party | van | barátlista a Központban | **új (Központ-backend)** |
| Első indítás varázsló | 9 lépés | – | **új** |
| Főmenü | 3D lobby + v1 + vanilla | saját főmenü | **átépítés (lobby + klasszikus)** |
| Saját beállítás-képernyő | kereshető | vanilla | **új** |
| Right Shift menü | kártyarács, kategóriák | modullista, HUD-szerkesztő | **átépítés** |
| Modulok | 30+ | 17 | **bővítés** |
| Képernyőkép-kezelő | van | – | **új** |
| Szerverlista | kártyás, átrendezhető | vanilla, Lunarya rögzítve | **új** |
| Médialejátszó HUD | van | – | **új** |

---

## 4. Döntések, eltérések

- **Márka**: minden felirat Lunarya. A színvilág lila (a kiemelőszín állítható, például kékre).
  Készítők: Imperiu4s és Noemi.
- **Fizetés**: a kozmetikumok a Központ kreditjéért vásárolhatók, a meglévő bolt mintájára.
  Nincs új prémium valuta.
- **CurseForge**: a CurseForge API-hoz kulcs kell. Alapból Modrinth, a CurseForge saját
  kulccsal kapcsolható be (ahogy a OneClient „APIs” fülén).
- **Loaderek**: első körben Fabric és Vanilla. A Forge és a NeoForge telepítője külön munka, később jön.
- **Lobby főmenü**: első változatban rögzített helyszín-panorámák (havas falu, sivatag,
  cseresznyeliget, buja barlang, Lunarya-szerver) a játékos élő, húzható 3D karakterével.
  A valódi, betöltött 3D világ lassítaná az indulást, ezért az csak később jön.
- **Host World**: LAN azonnal. Barátoknak, interneten keresztül csak saját relay-szerverrel lehet; ez később jön.
- A **Lunarya szerver** mindig elöl marad: a kezdőlap első kártyája és a szerverlista első eleme.

---

## 5. Megvalósítási sorrend

1. **Launcher**:
   - új keret és kezdőlap;
   - fiók menü;
   - értesítések;
   - statisztika;
   - almenüs, kereshető beállítások;
   - témák és témaszerkesztő;
   - Java- és tárhelykezelő.
2. **Példányok és tartalom**:
   - egyéni példányok, új példány varázsló, példányoldal;
   - Modrinth-böngésző.
3. **Kliens alapok**:
   - első indítási varázsló;
   - új Right Shift menü (kártyarács, kategóriák, kedvencek, profilok, billentyűk);
   - új modulok (Block Highlight, Biome, Direction, Block Above, médialejátszó, Freelook, Waypoints…).
4. **Kliens képernyők**:
   - lobby és klasszikus főmenü;
   - kereshető beállítások;
   - világkészítő, betöltő, szünet, csatlakozás;
   - szerverlista;
   - képernyőkép-kezelő.
5. **Közösség**: barátok, csevegés, csoportok és party a Központon keresztül (launcher és játék).
6. **Gardrób és piactér**: kozmetikumok a játékban, outfitek, skin-kezelő, vásárlás kreditért.
