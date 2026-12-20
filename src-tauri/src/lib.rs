mod agent;
mod config;
mod fs;
mod terminal;

use agent::events::{SendPromptRequest, SlashCommand};
use agent::AgentManager;
use config::{AppConfig, ProviderProfile};
use fs::{DirEntryItem, GitBranchInfo, GitCommitItem, GitStatusInfo, SearchMatch};
use tauri::{AppHandle, Manager, RunEvent, State, WebviewWindow};
use terminal::TerminalManager;

#[tauri::command]
fn get_config() -> Result<AppConfig, String> {
    config::load_config()
}

#[tauri::command]
fn save_config(cfg: AppConfig) -> Result<(), String> {
    config::save_config(&cfg)
}

#[tauri::command]
fn set_glass_mode(window: WebviewWindow, mode: String) -> Result<(), String> {
    apply_backdrop(&window, &mode);
    Ok(())
}

#[tauri::command]
fn list_dir(path: String, include_ignored: Option<bool>) -> Result<Vec<DirEntryItem>, String> {
    fs::list_dir(&path, include_ignored.unwrap_or(false))
}

#[tauri::command]
fn list_workspace_files(
    cwd: String,
    include_ignored: Option<bool>,
    max_files: Option<usize>,
) -> Result<Vec<String>, String> {
    fs::list_workspace_files(&cwd, include_ignored.unwrap_or(false), max_files.unwrap_or(4000))
}

#[tauri::command]
fn search_workspace(
    cwd: String,
    query: String,
    case_sensitive: Option<bool>,
    include_ignored: Option<bool>,
    max_results: Option<usize>,
) -> Result<Vec<SearchMatch>, String> {
    fs::search_workspace(
        &cwd,
        &query,
        case_sensitive.unwrap_or(false),
        include_ignored.unwrap_or(false),
        max_results.unwrap_or(250),
    )
}

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    fs::read_file(&path)
}

#[tauri::command]
fn write_file(path: String, content: String) -> Result<(), String> {
    fs::write_file(&path, &content)
}

#[tauri::command]
fn create_entry(path: String, is_dir: bool) -> Result<(), String> {
    fs::create_entry(&path, is_dir)
}

#[tauri::command]
async fn open_folder() -> Option<String> {
    fs::open_folder().await
}

#[tauri::command]
fn git_info(cwd: String) -> Result<GitBranchInfo, String> {
    fs::git_info(&cwd)
}

#[tauri::command]
fn git_checkout(cwd: String, branch: String) -> Result<GitBranchInfo, String> {
    fs::git_checkout(&cwd, &branch)
}

#[tauri::command]
fn git_status(cwd: String) -> Result<GitStatusInfo, String> {
    fs::git_status(&cwd)
}

#[tauri::command]
fn git_file_history(
    cwd: String,
    path: String,
    limit: Option<usize>,
) -> Result<Vec<GitCommitItem>, String> {
    fs::git_file_history(&cwd, &path, limit.unwrap_or(30))
}

#[tauri::command]
fn git_diff(cwd: String, path: Option<String>) -> Result<String, String> {
    fs::git_diff(&cwd, path.as_deref())
}

#[tauri::command]
async fn agent_send_prompt(
    app: AppHandle,
    manager: State<'_, AgentManager>,
    req: SendPromptRequest,
) -> Result<(), String> {
    let cfg = config::load_config()?;
    let profile: ProviderProfile = cfg
        .providers
        .into_iter()
        .find(|p| p.id == req.provider_id)
        .ok_or_else(|| format!("Provider profile '{}' not found", req.provider_id))?;
    manager.send_prompt(app, profile, req).await
}

#[tauri::command]
async fn agent_list_commands(
    app: AppHandle,
    manager: State<'_, AgentManager>,
    conversation_id: String,
    provider_id: String,
    cwd: String,
) -> Result<Vec<SlashCommand>, String> {
    let cfg = config::load_config()?;
    let profile: ProviderProfile = cfg
        .providers
        .into_iter()
        .find(|p| p.id == provider_id)
        .ok_or_else(|| format!("Provider profile '{}' not found", provider_id))?;
    manager
        .list_commands(app, profile, &conversation_id, &cwd)
        .await
}

#[tauri::command]
async fn agent_resolve_permission(
    manager: State<'_, AgentManager>,
    request_id: String,
    option_id: Option<String>,
) -> Result<bool, String> {
    manager.resolve_permission(&request_id, option_id).await
}

#[tauri::command]
async fn agent_stop(
    app: AppHandle,
    manager: State<'_, AgentManager>,
    conversation_id: String,
    provider_id: String,
) -> Result<(), String> {
    manager.stop(&app, &conversation_id, &provider_id).await;
    Ok(())
}

#[tauri::command]
async fn agent_switch_provider(manager: State<'_, AgentManager>) -> Result<(), String> {
    manager.switch_provider().await;
    Ok(())
}

#[tauri::command]
async fn terminal_start(
    app: AppHandle,
    term: State<'_, TerminalManager>,
    cwd: String,
) -> Result<(), String> {
    term.start_shell(app, &cwd).await
}

#[tauri::command]
async fn terminal_input(term: State<'_, TerminalManager>, line: String) -> Result<(), String> {
    term.send_input(&line).await
}

#[tauri::command]
async fn terminal_stop(term: State<'_, TerminalManager>) -> Result<(), String> {
    term.stop_shell().await;
    Ok(())
}

#[tauri::command]
async fn run_task(
    app: AppHandle,
    term: State<'_, TerminalManager>,
    cwd: String,
    command: String,
) -> Result<(), String> {
    term.run_task(app, &cwd, &command).await
}

#[tauri::command]
async fn stop_task(term: State<'_, TerminalManager>) -> Result<(), String> {
    term.stop_task().await;
    Ok(())
}

fn apply_backdrop(window: &WebviewWindow, mode: &str) {
    #[cfg(target_os = "windows")]
    {
        let _ = window_vibrancy::clear_acrylic(window);
        let _ = window_vibrancy::clear_mica(window);

        if mode == "mica" {
            if window_vibrancy::apply_mica(window, Some(true)).is_err() {
                let _ = window_vibrancy::apply_acrylic(window, Some((10, 10, 12, 120)));
            }
        } else if window_vibrancy::apply_acrylic(window, Some((10, 10, 12, 120))).is_err() {
            let _ = window_vibrancy::apply_mica(window, Some(true));
        }

        if let Ok(hwnd) = window.hwnd() {
            unsafe {
                use windows_sys::Win32::Foundation::HWND;
                use windows_sys::Win32::Graphics::Dwm::{
                    DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE,
                    DWMWA_WINDOW_CORNER_PREFERENCE,
                };
                let dark: i32 = 1;
                let _ = DwmSetWindowAttribute(
                    hwnd.0 as HWND,
                    DWMWA_USE_IMMERSIVE_DARK_MODE as u32,
                    &dark as *const _ as *const _,
                    std::mem::size_of::<i32>() as u32,
                );
                let round: i32 = 2; // DWMWCP_ROUND
                let _ = DwmSetWindowAttribute(
                    hwnd.0 as HWND,
                    DWMWA_WINDOW_CORNER_PREFERENCE as u32,
                    &round as *const _ as *const _,
                    std::mem::size_of::<i32>() as u32,
                );
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, mode);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(AgentManager::default())
        .manage(TerminalManager::default())
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let mode = config::load_config()
                    .map(|c| c.appearance.glass_mode)
                    .unwrap_or_else(|_| "acrylic".into());
                apply_backdrop(&window, &mode);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            set_glass_mode,
            list_dir,
            list_workspace_files,
            search_workspace,
            read_file,
            write_file,
            create_entry,
            open_folder,
            git_info,
            git_checkout,
            git_status,
            git_file_history,
            git_diff,
            agent_send_prompt,
            agent_list_commands,
            agent_resolve_permission,
            agent_stop,
            agent_switch_provider,
            terminal_start,
            terminal_input,
            terminal_stop,
            run_task,
            stop_task,
        ])
        .build(tauri::generate_context!())
        .expect("error building wcode");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            let agent = handle.state::<AgentManager>();
            let term = handle.state::<TerminalManager>();
            tauri::async_runtime::block_on(async {
                agent.shutdown().await;
                term.shutdown().await;
            });
        }
    });
}
