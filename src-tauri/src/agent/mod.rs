pub mod acp;
pub mod events;
pub mod http;

use acp::AcpClient;
use crate::config::{ProviderKind, ProviderProfile};
use events::{AgentEvent, SendPromptRequest, SlashCommand};
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;
use tokio::task::AbortHandle;

#[derive(Default)]
pub struct AgentManager {
    acp: Arc<Mutex<Option<AcpClient>>>,
    http_task: Arc<Mutex<Option<AbortHandle>>>,
}

impl AgentManager {
    pub async fn send_prompt(
        &self,
        app: AppHandle,
        profile: ProviderProfile,
        req: SendPromptRequest,
    ) -> Result<(), String> {
        self.abort_http().await;

        if profile.kind != ProviderKind::Acp {
            self.stop_acp().await;
            let app_clone = app.clone();
            let handle = tokio::spawn(async move {
                http::stream_http_prompt(app_clone, profile, req).await;
            });
            *self.http_task.lock().await = Some(handle.abort_handle());
            return Ok(());
        }

        let reuse = {
            let guard = self.acp.lock().await;
            match guard.as_ref() {
                Some(client) => client.matches(&profile.id, &req.cwd).await,
                None => false,
            }
        };

        if !reuse {
            self.stop_acp().await;
            match AcpClient::spawn(app.clone(), &profile, &req.cwd, &req.conversation_id).await {
                Ok(client) => {
                    *self.acp.lock().await = Some(client);
                }
                Err(err) => {
                    let _ = app.emit(
                        "agent-event",
                        AgentEvent::Error {
                            conversation_id: req.conversation_id.clone(),
                            code: "acp_spawn_error".into(),
                            status_code: None,
                            message: err.clone(),
                        },
                    );
                    let _ = app.emit(
                        "agent-event",
                        AgentEvent::Status {
                            conversation_id: req.conversation_id,
                            provider_id: profile.id,
                            state: "error".into(),
                            detail: "Failed to start agent".into(),
                        },
                    );
                    return Err(err);
                }
            }
        }

        let acp_slot = self.acp.clone();
        let prompt_text = req.prompt.clone();
        let cid = req.conversation_id.clone();
        tokio::spawn(async move {
            let guard = acp_slot.lock().await;
            let Some(client) = guard.as_ref() else {
                return;
            };
            let _ = client.prompt(app, &cid, &prompt_text).await;
        });

        Ok(())
    }

    pub async fn list_commands(
        &self,
        app: AppHandle,
        profile: ProviderProfile,
        conversation_id: &str,
        cwd: &str,
    ) -> Result<Vec<SlashCommand>, String> {
        if profile.kind != ProviderKind::Acp {
            return Ok(Vec::new());
        }

        let reuse = {
            let guard = self.acp.lock().await;
            match guard.as_ref() {
                Some(client) => client.matches(&profile.id, cwd).await,
                None => false,
            }
        };

        if !reuse {
            self.stop_acp().await;
            let client = AcpClient::spawn(app.clone(), &profile, cwd, conversation_id).await?;
            let cmds = client.available_commands().await;
            *self.acp.lock().await = Some(client);
            return Ok(cmds);
        }

        let guard = self.acp.lock().await;
        if let Some(client) = guard.as_ref() {
            Ok(client.available_commands().await)
        } else {
            Ok(Vec::new())
        }
    }

    pub async fn resolve_permission(&self, request_id: &str, option_id: Option<String>) -> Result<bool, String> {
        let guard = self.acp.lock().await;
        let Some(client) = guard.as_ref() else {
            return Ok(false);
        };
        Ok(client.resolve_permission(request_id, option_id).await)
    }

    pub async fn stop(&self, app: &AppHandle, conversation_id: &str, provider_id: &str) {
        self.abort_http().await;
        if let Some(client) = self.acp.lock().await.as_ref() {
            client.cancel().await;
        }
        let _ = app.emit(
            "agent-event",
            AgentEvent::Status {
                conversation_id: conversation_id.to_string(),
                provider_id: provider_id.to_string(),
                state: "ready".into(),
                detail: "Stopped".into(),
            },
        );
    }

    pub async fn switch_provider(&self) {
        self.abort_http().await;
        self.stop_acp().await;
    }

    pub async fn shutdown(&self) {
        self.abort_http().await;
        self.stop_acp().await;
    }

    async fn abort_http(&self) {
        if let Some(handle) = self.http_task.lock().await.take() {
            handle.abort();
        }
    }

    async fn stop_acp(&self) {
        if let Some(client) = self.acp.lock().await.take() {
            client.shutdown().await;
        }
    }
}
