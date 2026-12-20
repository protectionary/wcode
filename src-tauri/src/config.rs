use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProviderKind {
    Acp,
    Openai,
    Gemini,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderProfile {
    pub id: String,
    pub name: String,
    pub kind: ProviderKind,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: HashMap<String, String>,
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub api_key_env: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceConfig {
    pub theme_preset: String,
    pub text_intensity: f32,
    pub background_intensity: f32,
    pub glass_mode: String,
    pub font_family: String,
    pub font_size: u16,
    pub line_height: f32,
    pub ligatures: bool,
    pub quiet_diagnostics: bool,
}

impl Default for AppearanceConfig {
    fn default() -> Self {
        Self {
            theme_preset: "obsidian".into(),
            text_intensity: 0.72,
            background_intensity: 0.88,
            glass_mode: "acrylic".into(),
            font_family: "\"SF Mono\", \"Cascadia Code\", \"JetBrains Mono\", Consolas, monospace".into(),
            font_size: 13,
            line_height: 1.55,
            ligatures: true,
            quiet_diagnostics: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    pub providers: Vec<ProviderProfile>,
    pub active_provider_id: String,
    #[serde(default)]
    pub appearance: AppearanceConfig,
    #[serde(default)]
    pub toolbar_items: Vec<String>,
    #[serde(default)]
    pub recent_workspace: Option<String>,
    #[serde(default = "default_run_command")]
    pub run_command: String,
}

fn default_run_command() -> String {
    "npm run build".into()
}

pub fn default_toolbar_items() -> Vec<String> {
    vec![
        "nav_switch".into(),
        "run_stop".into(),
        "history".into(),
        "title_activity".into(),
        "spacer".into(),
        "new_conversation".into(),
        "scheme".into(),
        "issues".into(),
        "editor_actions".into(),
        "mode_chooser".into(),
        "inspector_toggle".into(),
    ]
}

impl Default for AppConfig {
    fn default() -> Self {
        let providers = vec![
            ProviderProfile {
                id: "acp-agy".into(),
                name: "Antigravity (ACP)".into(),
                kind: ProviderKind::Acp,
                command: "agy".into(),
                args: vec!["acp".into()],
                env: HashMap::new(),
                base_url: String::new(),
                model: String::new(),
                api_key: String::new(),
                api_key_env: String::new(),
            },
            ProviderProfile {
                id: "openai-local".into(),
                name: "Local OpenAI-Compatible".into(),
                kind: ProviderKind::Openai,
                command: String::new(),
                args: Vec::new(),
                env: HashMap::new(),
                base_url: "http://localhost:11434/v1".into(),
                model: "llama3.2".into(),
                api_key: String::new(),
                api_key_env: "OPENAI_API_KEY".into(),
            },
            ProviderProfile {
                id: "gemini-api".into(),
                name: "Gemini REST".into(),
                kind: ProviderKind::Gemini,
                command: String::new(),
                args: Vec::new(),
                env: HashMap::new(),
                base_url: "https://generativelanguage.googleapis.com/v1beta".into(),
                model: "gemini-2.5-flash".into(),
                api_key: String::new(),
                api_key_env: "GEMINI_API_KEY".into(),
            },
        ];
        Self {
            active_provider_id: "acp-agy".into(),
            providers,
            appearance: AppearanceConfig::default(),
            toolbar_items: default_toolbar_items(),
            recent_workspace: None,
            run_command: default_run_command(),
        }
    }
}

pub fn config_path() -> Result<PathBuf, String> {
    let base = dirs::config_dir().ok_or_else(|| "Unable to locate OS config directory".to_string())?;
    Ok(base.join("wcode").join("config.json"))
}

pub fn load_config() -> Result<AppConfig, String> {
    let path = config_path()?;
    if !path.exists() {
        let cfg = AppConfig::default();
        let _ = save_config(&cfg);
        return Ok(cfg);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read config: {e}"))?;
    let mut cfg: AppConfig = serde_json::from_str(&raw).map_err(|e| format!("Invalid config JSON: {e}"))?;
    if cfg.toolbar_items.is_empty() {
        cfg.toolbar_items = default_toolbar_items();
    }
    if cfg.providers.is_empty() {
        let defaults = AppConfig::default();
        cfg.providers = defaults.providers;
        cfg.active_provider_id = defaults.active_provider_id;
    }
    Ok(cfg)
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let path = config_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create config directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(cfg).map_err(|e| format!("Failed to serialize config: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write config: {e}"))
}

pub fn resolve_api_key(profile: &ProviderProfile) -> String {
    let direct = profile.api_key.trim();
    if !direct.is_empty() {
        return direct.to_string();
    }
    let var_name = profile.api_key_env.trim();
    if var_name.is_empty() {
        return String::new();
    }
    std::env::var(var_name).unwrap_or_default()
}
