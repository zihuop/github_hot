export type Repo = {
  name: string;
  url: string;
  stars: number;
  pushed: string;
  lang: string;
  license: string;
  desc: string;
  topics: string;
  growth: number;
  period: string;
  src: "trending" | "search" | "article";
  /** 文章类条目的来源标签，如 掘金 / HN */
  origin?: string;
};

const TRENDING_CACHE_TTL = 20 * 60 * 1000;
const SEARCH_CACHE_TTL = 15 * 60 * 1000;

type FetchResp = { status: number; body: string; headers: Record<string, string> };

export type FetchOptions = {
  token?: string | null;
  accept?: string | null;
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  body?: string;
  headers?: Record<string, string>;
};

let ghFetchImpl: ((url: string, opt: FetchOptions) => Promise<FetchResp>) | null = null;

/** 由 App 注入：Tauri 里走 Rust 抓取，浏览器里走原生 fetch（方便 vite 预览） */
export function installFetcher(fn: (url: string, opt: FetchOptions) => Promise<FetchResp>) {
  ghFetchImpl = fn;
}

export class ApiError extends Error {
  kind: "limit" | "token" | "network" | "other";
  hint = "";
  constructor(kind: ApiError["kind"], message: string, hint = "") {
    super(message);
    this.kind = kind;
    this.hint = hint;
  }
}

const cache = new Map<string, { at: number; items: Repo[] }>();

function cached(key: string, ttl: number): Repo[] | null {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.items;
  return null;
}

function toNum(s: string | undefined): number {
  if (!s) return 0;
  return Number(s.replace(/[^0-9]/g, "")) || 0;
}

const RE_ARTICLE = /<article class="Box-row">([\s\S]*?)<\/article>/g;
const RE_NAME = /<h2[^>]*>[\s\S]*?<a[^>]*href="\/([^"]+)"/;
const RE_DESC = /<p class="col-9[^"]*">\s*([\s\S]*?)\s*<\/p>/;
const RE_LANG = /itemprop="programmingLanguage">([^<]+)</;
const RE_STARS = /\/stargazers"[^>]*>[\s\S]*?<\/svg>\s*([\d,]+)/;
const RE_GROWTH = /([\d,]+)\s+stars\s+(today|this week|this month)/;

function stripTags(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseTrending(html: string): Repo[] {
  const out: Repo[] = [];
  RE_ARTICLE.lastIndex = 0;
  for (const m of html.matchAll(RE_ARTICLE)) {
    const art = m[1];
    const name = RE_NAME.exec(art);
    if (!name) continue;
    const desc = RE_DESC.exec(art);
    const lang = RE_LANG.exec(art);
    const st = RE_STARS.exec(art);
    const gr = RE_GROWTH.exec(art);
    out.push({
      name: name[1],
      url: `https://github.com/${name[1]}`,
      stars: toNum(st?.[1]),
      pushed: "",
      lang: lang?.[1] ?? "",
      license: "",
      desc: desc ? stripTags(desc[1]) : "",
      topics: "",
      growth: toNum(gr?.[1]),
      period: gr?.[2] ?? "",
      src: "trending",
    });
  }
  return out;
}

async function fetchPage(url: string, accept: string): Promise<string> {
  const r = await ghFetchImpl!(url, { accept });
  if (r.status !== 200) throw new ApiError("other", `HTTP ${r.status}`);
  return r.body;
}

export async function trending(language: string, since: string): Promise<Repo[]> {
  const key = `trend:${language || "all"}:${since}`;
  const hit = cached(key, TRENDING_CACHE_TTL);
  if (hit) return hit;
  let url = "https://github.com/trending";
  if (language) url += `/${encodeURIComponent(language)}`;
  url += `?since=${since}`;
  const items = parseTrending(await fetchPage(url, "text/html"));
  if (!items.length) throw new ApiError("other", "trending 解析失败，页面结构可能已变");
  cache.set(key, { at: Date.now(), items });
  return items;
}

type ApiRepo = {
  full_name: string;
  html_url: string;
  stargazers_count: number;
  pushed_at: string;
  language: string | null;
  description: string | null;
  topics?: string[];
  license: { spdx_id: string } | null;
};

function slim(r: ApiRepo): Repo {
  return {
    name: r.full_name,
    url: r.html_url,
    stars: r.stargazers_count ?? 0,
    pushed: (r.pushed_at ?? "").slice(0, 19),
    lang: r.language ?? "",
    license: r.license?.spdx_id ?? "",
    desc: (r.description ?? "").trim(),
    topics: (r.topics ?? []).join(" "),
    growth: 0,
    period: "",
    src: "search",
  };
}

function rateLimited(headers: Record<string, string>, status: number, authed: boolean): never {
  if (status === 401) throw new ApiError("token", "GITHUB_TOKEN 无效（401）", "去设置里换一个 token");
  const reset = Number(headers["x-ratelimit-reset"] ?? 0);
  const wait = reset ? `${Math.max(0, reset - Math.floor(Date.now() / 1000))} 秒后恢复` : "稍后重试";
  throw new ApiError(
    "limit",
    `API 限流 · ${wait}`,
    authed ? "已认证：5000 次/小时" : "匿名只有 60 次/小时，配 token 后 5000 次/小时"
  );
}

async function apiGet(path: string, token: string | null): Promise<Record<string, unknown>> {
  const r = await ghFetchImpl!(`https://api.github.com${path}`, { token });
  if (r.status === 200) return JSON.parse(r.body) as Record<string, unknown>;
  if (r.status === 401 || r.status === 403 || r.status === 429) {
    rateLimited(r.headers, r.status, Boolean(token));
  }
  let msg = `HTTP ${r.status}`;
  try {
    const body = JSON.parse(r.body) as { message?: string };
    if (body.message) msg = body.message;
  } catch {
    /* 非 JSON，用状态码兜底 */
  }
  throw new ApiError("other", msg.slice(0, 120));
}

export async function search(query: string, token: string | null, page = 1): Promise<Repo[]> {
  const key = `search:${query}:p${page}`;
  const hit = cached(key, SEARCH_CACHE_TTL);
  if (hit) return hit;
  const body = await apiGet(
    `/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=20&page=${page}`,
    token
  );
  const items = ((body.items ?? []) as ApiRepo[]).map(slim);
  cache.set(key, { at: Date.now(), items });
  return items;
}

export async function repoInfo(fullName: string, token: string | null): Promise<Repo> {
  const body = await apiGet(`/repos/${fullName}`, token);
  return slim(body as unknown as ApiRepo);
}

const TECH = [
  "android", "flutter", "dart", "kotlin", "java", "vue", "react", "typescript",
  "javascript", "rust", "golang", "python", "swift", "ios", "spring", "spring-boot",
  "frontend", "backend", "web", "mobile", "cross-platform", "miniprogram",
];

const GENERIC = new Set([
  ...TECH, "app", "tool", "tools", "desktop", "client", "server", "plugin", "extension",
  "module", "package", "lib", "opensource", "open-source", "awesome", "example", "examples",
  "tutorial", "docs", "learning", "study", "system", "team",
]);

function isGeneric(t: string): boolean {
  return (
    GENERIC.has(t) ||
    t.length <= 2 ||
    /-(system|team|corp|inc|hq|io|app)$/.test(t) ||
    TECH.some((x) => t === x || t.startsWith(x + "-"))
  );
}

function specificTopics(base: Repo): string[] {
  let toks = base.topics.split(/\s+/).filter(Boolean);
  if (!toks.length) {
    toks = (base.desc.match(/[A-Za-z][A-Za-z0-9]{4,}/g) ?? [])
      .filter((w, i, a) => a.indexOf(w) === i)
      .sort((a, b) => b.length - a.length)
      .slice(0, 4);
  }
  return toks.filter((t) => !isGeneric(t)).sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 4);
}

/** 以某个仓库为种子找同类：每个具体话题各发一次宽查询，按共享话题与语言排序 */
export async function similar(seed: string, token: string | null): Promise<Repo[]> {
  const base = seed.includes("/")
    ? await repoInfo(seed, token)
    : (await search(`${seed} in:name`, token))[0];
  if (!base) throw new ApiError("other", `找不到 ${seed}`, "试试写全 owner/name");
  const spec = specificTopics(base);
  if (!spec.length) throw new ApiError("other", `${base.name} 没有可用的标签`, "它没打 topics，描述也太短");
  const seedSet = new Set(base.topics.split(/\s+/).filter(Boolean));
  const pool = new Map<string, Repo>();
  for (const q of spec.slice(0, 3)) {
    const got = await search(`topic:${q} stars:>100 -repo:${base.name}`, token);
    for (const r of got) if (!pool.has(r.name)) pool.set(r.name, r);
    if (pool.size >= 25) break;
  }
  const score = (r: Repo) => {
    const mine = new Set(r.topics.split(/\s+/).filter(Boolean));
    let s = 0;
    mine.forEach((t) => {
      if (seedSet.has(t)) s += 30;
    });
    if (r.lang && r.lang.toLowerCase() === base.lang.toLowerCase()) s += 12;
    return s + Math.min(20, Math.floor(r.stars / 500));
  };
  return [...pool.values()].sort((a, b) => score(b) - score(a)).slice(0, 20);
}

const JUEJIN_CACHE_TTL = 15 * 60 * 1000;

type JuejinItem = {
  item_info?: {
    article_info?: {
      article_id: string;
      title: string;
      brief_content?: string;
      ctime?: number;
      view_count?: number;
      digg_count?: number;
      collect_count?: number;
      comment_count?: number;
    };
    author_user_info?: { user_name?: string };
  };
};

/** 掘金推荐流用 cursor 翻页：记录每页返回的 cursor，供下一次「加载更多」使用 */
const juejinCursor: string[] = [];

/** 掘金推荐流：POST 接口，返回文章条目 */
export async function juejin(limit = 20, page = 1): Promise<Repo[]> {
  const key = `juejin:${limit}:p${page}`;
  const hit = cached(key, JUEJIN_CACHE_TTL);
  if (hit) return hit;
  let cursor = "0";
  if (page > 1) {
    cursor = juejinCursor[page - 2] ?? "";
    if (!cursor) return [];
  }
  const url =
    "https://api.juejin.cn/recommend_api/v1/article/recommend_all_feed?aid=2608&uuid=7000000000000000000&spider=0";
  const r = await ghFetchImpl!(url, {
    method: "POST",
    accept: "application/json",
    body: JSON.stringify({ id_type: 2, client_type: 2608, sort_type: 200, cursor, limit }),
    headers: {
      "Content-Type": "application/json",
      Origin: "https://juejin.cn",
      Referer: "https://juejin.cn/",
    },
  });
  if (r.status !== 200) throw new ApiError("other", `掘金 HTTP ${r.status}`);
  let body: { err_no?: number; data?: JuejinItem[]; cursor?: string };
  try {
    body = JSON.parse(r.body) as { err_no?: number; data?: JuejinItem[]; cursor?: string };
  } catch {
    throw new ApiError("other", "掘金返回非 JSON");
  }
  if (body.err_no !== 0) throw new ApiError("other", `掘金接口 err_no=${body.err_no}`);
  juejinCursor[page - 1] = body.cursor ?? "";
  const items: Repo[] = (body.data ?? [])
    .map((it) => it.item_info?.article_info)
    .filter((a): a is NonNullable<typeof a> => Boolean(a?.article_id && a.title))
    .map((a) => ({
      name: a.title.replace(/\s+/g, " ").trim(),
      url: `https://juejin.cn/post/${a.article_id}`,
      stars: a.view_count ?? a.digg_count ?? 0,
      pushed: a.ctime ? new Date(a.ctime * 1000).toISOString().slice(0, 19) : "",
      lang: "",
      license: "",
      desc: (a.brief_content ?? "").replace(/\s+/g, " ").trim(),
      topics: "",
      growth: a.digg_count ?? 0,
      period: "",
      src: "article" as const,
      origin: "掘金",
    }));
  if (!items.length) throw new ApiError("other", "掘金没有返回内容");
  cache.set(key, { at: Date.now(), items });
  return items;
}

type HnHit = {
  objectID: string;
  title: string | null;
  url: string | null;
  author: string | null;
  points: number | null;
  num_comments: number | null;
  created_at: string | null;
};

/** Hacker News 首页热榜（Algolia 公开接口，无需鉴权） */
export async function hackernews(limit = 20, page = 1): Promise<Repo[]> {
  const key = `hn:${limit}:p${page}`;
  const hit = cached(key, JUEJIN_CACHE_TTL);
  if (hit) return hit;
  const r = await ghFetchImpl!(
    `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${limit}&page=${page - 1}`,
    { accept: "application/json" }
  );
  if (r.status !== 200) throw new ApiError("other", `HN HTTP ${r.status}`);
  let body: { hits?: HnHit[] };
  try {
    body = JSON.parse(r.body) as { hits?: HnHit[] };
  } catch {
    throw new ApiError("other", "HN 返回非 JSON");
  }
  const items: Repo[] = (body.hits ?? [])
    .filter((h) => h.title)
    .map((h) => ({
      name: (h.title ?? "").replace(/\s+/g, " ").trim(),
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      stars: h.points ?? 0,
      pushed: (h.created_at ?? "").slice(0, 19),
      lang: "",
      license: "",
      desc: h.author ? `by ${h.author}${h.num_comments ? ` · ${h.num_comments} 条评论` : ""}` : "",
      topics: "",
      growth: 0,
      period: "",
      src: "article" as const,
      origin: "HN",
    }));
  if (!items.length) throw new ApiError("other", "HN 没有返回内容");
  cache.set(key, { at: Date.now(), items });
  return items;
}

/** 403 分两类：限流和权限不足，提示不一样 */
function forbidden(headers: Record<string, string>): ApiError {
  if (headers["x-ratelimit-remaining"] === "0") {
    return new ApiError("limit", "API 限流（403）", "稍后重试，或在设置里配置 token");
  }
  const scopes = (headers["x-oauth-scopes"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const hasRepo = scopes.some((s) => s === "repo" || s === "public_repo");
  return new ApiError(
    "token",
    "Token 权限不足（403）",
    hasRepo
      ? "Token 可能被仓库限制，确认对该仓库有 Star 权限"
      : "classic token 勾选 public_repo（或 repo）；fine-grained token 需给目标仓库 Star 权限"
  );
}

/** 查询仓库是否已在 GitHub 上 Star：204 已 Star，404 未 Star */
export async function isStarred(name: string, token: string): Promise<boolean> {
  const r = await ghFetchImpl!(`https://api.github.com/user/starred/${name}`, { token });
  if (r.status === 204) return true;
  if (r.status === 404) return false;
  if (r.status === 401) throw new ApiError("token", "Token 无效或已过期", "去设置里换一个 token");
  if (r.status === 403) throw forbidden(r.headers);
  throw new ApiError("other", `查询 Star 状态失败：HTTP ${r.status}`);
}

/** 给 GitHub 仓库点 Star / 取消 Star（需要 token） */
export async function setGithubStar(name: string, on: boolean, token: string): Promise<void> {
  const r = await ghFetchImpl!(`https://api.github.com/user/starred/${name}`, {
    token,
    method: on ? "PUT" : "DELETE",
  });
  if (r.status >= 200 && r.status < 300) return;
  // DELETE 时本来就没 Star，GitHub 可能返回 404，按成功处理
  if (!on && r.status === 404) return;
  if (r.status === 401) throw new ApiError("token", "Token 无效或已过期", "去设置里换一个 token");
  if (r.status === 403) throw forbidden(r.headers);
  throw new ApiError("other", `Star 失败：HTTP ${r.status}`);
}

/** 校验 token 是否可用，并读出 classic token 的 scope（fine-grained token 可能为空） */
export async function validateToken(token: string): Promise<{ login: string; scopes: string[] }> {
  const r = await ghFetchImpl!("https://api.github.com/user", { token });
  if (r.status === 401) throw new ApiError("token", "Token 无效或已过期", "检查是否复制完整、是否已被撤销");
  if (r.status !== 200) throw new ApiError("other", `校验 Token 失败：HTTP ${r.status}`);
  let login = "";
  try {
    login = (JSON.parse(r.body) as { login?: string }).login ?? "";
  } catch {
    /* 非 JSON 就只按状态码判断 */
  }
  const scopes = (r.headers["x-oauth-scopes"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return { login, scopes };
}

/** 普通关键词补上“近 30 天有更新”，已经是限定符语法的原样透传 */
export function buildQuery(raw: string): string {
  const q = raw.trim();
  if (!q) return "";
  if (q.includes("pushed:") || q.includes("created:")) {
    return q.replace(/(>=|>|<=|<)-(\d+)d/g, (_m, op, d) => {
      const day = new Date(Date.now() - Number(d) * 86400000);
      return `${op}${day.toISOString().slice(0, 10)}`;
    });
  }
  const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  return `${q} pushed:>=${cutoff}`;
}

/** 清空抓取缓存：刷新按钮、保存 token 后调用，避免 TTL 内点刷新拿到旧结果 */
export function clearCache() {
  cache.clear();
  juejinCursor.length = 0;
}

export type FeedSource = {
  type: "trending" | "search" | "juejin" | "hn";
  language?: string;
  since?: string;
  q?: string;
};

function loadSource(s: FeedSource, token: string | null, page: number): Promise<Repo[]> {
  if (s.type === "trending") {
    if (page === 1) return trending(s.language ?? "", s.since ?? "weekly");
    // trending 只有一页，后续页用同语言的高星查询继续扩展
    if (!s.language) return Promise.resolve([]);
    return search(`language:${s.language} stars:>100`, token, page - 1);
  }
  if (s.type === "juejin") return juejin(20, page);
  if (s.type === "hn") return hackernews(20, page);
  return search(s.q ?? "", token, page);
}

const SRC_LABEL: Record<string, string> = {
  trending: "trending",
  search: "search",
  juejin: "掘金",
  hn: "HN",
};

export async function fetchFeed(
  sources: FeedSource[],
  token: string | null,
  page = 1
): Promise<{ items: Repo[]; notes: string[] }> {
  const notes: string[] = [];
  const pool = new Map<string, Repo>();
  const settled = await Promise.allSettled(sources.map((s) => loadSource(s, token, page)));
  settled.forEach((res, i) => {
    if (res.status === "rejected") {
      const e = res.reason;
      const msg = e instanceof Error ? e.message : String(e);
      notes.push(`${SRC_LABEL[sources[i].type] ?? sources[i].type}：${msg.slice(0, 44)}`);
      return;
    }
    for (const r of res.value) if (!pool.has(r.name)) pool.set(r.name, r);
  });
  const all = [...pool.values()];
  const trend = all.filter((r) => r.src === "trending").sort((a, b) => b.growth - a.growth);
  const post = all.filter((r) => r.src === "article").sort((a, b) => b.stars - a.stars);
  const rest = all.filter((r) => r.src === "search").sort((a, b) => b.stars - a.stars);
  // 不在这里截断：单榜单视图要展示全部，综合页由调用方自行限制条数
  return { items: [...trend, ...rest, ...post], notes };
}
