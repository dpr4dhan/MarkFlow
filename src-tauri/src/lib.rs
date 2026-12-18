use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager};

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

fn emit_open(app: &tauri::AppHandle, path: PathBuf) {
    let payload = OpenedPayload {
        path: path.to_string_lossy().to_string(),
    };
    let _ = app.emit("open-file", payload);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_focus();
    }
}

fn build_menu(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let open = MenuItem::with_id(app, "open", "Open...", true, Some("CmdOrCtrl+O"))?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, Some("CmdOrCtrl+Q"))?;
    let sep = PredefinedMenuItem::separator(app)?;

    let file_menu = Submenu::with_items(app, "File", true, &[&open, &sep, &quit])?;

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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let menu = build_menu(app.handle())?;
            app.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => {
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    use tauri_plugin_dialog::DialogExt;
                    let file = app_handle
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
            "quit" | "quit_mac" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                if let Some(path) = paths.iter().find(|p| is_markdown_path(p) || p.is_file()) {
                    let _ = window.emit(
                        "open-file",
                        OpenedPayload {
                            path: path.to_string_lossy().to_string(),
                        },
                    );
                }
            }
        })
        .invoke_handler(tauri::generate_handler![open_markdown, get_launch_document])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
