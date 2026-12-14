// Learn more about Tauri commands at
// https://tauri.app/develop/calling-rust/

use tauri::Manager;
use std::path::PathBuf;

mod audio_analysis;

#[tauri::command]
fn greet(name: &str) -> String {

    format!(
        "Hello, {}! You've been greeted from Rust!",
        name
    )
}

#[tauri::command]
fn schedule_windows_shutdown() -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let status = std::process::Command::new("shutdown.exe")
            .args(["/s", "/t", "60"])
            .status()
            .map_err(|error| format!("No se pudo ejecutar shutdown.exe: {error}"))?;

        if status.success() {
            Ok(())
        } else {
            Err(format!("shutdown.exe terminó con el estado {status}"))
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        Err("El apagado del sistema solo está disponible en Windows.".into())
    }
}

#[tauri::command]
fn allow_media_file(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let canonical_path = PathBuf::from(path)
        .canonicalize()
        .map_err(|error| format!("No se pudo resolver el archivo de audio: {error}"))?;
    if !canonical_path.is_file() {
        return Err("La ruta solicitada no es un archivo".into());
    }

    app.asset_protocol_scope()
        .allow_file(&canonical_path)
        .map_err(|error| format!("No se pudo habilitar el archivo de audio: {error}"))?;
    canonical_path
        .to_str()
        .map(str::to_owned)
        .ok_or_else(|| "La ruta del archivo no es UTF-8".into())
}

#[tauri::command]
async fn analyze_audio_features(path: String) -> Result<audio_analysis::AudioFeatures, String> {
    tauri::async_runtime::spawn_blocking(move || audio_analysis::analyze_audio_file(path))
        .await
        .map_err(|error| format!("Falló la tarea de análisis de audio: {error}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {

    tauri::Builder::default()

        // Plugin para abrir URLs y archivos
        .plugin(
            tauri_plugin_opener::init()
        )

        // Plugin filesystem
        .plugin(
            tauri_plugin_fs::init()
        )

        // Plugin dialogs
        .plugin(
            tauri_plugin_dialog::init()
        )        
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(
            tauri::generate_handler![
                greet,
                schedule_windows_shutdown,
                allow_media_file,
                analyze_audio_features
            ]
        )

        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let title = format!("Bubaudio v{}", env!("CARGO_PKG_VERSION"));
                let _ = window.set_title(&title);
            }
            Ok(())
        })
        .run(
            tauri::generate_context!()
        )

        .expect(
            "error while running tauri application"
        );
}