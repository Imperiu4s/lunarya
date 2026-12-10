use std::fs::File;
use std::io::Write;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

/// Minimális, gyors fájl-logger: logs/launcher.log
struct Logger {
    file: Mutex<Option<File>>,
    start: Instant,
    echo: bool,
}

static LOGGER: OnceLock<Logger> = OnceLock::new();
const OWN_CRATE: &str = env!("CARGO_CRATE_NAME");

impl log::Log for Logger {
    fn enabled(&self, meta: &log::Metadata) -> bool {
        if meta.target().starts_with(OWN_CRATE) {
            meta.level() <= log::Level::Debug
        } else {
            meta.level() <= log::Level::Warn
        }
    }

    fn log(&self, record: &log::Record) {
        if !self.enabled(record.metadata()) {
            return;
        }
        let line = format!(
            "[{:>9.3}] {:<5} {}\n",
            self.start.elapsed().as_secs_f32(),
            record.level(),
            record.args()
        );
        if self.echo {
            eprint!("{line}");
        }
        if let Ok(mut guard) = self.file.lock() {
            if let Some(f) = guard.as_mut() {
                let _ = f.write_all(line.as_bytes());
            }
        }
    }

    fn flush(&self) {
        if let Ok(mut guard) = self.file.lock() {
            if let Some(f) = guard.as_mut() {
                let _ = f.flush();
            }
        }
    }
}

pub fn init(echo: bool) {
    let logs = &crate::paths::get().logs;
    let _ = std::fs::create_dir_all(logs);
    let file = File::create(logs.join("launcher.log")).ok();
    let logger = LOGGER.get_or_init(|| Logger {
        file: Mutex::new(file),
        start: Instant::now(),
        echo: echo || cfg!(debug_assertions),
    });
    if log::set_logger(logger).is_ok() {
        log::set_max_level(log::LevelFilter::Debug);
    }
}
