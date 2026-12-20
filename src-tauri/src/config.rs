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
    #[serde(default = "default_color_scheme")]
    pub color_scheme: String,
    pub text_intensity: f32,
    pub background_intensity: f32,
    #[serde(default)]
    pub fg_color_override: Option<String>,
    #[serde(default)]
    pub bg_color_override: Option<String>,
    #[serde(default)]
    pub bg_gradient: bool,
    #[serde(default)]
    pub token_overrides: HashMap<String, String>,
    pub glass_mode: String,
    pub font_family: String,
    pub font_size: u16,
    pub line_height: f32,
    #[serde(default = "default_prose_font")]
    pub prose_font_family: String,
    #[serde(default = "default_prose_size")]
    pub prose_font_size: u16,
    #[serde(default = "default_console_font")]
    pub console_font_family: String,
    #[serde(default = "default_console_size")]
    pub console_font_size: u16,
    pub ligatures: bool,
    pub quiet_diagnostics: bool,
    #[serde(default)]
    pub line_wrapping: bool,
    #[serde(default = "default_true")]
    pub auto_open_debug: bool,
}

fn default_color_scheme() -> String {
    "dark".into()
}

fn default_prose_font() -> String {
    "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Segoe UI Variable Text\", \"Segoe UI\", sans-serif".into()
}

fn default_prose_size() -> u16 {
    13
}

fn default_console_font() -> String {
    "\"SF Mono\", \"Cascadia Code\", \"JetBrains Mono\", Consolas, monospace".into()
}

fn default_console_size() -> u16 {
    12
}

fn default_true() -> bool {
    true
}

impl Default for AppearanceConfig {
    fn default() -> Self {
        Self {
            theme_preset: "xcode".into(),
            color_scheme: default_color_scheme(),
            text_intensity: 0.85,
            background_intensity: 0.92,
            fg_color_override: None,
            bg_color_override: None,
            bg_gradient: false,
            token_overrides: HashMap::new(),
            glass_mode: "acrylic".into(),
            font_family: default_console_font(),
            font_size: 13,
            line_height: 1.5,
            prose_font_family: default_prose_font(),
            prose_font_size: default_prose_size(),
            console_font_family: default_console_font(),
            console_font_size: default_console_size(),
            ligatures: true,
            quiet_diagnostics: true,
            line_wrapping: false,
            auto_open_debug: true,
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
    #[serde(default)]
    pub workspace_themes: HashMap<String, String>,
    #[serde(default = "default_run_command")]
    pub run_command: String,
}

fn default_run_command() -> String {
    "npm run build".into()
}

pub fn default_toolbar_items() -> Vec<String> {
    vec![
        "left_sidebar_toggle".into(),
        "run_stop".into(),
        "history".into(),
        "title_activity".into(),
        "new_conversation".into(),
        "scheme".into(),
        "spacer".into(),
        "issues".into(),
        "mode_chooser".into(),
        "editor_options".into(),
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
            workspace_themes: HashMap::new(),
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
