import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BoardList, CardGrid, type Column, type RowData } from "./components/Board";
import { BrowserTabs, WebNav, type WebTab } from "./components/BrowserTabs";
import SettingsSheet from "./components/SettingsSheet";
import Sidebar, { type RailItem } from "./components/Sidebar";
import TabBar from "./components/TabBar";
import TitleBar, { type ViewMode } from "./components/TitleBar";
import { IconSearch } from "./components/icons";
import * as api from "./lib/api";
import { classify } from "./lib/classify";
import { CATS, FEEDS, type Feed, type Repo } from "./lib/feeds";
import { applyOrder, loadState, move, pruneSeen, saveState, type AppState } from "./lib/store";
import { errorText } from "./lib/errtext";

type View =
  | { kind: "overview" }
  | { kind: "feed"; key: string }
  | { kind: "lib" }
  | { kind: "search"; q: string }
  | { kind: "similar"; seed: string };

const inTauri = "__TAURI_INTERNALS__" in window;
const MODE_KEY = "gh-hot:view";

api.installFetcher(async (url, opt) => {
  if (inTauri) {
    return invoke<{ status: number; body: string; headers: Record<string, string> }>("gh_fetch", {
      url,
      token: opt.token ?? null,
      accept: opt.accept ?? null,
      method: opt.method ?? null,
      body: opt.body ?? null,
      headers: opt.headers ?? null,
    });
  }
  const init: RequestInit = {};
  const headers: Record<string, string> = { ...(opt.headers ?? {}) };
  if (opt.accept) headers.Accept = opt.accept;
  // 浏览器预览也带上 token；注意浏览器直连 api.github.com 仍受 CORS 限制
  if (opt.token?.trim()) headers.Authorization = `Bearer ${opt.token.trim()}`;
  if (Object.keys(headers).length) init.headers = headers;
  if (opt.method) init.method = opt.method;
  if (opt.body) init.body = opt.body;
  const resp = await fetch(url, init);
  const respHeaders: Record<string, string> = {};
  for (const [k, v] of resp.headers.entries()) respHeaders[k.toLowerCase()] = v;
  return { status: resp.status, body: await resp.text(), headers: respHeaders };
});

function openUrl(url: string) {
  if (inTauri) void invoke("open_external", { url });
  else window.open(url, "_blank");
}

function copyText(text: string) {
  if (inTauri) void invoke("copy_text", { text });
  else void navigator.clipboard?.writeText(text);
}

/** GitHub 仓库地址返回 owner/repo，其他地址返回空串 */
function githubRepoName(url: string): string {
  try {
    const u = new URL(url);
    if (!u.host.endsWith("github.com")) return "";
    const seg = u.pathname.split("/").filter(Boolean);
    if (seg.length >= 2) return `${seg[0]}/${seg[1]}`;
    return "GitHub";
  } catch {
    return "";
  }
}

/** 新标签的默认标题：GitHub 仓库用 owner/repo，其余用域名 */
function tabTitle(url: string): string {
  const repo = githubRepoName(url);
  if (repo) return repo;
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const TABS_BASE = [
  { key: "overview", label: "全部" },
  { key: "lib", label: "收藏" },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => pruneSeen(loadState()));
  const [view, setView] = useState<View>({ kind: "overview" });
  const [mode, setMode] = useState<ViewMode>(
    () => (localStorage.getItem(MODE_KEY) as ViewMode) || "list"
  );
  const [items, setItems] = useState<Repo[]>([]);
  const [board, setBoard] = useState<{ feed: Feed; items: Repo[] }[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [hovered, setHovered] = useState(0);
  /** 各视图最后一次点开的仓库：viewKey -> repo.name */
  const [lastOpened, setLastOpened] = useState<Record<string, string>>({});
  /** 网页标签：home 表示首页（榜单） */
  const [webTabs, setWebTabs] = useState<WebTab[]>([]);
  const [activeWeb, setActiveWeb] = useState<string>("home");
  /** 网页标签是否还在加载（加载完成前不显示原生 webview，改为显示 loading） */
  const [loadingTabs, setLoadingTabs] = useState<Record<string, boolean>>({});
  /** 已经完成过一次加载的标签：之后的跳转不再盖 loading，避免整页闪一下 */
  const loadedTabs = useRef<Set<string>>(new Set());
  const [askQuit, setAskQuit] = useState(false);
  /** 单榜单翻页：当前页码 / 正在加载 / 已到末页 */
  const [feedPage, setFeedPage] = useState(1);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreEnd, setMoreEnd] = useState(false);

  const stateRef = useRef(state);
  stateRef.current = state;
  const prevView = useRef<View>({ kind: "overview" });
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevActiveWeb = useRef(activeWeb);

  /** 刷新：先清掉抓取缓存再重新拉取，避免 TTL 内点刷新没反应 */
  const refresh = useCallback(() => {
    api.clearCache();
    setTick((n) => n + 1);
  }, []);

  /** 用户调整过的榜单顺序 */
  const feeds = useMemo<Feed[]>(() => {
    const byKey = new Map(FEEDS.map((f) => [f.key, f]));
    return applyOrder(FEEDS.map((f) => f.key), state.order)
      .map((k) => byKey.get(k))
      .filter((f): f is Feed => Boolean(f));
  }, [state.order]);

  const feedsRef = useRef(feeds);
  feedsRef.current = feeds;

  // 启动即聚焦搜索框：打开应用直接敲关键词就能搜
  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  useEffect(() => saveState(state), [state]);
  useEffect(() => localStorage.setItem(MODE_KEY, mode), [mode]);

  // 网页主题（默认暗色）：同步给 Rust，已打开的标签会立即换色
  useEffect(() => {
    if (inTauri) void invoke("set_page_theme", { theme: state.pageTheme });
  }, [state.pageTheme]);

  // 数据加载
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotes([]);
    setHovered(0);
    // 换榜单或刷新后从第一页重新开始
    setFeedPage(1);
    setMoreEnd(false);

    const token = stateRef.current.token || null;

    (async () => {
      try {
        if (view.kind === "overview") {
          // 综合页：按榜单分列。优先用 trending 源（不消耗 Search 配额），
          // 没有 trending 源的榜单才退回首个源
          const fl = feedsRef.current;
          const pick = (f: Feed) => f.sources.find((s) => s.type === "trending") ?? f.sources[0];
          const per = await Promise.allSettled(fl.map((f) => api.fetchFeed([pick(f)], token)));
          // 并发首轮偶发网络失败，空列再补一次
          const retryIdx = per
            .map((res, i) => (res.status === "rejected" ? i : -1))
            .filter((i) => i >= 0);
          if (retryIdx.length) {
            const retried = await Promise.allSettled(
              retryIdx.map((i) => api.fetchFeed([pick(fl[i])], token))
            );
            retried.forEach((res, k) => {
              if (res.status === "fulfilled") per[retryIdx[k]] = res;
            });
          }
          if (cancelled) return;
          const cols: { feed: Feed; items: Repo[] }[] = [];
          const nt: string[] = [];
          per.forEach((res, i) => {
            if (res.status === "fulfilled") {
              // 综合页保持现状：每列固定取前 20 条
              cols.push({ feed: fl[i], items: res.value.items.slice(0, 20) });
              nt.push(...res.value.notes);
            } else {
              cols.push({ feed: fl[i], items: [] });
              nt.push(`${fl[i].short}：加载失败`);
            }
          });
          setBoard(cols);
          setItems(cols.flatMap((c) => c.items));
          setNotes(nt);
        } else {
          let got: Repo[] = [];
          let nt: string[] = [];
          if (view.kind === "feed") {
            const feed = FEEDS.find((f) => f.key === view.key);
            const r = await api.fetchFeed(feed ? feed.sources : [], token);
            got = r.items;
            nt = r.notes;
          } else if (view.kind === "search") {
            got = await api.search(api.buildQuery(view.q), token);
          } else if (view.kind === "similar") {
            got = await api.similar(view.seed, token);
          }
          if (cancelled) return;
          setItems(got);
          setNotes(nt);
        }
        setUpdatedAt(Date.now());
      } catch (e) {
        if (cancelled) return;
        setItems([]);
        setBoard([]);
        setError(e instanceof Error ? e : new Error(String(e)));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [view, tick]);

  // 搜索：>=2 字符自动进入搜索结果页，少于 2 字符回到原来的视图
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      if (view.kind === "search") setView(prevView.current);
      return;
    }
    const t = setTimeout(() => {
      if (view.kind !== "search") prevView.current = view;
      setView({ kind: "search", q: s });
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 1600);
    return () => clearTimeout(t);
  }, [toast]);

  const libraryRepos = useMemo<Repo[]>(() => {
    return Object.entries(state.library)
      .sort((a, b) => b[1].at - a[1].at)
      .map(([name, v]) => ({
        name,
        url: v.url,
        stars: v.stars,
        pushed: v.pushed,
        lang: v.lang,
        license: "",
        desc: v.desc,
        topics: v.topics,
        growth: 0,
        period: "",
        src: v.src ?? "search",
        origin: v.origin,
      }));
  }, [state.library]);

  /** 当前视图的键：按榜单/搜索结果分别记住最后点开的仓库 */
  const viewKey =
    view.kind === "feed"
      ? `feed:${view.key}`
      : view.kind === "search"
        ? `search:${view.q}`
        : view.kind === "similar"
          ? `similar:${view.seed}`
          : view.kind;

  const toRow = (r: Repo): RowData => ({
    repo: r,
    cat: state.library[r.name]?.cat,
    starred: Boolean(state.starred[r.name]),
    seen: Boolean(state.seen[r.name]),
    last: lastOpened[viewKey] === r.name,
  });

  const rows = useMemo<RowData[]>(
    () =>
      (view.kind === "lib" ? libraryRepos : items)
        .filter((r) => !state.blocked[r.name])
        .map(toRow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, libraryRepos, view.kind, state.blocked, state.library, state.seen, lastOpened, viewKey]
  );

  /** 列表视图的列：综合页按榜单分列，收藏按分类分列，其余单列 */
  const columns = useMemo<Column[]>(() => {
    if (view.kind === "overview") {
      const rank = new Map(feeds.map((f, i) => [f.key, i]));
      return [...board]
        .sort((a, b) => (rank.get(a.feed.key) ?? 99) - (rank.get(b.feed.key) ?? 99))
        .map(({ feed, items: its }) => {
          // 综合页每列最多 10 条，列头计数用实际展示条数
          const shown = its.filter((r) => !state.blocked[r.name]).slice(0, 10);
          return {
            key: feed.key,
            title: feed.title,
            badge: feed.badge,
            accent: feed.accent,
            meta: `${shown.length}`,
            rows: shown.map(toRow),
          };
        });
    }
    if (view.kind === "lib") {
      const cols = CATS.map((cat) => ({
        key: cat,
        title: cat,
        badge: cat.slice(0, 1),
        accent:
          cat === "AI"
            ? "#7c5cff"
            : cat === "运维"
              ? "#f2555a"
              : cat === "工具"
                ? "#3ddc84"
                : cat === "娱乐"
                  ? "#ff9f43"
                  : cat === "开发"
                    ? "#3d7bfd"
                    : "#6a6d74",
        meta: "",
        rows: rows.filter((r) => r.cat === cat),
      })).filter((c) => c.rows.length > 0);
      return cols.length
        ? cols
        : [{ key: "all", title: "全部收藏", badge: "★", meta: "", rows }];
    }
    const f = view.kind === "feed" ? feeds.find((x) => x.key === view.key) : undefined;
    return [
      {
        key: "main",
        title:
          view.kind === "search"
            ? `搜索 · ${view.q}`
            : view.kind === "similar"
              ? `同类 · ${view.seed}`
              : f?.title ?? "综合热榜",
        badge: f?.badge ?? "GH",
        accent: f?.accent,
        meta: `${rows.length}`,
        rows,
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, board, rows, state.blocked, state.library, state.seen, feeds]);

  /** 键盘导航与计数以实际渲染的行为准：列表视图按列拼接，卡片视图用扁平列表 */
  const visibleRows = useMemo(
    () => (mode === "list" ? columns.flatMap((c) => c.rows) : rows),
    [mode, columns, rows]
  );

  // 从网页标签回到首页时，选中「上次点开的那条」并滚回它，方便接着往下看
  useEffect(() => {
    const back = prevActiveWeb.current !== "home" && activeWeb === "home";
    prevActiveWeb.current = activeWeb;
    if (!back) return;
    const name = lastOpened[viewKey];
    if (!name) return;
    const idx = visibleRows.findIndex((r) => r.repo.name === name);
    if (idx < 0) return;
    setHovered(idx);
    scrollRef.current
      ?.querySelector<HTMLElement>(`[data-repo="${CSS.escape(name)}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [activeWeb, lastOpened, viewKey, visibleRows]);

  const selectView = (next: View) => {
    if (q) setQ("");
    setView(next);
  };

  const onRail = (item: RailItem) => {
    if (item.kind === "overview") selectView({ kind: "overview" });
    else if (item.kind === "lib") selectView({ kind: "lib" });
    else selectView({ kind: "feed", key: item.feed.key });
  };

  const activeKey =
    view.kind === "feed" ? `feed:${view.key}` : view.kind === "lib" || view.kind === "overview" ? view.kind : "";

  const activeTab =
    view.kind === "feed" ? view.key : view.kind === "lib" || view.kind === "overview" ? view.kind : "";

  const tabs = useMemo(
    () => [...TABS_BASE, ...feeds.map((f) => ({ key: f.key, label: f.short }))],
    [feeds]
  );

  /** 页签与侧栏共用同一份顺序：拖动侧栏即改变两处 */
  const reorder = (fromKey: string, toKey: string) => {
    const keys = feeds.map((f) => f.key);
    const from = keys.indexOf(fromKey);
    const to = keys.indexOf(toKey);
    if (from < 0 || to < 0) return;
    setState((prev) => ({ ...prev, order: move(keys, from, to) }));
  };

  /** ⌘/⌥ 点击 = 交给系统浏览器；普通点击 = 应用内新标签 */
  const openRepo = (repo: Repo, external = false) => {
    setLastOpened((prev) => ({ ...prev, [viewKey]: repo.name }));
    setState((prev) =>
      prev.seen[repo.name] ? prev : { ...prev, seen: { ...prev.seen, [repo.name]: Date.now() } }
    );
    if (external || !inTauri) openUrl(repo.url);
    else openTab(repo.url, repo.src === "article" ? repo.name : "");
  };

  /** 打开网页标签：同一地址已存在就切过去，不重复开 */
  const openTab = (url: string, title = "") => {
    if (!inTauri) {
      openUrl(url);
      return;
    }
    const exist = webTabs.find((t) => t.url === url);
    if (exist) {
      setActiveWeb(exist.id);
      return;
    }
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    setWebTabs((prev) => [...prev, { id, title: title || tabTitle(url), url }]);
    setActiveWeb(id);
    setLoadingTabs((prev) => ({ ...prev, [id]: true }));
    void invoke("tab_open", { id, url });
    // 兜底：页面迟迟不回报加载完成（如加载失败）时，别让 loading 一直转
    window.setTimeout(() => {
      setLoadingTabs((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    }, 12000);
  };

  const closeTab = (id: string) => {
    if (inTauri) void invoke("tab_close", { id });
    setLoadingTabs((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    loadedTabs.current.delete(id);
    const idx = webTabs.findIndex((t) => t.id === id);
    const rest = webTabs.filter((t) => t.id !== id);
    setWebTabs(rest);
    if (activeWeb === id) {
      // 关掉当前标签时，优先回到它左边那个，没有则右边，全都没了才回首页
      const fallback = rest[Math.max(0, idx - 1)];
      setActiveWeb(fallback ? fallback.id : "home");
    }
  };

  const tabAction = (id: string, js: string) => {
    if (inTauri) void invoke("tab_eval", { id, js });
  };

  /** 标签菜单「刷新」：首页刷新榜单，网页标签刷新页面 */
  const reloadTab = (id: string) => {
    if (id === "home") refresh();
    else tabAction(id, "location.reload()");
  };

  /** 标签菜单「关闭其他」：首页永远保留 */
  const closeOthers = (keepId: string) => {
    const keep = keepId === "home" ? null : keepId;
    const rest = webTabs.filter((t) => t.id !== keep);
    if (inTauri) rest.forEach((t) => void invoke("tab_close", { id: t.id }));
    rest.forEach((t) => loadedTabs.current.delete(t.id));
    setLoadingTabs((prev) => {
      if (!rest.some((t) => t.id in prev)) return prev;
      const next = { ...prev };
      rest.forEach((t) => delete next[t.id]);
      return next;
    });
    setWebTabs(keep ? webTabs.filter((t) => t.id === keep) : []);
    setActiveWeb(keep ?? "home");
  };

  const toggleStar = async (repo: Repo) => {
    const token = stateRef.current.token || null;
    if (stateRef.current.library[repo.name]) {
      setState((prev) => {
        const library = { ...prev.library };
        delete library[repo.name];
        return { ...prev, library };
      });
      setToast(`已移出收藏：${repo.name}`);
      return;
    }
    let info = repo;
    // 文章标题不是仓库名，别拿它去请求 /repos
    if (!repo.topics && repo.src !== "article") {
      try {
        info = await api.repoInfo(repo.name, token);
      } catch {
        /* 拿不到 topics 就按现有信息归类 */
      }
    }
    const cat = classify(info);
    setState((prev) => ({
      ...prev,
      library: {
        ...prev.library,
        [repo.name]: {
          cat,
          url: info.url,
          at: Date.now(),
          stars: info.stars,
          lang: info.lang,
          topics: info.topics,
          desc: info.desc,
          pushed: info.pushed,
          src: info.src,
          origin: info.origin,
        },
      },
    }));
    setToast(`已收藏到「${cat}」：${repo.name}`);
  };

  const toggleGithubStar = async (repo: Repo) => {
    const token = stateRef.current.token;
    if (!token) {
      setToast("先在设置里填 GitHub Token 才能 Star");
      setSettingsOpen(true);
      return;
    }
    try {
      // 先跟远端校准，避免本机记录和 GitHub 实际状态不一致
      const actual = await api
        .isStarred(repo.name, token)
        .catch(() => Boolean(stateRef.current.starred[repo.name]));
      const on = !actual;
      await api.setGithubStar(repo.name, on, token);
      setState((prev) => ({
        ...prev,
        starred: { ...prev.starred, [repo.name]: on },
      }));
      setToast(on ? `已在 GitHub Star：${repo.name}` : `已取消 Star：${repo.name}`);
    } catch (e) {
      const txt = errorText(e instanceof Error ? e : new Error(String(e)));
      setToast(`Star 失败：${txt.message}${txt.hint ? ` · ${txt.hint}` : ""}`);
    }
  };

  const copyClone = (repo: Repo) => {
    copyText(`${repo.url}.git`);
    setToast(`已复制：${repo.name}`);
  };

  const block = (repo: Repo) => {
    setState((prev) => {
      const library = { ...prev.library };
      delete library[repo.name];
      return { ...prev, blocked: { ...prev.blocked, [repo.name]: Date.now() }, library };
    });
    setToast(`以后不再出现：${repo.name}`);
  };

  const similar = (repo: Repo) => selectView({ kind: "similar", seed: repo.name });

  /** 单榜单「加载更多」：请求下一页并追加去重 */
  const loadMore = async () => {
    if (view.kind !== "feed" || moreBusy || moreEnd) return;
    const feed = FEEDS.find((f) => f.key === view.key);
    if (!feed) return;
    setMoreBusy(true);
    try {
      const r = await api.fetchFeed(feed.sources, stateRef.current.token || null, feedPage + 1);
      const known = new Set(items.map((i) => i.name));
      const add = r.items.filter((i) => !known.has(i.name));
      if (!add.length) {
        setMoreEnd(true);
      } else {
        setItems((prev) => [...prev, ...add.filter((i) => !prev.some((p) => p.name === i.name))]);
        setFeedPage((p) => p + 1);
      }
    } catch (e) {
      setToast(`加载更多失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setMoreBusy(false);
    }
  };

  // 切换列表/卡片后重置键盘选中，避免索引指向不同的行
  useEffect(() => {
    setHovered(0);
  }, [mode]);

  const openRepoRef = useRef(openRepo);
  openRepoRef.current = openRepo;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.tagName === "INPUT";
      if (e.key === "r" && e.metaKey) {
        e.preventDefault();
        refresh();
      } else if (e.key === "," && e.metaKey) {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (e.key === "f" && e.metaKey) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if ((e.code === "Digit1" || e.code === "Digit2") && e.metaKey && e.shiftKey) {
        // 用物理键位判断，避免 Shift 后 e.key 变为 ! / @；此分支必须排在 ⌘1 前面
        e.preventDefault();
        setMode(e.code === "Digit1" ? "list" : "card");
      } else if (e.code === "Digit1" && e.metaKey && !e.shiftKey) {
        // ⌘1 回到首页（榜单）
        e.preventDefault();
        setActiveWeb("home");
      } else if (e.key === "Escape") {
        if (settingsOpen) setSettingsOpen(false);
        else if (q) setQ("");
      } else if (!typing && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        setHovered((i) => {
          const next = e.key === "ArrowDown" ? i + 1 : i - 1;
          return Math.max(0, Math.min(visibleRows.length - 1, next));
        });
      } else if (!typing && e.key === "Enter" && visibleRows[hovered]) {
        openRepoRef.current(visibleRows[hovered].repo);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, settingsOpen, visibleRows, hovered, refresh]);

  const panel = useMemo(() => {
    switch (view.kind) {
      case "overview":
        return { title: "综合热榜 · 全语言趋势", sub: `${feeds.length} 个榜单聚合` };
      case "feed": {
        const f = feeds.find((x) => x.key === view.key);
        return { title: `${f?.title ?? ""} · 榜单`, sub: `${f?.sources.length ?? 0} 个源` };
      }
      case "lib":
        return { title: "收藏夹", sub: `${Object.keys(state.library).length} 个仓库` };
      case "search":
        return { title: `搜索 · ${view.q}`, sub: "近 30 天有更新" };
      case "similar":
        return { title: `同类 · ${view.seed}`, sub: "按共享 topics 排序" };
    }
  }, [view, state.library, feeds]);

  const timeLabel = updatedAt
    ? new Date(updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : "";

  useEffect(() => {
    if (!inTauri) return;
    // 加载中的标签先不显示原生 webview，露出下面的 loading 层
    if (activeWeb === "home" || loadingTabs[activeWeb]) void invoke("tab_hide_all");
    else void invoke("tab_show", { id: activeWeb });
  }, [activeWeb, loadingTabs]);

  // 事件监听只注册一次，用 ref 读最新状态，避免重复注册导致一次按键被处理多次
  const activeRef = useRef(activeWeb);
  activeRef.current = activeWeb;
  const closeTabRef = useRef(closeTab);
  closeTabRef.current = closeTab;
  const openTabRef = useRef(openTab);
  openTabRef.current = openTab;

  // 页面开始/结束加载：更新地址与标题；首次加载才显示 loading（之后再导航保留当前页面，避免闪）
  useEffect(() => {
    if (!inTauri) return;
    const unLoad = listen<{ id: string; url: string; phase: "start" | "done" }>(
      "tab-load",
      (e) => {
        const { id, url, phase } = e.payload;
        if (phase === "done") loadedTabs.current.add(id);
        const keepLoading = phase === "start" && !loadedTabs.current.has(id);
        setLoadingTabs((prev) => (!!prev[id] === keepLoading ? prev : { ...prev, [id]: keepLoading }));
        // 文章标签保留打开时的标题，只有 GitHub 地址才用 owner/repo 覆盖
        setWebTabs((prev) =>
          prev.map((t) =>
            t.id === id
              ? { ...t, url, title: githubRepoName(url) || t.title || tabTitle(url) }
              : t
          )
        );
      }
    );
    const unReq = listen<string>("tab-request", (e) => {
      if (e.payload) openTabRef.current(e.payload);
    });
    return () => {
      void unLoad.then((f) => f());
      void unReq.then((f) => f());
    };
  }, []);

  // ⌘W：首页时主 webview 能收到按键（网页标签聚焦时走原生菜单加速键）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.key.toLowerCase() !== "w") return;
      e.preventDefault();
      const cur = activeRef.current;
      if (cur !== "home") closeTabRef.current(cur);
      else setAskQuit(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 原生菜单事件：网页标签聚焦时按键到不了主 webview，关闭/首页/后退/前进/刷新都走这里
  useEffect(() => {
    if (!inTauri) return;
    const evalIn = (id: string, js: string) => void invoke("tab_eval", { id, js });
    const unHome = listen("go-home", () => setActiveWeb("home"));
    const unClose = listen("close-requested", () => {
      const cur = activeRef.current;
      if (cur !== "home") {
        closeTabRef.current(cur);
        return;
      }
      setAskQuit(true);
    });
    const unBack = listen("web-back", () => {
      const cur = activeRef.current;
      if (cur !== "home") evalIn(cur, "history.back()");
    });
    const unForward = listen("web-forward", () => {
      const cur = activeRef.current;
      if (cur !== "home") evalIn(cur, "history.forward()");
    });
    const unReload = listen("reload-requested", () => {
      const cur = activeRef.current;
      if (cur === "home") refresh();
      else evalIn(cur, "location.reload()");
    });
    return () => {
      void unHome.then((f) => f());
      void unClose.then((f) => f());
      void unBack.then((f) => f());
      void unForward.then((f) => f());
      void unReload.then((f) => f());
    };
  }, [refresh]);

  const handlers = {
    onOpen: (r: Repo, external?: boolean) => openRepo(r, external),
    onStar: (r: Repo) => void toggleGithubStar(r),
    onToggleStar: (r: Repo) => void toggleStar(r),
    onCopy: copyClone,
    onSimilar: similar,
    onBlock: block,
  };

  const total = visibleRows.length;

  return (
    <div className="app">
      <TitleBar
        loading={loading}
        hint={timeLabel ? `${timeLabel} 更新` : "首次加载"}
        mode={mode}
        onMode={setMode}
        onRefresh={refresh}
        onOpenSettings={() => setSettingsOpen(true)}
        pageTheme={state.pageTheme}
        onToggleTheme={() => {
          const next = state.pageTheme === "dark" ? "light" : "dark";
          setState((prev) => ({ ...prev, pageTheme: next }));
          setToast(next === "dark" ? "网页已切换为暗色" : "网页已切换为亮色");
        }}
      />

      <BrowserTabs
        tabs={webTabs}
        active={activeWeb}
        onHome={() => setActiveWeb("home")}
        onActivate={(id) => setActiveWeb(id)}
        onClose={closeTab}
        onCloseOthers={closeOthers}
        onReload={reloadTab}
      />

      {activeWeb !== "home" && (
        <>
          <WebNav
            url={webTabs.find((t) => t.id === activeWeb)?.url ?? ""}
            onBack={() => tabAction(activeWeb, "history.back()")}
            onForward={() => tabAction(activeWeb, "history.forward()")}
            onReload={() => tabAction(activeWeb, "location.reload()")}
            onCopy={() => {
              const url = webTabs.find((t) => t.id === activeWeb)?.url;
              if (url) copyText(url);
            }}
            onExternal={() => {
              const url = webTabs.find((t) => t.id === activeWeb)?.url;
              if (url) openUrl(url);
            }}
          />
          {/* 这块区域由原生子 webview 覆盖；网页还没加载完成时 webview 保持隐藏，这里显示 loading */}
          <div className="webview-holder">
            {loadingTabs[activeWeb] && (
              <div className="page-loading">
                <div className="page-loading-spin" />
                <div className="page-loading-title">
                  正在打开 {tabTitle(webTabs.find((t) => t.id === activeWeb)?.url ?? "")}
                </div>
                <div className="page-loading-sub">首次加载稍慢，页面马上就好</div>
                <div className="page-loading-skeleton">
                  <div className="skeleton" style={{ height: 26, width: "42%" }} />
                  <div className="skeleton" style={{ height: 12 }} />
                  <div className="skeleton" style={{ height: 12, width: "88%" }} />
                  <div className="skeleton" style={{ height: 12, width: "64%" }} />
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {activeWeb === "home" && (
        <>
      <div className="toolbar">
        <div className="searchbox">
          <IconSearch size={13} />
          <input
            ref={searchRef}
            value={q}
            spellCheck={false}
            placeholder="搜索仓库，如 rust cli / topic:llm stars:>500"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              e.stopPropagation();
              if (q.trim().length >= 2) {
                prevView.current = view.kind === "search" ? prevView.current : view;
                setView({ kind: "search", q: q.trim() });
              }
            }}
          />
          {q && (
            <button className="search-clear" onClick={() => setQ("")} title="清空">
              ×
            </button>
          )}
        </div>

        <TabBar
          tabs={tabs}
          active={activeTab}
          onPick={(key) => {
            if (key === "overview") selectView({ kind: "overview" });
            else if (key === "lib") selectView({ kind: "lib" });
            else selectView({ kind: "feed", key });
          }}
        />
      </div>

      <div className="body">
        <Sidebar
          active={activeKey}
          libCount={Object.keys(state.library).length}
          feeds={feeds}
          onSelect={onRail}
          onReorder={reorder}
        />

        <main className="panel">
          <div className="panel-head">
            <span className="panel-title">{panel.title}</span>
            <span className="panel-meta">{panel.sub}</span>
            <span className="grow" />
            <span className="panel-meta">{loading ? "加载中…" : `${total} 条`}</span>
          </div>

          {notes.length > 0 && !loading && (
            <div className="panel-note">部分源跳过：{notes.slice(0, 3).join(" · ")}</div>
          )}

          {loading ? (
            mode === "list" ? (
              <div className="board">
                {Array.from({ length: 4 }).map((_, c) => (
                  <div className="bcard" key={c}>
                    <div className="bcard-head">
                      <div className="skeleton" style={{ width: 120, height: 16, margin: 0 }} />
                    </div>
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div className="skeleton" key={i} />
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className="cards">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div className="ccard" key={i}>
                    <div className="skeleton" style={{ margin: 0 }} />
                    <div className="skeleton" style={{ marginTop: 8 }} />
                  </div>
                ))}
              </div>
            )
          ) : error ? (
            <div className="state">
              <div className="state-title">{errorText(error).title}</div>
              <div>{errorText(error).message}</div>
              {errorText(error).hint && (
                <div style={{ color: "var(--faint)", marginTop: 6 }}>{errorText(error).hint}</div>
              )}
              <div style={{ marginTop: 14 }}>
                <button className="tb-btn ghost" onClick={refresh}>
                  重试
                </button>
                <button
                  className="tb-btn ghost"
                  style={{ marginLeft: 8 }}
                  onClick={() => setSettingsOpen(true)}
                >
                  配置 Token
                </button>
              </div>
            </div>
          ) : rows.length === 0 ? (
            <div className="state">
              <div className="state-title">
                {view.kind === "lib" ? "还没有收藏" : "这里没有内容"}
              </div>
              <div>
                {view.kind === "lib"
                  ? "把鼠标移到仓库上点 ★ 就会收藏，并按用途自动归类。"
                  : "换个榜单或关键词试试。"}
              </div>
            </div>
          ) : mode === "list" ? (
            <div className="scroll-area" ref={scrollRef} onMouseLeave={() => setHovered(0)}>
              <BoardList
                columns={columns}
                selected={hovered}
                onSelect={setHovered}
                {...handlers}
              />
            </div>
          ) : (
            <div className="scroll-area" ref={scrollRef} onMouseLeave={() => setHovered(0)}>
              <CardGrid rows={rows} selected={hovered} onSelect={setHovered} {...handlers} />
            </div>
          )}

          {view.kind === "feed" && !loading && !error && rows.length > 0 && (
            <div className="loadmore">
              <button
                className="tb-btn ghost"
                disabled={moreBusy || moreEnd}
                onClick={() => void loadMore()}
              >
                {moreEnd ? "没有更多了" : moreBusy ? "加载中…" : "加载更多"}
              </button>
            </div>
          )}

          <div className="footer">
            数据来自公开接口 · 本机聚合展示 · 点击在应用内新标签打开 · ⌘点击用浏览器打开 · ⌘W 关闭标签 · ⌘1 首页
          </div>
        </main>
      </div>
        </>
      )}

      {settingsOpen && (
        <SettingsSheet
          state={state}
          onClose={() => setSettingsOpen(false)}
          onSave={async ({ token }) => {
            if (token) {
              try {
                const info = await api.validateToken(token);
                setState((prev) => ({ ...prev, token }));
                const noRepoScope =
                  info.scopes.length > 0 &&
                  !info.scopes.some((s) => s === "repo" || s === "public_repo");
                setToast(
                  noRepoScope
                    ? `Token 有效（@${info.login}），但缺少 repo 权限，Star 可能失败`
                    : `Token 有效：@${info.login}`
                );
              } catch (e) {
                setToast(`Token 校验失败：${e instanceof Error ? e.message : String(e)}`);
                return false;
              }
            } else {
              setState((prev) => ({ ...prev, token: "" }));
              setToast("已清空 Token");
            }
            refresh();
            return true;
          }}
          onResetSeen={() => {
            setState((prev) => ({ ...prev, seen: {} }));
            setToast("已清空已读标记");
          }}
          onResetBlocked={() => {
            setState((prev) => ({ ...prev, blocked: {} }));
            setToast("已清空忽略列表");
          }}
          onClearLibrary={() => {
            setState((prev) => ({ ...prev, library: {} }));
            setToast("已清空收藏");
          }}
        />
      )}

      {askQuit && (
        <div className="modal-mask" onClick={() => setAskQuit(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">退出 GitHub 热榜？</div>
            <div className="modal-body">
              当前只剩「首页」，没有打开的网页标签。关闭应用会同时结束所有标签页。
            </div>
            <div className="modal-actions">
              <button className="tb-btn ghost" onClick={() => setAskQuit(false)}>
                取消
              </button>
              <button className="tb-btn" onClick={() => void invoke("quit_app")}>
                退出应用
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
