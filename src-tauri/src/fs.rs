use serde::Serialize;
use std::fs;
use std::path::Path;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const IGNORED_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    ".next",
    ".cache",
    "__pycache__",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitBranchInfo {
    pub current: String,
    pub branches: Vec<String>,
    pub dirty: bool,
}

pub fn list_dir(path: &str) -> Result<Vec<DirEntryItem>, String> {
    let target = Path::new(path);
    if !target.exists() {
        return Err(format!("Path does not exist: {path}"));
    }
    if !target.is_dir() {
        return Err(format!("Path is not a directory: {path}"));
    }

    let entries = fs::read_dir(target).map_err(|e| format!("Failed to read directory: {e}"))?;
    let mut items = Vec::new();

    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let entry_path = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let is_dir = meta.is_dir();
        if is_dir && IGNORED_DIRS.contains(&name.as_str()) {
            continue;
        }
        items.push(DirEntryItem {
            name,
            path: entry_path.to_string_lossy().to_string(),
            is_dir,
            size: if is_dir { 0 } else { meta.len() },
        });
    }

    items.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(items)
}

pub fn read_file(path: &str) -> Result<String, String> {
    let target = Path::new(path);
    if !target.is_file() {
        return Err(format!("File not found: {path}"));
    }
    let bytes = fs::read(target).map_err(|e| format!("Failed to read file: {e}"))?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err("File exceeds 8 MB editor limit".into());
    }
    if bytes.iter().take(4096).any(|&b| b == 0) {
        return Err("Binary file cannot be opened as text".into());
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

pub fn write_file(path: &str, content: &str) -> Result<(), String> {
    let target = Path::new(path);
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dirs: {e}"))?;
        }
    }
    fs::write(target, content).map_err(|e| format!("Failed to write file: {e}"))
}

pub fn create_entry(path: &str, is_dir: bool) -> Result<(), String> {
    let target = Path::new(path);
    if target.exists() {
        return Err(format!("Already exists: {path}"));
    }
    if is_dir {
        return fs::create_dir_all(target).map_err(|e| format!("Failed to create directory: {e}"));
    }
    write_file(path, "")
}

pub async fn open_folder() -> Option<String> {
    rfd::AsyncFileDialog::new()
        .set_title("Open Workspace Folder")
        .pick_folder()
        .await
        .map(|h| h.path().to_string_lossy().to_string())
}

fn run_git(cwd: &str, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C").arg(cwd).args(args);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd.output().map_err(|e| format!("Failed to run git: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "git command failed".into()
        } else {
            stderr
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

pub fn git_info(cwd: &str) -> Result<GitBranchInfo, String> {
    let current = run_git(cwd, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_else(|_| String::new());
    if current.is_empty() {
        return Ok(GitBranchInfo {
            current: String::new(),
            branches: Vec::new(),
            dirty: false,
        });
    }
    let raw_branches = run_git(cwd, &["branch", "--format=%(refname:short)"]).unwrap_or_default();
    let branches = raw_branches
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect();
    let status = run_git(cwd, &["status", "--porcelain"]).unwrap_or_default();
    Ok(GitBranchInfo {
        current,
        branches,
        dirty: !status.is_empty(),
    })
}

pub fn git_checkout(cwd: &str, branch: &str) -> Result<GitBranchInfo, String> {
    let trimmed = branch.trim();
    if trimmed.is_empty() {
        return Err("Branch name is empty".into());
    }
    run_git(cwd, &["checkout", trimmed])?;
    git_info(cwd)
}
