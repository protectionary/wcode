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
    "graphify-out",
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusEntry {
    pub path: String,
    pub status: String,
    pub staged: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusInfo {
    pub current: String,
    pub dirty: bool,
    pub entries: Vec<GitStatusEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommitItem {
    pub hash: String,
    pub short_hash: String,
    pub author: String,
    pub date: String,
    pub subject: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub line: usize,
    pub col: usize,
    pub text: String,
}

pub fn list_dir(path: &str, include_ignored: bool) -> Result<Vec<DirEntryItem>, String> {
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
        if !include_ignored && is_dir && IGNORED_DIRS.contains(&name.as_str()) {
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

pub fn list_workspace_files(cwd: &str, include_ignored: bool, max_files: usize) -> Result<Vec<String>, String> {
    let root = Path::new(cwd);
    if !root.is_dir() {
        return Err(format!("Workspace directory not found: {cwd}"));
    }
    let mut out = Vec::new();
    collect_files_recursive(root, include_ignored, max_files, &mut out);
    Ok(out)
}

fn collect_files_recursive(dir: &Path, include_ignored: bool, max_files: usize, out: &mut Vec<String>) {
    if out.len() >= max_files {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_dir() {
            if !include_ignored && IGNORED_DIRS.contains(&name.as_str()) {
                continue;
            }
            dirs.push(path);
        } else if meta.len() <= 2 * 1024 * 1024 {
            files.push(path);
        }
    }
    files.sort();
    for f in files {
        if out.len() >= max_files {
            return;
        }
        out.push(f.to_string_lossy().to_string());
    }
    dirs.sort();
    for d in dirs {
        if out.len() >= max_files {
            return;
        }
        collect_files_recursive(&d, include_ignored, max_files, out);
    }
}

pub fn search_workspace(
    cwd: &str,
    query: &str,
    case_sensitive: bool,
    include_ignored: bool,
    max_results: usize,
) -> Result<Vec<SearchMatch>, String> {
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let files = list_workspace_files(cwd, include_ignored, 4000)?;
    let needle = if case_sensitive {
        query.to_string()
    } else {
        query.to_lowercase()
    };
    let mut matches = Vec::new();

    for file_path in files {
        if matches.len() >= max_results {
            break;
        }
        let Ok(bytes) = fs::read(&file_path) else {
            continue;
        };
        if bytes.iter().take(4096).any(|&b| b == 0) {
            continue;
        }
        let text = String::from_utf8_lossy(&bytes);
        for (idx, line) in text.lines().enumerate() {
            let haystack = if case_sensitive {
                line.to_string()
            } else {
                line.to_lowercase()
            };
            if let Some(byte_pos) = haystack.find(&needle) {
                let col = haystack[..byte_pos].chars().count() + 1;
                let preview: String = line.chars().take(220).collect();
                matches.push(SearchMatch {
                    path: file_path.clone(),
                    line: idx + 1,
                    col,
                    text: preview,
                });
                if matches.len() >= max_results {
                    break;
                }
            }
        }
    }
    Ok(matches)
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

pub fn git_status(cwd: &str) -> Result<GitStatusInfo, String> {
    let current = run_git(cwd, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_else(|_| String::new());
    if current.is_empty() {
        return Ok(GitStatusInfo {
            current: String::new(),
            dirty: false,
            entries: Vec::new(),
        });
    }
    let raw = run_git_raw(cwd, &["status", "--porcelain"]).unwrap_or_default();
    let mut entries = Vec::new();
    for line in raw.lines() {
        if line.len() < 4 {
            continue;
        }
        let x = line.chars().next().unwrap_or(' ');
        let y = line.chars().nth(1).unwrap_or(' ');
        let raw_path = line[3..].trim();
        let path_part = raw_path
            .split(" -> ")
            .last()
            .unwrap_or(raw_path)
            .trim_matches('"')
            .to_string();
        let status = match (x, y) {
            ('?', '?') => "untracked",
            ('A', _) | (_, 'A') => "added",
            ('D', _) | (_, 'D') => "deleted",
            ('R', _) | (_, 'R') => "renamed",
            ('U', _) | (_, 'U') => "conflict",
            _ => "modified",
        }
        .to_string();
        let staged = x != ' ' && x != '?';
        entries.push(GitStatusEntry {
            path: path_part,
            status,
            staged,
        });
    }
    let dirty = !entries.is_empty();
    Ok(GitStatusInfo {
        current,
        dirty,
        entries,
    })
}

pub fn git_file_history(cwd: &str, file_path: &str, limit: usize) -> Result<Vec<GitCommitItem>, String> {
    let rel = to_relative_git_path(cwd, file_path);
    let limit_arg = format!("-n{}", limit.max(1).min(100));
    let args = [
        "log",
        &limit_arg,
        "--date=short",
        "--pretty=format:%H%x1f%h%x1f%an%x1f%ad%x1f%s",
        "--",
        &rel,
    ];
    let raw = run_git(cwd, &args).unwrap_or_default();
    let mut items = Vec::new();
    for line in raw.lines() {
        let parts: Vec<&str> = line.split('\u{1f}').collect();
        if parts.len() < 5 {
            continue;
        }
        items.push(GitCommitItem {
            hash: parts[0].to_string(),
            short_hash: parts[1].to_string(),
            author: parts[2].to_string(),
            date: parts[3].to_string(),
            subject: parts[4].to_string(),
        });
    }
    Ok(items)
}

pub fn git_diff(cwd: &str, file_path: Option<&str>) -> Result<String, String> {
    match file_path {
        Some(path) if !path.trim().is_empty() => {
            let rel = to_relative_git_path(cwd, path);
            let tracked = run_git_raw(cwd, &["diff", "HEAD", "--", &rel]).unwrap_or_default();
            if !tracked.trim().is_empty() {
                return Ok(tracked);
            }
            let unstaged = run_git_raw(cwd, &["diff", "--", &rel]).unwrap_or_default();
            Ok(unstaged)
        }
        _ => run_git_raw(cwd, &["diff", "HEAD"]).or_else(|_| run_git_raw(cwd, &["diff"])),
    }
}

fn run_git_raw(cwd: &str, args: &[&str]) -> Result<String, String> {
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
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

fn to_relative_git_path(cwd: &str, file_path: &str) -> String {
    let base = Path::new(cwd);
    let target = Path::new(file_path);
    if let Ok(stripped) = target.strip_prefix(base) {
        return stripped.to_string_lossy().replace('\\', "/");
    }
    file_path.replace('\\', "/")
}
