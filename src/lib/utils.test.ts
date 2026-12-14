import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildQuery } from "./api";
import { classify } from "./classify";
import type { Repo } from "./feeds";
import { ago, ownerName, stars } from "./format";
import { applyOrder, move, pruneSeen, type AppState } from "./store";

const repo = (patch: Partial<Repo>): Repo => ({
  name: "owner/name",
  url: "",
  stars: 0,
  pushed: "",
  lang: "",
  license: "",
  desc: "",
  topics: "",
  growth: 0,
  period: "",
  src: "search",
  ...patch,
});

describe("format", () => {
  it("stars 按万 / k 缩写", () => {
    expect(stars(999)).toBe("999");
    expect(stars(1200)).toBe("1.2k");
    expect(stars(12345)).toBe("1.2万");
  });

  it("ownerName 拆分 owner 与仓库名", () => {
    expect(ownerName("facebook/react")).toEqual(["facebook", "react"]);
    expect(ownerName("taro")).toEqual(["", "taro"]);
  });

  it("ago 对空值与非法时间返回空串", () => {
    expect(ago("")).toBe("");
    expect(ago("not-a-date")).toBe("");
  });
});

describe("classify", () => {
  it("DevOps 主题归到运维", () => {
    expect(classify(repo({ topics: "devops kubernetes" }))).toBe("运维");
  });

  it("LLM / Agent 主题归到 AI", () => {
    expect(classify(repo({ topics: "llm agent" }))).toBe("AI");
  });

  it("纯技术栈归到开发", () => {
    expect(classify(repo({ topics: "android" }))).toBe("开发");
  });

  it("没有用途信号归到待读", () => {
    expect(classify(repo({}))).toBe("待读");
  });
});

describe("buildQuery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("普通关键词补上近 30 天更新", () => {
    expect(buildQuery("rust cli")).toBe("rust cli pushed:>=2026-05-16");
  });

  it("已有限定符时把 -Nd 语法转成绝对日期", () => {
    expect(buildQuery("rust pushed:>-30d")).toBe("rust pushed:>2026-05-16");
  });
});

describe("store", () => {
  it("applyOrder 保留已保存顺序并追加新榜单", () => {
    expect(applyOrder(["a", "b", "c"], ["c", "a"])).toEqual(["c", "a", "b"]);
  });

  it("move 把元素移到目标位置", () => {
    expect(move(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(move(["a", "b", "c"], 9, 0)).toEqual(["a", "b", "c"]);
  });

  it("pruneSeen 只保留 90 天内的已读记录", () => {
    const now = Date.now();
    const state: AppState = {
      library: {},
      seen: { fresh: now, stale: now - 91 * 86400000 },
      blocked: {},
      token: "",
      order: [],
      starred: {},
      pageTheme: "dark",
    };
    expect(Object.keys(pruneSeen(state).seen)).toEqual(["fresh"]);
  });
});
