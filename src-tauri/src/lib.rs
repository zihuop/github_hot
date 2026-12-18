use serde::Serialize;
use std::io::Write;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::Duration;
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl};

/// 注进网页标签的样式：隐藏 GitHub 全局顶栏/推广/页脚，只留仓库上下文与仓库导航，
/// 让页面主体（README、仓库信息）占满窗口。纯 DOM 操作，不依赖子 webview 的 IPC。
const COMPACT_CSS_JS: &str = r#"
(() => {
  if (window.top !== window) return;
  const css = `
    header.AppHeader .AppHeader-globalBar,
    header.AppHeader .AppHeader-globalBar-start,
    header.AppHeader .AppHeader-globalBar-end,
    #global-nav, #global-nav-toggled, .Header-old, .js-header-wrapper,
    .signup-prompt-banner, .js-signup-prompt-banner,
    footer.footer, .footer { display: none !important; }
    header.AppHeader { padding-top: 6px !important; border-bottom: 1px solid #30363d !important; }
    .AppHeader-context { font-size: 13px !important; }
    main { padding-top: 8px !important; }
    .container-xl { padding-left: 16px !important; padding-right: 16px !important; }
  `;
  const apply = () => {
    if (!document.head || document.getElementById('__ghhot_compact__')) return;
    const style = document.createElement('style');
    style.id = '__ghhot_compact__';
    style.textContent = css;
    document.head.appendChild(style);
  };
  apply();
  document.addEventListener('DOMContentLoaded', apply);
})();
"#;

/// 主窗口标签（tauri.conf.json 里唯一的窗口）
const MAIN_LABEL: &str = "main";
/// 网页标签 webview 的 label 前缀：tab-<id>
const TAB_PREFIX: &str = "tab-";
/// 页面顶部留给「标题栏 52 + 标签条 34 + 浏览器工具条 34」，与 styles.css 保持一致
const WEB_TOP: f64 = 120.0;

/// 网页区可用尺寸（逻辑像素）：窗口减去顶部三条栏
fn web_area(app: &tauri::AppHandle) -> Result<(LogicalPosition<f64>, LogicalSize<f64>), String> {
    let win = app.get_window(MAIN_LABEL).ok_or("主窗口不存在")?;
    let size = win.inner_size().map_err(|e| e.to_string())?;
    let scale = win.scale_factor().map_err(|e| e.to_string())?;
    let w = size.width as f64 / scale;
    let h = size.height as f64 / scale;
    Ok((
        LogicalPosition::new(0.0, WEB_TOP),
        LogicalSize::new(w.max(1.0), (h - WEB_TOP).max(1.0)),
    ))
}

fn apply_layout(app: &tauri::AppHandle, only: Option<&str>) {
    let (pos, size) = match web_area(app) {
        Ok(v) => v,
        Err(_) => return,
    };
    for (label, view) in app.webviews() {
        if !label.starts_with(TAB_PREFIX) {
            continue;
        }
        if let Some(id) = only {
            if label != format!("{TAB_PREFIX}{id}") {
                continue;
            }
        }
        let _ = view.set_position(pos);
        let _ = view.set_size(size);
    }
}

/// 网页主题：默认暗色。新标签创建时注入脚本，切换时对所有已打开标签再执行一次。
static PAGE_DARK: AtomicBool = AtomicBool::new(true);

/// 注入网页的配色脚本：
/// - `color-scheme` 让滚动条、表单控件跟随主题；
/// - GitHub 的浅色/深色样式表都已加载，改 `data-color-mode` 即可就地切换配色；
/// - 自身不提供暗色的站点（如掘金）用反色滤镜兜底，检测到页面本身已是暗色则撤掉滤镜；
/// - 监听 Turbo 导航，避免页面内跳转后主题被 GitHub 脚本改回。
fn theme_script(theme: &str) -> String {
    format!(
        r#"
(() => {{
  const THEME = '{theme}';
  const FORCE_ID = '__ghhot_force_dark__';
  const isGitHub = () => /(^|\.)github\.com$/.test(location.hostname);

  const unforce = () => {{
    const html = document.documentElement;
    if (!html) return;
    if (html.dataset.ghhotForce) {{
      html.style.filter = '';
      html.style.backgroundColor = '';
      delete html.dataset.ghhotForce;
    }}
    const st = document.getElementById(FORCE_ID);
    if (st) st.remove();
  }};

  // 反色滤镜：白底变黑底，图片/视频再反一次恢复原色
  const forceDark = () => {{
    if (THEME !== 'dark' || isGitHub()) return;
    const html = document.documentElement;
    if (!html || html.dataset.ghhotForce) return;
    html.dataset.ghhotForce = '1';
    html.style.filter = 'invert(1) hue-rotate(180deg)';
    html.style.backgroundColor = '#fff';
    const style = document.createElement('style');
    style.id = FORCE_ID;
    style.textContent =
      'img,video,picture,canvas,iframe,embed,object,svg{{filter:invert(1) hue-rotate(180deg)!important}}';
    (document.head || html).appendChild(style);
  }};

  const luminance = (c) => {{
    const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(c || '');
    if (!m) return null;
    const a = m[4] === undefined ? 1 : parseFloat(m[4]);
    if (a < 0.3) return null;
    return (0.2126 * +m[1] + 0.7152 * +m[2] + 0.0722 * +m[3]) / 255;
  }};

  // 站点本身支持暗色（body 已是深色）时不需要滤镜
  const settle = () => {{
    const html = document.documentElement;
    if (!html) return;
    if (THEME !== 'dark' || isGitHub()) {{ unforce(); return; }}
    if (html.dataset.ghhotForce !== '1') return;
    const body = document.body;
    if (!body) return;
    const lum = luminance(getComputedStyle(body).backgroundColor);
    if (lum !== null && lum < 0.45) unforce();
  }};

  const apply = () => {{
    const html = document.documentElement;
    if (!html) return false;
    html.style.colorScheme = THEME;
    if (isGitHub() && html.getAttribute('data-color-mode') !== THEME) {{
      html.setAttribute('data-color-mode', THEME);
    }}
    return true;
  }};

  const boot = () => {{
    apply();
    if (THEME === 'dark') {{
      forceDark();
      settle();
      setTimeout(settle, 800);
    }} else {{
      unforce();
    }}
    document.addEventListener('turbo:load', settle);
    document.addEventListener('turbo:render', settle);
    document.addEventListener('pjax:end', settle);
    const html = document.documentElement;
    if (html) {{
      new MutationObserver(apply).observe(html, {{
        attributes: true,
        attributeFilter: ['data-color-mode'],
      }});
    }}
  }};

  // 文档一解析出 <html> 就改配色（并挂上滤镜），避免先渲染出一帧浅色内容
  if (!apply()) {{
    const early = new MutationObserver(() => {{
      if (apply()) {{
        if (THEME === 'dark') forceDark();
        early.disconnect();
      }}
    }});
    early.observe(document, {{ childList: true, subtree: true }});
  }} else if (THEME === 'dark') {{
    forceDark();
  }}

  window.addEventListener('load', settle);
  if (document.readyState === 'loading') {{
    document.addEventListener('DOMContentLoaded', boot, {{ once: true }});
  }} else {{
    boot();
  }}
}})();
"#
    )
}

/// 网页底色：页面渲染前 webview 先铺这个颜色，避免打开瞬间闪白
fn page_bg(dark: bool) -> tauri::webview::Color {
    if dark {
        tauri::webview::Color(13, 17, 23, 255)
    } else {
        tauri::webview::Color(255, 255, 255, 255)
    }
}

/// 切换原生外观：macOS 下会让网页的 prefers-color-scheme 一起变化
fn apply_appearance(app: &tauri::AppHandle, dark: bool) {
    let theme = if dark { tauri::Theme::Dark } else { tauri::Theme::Light };
    if let Some(win) = app.get_window(MAIN_LABEL) {
        let _ = win.set_theme(Some(theme));
    }
}

/// 切换网页主题（dark / light）
#[tauri::command]
fn set_page_theme(app: tauri::AppHandle, theme: String) {
    let dark = theme != "light";
    PAGE_DARK.store(dark, Ordering::Relaxed);
    apply_appearance(&app, dark);
    let js = theme_script(if dark { "dark" } else { "light" });
    for (label, view) in app.webviews() {
        if label.starts_with(TAB_PREFIX) {
            let _ = view.set_background_color(Some(page_bg(dark)));
            let _ = view.eval(js.clone());
        }
    }
}

/// 新建一个网页标签，并把它叠在主窗口的网页区
#[tauri::command]
fn tab_open(app: tauri::AppHandle, id: String, url: String) -> Result<(), String> {
    let target: tauri::Url = url.parse().map_err(|e| format!("非法 URL：{e}"))?;
    let (pos, size) = web_area(&app)?;
    let label = format!("{TAB_PREFIX}{id}");

    if let Some(view) = app.get_webview(&label) {
        let _ = view.show();
        let _ = view.set_focus();
        return Ok(());
    }

    let emit_handle = app.clone();
    let load_handle = app.clone();
    let tab_id = id.clone();
    let theme = if PAGE_DARK.load(Ordering::Relaxed) { "dark" } else { "light" };
    let builder = WebviewBuilder::new(&label, WebviewUrl::External(target))
        .background_color(page_bg(theme == "dark"))
        .initialization_script(COMPACT_CSS_JS)
        .initialization_script(theme_script(theme))
        // 页面开始/结束加载：前端据此显示 loading，加载完成才把 webview 显示出来
        .on_page_load(move |_view, payload| {
            let done = matches!(payload.event(), PageLoadEvent::Finished);
            let _ = load_handle.emit_to(
                MAIN_LABEL,
                "tab-load",
                serde_json::json!({
                    "id": tab_id,
                    "url": payload.url().to_string(),
                    "phase": if done { "done" } else { "start" },
                }),
            );
        })
        // target=_blank：交回前端开新标签，不在网页里就地跳走
        .on_new_window(move |url, _features| {
            let _ = emit_handle.emit_to(MAIN_LABEL, "tab-request", url.to_string());
            NewWindowResponse::Deny
        });

    let win = app.get_window(MAIN_LABEL).ok_or("主窗口不存在")?;
    let view = win.add_child(builder, pos, size).map_err(|e| e.to_string())?;
    // 先隐藏，等页面加载完成再显示，这期间由前端显示 loading
    let _ = view.hide();
    Ok(())
}

/// 切到某个网页标签：其它标签隐藏
#[tauri::command]
fn tab_show(app: tauri::AppHandle, id: String) {
    let active = format!("{TAB_PREFIX}{id}");
    for (label, view) in app.webviews() {
        if !label.starts_with(TAB_PREFIX) {
            continue;
        }
        if label == active {
            apply_layout(&app, Some(&id));
            let _ = view.show();
            let _ = view.set_focus();
        } else {
            let _ = view.hide();
        }
    }
}

/// 回到首页：隐藏所有网页标签，并把键盘焦点交还主界面
#[tauri::command]
fn tab_hide_all(app: tauri::AppHandle) {
    for (label, view) in app.webviews() {
        if label.starts_with(TAB_PREFIX) {
            let _ = view.hide();
        }
    }
    if let Some(main) = app.get_webview(MAIN_LABEL) {
        let _ = main.set_focus();
    }
}

#[tauri::command]
fn tab_close(app: tauri::AppHandle, id: String) {
    if let Some(view) = app.get_webview(&format!("{TAB_PREFIX}{id}")) {
        let _ = view.hide();
        // 销毁 webview 会回到主线程执行，放到独立线程避免阻塞调用方
        std::thread::spawn(move || {
            let _ = view.close();
        });
    }
    // 关掉标签后焦点要在主界面，否则快捷键全部失效
    if let Some(main) = app.get_webview(MAIN_LABEL) {
        let _ = main.set_focus();
    }
}

#[tauri::command]
fn tab_eval(app: tauri::AppHandle, id: String, js: String) {
    if let Some(view) = app.get_webview(&format!("{TAB_PREFIX}{id}")) {
        let _ = view.eval(js);
    }
}

#[derive(Serialize)]
struct FetchResp {
    status: u16,
    body: String,
    /// 小写 header 名 -> 值，前端用它读 x-ratelimit-* 做限流提示
    headers: std::collections::HashMap<String, String>,
}

/// 全局复用同一个 reqwest 客户端：综合页会一次并发好几个源，
/// 每个请求各建一个客户端（各自 runtime + 连接池）时容易超时失败。
static CLIENT: OnceLock<reqwest::blocking::Client> = OnceLock::new();

fn client() -> Result<&'static reqwest::blocking::Client, String> {
    if let Some(c) = CLIENT.get() {
        return Ok(c);
    }
    let built = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(25))
        .connect_timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(8)
        .user_agent(
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) \
             AppleWebKit/605.1.15 (KHTML, like Gecko) gh-hot/0.1.0",
        )
        .build()
        .map_err(|e| e.to_string())?;
    Ok(CLIENT.get_or_init(|| built))
}

/// 统一的抓取入口：GitHub API、github.com 页面、掘金接口都从这里走，避开 webview 的 CORS。
#[tauri::command]
async fn gh_fetch(
    url: String,
    token: Option<String>,
    accept: Option<String>,
    method: Option<String>,
    body: Option<String>,
    headers: Option<std::collections::HashMap<String, String>>,
) -> Result<FetchResp, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let client = client()?;

        let mut req = match method.as_deref() {
            Some("POST") => client.post(&url),
            Some("PUT") => client.put(&url),
            Some("DELETE") => client.delete(&url),
            Some("PATCH") => client.patch(&url),
            _ => client.get(&url),
        };
        req = req.header(
            "Accept",
            accept.unwrap_or_else(|| "application/vnd.github+json".to_string()),
        );
        if let Some(tk) = token {
            if !tk.trim().is_empty() {
                req = req.header("Authorization", format!("token {}", tk.trim()));
            }
        }
        if let Some(extra) = headers {
            for (k, v) in extra {
                req = req.header(k, v);
            }
        }
        if let Some(raw) = body {
            req = req.body(raw);
        }

        let resp = req.send().map_err(|e| e.to_string())?;
        let status = resp.status().as_u16();
        let mut headers = std::collections::HashMap::new();
        for (k, v) in resp.headers().iter() {
            headers.insert(k.as_str().to_lowercase(), v.to_str().unwrap_or("").to_string());
        }
        let body = resp.text().map_err(|e| e.to_string())?;
        Ok(FetchResp { status, body, headers })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    Command::new("open")
        .arg(&url)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    let mut child = Command::new("pbcopy")
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    child
        .stdin
        .as_mut()
        .ok_or_else(|| "pbcopy stdin unavailable".to_string())?
        .write_all(text.as_bytes())
        .map_err(|e| e.to_string())?;
    child.wait().map(|_| ()).map_err(|e| e.to_string())
}

/// 真正退出应用（前端确认后调用）
#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            gh_fetch,
            open_external,
            copy_text,
            tab_open,
            tab_show,
            tab_hide_all,
            tab_close,
            tab_eval,
            set_page_theme,
            quit_app
        ])
        .setup(|app| {
            // 网页默认暗色：先定原生外观，避免首个页面加载时白底闪烁
            apply_appearance(app.handle(), true);
            // 调试用：GHHOT_DEBUG_OPEN=<url> 时启动即开一个标签，方便自动化验收
            if let Ok(url) = std::env::var("GHHOT_DEBUG_OPEN") {
                let probe = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(2500));
                    let _ = probe.emit_to(MAIN_LABEL, "tab-request", url);
                });
            }

            // 给默认菜单加一项「关闭标签页 ⌘W」：默认菜单没有绑定 ⌘W，
            // 且网页标签聚焦时按键到不了主 webview，只能靠原生菜单加速键。
            let handle = app.handle();
            let close_item = tauri::menu::MenuItem::with_id(
                handle,
                "close-tab",
                "关闭标签页",
                true,
                None::<&str>,
            )?;
            let home_item = tauri::menu::MenuItem::with_id(
                handle,
                "go-home",
                "首页",
                true,
                Some("Cmd+1"),
            )?;
            // 网页标签聚焦时按键到不了主 webview，后退/前进/刷新只能靠原生菜单加速键
            let back_item =
                tauri::menu::MenuItem::with_id(handle, "web-back", "后退", true, Some("Cmd+["))?;
            let forward_item =
                tauri::menu::MenuItem::with_id(handle, "web-forward", "前进", true, Some("Cmd+]"))?;
            let reload_item =
                tauri::menu::MenuItem::with_id(handle, "reload", "刷新", true, Some("Cmd+R"))?;
            let browse_menu = tauri::menu::Submenu::with_items(
                handle,
                "浏览",
                true,
                &[&back_item, &forward_item, &reload_item],
            )?;
            let window_menu = tauri::menu::Submenu::with_items(
                handle,
                "窗口",
                true,
                &[&home_item, &close_item],
            )?;
            let menu = tauri::menu::Menu::default(handle)?;
            menu.append(&browse_menu)?;
            menu.append(&window_menu)?;
            app.set_menu(menu)?;
            app.on_menu_event(|app, event| {
                match event.id().as_ref() {
                    "close-tab" => {
                        let _ = app.emit_to(MAIN_LABEL, "close-requested", ());
                    }
                    "go-home" => {
                        let _ = app.emit_to(MAIN_LABEL, "go-home", ());
                    }
                    "web-back" => {
                        let _ = app.emit_to(MAIN_LABEL, "web-back", ());
                    }
                    "web-forward" => {
                        let _ = app.emit_to(MAIN_LABEL, "web-forward", ());
                    }
                    "reload" => {
                        let _ = app.emit_to(MAIN_LABEL, "reload-requested", ());
                    }
                    _ => {}
                }
            });

            // 窗口尺寸变化时，把所有网页标签重新贴合网页区
            if let Some(win) = app.get_window(MAIN_LABEL) {
                let handle = app.handle().clone();
                win.on_window_event(move |event| match event {
                    tauri::WindowEvent::Resized(_) => {
                        let h = handle.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_millis(120));
                            apply_layout(&h, None);
                        });
                    }
                    // 关窗（红点等）同样交给前端：有标签先关标签，只剩首页才问是否退出
                    tauri::WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = handle.emit_to(MAIN_LABEL, "close-requested", ());
                    }
                    _ => {}
                });
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running gh-hot");
}
