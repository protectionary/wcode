use serde::Serialize;
use std::process::Stdio;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::Mutex;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalEvent {
    pub stream: String,
    pub data: String,
    pub code: Option<i32>,
    pub source: String,
}

#[derive(Default)]
pub struct TerminalManager {
    child: Arc<Mutex<Option<Child>>>,
    stdin: Arc<Mutex<Option<ChildStdin>>>,
    task_child: Arc<Mutex<Option<Child>>>,
}

impl TerminalManager {
    pub async fn start_shell(&self, app: AppHandle, cwd: &str) -> Result<(), String> {
        self.stop_shell().await;

        let mut cmd = if cfg!(windows) {
            let mut c = Command::new("powershell.exe");
            c.args(["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "-"]);
            c.creation_flags(CREATE_NO_WINDOW);
            c
        } else {
            Command::new("sh")
        };

        cmd.current_dir(cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = cmd.spawn().map_err(|e| format!("Failed to spawn shell: {e}"))?;
        let stdin = child.stdin.take();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();

        *self.stdin.lock().await = stdin;
        *self.child.lock().await = Some(child);

        if let Some(out) = stdout {
            let app_out = app.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_out.emit(
                        "terminal-event",
                        TerminalEvent {
                            stream: "stdout".into(),
                            data: line,
                            code: None,
                            source: "shell".into(),
                        },
                    );
                }
            });
        }

        if let Some(err) = stderr {
            let app_err = app.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_err.emit(
                        "terminal-event",
                        TerminalEvent {
                            stream: "stderr".into(),
                            data: line,
                            code: None,
                            source: "shell".into(),
                        },
                    );
                }
            });
        }

        Ok(())
    }

    pub async fn send_input(&self, line: &str) -> Result<(), String> {
        let mut guard = self.stdin.lock().await;
        let stdin = guard.as_mut().ok_or_else(|| "Terminal shell is not running".to_string())?;
        stdin
            .write_all(format!("{line}\n").as_bytes())
            .await
            .map_err(|e| format!("Failed to write to shell: {e}"))?;
        stdin
            .flush()
            .await
            .map_err(|e| format!("Failed to flush shell stdin: {e}"))
    }

    pub async fn stop_shell(&self) {
        *self.stdin.lock().await = None;
        if let Some(mut child) = self.child.lock().await.take() {
            kill_tree(&mut child).await;
        }
    }

    pub async fn run_task(&self, app: AppHandle, cwd: &str, command: &str) -> Result<(), String> {
        self.stop_task().await;

        let trimmed = command.trim();
        if trimmed.is_empty() {
            return Err("Run command is empty".into());
        }

        let _ = app.emit(
            "terminal-event",
            TerminalEvent {
                stream: "status".into(),
                data: trimmed.to_string(),
                code: None,
                source: "task".into(),
            },
        );

        let mut cmd = if cfg!(windows) {
            let mut c = Command::new("cmd.exe");
            c.args(["/C", trimmed]);
            c.creation_flags(CREATE_NO_WINDOW);
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-c", trimmed]);
            c
        };

        cmd.current_dir(cwd)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = cmd.spawn().map_err(|e| format!("Failed to run command: {e}"))?;
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let slot = self.task_child.clone();
        *slot.lock().await = Some(child);

        if let Some(out) = stdout {
            let app_out = app.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(out).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_out.emit(
                        "terminal-event",
                        TerminalEvent {
                            stream: "stdout".into(),
                            data: line,
                            code: None,
                            source: "task".into(),
                        },
                    );
                }
            });
        }

        if let Some(err) = stderr {
            let app_err = app.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let _ = app_err.emit(
                        "terminal-event",
                        TerminalEvent {
                            stream: "stderr".into(),
                            data: line,
                            code: None,
                            source: "task".into(),
                        },
                    );
                }
            });
        }

        tokio::spawn(async move {
            loop {
                tokio::time::sleep(std::time::Duration::from_millis(80)).await;
                let mut guard = slot.lock().await;
                let Some(child) = guard.as_mut() else {
                    break;
                };
                match child.try_wait() {
                    Ok(Some(status)) => {
                        let code = status.code().unwrap_or(-1);
                        *guard = None;
                        let _ = app.emit(
                            "terminal-event",
                            TerminalEvent {
                                stream: "exit".into(),
                                data: format!("Exited with code {code}"),
                                code: Some(code),
                                source: "task".into(),
                            },
                        );
                        break;
                    }
                    Ok(None) => continue,
                    Err(_) => {
                        *guard = None;
                        break;
                    }
                }
            }
        });

        Ok(())
    }

    pub async fn stop_task(&self) {
        if let Some(mut child) = self.task_child.lock().await.take() {
            kill_tree(&mut child).await;
        }
    }

    pub async fn shutdown(&self) {
        self.stop_task().await;
        self.stop_shell().await;
    }
}

pub async fn kill_tree(child: &mut Child) {
    #[cfg(windows)]
    if let Some(pid) = child.id() {
        let _ = std::process::Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
    let _ = child.kill().await;
    let _ = child.wait().await;
}
