//! End-to-end check of REVIEW-RUN03 M1: the real binary exits cleanly (status 0, after draining)
//! on SIGTERM, the signal container runtimes send. Without a SIGTERM handler the process would be
//! killed by the signal (non-zero / signal exit status).
#![cfg(unix)]

use std::io::{BufRead, BufReader};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

#[test]
fn binary_exits_cleanly_on_sigterm() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_identity"))
        .env("IDENTITY_ADDR", "127.0.0.1:0")
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn identity binary");

    let stderr = child.stderr.take().expect("stderr");
    let (tx, rx) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });

    let wait_for = |needle: &str| -> String {
        loop {
            let line = rx
                .recv_timeout(Duration::from_secs(10))
                .unwrap_or_else(|_| panic!("timed out waiting for {needle:?}"));
            if line.contains(needle) {
                return line;
            }
        }
    };

    wait_for("identity listening on");

    let status = Command::new("kill")
        .args(["-TERM", &child.id().to_string()])
        .status()
        .expect("run kill");
    assert!(status.success(), "kill -TERM failed");

    assert!(wait_for("received").contains("SIGTERM"));
    wait_for("identity stopped");

    let exit = child.wait().expect("wait for identity");
    assert!(
        exit.success(),
        "expected clean exit on SIGTERM, got {exit:?}"
    );
}
