use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionOption {
    pub id: String,
    pub label: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanEntry {
    pub content: String,
    pub status: String,
    pub priority: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlashCommand {
    pub name: String,
    pub description: String,
    #[serde(default)]
    pub input_hint: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AgentEvent {
    Status {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        #[serde(rename = "providerId")]
        provider_id: String,
        state: String,
        detail: String,
    },
    AvailableCommands {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        #[serde(rename = "providerId")]
        provider_id: String,
        commands: Vec<SlashCommand>,
    },
    TextDelta {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        text: String,
    },
    ThoughtDelta {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        text: String,
    },
    PlanUpdate {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        title: String,
        markdown: String,
        entries: Vec<PlanEntry>,
    },
    ToolCall {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        id: String,
        title: String,
        kind: String,
        status: String,
        detail: String,
    },
    Diff {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        id: String,
        path: String,
        #[serde(rename = "oldContent")]
        old_content: String,
        #[serde(rename = "newContent")]
        new_content: String,
        status: String,
        applied: bool,
    },
    PermissionRequest {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        #[serde(rename = "requestId")]
        request_id: String,
        #[serde(rename = "toolCallId")]
        tool_call_id: String,
        title: String,
        detail: String,
        options: Vec<PermissionOption>,
    },
    TurnDone {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        #[serde(rename = "stopReason")]
        stop_reason: String,
    },
    Error {
        #[serde(rename = "conversationId")]
        conversation_id: String,
        code: String,
        #[serde(rename = "statusCode")]
        status_code: Option<u16>,
        message: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageInput {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendPromptRequest {
    pub conversation_id: String,
    pub provider_id: String,
    pub cwd: String,
    pub prompt: String,
    #[serde(default)]
    pub history: Vec<ChatMessageInput>,
    #[serde(default)]
    pub active_file_path: Option<String>,
    #[serde(default)]
    pub active_file_content: Option<String>,
}
