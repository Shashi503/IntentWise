#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  use tauri::{CustomMenuItem, SystemTray, SystemTrayMenu, SystemTrayMenuItem, Manager};

  let current = CustomMenuItem::new("current".to_string(), "No intent");
  let open = CustomMenuItem::new("open".to_string(), "Open Intent");
  let quit = CustomMenuItem::new("quit".to_string(), "Quit");

  let tray_menu = SystemTrayMenu::new()
    .add_item(current)
    .add_native_item(SystemTrayMenuItem::Separator)
    .add_item(open)
    .add_item(quit);

  let system_tray = SystemTray::new().with_menu(tray_menu);

  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![set_tray_title])
    .system_tray(system_tray)
    .on_system_tray_event(|app, event| match event {
      tauri::SystemTrayEvent::MenuItemClick { id, .. } => {
        let id = id.as_str();
        match id {
          "open" => {
            if cfg!(debug_assertions) {
              let _ = tauri::api::shell::open(&app.shell_scope(), "http://localhost:1420", None);
            } else {
              if let Some(w) = app.get_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
              }
            }
          }
          "quit" => {
            std::process::exit(0);
          }
          _ => {}
        }
      }
      _ => {}
    })
    .run(tauri::generate_context!())
    .expect("error while running Intent");
}

#[tauri::command]
fn set_tray_title(app: tauri::AppHandle, title: String) {
  let item = app.tray_handle().get_item("current");
  let _ = item.set_title(&title);
}
