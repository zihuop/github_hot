import type { Cat } from "./feeds";

export type LibEntry = {
  cat: Cat;
  url: string;
  at: number;
  stars: number;
  lang: string;
  topics: string;
  desc: string;
  pushed: string;
  /** 条目来源：旧数据没有该字段，按仓库处理 */
  src?: "trending" | "search" | "article";
  /** 文章来源标签，如 掘金 / HN */
  origin?: string;
};

export type PageTheme = "dark" | "light";

export type AppState = {
  library: Record<string, LibEntry>;
  /** 仓库名 -> 首次看到的时间戳；仅用于“已看过”标记，不再隐藏任何结果 */
  seen: Record<string, number>;
  blocked: Record<string, number>;
  token: string;
  /** 榜单自定义顺序（存 feed key） */
  order: string[];
  /** 在本机点过 GitHub Star 的仓库（用于切换已 Star / 取消 Star） */
  starred: Record<string, boolean>;
  /** 网页标签的浏览配色，默认暗色 */
  pageTheme: PageTheme;
};

const KEY = "gh-hot:v1";
const SEEN_TTL = 90 * 86400 * 1000;

const EMPTY: AppState = {
  library: {},
  seen: {},
  blocked: {},
  token: "",
  order: [],
  starred: {},
  pageTheme: "dark",
};

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      library: parsed.library ?? {},
      seen: parsed.seen ?? {},
      blocked: parsed.blocked ?? {},
      token: parsed.token ?? "",
      order: parsed.order ?? [],
      starred: parsed.starred ?? {},
      pageTheme: parsed.pageTheme === "light" ? "light" : "dark",
    };
  } catch {
    return { ...EMPTY };
  }
}

/** 把 defaultKeys 按用户保存的顺序排好，未知的新榜单追加在后面 */
export function applyOrder(defaultKeys: string[], saved: string[]): string[] {
  const known = saved.filter((k) => defaultKeys.includes(k));
  const rest = defaultKeys.filter((k) => !known.includes(k));
  return [...known, ...rest];
}

/** 把 from 位置的元素移到 to 位置 */
export function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function saveState(s: AppState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* 存储配额异常时不影响浏览 */
  }
}

export function pruneSeen(s: AppState): AppState {
  const now = Date.now();
  const seen: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.seen)) {
    if (v >= now - SEEN_TTL) seen[k] = v;
  }
  return { ...s, seen };
}
