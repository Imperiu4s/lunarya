pub const DUMMY_REPLACE_NEWLINE: &str = "\n";

// Lunarya: Microsoft sign-in is not used (Központ accounts only); the upstream
// Azure app id is not ours and must not be reused.
pub const MICROSOFT_CLIENT_ID: &str = "";
pub const MINECRAFT_SCOPES: &str = "XboxLive.SignIn XboxLive.offline_access";
// Lunarya: CurseForge needs our own API key (console.curseforge.com); empty = provider off.
pub const CURSEFORGE_API_KEY: &str = match option_env!("LUNARYA_CURSEFORGE_API_KEY") {
    Some(key) => key,
    None => "",
};
// Lunarya: Discord Rich Presence needs the Lunarya application id; empty = off.
pub const DISCORD_CLIENT_ID: &str = match option_env!("LUNARYA_DISCORD_CLIENT_ID") {
    Some(id) => id,
    None => "",
};

pub const MODRINTH_API_URL: &str = "https://api.modrinth.com";
pub const MODRINTH_CDN_PREFIX: &str = "https://cdn.modrinth.com/data/";
pub const CURSEFORGE_API_URL: &str = "https://api.curseforge.com/v1";
pub const CURSEFORGE_GAME_ID: u32 = 432;
// Same (daedalus) format as the upstream meta server, run publicly by Modrinth.
/// A Lunarya Központ: fiókok, barátok, a szerverhez csatlakozás igazolása
pub const KOZPONT_URL: &str = "https://kozpont.lunarya.hu";
/// A Lunarya szerver (a kliensmod főmenüjének egy kattintásos csatlakozása)
pub const LUNARYA_SERVER_NAME: &str = "Lunarya";
pub const LUNARYA_SERVER_HOST: &str = "node.solaryn.hu";
pub const LUNARYA_SERVER_ADDRESS: &str = "node.solaryn.hu:25590";
/// Ehhez a Minecraft-verzióhoz (Fabric) készül a beépített Lunarya kliensmod
pub const LUNARYA_CLIENT_MC_VERSION: &str = "26.3";

pub const METADATA_API_URL: &str = "https://launcher-meta.modrinth.com";
pub const MCLOGS_API_URL: &str = "https://api.mclo.gs/1";
pub const SKYCLIENT_BASE_URL: &str =
    "https://raw.githubusercontent.com/SkyblockClient/SkyblockClient-REPO/refs/heads/main/v1";
// Lunarya data (versions, bundles, terms) lives in the public GitHub repo under data/.
pub const META_URL_BASE: &str = "https://raw.githubusercontent.com/Imperiu4s/lunarya/main/data";
pub const TOS_URL: &str = "https://lunarya.hu/szabalyzat";
pub const PRIVACY_URL: &str = "https://lunarya.hu/szabalyzat";
// Lunarya: friends, chat and cosmetics come later from our own server; empty = off.
pub const PLUS_BACKEND_URL: &str = "";
pub const CRASH_DATA_URL: &str =
    "https://raw.githubusercontent.com/Imperiu4s/lunarya/main/data/lunarya/crashes.json";

pub const DISCORD_URL: &str = "https://lunarya.hu";

// Lunarya: no crash telemetry is sent anywhere unless a DSN is set at build time.
pub const SENTRY_DSN: &str = match option_env!("LUNARYA_SENTRY_DSN") {
    Some(dsn) => dsn,
    None => "",
};

pub const LAUNCHER_LABEL: &str = concat!(
    "Lunarya v",
    env!("CARGO_PKG_VERSION"),
    cfg_select! {
        debug_assertions => " (debug)",
        _ => " (release)"
    }
);

pub const TARGET_OS: &str = cfg_select! {
    target_os = "windows" => "windows",
    target_os = "macos" => "osx",
    target_os = "linux" => "linux"
};

pub const NATIVE_ARCH: &str = cfg_select! {
    target_arch = "x86" => "32",
    target_arch = "x86_64" => "64",
    _ => "64"
};

pub const JAVA_BIN: &str = if cfg!(windows) { "javaw.exe" } else { "java" };

pub const ARCH_WIDTH: &str = if cfg!(target_pointer_width = "64") {
    "64"
} else {
    "32"
};

pub const LINE_ENDING: &str = if cfg!(windows) { "\r\n" } else { "\n" };
pub const CLASSPATH_SEPARATOR: &str = if cfg!(windows) { ";" } else { ":" };
