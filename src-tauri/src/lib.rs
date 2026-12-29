use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, State};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

mod markdown;

#[derive(Serialize)]
pub struct Document {
    pub path: String,
    pub name: String,
    pub raw: String,
    pub html: String,
}

#[derive(Serialize, Clone)]
struct OpenedPayload {
    path: String,
}

#[derive(Serialize, Clone)]
struct UpdateInfo {
    version: String,
    body: Option<String>,
    date: Option<String>,
}

#[derive(Default)]
struct AppState {
    dirty: AtomicBool,
}

fn path_to_name(path: &Path) -> String {
    path.file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string()
}

fn read_document(path: &Path) -> Result<Document, String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {}", path.display(), e))?;
    let html = markdown::render_markdown(&raw);
    Ok(Document {
        path: path.to_string_lossy().to_string(),
        name: path_to_name(path),
        raw,
        html,
    })
}

fn write_markdown(path: &Path, contents: &str) -> Result<(), String> {
    if path.as_os_str().is_empty() {
        return Err("No file path provided.".to_string());
    }
    if path.exists() && !path.is_file() {
        return Err(format!("Not a file: {}", path.display()));
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            return Err(format!("Folder does not exist: {}", parent.display()));
        }
    }
    fs::write(path, contents.as_bytes())
        .map_err(|e| format!("Failed to save {}: {}", path.display(), e))
}

fn is_markdown_path(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => matches!(
            ext.to_ascii_lowercase().as_str(),
            "md" | "markdown" | "mdown" | "mkd" | "mkdn" | "mdx" | "txt"
        ),
        None => false,
    }
}

fn first_md_arg() -> Option<PathBuf> {
    std::env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .find(|p| p.is_file())
}

#[tauri::command]
fn open_markdown(path: String) -> Result<Document, String> {
    let path = PathBuf::from(&path);
    if !path.exists() {
        return Err(format!("File not found: {}", path.display()));
    }
    if !path.is_file() {
        return Err(format!("Not a file: {}", path.display()));
    }
    read_document(&path)
}

#[tauri::command]
fn get_launch_document() -> Result<Option<Document>, String> {
    match first_md_arg() {
        Some(path) => read_document(&path).map(Some),
        None => Ok(None),
    }
}

#[tauri::command]
fn render_markdown_source(source: String) -> String {
    markdown::render_markdown(&source)
}

#[tauri::command]
fn save_markdown(path: String, contents: String) -> Result<(), String> {
    write_markdown(&PathBuf::from(path), &contents)
}

#[tauri::command]
fn set_dirty(dirty: bool, state: State<'_, AppState>) {
    state.dirty.store(dirty, Ordering::SeqCst);
}

#[tauri::command]
async fn pick_open_file(app: tauri::AppHandle) -> Option<String> {
    let file = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "mdown", "mkd", "mkdn", "mdx", "txt"])
        .add_filter("All files", &["*"])
        .blocking_pick_file();
    file.and_then(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
async fn pick_save_file(app: tauri::AppHandle, default_name: String) -> Option<String> {
    let file = app
        .dialog()
        .file()
        .add_filter("Markdown", &["md", "markdown", "mdown", "mkd", "mkdn", "mdx", "txt"])
        .set_file_name(&default_name)
        .blocking_save_file();
    file.and_then(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
async fn confirm_discard(app: tauri::AppHandle) -> bool {
    app.dialog()
        .message("You have unsaved changes. Discard them and continue?")
        .title("Unsaved changes")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Discard".to_string(),
            "Cancel".to_string(),
        ))
        .blocking_show()
}

fn prompt_discard<F: FnOnce() + Send + 'static>(app: &tauri::AppHandle, on_discard: F) {
    app.dialog()
        .message("You have unsaved changes. Discard them and continue?")
        .title("Unsaved changes")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Discard".to_string(),
            "Cancel".to_string(),
        ))
        .show(move |discard| {
            if discard {
                on_discard();
            }
        });
}

fn emit_open(app: &tauri::AppHandle, path: PathBuf) {
    let payload = OpenedPayload {
        path: path.to_string_lossy().to_string(),
    };
    let _ = app.emit("open-file", payload);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_focus();
    }
}

#[tauri::command]
async fn check_for_update(app: tauri::AppHandle) -> Result<Option<UpdateInfo>, String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateInfo {
        version: u.version,
        body: u.body,
        date: u.date.map(|d| d.to_string()),
    }))
}

#[tauri::command]
async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No update available.".to_string())?;

    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;

    // On Windows the installer exits the app automatically. Restart is a no-op there
    // but needed on macOS/Linux after a successful install.
    app.restart();
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let new = MenuItem::with_id(app, "new", "New", true, Some("CmdOrCtrl+N"))?;
    let open = MenuItem::with_id(app, "open", "Open...", true, Some("CmdOrCtrl+O"))?;
    let save = MenuItem::with_id(app, "save", "Save", true, Some("CmdOrCtrl+S"))?;
    let save_as = MenuItem::with_id(
        app,
        "save-as",
        "Save As...",
        true,
        Some("CmdOrCtrl+Shift+S"),
    )?;
    let check_updates = MenuItem::with_id(app, "check-updates", "Check for Updates...", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, Some("CmdOrCtrl+Q"))?;
    let sep = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let sep3 = PredefinedMenuItem::separator(app)?;

    let file_menu = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &new,
            &open,
            &sep,
            &save,
            &save_as,
            &sep2,
            &check_updates,
            &sep3,
            &quit,
        ],
    )?;

    let cut = PredefinedMenuItem::cut(app, None)?;
    let copy = PredefinedMenuItem::copy(app, None)?;
    let paste = PredefinedMenuItem::paste(app, None)?;
    let select_all = PredefinedMenuItem::select_all(app, None)?;
    let edit_menu = Submenu::with_items(app, "Edit", true, &[&cut, &copy, &paste, &select_all])?;

    let fullscreen = PredefinedMenuItem::fullscreen(app, None)?;
    let view_menu = Submenu::with_items(app, "View", true, &[&fullscreen])?;

    #[cfg(target_os = "macos")]
    {
        let about = PredefinedMenuItem::about(app, Some("About MarkFlow"), None)?;
        let sep2 = PredefinedMenuItem::separator(app)?;
        let hide = PredefinedMenuItem::hide(app, Some("Hide MarkFlow"))?;
        let hide_others = PredefinedMenuItem::hide_others(app, None)?;
        let show_all = PredefinedMenuItem::show_all(app, None)?;
        let sep3 = PredefinedMenuItem::separator(app)?;
        let quit2 = MenuItem::with_id(app, "quit_mac", "Quit MarkFlow", true, Some("CmdOrCtrl+Q"))?;
        let app_menu = Submenu::with_items(
            app,
            "MarkFlow",
            true,
            &[&about, &sep2, &hide, &hide_others, &show_all, &sep3, &quit2],
        )?;
        Menu::with_items(app, &[&app_menu, &file_menu, &edit_menu, &view_menu])
    }
    #[cfg(not(target_os = "macos"))]
    {
        Menu::with_items(app, &[&file_menu, &edit_menu, &view_menu])
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    // WebView2 only delivers trackpad pinches to the page when its own zoom is
    // enabled; app.js cancels the native zoom and scales the document instead.
    // Not set in tauri.conf.json because on macOS/Linux the same option injects
    // a competing zoom script.
    #[cfg(windows)]
    for window in &mut context.config_mut().app.windows {
        window.zoom_hotkeys_enabled = true;
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(AppState::default())
        .setup(|app| {
            let menu = build_menu(app.handle())?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "new" => {
                let _ = app.emit("new-file", ());
            }
            "open" => {
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let app_ref = app_handle.clone();
                    let file = app_ref
                        .dialog()
                        .file()
                        .add_filter("Markdown", &["md", "markdown", "mdown", "mkd", "mkdn", "mdx", "txt"])
                        .blocking_pick_file();
                    if let Some(file) = file {
                        if let Ok(path) = file.into_path() {
                            emit_open(&app_handle, path);
                        }
                    }
                });
            }
            "save" => {
                let _ = app.emit("save-file", ());
            }
            "save-as" => {
                let _ = app.emit("save-file-as", ());
            }
            "check-updates" => {
                let _ = app.emit("check-updates", ());
            }
            "quit" | "quit_mac" => {
                let dirty = app.state::<AppState>().dirty.load(Ordering::SeqCst);
                if dirty {
                    let handle = app.clone();
                    prompt_discard(app, move || {
                        handle.exit(0);
                    });
                } else {
                    app.exit(0);
                }
            }
            _ => {}
        })
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } => {
                let app = window.app_handle();
                let dirty = app.state::<AppState>().dirty.load(Ordering::SeqCst);
                if dirty {
                    api.prevent_close();
                    let win = window.clone();
                    prompt_discard(app, move || {
                        let _ = win.destroy();
                    });
                }
            }
            tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) => {
                if let Some(path) = paths.iter().find(|p| is_markdown_path(p) || p.is_file()) {
                    let _ = window.emit(
                        "open-file",
                        OpenedPayload {
                            path: path.to_string_lossy().to_string(),
                        },
                    );
                }
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            open_markdown,
            get_launch_document,
            render_markdown_source,
            save_markdown,
            set_dirty,
            pick_open_file,
            pick_save_file,
            confirm_discard,
            check_for_update,
            install_update
        ])
        .run(context)
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::write_markdown;

    #[test]
    fn writes_and_overwrites_markdown() {
        let dir = std::env::temp_dir().join(format!("markflow-save-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("note.md");

        write_markdown(&file, "# A\n").unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "# A\n");

        write_markdown(&file, "# B\r\nline\r\n").unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "# B\r\nline\r\n");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_missing_parent_folder() {
        let file = std::env::temp_dir()
            .join("markflow-missing-parent-dir-xyz")
            .join("note.md");
        assert!(write_markdown(&file, "x").is_err());
    }
}
