use super::events::{AgentEvent, SendPromptRequest};
use crate::config::{resolve_api_key, ProviderKind, ProviderProfile};
use futures_util::StreamExt;
use reqwest::header::{AUTHORIZATION, CONTENT_TYPE, RETRY_AFTER};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

pub async fn stream_http_prompt(
    app: AppHandle,
    profile: ProviderProfile,
    req: SendPromptRequest,
) {
    let cid = req.conversation_id.clone();
    let pid = profile.id.clone();

    emit_status(&app, &cid, &pid, "streaming", "Streaming");

    let result = match profile.kind {
        ProviderKind::Openai => stream_openai(&app, &profile, &req).await,
        ProviderKind::Gemini => stream_gemini(&app, &profile, &req).await,
        ProviderKind::Acp => Err((None, "routing_error".into(), "ACP profile routed to HTTP client".into())),
    };

    match result {
        Ok(()) => {
            let _ = app.emit(
                "agent-event",
                AgentEvent::TurnDone {
                    conversation_id: cid.clone(),
                    stop_reason: "end_turn".into(),
                },
            );
            emit_status(&app, &cid, &pid, "ready", "Ready");
        }
        Err((status_code, code, message)) => {
            let _ = app.emit(
                "agent-event",
                AgentEvent::Error {
                    conversation_id: cid.clone(),
                    code,
                    status_code,
                    message,
                },
            );
            emit_status(&app, &cid, &pid, "error", "Request failed");
        }
    }
}

async fn stream_openai(
    app: &AppHandle,
    profile: &ProviderProfile,
    req: &SendPromptRequest,
) -> Result<(), (Option<u16>, String, String)> {
    let base = profile.base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err((None, "config_error".into(), "Provider base URL is empty".into()));
    }
    let model = profile.model.trim();
    if model.is_empty() {
        return Err((None, "config_error".into(), "Provider model name is empty".into()));
    }

    let url = if base.ends_with("/chat/completions") {
        base.to_string()
    } else {
        format!("{base}/chat/completions")
    };

    let api_key = resolve_api_key(profile);
    let mut messages = vec![json!({
        "role": "system",
        "content": build_system_prompt(req)
    })];
    for item in &req.history {
        messages.push(json!({
            "role": item.role,
            "content": item.content
        }));
    }
    messages.push(json!({
        "role": "user",
        "content": req.prompt
    }));

    let body = json!({
        "model": model,
        "messages": messages,
        "stream": true
    });

    let client = reqwest::Client::new();
    let mut builder = client
        .post(&url)
        .header(CONTENT_TYPE, "application/json")
        .json(&body);

    if !api_key.is_empty() {
        builder = builder.header(AUTHORIZATION, format!("Bearer {api_key}"));
    }

    let resp = builder
        .send()
        .await
        .map_err(|e| (None, "network_error".into(), format!("Request failed: {e}")))?;

    if !resp.status().is_success() {
        return Err(extract_http_error(resp).await);
    }

    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| (None, "stream_error".into(), format!("Stream interrupted: {e}")))?;
        buf.extend_from_slice(&bytes);

        while let Some(nl) = buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buf.drain(..=nl).collect();
            let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
            if line.is_empty() || line.starts_with(':') {
                continue;
            }
            let Some(data) = line.strip_prefix("data:") else {
                continue;
            };
            let payload = data.trim();
            if payload == "[DONE]" {
                return Ok(());
            }
            let Ok(json) = serde_json::from_str::<Value>(payload) else {
                continue;
            };
            if let Some(err_msg) = json.pointer("/error/message").and_then(Value::as_str) {
                return Err((None, "api_error".into(), err_msg.to_string()));
            }
            if let Some(reasoning) = json
                .pointer("/choices/0/delta/reasoning_content")
                .and_then(Value::as_str)
            {
                if !reasoning.is_empty() {
                    let _ = app.emit(
                        "agent-event",
                        AgentEvent::ThoughtDelta {
                            conversation_id: req.conversation_id.clone(),
                            text: reasoning.to_string(),
                        },
                    );
                }
            }
            if let Some(text) = json
                .pointer("/choices/0/delta/content")
                .and_then(Value::as_str)
            {
                if !text.is_empty() {
                    let _ = app.emit(
                        "agent-event",
                        AgentEvent::TextDelta {
                            conversation_id: req.conversation_id.clone(),
                            text: text.to_string(),
                        },
                    );
                }
            }
        }
    }

    Ok(())
}

async fn stream_gemini(
    app: &AppHandle,
    profile: &ProviderProfile,
    req: &SendPromptRequest,
) -> Result<(), (Option<u16>, String, String)> {
    let base = profile.base_url.trim().trim_end_matches('/');
    let base = if base.is_empty() {
        "https://generativelanguage.googleapis.com/v1beta"
    } else {
        base
    };
    let model = profile.model.trim();
    if model.is_empty() {
        return Err((None, "config_error".into(), "Gemini model name is empty".into()));
    }

    let api_key = resolve_api_key(profile);
    if api_key.is_empty() {
        return Err((
            Some(401),
            "missing_api_key".into(),
            format!(
                "No API key configured for '{}'. Set a key or env var {}.",
                profile.name,
                if profile.api_key_env.is_empty() {
                    "GEMINI_API_KEY"
                } else {
                    profile.api_key_env.as_str()
                }
            ),
        ));
    }

    let url = format!("{base}/models/{model}:streamGenerateContent?alt=sse&key={api_key}");

    let mut contents = Vec::new();
    for item in &req.history {
        let role = if item.role == "assistant" { "model" } else { "user" };
        contents.push(json!({
            "role": role,
            "parts": [{ "text": item.content }]
        }));
    }
    contents.push(json!({
        "role": "user",
        "parts": [{ "text": req.prompt }]
    }));

    let body = json!({
        "system_instruction": {
            "parts": [{ "text": build_system_prompt(req) }]
        },
        "contents": contents
    });

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .header(CONTENT_TYPE, "application/json")
        .json(&body)
        .send()
        .await
        .map_err(|e| (None, "network_error".into(), format!("Request failed: {e}")))?;

    if !resp.status().is_success() {
        return Err(extract_http_error(resp).await);
    }

    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| (None, "stream_error".into(), format!("Stream interrupted: {e}")))?;
        buf.extend_from_slice(&bytes);

        while let Some(nl) = buf.iter().position(|&b| b == b'\n') {
            let line_bytes: Vec<u8> = buf.drain(..=nl).collect();
            let line = String::from_utf8_lossy(&line_bytes).trim().to_string();
            if line.is_empty() || line.starts_with(':') {
                continue;
            }
            let Some(data) = line.strip_prefix("data:") else {
                continue;
            };
            let payload = data.trim();
            if payload == "[DONE]" {
                return Ok(());
            }
            let Ok(json) = serde_json::from_str::<Value>(payload) else {
                continue;
            };
            if let Some(err_msg) = json.pointer("/error/message").and_then(Value::as_str) {
                return Err((None, "api_error".into(), err_msg.to_string()));
            }
            if let Some(parts) = json.pointer("/candidates/0/content/parts").and_then(Value::as_array) {
                for part in parts {
                    if let Some(text) = part.get("text").and_then(Value::as_str) {
                        let is_thought = part.get("thought").and_then(Value::as_bool).unwrap_or(false);
                        if is_thought {
                            let _ = app.emit(
                                "agent-event",
                                AgentEvent::ThoughtDelta {
                                    conversation_id: req.conversation_id.clone(),
                                    text: text.to_string(),
                                },
                            );
                        } else {
                            let _ = app.emit(
                                "agent-event",
                                AgentEvent::TextDelta {
                                    conversation_id: req.conversation_id.clone(),
                                    text: text.to_string(),
                                },
                            );
                        }
                    }
                }
            }
        }
    }

    Ok(())
}

async fn extract_http_error(resp: reqwest::Response) -> (Option<u16>, String, String) {
    let status = resp.status().as_u16();
    let retry_after = resp
        .headers()
        .get(RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let body = resp.text().await.unwrap_or_default();

    let parsed_msg = serde_json::from_str::<Value>(&body)
        .ok()
        .and_then(|v| {
            v.pointer("/error/message")
                .or_else(|| v.get("message"))
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .unwrap_or_else(|| {
            let trimmed = body.trim();
            if trimmed.is_empty() {
                format!("HTTP {status}")
            } else {
                trimmed.chars().take(360).collect()
            }
        });

    if status == 429 {
        let detail = match retry_after {
            Some(secs) => format!("Rate limited (429). Retry after {secs}s. {parsed_msg}"),
            None => format!("Rate limited (429). {parsed_msg}"),
        };
        return (Some(429), "rate_limit".into(), detail);
    }

    let code = if status == 401 || status == 403 {
        "auth_error"
    } else {
        "http_error"
    };
    (Some(status), code.into(), format!("HTTP {status}: {parsed_msg}"))
}

fn build_system_prompt(req: &SendPromptRequest) -> String {
    let mut prompt = format!(
        "You are wcode's concise coding assistant working in workspace: {}.\n\
         When asked with /plan, produce a clear markdown plan with # Title, ## Context, ## File Changes, and ## Steps.\n\
         When proposing edits to a file, you may output a fenced block with header ```file:relative/or/full/path containing the complete updated file content.",
        req.cwd
    );

    if let Some(path) = req.active_file_path.as_deref() {
        if !path.is_empty() {
            prompt.push_str(&format!("\nActive file: {path}"));
        }
    }
    if let Some(content) = req.active_file_content.as_deref() {
        if !content.is_empty() {
            let truncated: String = content.chars().take(12000).collect();
            prompt.push_str(&format!("\n\nActive file contents:\n```\n{truncated}\n```"));
        }
    }
    prompt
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
