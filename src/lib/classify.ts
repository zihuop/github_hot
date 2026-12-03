import type { Cat, Repo } from "./feeds";

/** 用途词决定分类；技术栈词只作弱信号，否则 localsend / scrcpy 会被 dart、android 抢去“开发” */
const PURPOSE: Record<string, string[]> = {
  AI: [
    "llm", "gpt", "agent", "agents", "ai", "ml", "diffusion", "inference", "rag", "mcp",
    "transformer", "model", "deep-learning", "machine-learning", "prompt", "chatbot",
    "text-to-image", "speech-to-text",
  ],
  运维: [
    "devops", "ci-cd", "cicd", "ci", "cd", "pipeline", "kubernetes", "k8s", "docker",
    "helm", "terraform", "ansible", "nginx", "monitoring", "observability", "prometheus",
    "grafana", "deployment", "deploy", "infrastructure", "infrastructure-as-code", "server",
    "sysadmin", "logging", "uptime", "container", "containerization", "orchestration",
    "运维", "部署", "服务器", "监控", "容器", "自动化部署",
  ],
  娱乐: [
    "game", "music", "movie", "anime", "streaming", "retro", "fun", "video", "short-drama",
    "bilibili", "youtube", "podcast", "novel", "comic", "torrent", "emulator-console",
  ],
  工具: [
    "local-first", "self-hosted", "file-sharing", "file-transfer", "sync", "backup",
    "downloader", "player", "notes", "password", "proxy", "p2p", "rdp", "remote-desktop",
    "remote-control", "mirroring", "screen-sharing", "screenshot", "recording", "terminal",
    "clipboard", "dashboard", "productivity", "utility", "cli", "usb", "privacy", "decentralized",
  ],
  开发: [
    "sdk", "framework", "compiler", "library", "testing", "debugger", "profiler",
    "boilerplate", "template", "starter", "api", "database", "orm", "components", "ui-kit", "ide",
    "linter", "cli-tool", "code-generation", "documentation", "static-site-generator",
  ],
};

const TECH = [
  "android", "flutter", "dart", "kotlin", "java", "vue", "react", "typescript", "javascript",
  "rust", "golang", "python", "swift", "ios", "spring", "spring-boot", "frontend", "backend",
  "web", "mobile", "cross-platform", "miniprogram",
];

const ORDER: Cat[] = ["开发", "运维", "工具", "AI", "娱乐", "待读"];

export function classify(r: Repo): Cat {
  const toks = r.topics.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = [r.topics, r.lang, r.desc, r.name].join(" ").toLowerCase();
  const scores: Record<string, number> = { 开发: 0, 运维: 0, 工具: 0, AI: 0, 娱乐: 0 };
  for (const [cat, words] of Object.entries(PURPOSE)) {
    let v = 0;
    for (const w of words) {
      if (toks.includes(w)) v += 3;
      // 两字母词（ai / ml / ci / cd）只认 topics，避免在描述里误命中
      else if (w.length > 2 && new RegExp(`\\b${w.replace(/-/g, "\\-")}\\b`).test(hay)) v += 1;
    }
    scores[cat] = v;
  }
  scores["开发"] += toks.filter((t) => TECH.includes(t)).length;
  const best = (Object.keys(scores) as Cat[])
    .map((c) => [c, scores[c]] as const)
    .sort((a, b) => b[1] - a[1] || ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]))[0];
  return best[1] > 0 ? best[0] : "待读";
}
