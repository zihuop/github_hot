export type Source =
  | { type: "trending"; language: string; since: string; label: string }
  | { type: "search"; q: string; label: string }
  | { type: "juejin"; label: string }
  | { type: "hn"; label: string };

export type Feed = {
  key: string;
  title: string;
  short: string;
  badge: string;
  accent: string;
  sources: Source[];
};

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
  /** 文章类条目的来源标签，如 掘金 / Hacker News */
  origin?: string;
};

/** 榜单配置：key 同时用于页签与左侧列表 */
export const FEEDS: Feed[] = [
  {
    key: "ai",
    title: "AI / LLM",
    short: "AI",
    badge: "AI",
    accent: "#7c5cff",
    sources: [
      { type: "trending", language: "python", since: "weekly", label: "Python 周榜" },
      { type: "search", q: "topic:llm stars:>500", label: "LLM 热门" },
      { type: "search", q: "topic:ai-agents stars:>300", label: "Agent 框架" },
    ],
  },
  {
    key: "android",
    title: "Android / Kotlin",
    short: "Android",
    badge: "KT",
    accent: "#3ddc84",
    sources: [
      { type: "trending", language: "kotlin", since: "weekly", label: "Kotlin 周榜" },
      { type: "search", q: "topic:android stars:>200", label: "Android 热门" },
    ],
  },
  {
    key: "flutter",
    title: "Flutter / Dart",
    short: "Flutter",
    badge: "FL",
    accent: "#54c5f8",
    sources: [
      { type: "trending", language: "dart", since: "weekly", label: "Dart 周榜" },
      { type: "search", q: "topic:flutter stars:>200", label: "Flutter 热门" },
    ],
  },
  {
    key: "web",
    title: "前端 / Vue / TS",
    short: "前端",
    badge: "TS",
    accent: "#f7b500",
    sources: [
      { type: "trending", language: "typescript", since: "weekly", label: "TS 周榜" },
      { type: "trending", language: "vue", since: "weekly", label: "Vue 周榜" },
    ],
  },
  {
    key: "java",
    title: "Java / Spring",
    short: "Java",
    badge: "JV",
    accent: "#e76f00",
    sources: [
      { type: "trending", language: "java", since: "weekly", label: "Java 周榜" },
      { type: "search", q: "topic:spring-boot stars:>300", label: "Spring 热门" },
    ],
  },
  {
    key: "tools",
    title: "实用工具 / 自托管",
    short: "工具",
    badge: "TL",
    accent: "#5ac8fa",
    sources: [
      { type: "trending", language: "rust", since: "weekly", label: "Rust 周榜" },
      { type: "search", q: "topic:local-first stars:>100", label: "Local-first" },
      { type: "search", q: "topic:self-hosted stars:>300", label: "自托管" },
    ],
  },
  {
    key: "devops",
    title: "DevOps / CI·CD",
    short: "DevOps",
    badge: "DO",
    accent: "#f2555a",
    sources: [
      { type: "search", q: "topic:devops stars:>500", label: "DevOps" },
      { type: "search", q: "topic:ci-cd stars:>300", label: "CI/CD" },
      { type: "search", q: "topic:kubernetes stars:>1000", label: "Kubernetes" },
      { type: "trending", language: "go", since: "weekly", label: "Go 周榜" },
    ],
  },
  {
    key: "ops",
    title: "服务器 / 运维",
    short: "运维",
    badge: "OP",
    accent: "#3ddc84",
    sources: [
      { type: "search", q: "topic:monitoring stars:>300", label: "监控告警" },
      { type: "search", q: "topic:infrastructure stars:>500", label: "基础设施" },
      { type: "search", q: "topic:server stars:>300", label: "服务器" },
      { type: "search", q: "topic:terraform stars:>300", label: "IaC" },
    ],
  },
  {
    key: "community",
    title: "技术社区",
    short: "社区",
    badge: "CM",
    accent: "#f7b500",
    sources: [
      { type: "juejin", label: "掘金推荐" },
      { type: "hn", label: "Hacker News" },
    ],
  },
];

export const CATS = ["开发", "运维", "工具", "AI", "娱乐", "待读"] as const;
export type Cat = (typeof CATS)[number];
