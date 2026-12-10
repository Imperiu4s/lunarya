//! Az indítóparancs összeállítása hangolt JVM-beállításokkal, majd indítás.

use super::install::Prepared;
use super::manifest::{self, ArgValue, Argument, Features};
use crate::branding::Branding;
use crate::settings::{self, GcMode, Settings};
use crate::center::Session;
use crate::{paths, util};
use anyhow::{Context, Result};
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};

pub struct LaunchCommand {
    pub java: PathBuf,
    pub args: Vec<String>,
    /// Környezeti változók a játéknak (a Központ-token nem kerül a parancssorba).
    pub env: Vec<(String, String)>,
    /// A játék munkamappája.
    pub dir: PathBuf,
}

/// Melyik GC-t használjuk ténylegesen.
pub fn resolve_gc(mode: GcMode, memory_mb: u32, java_major: u32) -> GcMode {
    match mode {
        GcMode::Auto => {
            // A generációs ZGC szinte akadásmentes, de sok mag és RAM kell neki.
            if java_major >= 21 && settings::cpu_threads() >= 8 && memory_mb >= 6144 {
                GcMode::Zgc
            } else {
                GcMode::G1
            }
        }
        m => m,
    }
}

/// Teljesítményre hangolt JVM kapcsolók (a brucethemoose-féle
/// "Minecraft Performance Flags" mérések alapján, kliensre igazítva).
/// Az ismeretlen kapcsolókat a JVM figyelmen kívül hagyja, így bármely
/// Java verzióval biztonságos.
pub fn tuned_jvm_args(s: &Settings, java_major: u32) -> Vec<String> {
    let mem = s.effective_memory_mb();
    let gc = resolve_gc(s.gc, mem, java_major);
    let mut a: Vec<String> = Vec::with_capacity(48);
    let mut push = |items: &[&str]| a.extend(items.iter().map(|s| s.to_string()));

    push(&[
        "-XX:+IgnoreUnrecognizedVMOptions",
        "-XX:+UnlockExperimentalVMOptions",
        "-XX:+UnlockDiagnosticVMOptions",
    ]);
    // Rögzített heap: nincs futás közbeni átméretezés.
    let heap = [format!("-Xms{mem}M"), format!("-Xmx{mem}M")];
    push(&[heap[0].as_str(), heap[1].as_str()]);
    push(&[
        "-XX:+AlwaysActAsServerClassMachine",
        "-XX:+DisableExplicitGC",
        "-XX:+UseNUMA",
        "-XX:+PerfDisableSharedMem",
        "-XX:+UseFastUnorderedTimeStamps",
        "-XX:+UseCriticalJavaThreadPriority",
        // JIT: nagyobb kódgyorsítótár, nagy metódusok fordítása is
        "-XX:ReservedCodeCacheSize=400M",
        "-XX:NonNMethodCodeHeapSize=12M",
        "-XX:ProfiledCodeHeapSize=194M",
        "-XX:NonProfiledCodeHeapSize=194M",
        "-XX:-DontCompileHugeMethods",
        "-XX:MaxNodeLimit=240000",
        "-XX:NodeLimitFudgeFactor=8000",
        "-XX:+UseVectorCmov",
    ]);
    if cfg!(windows) {
        push(&["-XX:ThreadPriorityPolicy=1"]);
    }
    match gc {
        GcMode::Zgc => {
            push(&[
                "-XX:+UseZGC",
                "-XX:AllocatePrefetchStyle=1",
                "-XX:-ZProactive",
            ]);
            if (21..23).contains(&java_major) {
                push(&["-XX:+ZGenerational"]);
            }
        }
        _ => push(&[
            "-XX:+UseG1GC",
            "-XX:MaxGCPauseMillis=37",
            "-XX:G1HeapRegionSize=16M",
            "-XX:G1NewSizePercent=23",
            "-XX:G1ReservePercent=20",
            "-XX:SurvivorRatio=32",
            "-XX:G1MixedGCCountTarget=3",
            "-XX:G1HeapWastePercent=20",
            "-XX:InitiatingHeapOccupancyPercent=10",
            "-XX:G1RSetUpdatingPauseTimePercent=0",
            "-XX:MaxTenuringThreshold=1",
            "-XX:G1SATBBufferEnqueueingThresholdPercent=30",
            "-XX:G1ConcMarkStepDurationMillis=5.0",
            "-XX:GCTimeRatio=99",
            "-XX:AllocatePrefetchStyle=3",
        ]),
    }
    if java_major >= 24 {
        // Kompakt objektumfejlécek (JEP 519): ~10-20% kisebb heap, jobb gyorsítótár-kihasználás
        push(&["-XX:+UseCompactObjectHeaders"]);
    }
    if cfg!(target_os = "linux") {
        push(&["-XX:+UseTransparentHugePages"]);
    }
    push(&["-Dlog4j2.formatMsgNoLookups=true", "-Dfile.encoding=UTF-8"]);
    // A feloldott szervercímek 10 percig a gyorsítótárban maradnak (a JVM alapból 30 mp):
    // a kliens induláskor előre feloldja őket, így a Többjátékos lista azonnal pingel.
    push(&["-Dsun.net.inetaddr.ttl=600"]);
    a.extend(s.extra_jvm_args.split_whitespace().map(String::from));
    a
}

fn substitute(s: &str, vars: &HashMap<&str, String>) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find("${") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        match after.find('}') {
            Some(end) => {
                let key = &after[..end];
                match vars.get(key) {
                    Some(v) => out.push_str(v),
                    None => {
                        out.push_str("${");
                        out.push_str(key);
                        out.push('}');
                    }
                }
                rest = &after[end + 1..];
            }
            None => {
                out.push_str(&rest[start..]);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

fn push_args(out: &mut Vec<String>, list: &[Argument], f: &Features, vars: &HashMap<&str, String>) {
    for arg in list {
        match arg {
            Argument::Plain(s) => out.push(substitute(s, vars)),
            Argument::Conditional { rules, value } => {
                if manifest::rules_allow(rules, f) {
                    match value {
                        ArgValue::One(s) => out.push(substitute(s, vars)),
                        ArgValue::Many(v) => out.extend(v.iter().map(|s| substitute(s, vars))),
                    }
                }
            }
        }
    }
}

pub fn build_command(
    prep: &Prepared,
    s: &Settings,
    b: &Branding,
    account: &Session,
    auto_join: bool,
) -> Result<LaunchCommand> {
    let username = account.username.as_str();
    let paths = paths::get();
    let v = &prep.version;
    let supports_quick_play = v.arguments.as_ref().is_some_and(|a| {
        a.game.iter().any(|arg| {
            arg.values()
                .iter()
                .any(|s| s.contains("${quickPlayMultiplayer}"))
        })
    });
    let features = Features {
        custom_resolution: s.window_width > 0 && s.window_height > 0,
        quick_play_multiplayer: auto_join && supports_quick_play,
    };
    let sep = if cfg!(windows) { ";" } else { ":" };
    let classpath = prep
        .classpath
        .iter()
        .map(|p| util::path_str(p))
        .collect::<Vec<_>>()
        .join(sep);

    let vars: HashMap<&str, String> = HashMap::from([
        ("auth_player_name", username.to_string()),
        ("version_name", v.id.clone()),
        ("game_directory", util::path_str(&prep.game_dir)),
        ("assets_root", util::path_str(&paths.assets)),
        ("game_assets", util::path_str(&paths.assets)),
        ("assets_index_name", prep.asset_index_id.clone()),
        ("auth_uuid", account.uuid.clone()),
        ("auth_access_token", "0".to_string()),
        ("auth_session", "0".to_string()),
        ("clientid", "0".to_string()),
        ("auth_xuid", "0".to_string()),
        ("user_type", "msa".to_string()),
        ("user_properties", "{}".to_string()),
        // A címképernyőn így látszik: "Minecraft 1.x.x/Lunarya"
        ("version_type", "Lunarya".to_string()),
        ("resolution_width", s.window_width.to_string()),
        ("resolution_height", s.window_height.to_string()),
        ("quickPlayMultiplayer", b.server.join_address()),
        ("natives_directory", util::path_str(&prep.natives_dir)),
        ("launcher_name", "Lunarya".to_string()),
        ("launcher_version", env!("CARGO_PKG_VERSION").to_string()),
        ("classpath", classpath.clone()),
        ("classpath_separator", sep.to_string()),
        ("library_directory", util::path_str(&paths.libraries)),
    ]);

    let mut args = tuned_jvm_args(s, prep.java_major);
    // A Lunarya kliensmod innen tudja a szerver adatait (lunarya.toml).
    if b.server.is_configured() {
        args.push(format!("-Dlunarya.server={}", b.server.display_address()));
        args.push(format!("-Dlunarya.serverName={}", b.server.name));
    }
    args.push(format!("-Dlunarya.version={}", env!("CARGO_PKG_VERSION")));
    // A Központ: a kliens innen igazolja a csatlakozást, és innen tölti a skineket.
    args.push(format!("-Dlunarya.center={}", b.center.base()));
    let mut auth_hosts = vec![b.center.host()];
    if b.server.is_configured() {
        auth_hosts.insert(0, b.server.address.trim().to_lowercase());
    }
    args.push(format!("-Dlunarya.authHosts={}", auth_hosts.join(",")));
    let discord = b.discord.app_id.trim();
    if !discord.is_empty() {
        args.push(format!("-Dlunarya.discordApp={discord}"));
    }
    match &v.arguments {
        Some(a) if !a.jvm.is_empty() => push_args(&mut args, &a.jvm, &features, &vars),
        _ => {
            args.push(format!(
                "-Djava.library.path={}",
                util::path_str(&prep.natives_dir)
            ));
            args.push("-cp".into());
            args.push(classpath);
        }
    }
    if let Some(l) = &prep.logging_arg {
        args.push(l.clone());
    }
    args.push(
        v.main_class
            .clone()
            .context("A verzióból hiányzik a mainClass")?,
    );
    match &v.arguments {
        Some(a) if !a.game.is_empty() => push_args(&mut args, &a.game, &features, &vars),
        _ => {
            if let Some(legacy) = &v.minecraft_arguments {
                args.extend(legacy.split_whitespace().map(|t| substitute(t, &vars)));
            }
        }
    }
    if auto_join && !supports_quick_play {
        args.extend([
            "--server".into(),
            b.server.address.trim().to_string(),
            "--port".into(),
            b.server.port.to_string(),
        ]);
    }
    if s.fullscreen {
        args.push("--fullscreen".into());
    }
    let mut env = Vec::new();
    // A Központ-tokent csak a Lunarya kliens kapja meg (saját példányban idegen modok futhatnak).
    if !account.token.is_empty() && !prep.custom {
        env.push(("LUNARYA_SESSION".to_string(), account.token.clone()));
    }
    Ok(LaunchCommand {
        java: prep.java.clone(),
        args,
        env,
        dir: prep.game_dir.clone(),
    })
}

pub fn output_log() -> PathBuf {
    paths::get().logs.join("game-output.log")
}

pub fn spawn(cmd: &LaunchCommand, s: &Settings) -> Result<Child> {
    let paths = paths::get();
    std::fs::create_dir_all(&paths.logs)?;
    std::fs::create_dir_all(&cmd.dir)?;
    // Fájlba irányított kimenet: a launcher bezárható, a játék fut tovább.
    let out = std::fs::File::create(output_log())?;
    let err = out.try_clone()?;
    if s.prefer_dgpu {
        super::gpu::prefer_high_performance(&cmd.java);
    }

    let mut c = Command::new(&cmd.java);
    c.args(&cmd.args)
        .current_dir(&cmd.dir)
        .stdin(Stdio::null())
        .stdout(out)
        .stderr(err)
        .env_remove("_JAVA_OPTIONS")
        .env_remove("JAVA_TOOL_OPTIONS")
        .env_remove("LUNARYA_SESSION")
        .envs(cmd.env.iter().map(|(k, v)| (k, v)));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        const ABOVE_NORMAL_PRIORITY_CLASS: u32 = 0x0000_8000;
        let mut flags = CREATE_NO_WINDOW;
        if s.high_priority {
            flags |= ABOVE_NORMAL_PRIORITY_CLASS;
        }
        c.creation_flags(flags);
    }
    log::info!("Indítás: \"{}\" {}", cmd.java.display(), cmd.args.join(" "));
    c.spawn()
        .with_context(|| format!("A játék nem indítható: {}", cmd.java.display()))
}

/// A játék kimenetének utolsó sorai (összeomláskor). Az olvasható
/// instance/logs/latest.log-ot részesíti előnyben a nyers konzol-XML helyett.
pub fn output_tail(game_dir: &std::path::Path, lines: usize) -> String {
    let latest = game_dir.join("logs").join("latest.log");
    let modified = |p: &std::path::Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
    let source = match (modified(&latest), modified(&output_log())) {
        (Some(a), Some(b)) if a >= b => latest,
        _ => output_log(),
    };
    let text = std::fs::read(source)
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .unwrap_or_default();
    let all: Vec<&str> = text.lines().collect();
    all[all.len().saturating_sub(lines)..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn substitution() {
        let vars = HashMap::from([("a", "1".to_string()), ("b", "x y".to_string())]);
        assert_eq!(substitute("-D${a}=${b}", &vars), "-D1=x y");
        assert_eq!(substitute("${missing}", &vars), "${missing}");
        assert_eq!(substitute("plain", &vars), "plain");
        assert_eq!(substitute("broken ${a", &vars), "broken ${a");
    }
}
