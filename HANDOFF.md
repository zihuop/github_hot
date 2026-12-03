# GitHub 热榜 · 会话迁移说明

迁移时间：2026-12-02　来源目录：`/Users/zhanghs/TraeCN/temp/gh-hot`（已停用）
当前目录即项目根目录，`node_modules` 与 `src-tauri/target` 均已迁移，可直接构建。

## 1. 项目概况

- Tauri 2 + React 19 + TypeScript + Vite；应用名 `GitHub 热榜`，bundle id `com.zihuop.ghhot`。
- 形态：单窗口桌面应用。首页是榜单；网页以子 webview 打开（label 前缀 `tab-<id>`），主窗口 label 为 `main`。
- 数据源：GitHub Trending 页面（HTML 解析）、GitHub Search API、掘金推荐流、Hacker News（Algolia）。
- 本地状态存 localStorage（`src/lib/store.ts`）：收藏分类、已读、屏蔽、token、榜单排序、GitHub Star 记录。

## 2. 已确立的交互约定（修改时不要回退）

- ⌘W：关闭当前网页标签并回到相邻标签；全部关闭回首页；只剩首页时弹退出确认。
- ⌘1：固定回首页；⌘⇧1 / ⌘⇧2：切换列表 / 卡片视图。
  - 必须用 `e.code === "Digit1" / "Digit2"` 判断（Shift 会影响 `e.key`），且该分支必须排在 ⌘1 分支之前。见 `src/App.tsx` 的全局快捷键 effect。
- ⌘[ / ⌘] / ⌘R：网页标签后退 / 前进 / 刷新。网页标签聚焦时按键到不了主 webview，由 Rust 原生菜单加速键转发事件（`web-back` / `web-forward` / `reload-requested`）；首页收到 `reload-requested` 时刷新榜单数据。
- 网页区顶部固定 `WEB_TOP = 120`（标题栏 52 + 标签条 34 + 工具条 34），`src-tauri/src/lib.rs` 与 `src/styles.css` 必须保持一致。
- 综合页（全部）：每个榜单优先使用 trending 源（不消耗 Search 配额），没有 trending 源的榜单才退回首个源；每列最多展示 10 条（数据取各榜前 20 条），不提供翻页。
- 单榜单页：展示全部数据，底部「加载更多」分页。
- 刷新（按钮 / ⌘R / 保存 token）会先清空抓取缓存再请求，避免 TTL 内看起来没反应。
- 两个操作语义不同，别混淆（都在 `src/components/Board.tsx`）：
  - `onStar` = GitHub 真实 Star（点击前会先 GET 校准远端状态）；
  - `onToggleStar` = 收藏到本地分类。
- 文章类条目（掘金 / HN）在收藏夹里仍按文章渲染，不显示 GitHub Star / clone / 找同类。

## 3. 关键实现位置

| 文件 | 职责 |
| --- | --- |
| `src/App.tsx` | 视图状态 `View`、数据加载、全局快捷键、`toggleStar` / `toggleGithubStar`、单榜单翻页状态 |
| `src/components/Board.tsx` | 列表视图与卡片视图渲染、行内操作按钮 |
| `src/components/BrowserTabs.tsx` / `TabBar.tsx` | 网页标签条与浏览器工具条 |
| `src/components/ErrorBoundary.tsx` | 渲染异常兜底，避免整窗白屏 |
| `src-tauri/src/lib.rs` | `gh_fetch` 抓取、`tab_open/tab_close/tab_eval`、`web_area` 布局、原生菜单、注入的 `COMPACT_CSS_JS` |
| `src/lib/api.ts` | 抓取与解析：trending、search 翻页、juejin cursor、HN、Star / token 校验、缓存清理 |
| `src/lib/feeds.ts` | 榜单与数据源定义（改榜单从这里下手） |
| `src/lib/classify.ts` | 收藏时的自动分类 |
| `src/lib/store.ts` | 本地状态结构与迁移 |
| `src/lib/utils.test.ts` | 纯函数单元测试（Vitest） |

## 4. 构建与检查

```bash
cd /Users/zhanghs/TraeCN/github_hot

# 质量检查：类型 + ESLint + 单元测试
npm run check

# 构建（同时产出 .app 与 .dmg；只打 dmg 时 Tauri 会清理 .app 目录）
npx tauri build --bundles app,dmg

cp "src-tauri/target/release/bundle/dmg/GitHub 热榜_0.1.0_x64.dmg" "GitHub 热榜_0.1.0_x64.dmg"
rm -rf "dist-app/GitHub 热榜.app"
cp -R "src-tauri/target/release/bundle/macos/GitHub 热榜.app" "dist-app/"
pkill -x gh-hot
open -na "dist-app/GitHub 热榜.app"
```

注：`dist-app` 是运行用目录，已被 `.gitignore` 忽略；构建产物需要手动从 `bundle/macos` 拷入后才能直接 `open`。

## 5. UI 验证方式

`/tmp` 下的 swift 小工具（winid2、winbounds、click、move）可能已被系统清理，需要时重建：

- 截图单个窗口：`screencapture -x -o -l<窗口id> /tmp/x.png`（窗口 id 用 Swift 的 `CGWindowListCopyWindowInfo` 获取）
- 键盘验证：`osascript -e 'tell application "System Events" to key code 18 using {command down, shift down}'`（18 = 1，19 = 2）
- 修改涉及视觉或快捷键时，建议人工点一遍关键路径，避免只靠静态检查。

## 6. 已知坑

- 关闭网页标签后若不把焦点交还主界面，⌘⇧1/⌘⇧2/⌘R 会全部失灵。已在 `tab_close` / `tab_hide_all` 中调用 `main.set_focus()` 修复，改动标签逻辑时注意保留。
- GitHub Trending 是 HTML 解析，页面结构变化会直接报「trending 解析失败，页面结构可能已变」。
- 未配置 token 时 GitHub Search 限流 60 次/小时，配 token 后 5000 次/小时；403 会区分“限流”和“权限不足”给出不同提示。
- 综合页仓库名过长会截断（`.bname` 省略号，已知问题，尚未处理）。
- 掘金 `cursor` 翻页依赖同一会话内先取过第一页；重启后从第一页开始即可恢复。

## 7. 2026-12-02 本轮完成的改动

1. 综合页键盘导航改为按“实际渲染的行”建索引，方向键 / Enter 不再与高亮错位；列头计数改为实际展示条数。
2. 收藏条目保存 `src` / `origin`，掘金 / HN 文章在收藏夹里不再显示 GitHub Star、clone、找同类。
3. 页面跳转回报地址时，文章标签保留原标题，只有 GitHub 地址才用 owner/repo 覆盖。
4. 补齐 ⌘[ / ⌘] / ⌘R：Rust 原生菜单加速键 + 前端事件处理；首页 ⌘R 也会绕过缓存刷新。
5. 综合页每个榜单优先取 trending 源，避免 devops / ops 首次刷新消耗 Search 配额。
6. 分类器去掉 “开发” 里重复的 `devops`，并让 `ai/ml/ci/cd` 等两字母词只按 topics 匹配。
7. 搜索框少于 2 个字符时正确退回原视图，不再残留旧搜索结果。
8. Star 流程：PUT/DELETE 显式校验 2xx，403 区分限流和权限，点击前 GET `/user/starred/{owner}/{repo}` 校准；保存 token 时用 `GET /user` 校验并提示 scope。
9. 清空缓存的 `clearCache()`；浏览器预览模式也会带上 Authorization。
10. 删除无引用的 `RepoRow.tsx`、`OVERVIEW_SOURCES` 及废弃 CSS；新增 ErrorBoundary、ESLint、Vitest 与 `npm run check`。
11. 新增 `.gitignore`、`README.md`；设置页危险操作改为二次点击确认。

## 8. 待办

1. 综合页仓库名过长截断问题。
2. 是否添加 LICENSE（需确定许可证类型）。
3. 可选增强：窗口尺寸/位置持久化、单实例、自动更新、收藏单条改分类/删除。
