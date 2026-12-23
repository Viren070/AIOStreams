use std::ffi::c_char;
use std::sync::OnceLock;

use log::{LevelFilter, Log, Metadata, Record};

type Sink = extern "C" fn(*const c_char);

struct Logger(OnceLock<Sink>);

static LOGGER: Logger = Logger(OnceLock::new());

impl Log for Logger {
    fn enabled(&self, metadata: &Metadata) -> bool {
        metadata.level() <= log::max_level()
    }

    fn log(&self, record: &Record) {
        if let Some(sink) = self.0.get() {
            let line = format!("{} {}: {}", record.level(), record.target(), record.args());
            sink(crate::owned(line).as_ptr());
        }
    }

    fn flush(&self) {}
}

#[unsafe(no_mangle)]
pub extern "C" fn engine_log(sink: Sink) {
    let _ = LOGGER.0.set(sink);
    if log::set_logger(&LOGGER).is_ok() {
        log::set_max_level(LevelFilter::Info);
    }
}
