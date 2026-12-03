# GitHub 热榜

一个 macOS 桌面端 GitHub 热榜阅读器：聚合 GitHub Trending、GitHub Search、掘金和 Hacker News，并支持在应用内以标签页打开网页。

## 功能

- 综合热榜：按技术方向分列展示，每列最多 10 条
- 单榜单：展示全部结果，支持「加载更多」翻页
- 列表 / 卡片两种视图，`⌘⇧1` / `⌘⇧2` 切换
- 收藏夹：收藏时按用途自动归类，可拖动侧栏调整榜单顺序
- 应用内网页标签：支持后退 / 前进 / 刷新 / 用浏览器打开
- 搜索：支持 GitHub 搜索语法（如 `topic:llm stars:>500`）
- 找同类：按共享 topics 与语言推荐相似仓库
- 可选 GitHub Token：提升 Search API 配额，并支持真实 Star / 取消 Star

## 开发

```bash
npm install
npm run app:dev        # Tauri 开发模式
npm run dev            # 仅前端预览（无 Tauri 能力，GitHub API 受 CORS 限制）
```

## 构建

```bash
npx tauri build --bundles app,dmg
```

产物位于 `src-tauri/target/release/bundle/`（`.app` 与 `.dmg`）。

## 质量检查

```bash
npm run check          # 类型检查 + ESLint + 单元测试
```

## 快捷键

| 快捷键 | 作用 |
| --- | --- |
| `⌘R` | 刷新榜单（网页标签内为刷新页面） |
| `⌘F` | 聚焦搜索框 |
| `⌘,` | 打开设置 |
| `⌘⇧1` / `⌘⇧2` | 列表 / 卡片视图 |
| `⌘1` | 回到首页 |
| `⌘W` | 关闭当前网页标签；只剩首页时询问是否退出 |
| `⌘[` / `⌘]` | 网页标签后退 / 前进 |
| `↑` / `↓` / `Enter` | 键盘选择并打开条目 |

## 数据与隐私

所有收藏、已读、屏蔽、榜单顺序和 Token 都只保存在本机 localStorage，不会上传。GitHub Token 为可选项，建议使用只读权限；需要 Star 时 classic token 需勾选 `public_repo`（或 `repo`）。

未配置 Token 时 GitHub Search API 限额为 60 次/小时，配置后为 5000 次/小时。

## 目录结构

```
src/
  App.tsx              视图状态、数据加载、全局快捷键
  components/          界面组件（榜单、标签条、设置、错误边界等）
  lib/api.ts           抓取与解析
  lib/feeds.ts         榜单与数据源定义
  lib/classify.ts      收藏自动分类
  lib/store.ts         本地状态与迁移
src-tauri/
  src/lib.rs           抓取命令、网页标签、原生菜单
```

更多会话迁移与已知问题见 [HANDOFF.md](./HANDOFF.md)。
