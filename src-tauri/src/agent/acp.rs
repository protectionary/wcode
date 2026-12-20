use super::events::{AgentEvent, PermissionOption, PlanEntry, SlashCommand};
use crate::config::ProviderProfile;
use crate::terminal::kill_tree;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};
use tokio::sync::{oneshot, Mutex};
use uuid::Uuid;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

struct AcpInner {
    child: Child,
    stdin: Arc<Mutex<ChildStdin>>,
    next_id: AtomicU64,
    pending_rpc: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>,
    pending_perms: Arc<Mutex<HashMap<String, oneshot::Sender<Option<String>>>>>,
    conversation_id: Arc<Mutex<String>>,
    available_commands: Arc<Mutex<Vec<SlashCommand>>>,
    session_id: Option<String>,
    provider_id: String,
    cwd: String,
}

pub struct AcpClient {
    inner: Arc<Mutex<AcpInner>>,
}

impl AcpClient {
    pub async fn spawn(
        app: AppHandle,
        profile: &ProviderProfile,
        cwd: &str,
        conversation_id: &str,
    ) -> Result<Self, String> {
        let program = profile.command.trim();
        if program.is_empty() {
            return Err(format!("ACP provider '{}' has no command configured", profile.name));
        }

        emit_status(&app, conversation_id, &profile.id, "connecting", &format!("Starting {program}"));

        let mut cmd = build_command(program, &profile.args);
        cmd.current_dir(cwd)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        for (k, v) in &profile.env {
            if !k.trim().is_empty() {
                cmd.env(k.trim(), v);
            }
        }

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Failed to spawn ACP command '{program}': {e}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Failed to open ACP stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Failed to open ACP stdout".to_string())?;
        let stderr = child.stderr.take();

        let stdin_arc = Arc::new(Mutex::new(stdin));
        let pending_rpc: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let pending_perms: Arc<Mutex<HashMap<String, oneshot::Sender<Option<String>>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let conv_arc = Arc::new(Mutex::new(conversation_id.to_string()));
        let cmds_arc: Arc<Mutex<Vec<SlashCommand>>> = Arc::new(Mutex::new(Vec::new()));

        let reader_app = app.clone();
        let reader_stdin = stdin_arc.clone();
        let reader_rpc = pending_rpc.clone();
        let reader_perms = pending_perms.clone();
        let reader_conv = conv_arc.clone();
        let reader_cmds = cmds_arc.clone();
        let reader_cwd = cwd.to_string();
        let reader_provider = profile.id.clone();
        let reader_provider_id = profile.id.clone();

        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let Ok(msg) = serde_json::from_str::<Value>(trimmed) else {
                    continue;
                };
                handle_inbound_message(
                    reader_app.clone(),
                    reader_stdin.clone(),
                    reader_rpc.clone(),
                    reader_perms.clone(),
                    reader_conv.clone(),
                    reader_cmds.clone(),
                    reader_provider_id.clone(),
                    reader_cwd.clone(),
                    msg,
                )
                .await;
            }

            let mut waiting = reader_rpc.lock().await;
            for (_, tx) in waiting.drain() {
                let _ = tx.send(Err("ACP agent process closed stdout".into()));
            }
            drop(waiting);

            let mut perms = reader_perms.lock().await;
            for (_, tx) in perms.drain() {
                let _ = tx.send(None);
            }
            drop(perms);

            let cid = reader_conv.lock().await.clone();
            emit_status(&reader_app, &cid, &reader_provider, "stopped", "Process exited");
        });

        if let Some(err) = stderr {
            let err_app = app.clone();
            let err_conv = conv_arc.clone();
            tokio::spawn(async move {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let trimmed = line.trim();
                    if trimmed.is_empty() {
                        continue;
                    }
                    let cid = err_conv.lock().await.clone();
                    let _ = err_app.emit(
                        "agent-event",
                        AgentEvent::ThoughtDelta {
                            conversation_id: cid,
                            text: format!("[stderr] {trimmed}\n"),
                        },
                    );
                }
            });
        }

        let client = Self {
            inner: Arc::new(Mutex::new(AcpInner {
                child,
                stdin: stdin_arc,
                next_id: AtomicU64::new(1),
                pending_rpc,
                pending_perms,
                conversation_id: conv_arc,
                available_commands: cmds_arc.clone(),
                session_id: None,
                provider_id: profile.id.clone(),
                cwd: cwd.to_string(),
            })),
        };

        let init_params = json!({
            "protocolVersion": 1,
            "clientInfo": {
                "name": "wcode",
                "version": "0.1.0"
            },
            "capabilities": {
                "fs": {
                    "readTextFile": true,
                    "writeTextFile": true
                },
                "terminal": false
            }
        });

        let init_res = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            client.request("initialize", init_params),
        )
        .await
        .map_err(|_| "ACP initialize handshake timed out".to_string())??;

        let agent_name = init_res
            .pointer("/agentInfo/name")
            .and_then(Value::as_str)
            .unwrap_or(profile.name.as_str());

        let session_res = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            client.request(
                "session/new",
                json!({
                    "cwd": cwd,
                    "mcpServers": []
                }),
            ),
        )
        .await
        .map_err(|_| "ACP session/new handshake timed out".to_string())??;

        let session_id = session_res
            .get("sessionId")
            .and_then(Value::as_str)
            .ok_or_else(|| "ACP session/new response missing sessionId".to_string())?
            .to_string();

        client.inner.lock().await.session_id = Some(session_id);
        let init_cmds = parse_available_commands(
            session_res
                .get("availableCommands")
                .or_else(|| session_res.get("commands")),
        );
        if !init_cmds.is_empty() {
            *cmds_arc.lock().await = init_cmds.clone();
            let _ = app.emit(
                "agent-event",
                AgentEvent::AvailableCommands {
                    conversation_id: conversation_id.to_string(),
                    provider_id: profile.id.clone(),
                    commands: init_cmds,
                },
            );
        }
        emit_status(&app, conversation_id, &profile.id, "ready", &format!("Connected to {agent_name}"));
        Ok(client)
    }

    pub async fn available_commands(&self) -> Vec<SlashCommand> {
        let cmds = self.inner.lock().await.available_commands.clone();
        let guard = cmds.lock().await;
        guard.clone()
    }

    pub async fn matches(&self, provider_id: &str, cwd: &str) -> bool {
        let guard = self.inner.lock().await;
        guard.provider_id == provider_id && guard.cwd == cwd && guard.session_id.is_some()
    }

    pub async fn prompt(
        &self,
        app: AppHandle,
        conversation_id: &str,
        prompt_text: &str,
    ) -> Result<(), String> {
        let (session_id, provider_id) = {
            let guard = self.inner.lock().await;
            *guard.conversation_id.lock().await = conversation_id.to_string();
            let sid = guard
                .session_id
                .clone()
                .ok_or_else(|| "ACP session is not initialized".to_string())?;
            (sid, guard.provider_id.clone())
        };

        emit_status(&app, conversation_id, &provider_id, "streaming", "Working");

        let params = json!({
            "sessionId": session_id,
            "prompt": [
                {
                    "type": "text",
                    "text": prompt_text
                }
            ]
        });

        let result = self.request("session/prompt", params).await;
        match result {
            Ok(val) => {
                let stop_reason = val
                    .get("stopReason")
                    .and_then(Value::as_str)
                    .unwrap_or("end_turn")
                    .to_string();
                let _ = app.emit(
                    "agent-event",
                    AgentEvent::TurnDone {
                        conversation_id: conversation_id.to_string(),
                        stop_reason,
                    },
                );
                emit_status(&app, conversation_id, &provider_id, "ready", "Ready");
                Ok(())
            }
            Err(err) => {
                let _ = app.emit(
                    "agent-event",
                    AgentEvent::Error {
                        conversation_id: conversation_id.to_string(),
                        code: "acp_prompt_error".into(),
                        status_code: None,
                        message: err.clone(),
                    },
                );
                emit_status(&app, conversation_id, &provider_id, "error", "Request failed");
                Err(err)
            }
        }
    }

    pub async fn cancel(&self) {
        let (stdin, session_id) = {
            let guard = self.inner.lock().await;
            (guard.stdin.clone(), guard.session_id.clone())
        };
        let Some(sid) = session_id else {
            return;
        };
        let note = json!({
            "jsonrpc": "2.0",
            "method": "session/cancel",
            "params": { "sessionId": sid }
        });
        let _ = write_json_line(&stdin, &note).await;
    }

    pub async fn resolve_permission(&self, request_id: &str, option_id: Option<String>) -> bool {
        let perms = self.inner.lock().await.pending_perms.clone();
        let tx = perms.lock().await.remove(request_id);
        let Some(sender) = tx else {
            return false;
        };
        sender.send(option_id).is_ok()
    }

    pub async fn shutdown(&self) {
        let mut guard = self.inner.lock().await;
        let mut perms = guard.pending_perms.lock().await;
        for (_, tx) in perms.drain() {
            let _ = tx.send(None);
        }
        drop(perms);
        kill_tree(&mut guard.child).await;
        guard.session_id = None;
    }

    async fn request(&self, method: &str, params: Value) -> Result<Value, String> {
        let (id, rx, stdin) = {
            let guard = self.inner.lock().await;
            let id = guard.next_id.fetch_add(1, Ordering::Relaxed);
            let (tx, rx) = oneshot::channel();
            guard.pending_rpc.lock().await.insert(id, tx);
            (id, rx, guard.stdin.clone())
        };

        let payload = json!({
            "jsonrpc": "2.0",
            "id": id,
            "method": method,
            "params": params
        });

        if let Err(err) = write_json_line(&stdin, &payload).await {
            self.inner.lock().await.pending_rpc.lock().await.remove(&id);
            return Err(err);
        }

        rx.await.map_err(|_| "ACP response channel closed".to_string())?
    }
}

async fn write_json_line(stdin: &Arc<Mutex<ChildStdin>>, payload: &Value) -> Result<(), String> {
    let encoded = serde_json::to_string(payload).map_err(|e| format!("JSON encode error: {e}"))?;
    let mut guard = stdin.lock().await;
    guard
        .write_all(encoded.as_bytes())
        .await
        .map_err(|e| format!("Failed writing to ACP stdin: {e}"))?;
    guard
        .write_all(b"\n")
        .await
        .map_err(|e| format!("Failed writing newline to ACP stdin: {e}"))?;
    guard
        .flush()
        .await
        .map_err(|e| format!("Failed flushing ACP stdin: {e}"))
}

async fn handle_inbound_message(
    app: AppHandle,
    stdin: Arc<Mutex<ChildStdin>>,
    pending_rpc: Arc<Mutex<HashMap<u64, oneshot::Sender<Result<Value, String>>>>>,
    pending_perms: Arc<Mutex<HashMap<String, oneshot::Sender<Option<String>>>>>,
    conv_id: Arc<Mutex<String>>,
    available_commands: Arc<Mutex<Vec<SlashCommand>>>,
    provider_id: String,
    cwd: String,
    msg: Value,
) {
    let method = msg.get("method").and_then(Value::as_str);
    let id = msg.get("id");

    // Response to an outbound client request.
    if method.is_none() {
        let Some(req_id) = id.and_then(Value::as_u64) else {
            return;
        };
        let tx = pending_rpc.lock().await.remove(&req_id);
        let Some(sender) = tx else {
            return;
        };
        if let Some(err) = msg.get("error") {
            let err_msg = err
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("ACP error")
                .to_string();
            let _ = sender.send(Err(err_msg));
            return;
        }
        let result = msg.get("result").cloned().unwrap_or(Value::Null);
        let _ = sender.send(Ok(result));
        return;
    }

    let method = method.unwrap_or_default();
    let params = msg.get("params").cloned().unwrap_or(Value::Null);
    let conversation_id = conv_id.lock().await.clone();

    if method == "session/update" {
        emit_session_update(&app, &conversation_id, &provider_id, &available_commands, &params).await;
        return;
    }

    let Some(rpc_id) = id.cloned() else {
        return;
    };

    match method {
        "session/request_permission" => {
            let request_id = Uuid::new_v4().to_string();
            let tool_call_id = params
                .pointer("/toolCall/toolCallId")
                .or_else(|| params.get("toolCallId"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let title = params
                .pointer("/toolCall/title")
                .or_else(|| params.get("title"))
                .and_then(Value::as_str)
                .unwrap_or("Permission requested")
                .to_string();
            let detail = params
                .get("message")
                .or_else(|| params.pointer("/toolCall/rawInput"))
                .map(stringify_compact)
                .unwrap_or_default();

            let mut options = parse_permission_options(params.get("options"));
            if options.is_empty() {
                options = vec![
                    PermissionOption {
                        id: "allow_once".into(),
                        label: "Allow".into(),
                        kind: "allow_once".into(),
                    },
                    PermissionOption {
                        id: "reject_once".into(),
                        label: "Deny".into(),
                        kind: "reject_once".into(),
                    },
                ];
            }

            let (tx, rx) = oneshot::channel();
            pending_perms.lock().await.insert(request_id.clone(), tx);

            let _ = app.emit(
                "agent-event",
                AgentEvent::PermissionRequest {
                    conversation_id: conversation_id.clone(),
                    request_id,
                    tool_call_id,
                    title,
                    detail,
                    options,
                },
            );

            // Spawn reply waiter so stdout reading continues unblocked.
            tokio::spawn(async move {
                let decision = rx.await.ok().flatten();
                let outcome = match decision {
                    Some(option_id) => json!({
                        "outcome": {
                            "outcome": "selected",
                            "optionId": option_id
                        }
                    }),
                    None => json!({
                        "outcome": {
                            "outcome": "cancelled"
                        }
                    }),
                };
                let reply = json!({
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "result": outcome
                });
                let _ = write_json_line(&stdin, &reply).await;
            });
        }
        "fs/read_text_file" => {
            let reply = handle_fs_read(&cwd, &params, rpc_id);
            let _ = write_json_line(&stdin, &reply).await;
        }
        "fs/write_text_file" => {
            let reply = handle_fs_write(&app, &conversation_id, &cwd, &params, rpc_id);
            let _ = write_json_line(&stdin, &reply).await;
        }
        _ => {
            let reply = json!({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "error": {
                    "code": -32601,
                    "message": format!("Unsupported client method: {method}")
                }
            });
            let _ = write_json_line(&stdin, &reply).await;
        }
    }
}

async fn emit_session_update(
    app: &AppHandle,
    conversation_id: &str,
    provider_id: &str,
    available_commands: &Arc<Mutex<Vec<SlashCommand>>>,
    params: &Value,
) {
    let update = params.get("update").unwrap_or(params);
    let kind = update
        .get("sessionUpdate")
        .or_else(|| update.get("type"))
        .and_then(Value::as_str)
        .unwrap_or("");

    match kind {
        "available_commands_update" => {
            let commands = parse_available_commands(
                update
                    .get("availableCommands")
                    .or_else(|| update.get("commands")),
            );
            *available_commands.lock().await = commands.clone();
            let _ = app.emit(
                "agent-event",
                AgentEvent::AvailableCommands {
                    conversation_id: conversation_id.to_string(),
                    provider_id: provider_id.to_string(),
                    commands,
                },
            );
        }
        "agent_message_chunk" | "message_chunk" | "text" => {
            if let Some(text) = extract_chunk_text(update) {
                let _ = app.emit(
                    "agent-event",
                    AgentEvent::TextDelta {
                        conversation_id: conversation_id.to_string(),
                        text,
                    },
                );
            }
        }
        "agent_thought_chunk" | "thought_chunk" | "thought" => {
            if let Some(text) = extract_chunk_text(update) {
                let _ = app.emit(
                    "agent-event",
                    AgentEvent::ThoughtDelta {
                        conversation_id: conversation_id.to_string(),
                        text,
                    },
                );
            }
        }
        "plan" => {
            let entries: Vec<PlanEntry> = update
                .get("entries")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| {
                            let content = item.get("content").and_then(Value::as_str)?.to_string();
                            let status = item
                                .get("status")
                                .and_then(Value::as_str)
                                .unwrap_or("pending")
                                .to_string();
                            let priority = item
                                .get("priority")
                                .and_then(Value::as_str)
                                .map(str::to_string);
                            Some(PlanEntry {
                                content,
                                status,
                                priority,
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();

            let markdown = update
                .get("markdown")
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(|| format_plan_markdown(&entries));

            let _ = app.emit(
                "agent-event",
                AgentEvent::PlanUpdate {
                    conversation_id: conversation_id.to_string(),
                    title: update
                        .get("title")
                        .and_then(Value::as_str)
                        .unwrap_or("Execution Plan")
                        .to_string(),
                    markdown,
                    entries,
                },
            );
        }
        "tool_call" | "tool_call_update" => {
            let id = update
                .get("toolCallId")
                .or_else(|| update.get("id"))
                .and_then(Value::as_str)
                .unwrap_or("tool")
                .to_string();
            let title = update
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("Tool call")
                .to_string();
            let tool_kind = update
                .get("kind")
                .and_then(Value::as_str)
                .unwrap_or("other")
                .to_string();
            let status = update
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or("in_progress")
                .to_string();
            let detail = update
                .get("rawInput")
                .or_else(|| update.get("rawOutput"))
                .map(stringify_compact)
                .unwrap_or_default();

            let _ = app.emit(
                "agent-event",
                AgentEvent::ToolCall {
                    conversation_id: conversation_id.to_string(),
                    id: id.clone(),
                    title,
                    kind: tool_kind,
                    status,
                    detail,
                },
            );

            emit_embedded_diffs(app, conversation_id, &id, update.get("content"));
        }
        _ => {
            if let Some(text) = extract_chunk_text(update) {
                let _ = app.emit(
                    "agent-event",
                    AgentEvent::TextDelta {
                        conversation_id: conversation_id.to_string(),
                        text,
                    },
                );
            }
        }
    }
}

fn emit_embedded_diffs(app: &AppHandle, conversation_id: &str, tool_id: &str, content: Option<&Value>) {
    let Some(items) = content.and_then(Value::as_array) else {
        return;
    };
    for (idx, item) in items.iter().enumerate() {
        if item.get("type").and_then(Value::as_str) != Some("diff") {
            continue;
        }
        let Some(path) = item.get("path").and_then(Value::as_str) else {
            continue;
        };
        let old_content = item.get("oldText").and_then(Value::as_str).unwrap_or("").to_string();
        let new_content = item.get("newText").and_then(Value::as_str).unwrap_or("").to_string();
        let _ = app.emit(
            "agent-event",
            AgentEvent::Diff {
                conversation_id: conversation_id.to_string(),
                id: format!("{tool_id}-diff-{idx}"),
                path: path.to_string(),
                old_content,
                new_content,
                status: "pending".into(),
                applied: false,
            },
        );
    }
}

fn handle_fs_read(cwd: &str, params: &Value, rpc_id: Value) -> Value {
    let Some(path_str) = params.get("path").and_then(Value::as_str) else {
        return json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "error": { "code": -32602, "message": "Missing path" }
        });
    };
    let resolved = resolve_path(cwd, path_str);
    match crate::fs::read_file(&resolved.to_string_lossy()) {
        Ok(content) => json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "result": { "content": content }
        }),
        Err(err) => json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "error": { "code": -32000, "message": err }
        }),
    }
}

fn handle_fs_write(
    app: &AppHandle,
    conversation_id: &str,
    cwd: &str,
    params: &Value,
    rpc_id: Value,
) -> Value {
    let Some(path_str) = params.get("path").and_then(Value::as_str) else {
        return json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "error": { "code": -32602, "message": "Missing path" }
        });
    };
    let new_content = params.get("content").and_then(Value::as_str).unwrap_or("");
    let resolved = resolve_path(cwd, path_str);
    let resolved_str = resolved.to_string_lossy().to_string();
    let old_content = crate::fs::read_file(&resolved_str).unwrap_or_default();

    match crate::fs::write_file(&resolved_str, new_content) {
        Ok(()) => {
            let _ = app.emit(
                "agent-event",
                AgentEvent::Diff {
                    conversation_id: conversation_id.to_string(),
                    id: Uuid::new_v4().to_string(),
                    path: resolved_str,
                    old_content,
                    new_content: new_content.to_string(),
                    status: "applied".into(),
                    applied: true,
                },
            );
            json!({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {}
            })
        }
        Err(err) => json!({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "error": { "code": -32000, "message": err }
        }),
    }
}

fn resolve_path(cwd: &str, path: &str) -> PathBuf {
    let p = Path::new(path);
    if p.is_absolute() {
        p.to_path_buf()
    } else {
        Path::new(cwd).join(p)
    }
}

fn parse_available_commands(value: Option<&Value>) -> Vec<SlashCommand> {
    let Some(arr) = value.and_then(Value::as_array) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|item| {
            let raw_name = item.get("name").and_then(Value::as_str)?.trim();
            let name = raw_name.trim_start_matches('/').to_string();
            if name.is_empty() {
                return None;
            }
            let description = item
                .get("description")
                .and_then(Value::as_str)
                .unwrap_or("")
                .trim()
                .to_string();
            let input_hint = item
                .pointer("/input/hint")
                .or_else(|| item.get("hint"))
                .and_then(Value::as_str)
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            Some(SlashCommand {
                name,
                description,
                input_hint,
            })
        })
        .collect()
}

fn parse_permission_options(value: Option<&Value>) -> Vec<PermissionOption> {
    let Some(arr) = value.and_then(Value::as_array) else {
        return Vec::new();
    };
    arr.iter()
        .filter_map(|item| {
            let id = item.get("optionId").or_else(|| item.get("id")).and_then(Value::as_str)?;
            let label = item
                .get("name")
                .or_else(|| item.get("label"))
                .and_then(Value::as_str)
                .unwrap_or(id);
            let kind = item
                .get("kind")
                .and_then(Value::as_str)
                .unwrap_or("allow_once");
            Some(PermissionOption {
                id: id.to_string(),
                label: label.to_string(),
                kind: kind.to_string(),
            })
        })
        .collect()
}

fn extract_chunk_text(update: &Value) -> Option<String> {
    if let Some(t) = update.pointer("/content/text").and_then(Value::as_str) {
        return Some(t.to_string());
    }
    if let Some(t) = update.get("text").and_then(Value::as_str) {
        return Some(t.to_string());
    }
    update.get("content").and_then(Value::as_str).map(str::to_string)
}

fn format_plan_markdown(entries: &[PlanEntry]) -> String {
    let mut lines = vec!["# Plan".to_string(), String::new()];
    for entry in entries {
        let marker = match entry.status.as_str() {
            "completed" => "[x]",
            "in_progress" => "[-]",
            _ => "[ ]",
        };
        lines.push(format!("- {marker} {}", entry.content));
    }
    lines.join("\n")
}

fn stringify_compact(val: &Value) -> String {
    match val {
        Value::String(s) => s.clone(),
        _ => serde_json::to_string(val).unwrap_or_default(),
    }
}

fn emit_status(app: &AppHandle, conversation_id: &str, provider_id: &str, state: &str, detail: &str) {
    let _ = app.emit(
        "agent-event",
        AgentEvent::Status {
            conversation_id: conversation_id.to_string(),
            provider_id: provider_id.to_string(),
            state: state.to_string(),
            detail: detail.to_string(),
        },
    );
}

fn build_command(program: &str, args: &[String]) -> Command {
    #[cfg(windows)]
    {
        if let Some(resolved) = resolve_windows_program(program) {
            let ext = resolved
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_lowercase();
            if ext == "cmd" || ext == "bat" {
                let mut cmd = Command::new("cmd.exe");
                cmd.arg("/C").arg(&resolved).args(args);
                cmd.creation_flags(CREATE_NO_WINDOW);
                return cmd;
            }
            let mut cmd = Command::new(resolved);
            cmd.args(args);
            cmd.creation_flags(CREATE_NO_WINDOW);
            return cmd;
        }
        let mut cmd = Command::new(program);
        cmd.args(args);
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd
    }
    #[cfg(not(windows))]
    {
        let mut cmd = Command::new(program);
        cmd.args(args);
        cmd
    }
}

#[cfg(windows)]
fn resolve_windows_program(program: &str) -> Option<PathBuf> {
    let direct = PathBuf::from(program);
    if direct.is_file() {
        return Some(direct);
    }
    let has_ext = direct.extension().is_some();
    let exts = if has_ext {
        vec![""]
    } else {
        vec![".exe", ".cmd", ".bat"]
    };
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        for ext in &exts {
            let candidate = dir.join(format!("{program}{ext}"));
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}
