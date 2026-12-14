import type { PageTheme } from "../lib/store";
import { IconFire, IconGrid, IconList, IconMoon, IconRefresh, IconSliders, IconSun } from "./icons";

export type ViewMode = "list" | "card";

type Props = {
  loading: boolean;
  hint: string;
  mode: ViewMode;
  onMode: (m: ViewMode) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  pageTheme: PageTheme;
  onToggleTheme: () => void;
};

export default function TitleBar({
  loading,
  hint,
  mode,
  onMode,
  onRefresh,
  onOpenSettings,
  pageTheme,
  onToggleTheme,
}: Props) {
  return (
    <div className="titlebar" data-tauri-drag-region>
      <div className="brand" data-tauri-drag-region>
        <div className="logo">
          <IconFire size={16} />
        </div>
        <span className="brand-title">GitHub 热榜</span>
        <span className="brand-sub">{hint}</span>
      </div>
      <div className="titlebar-spacer" data-tauri-drag-region />

      <div className="seg" role="group" aria-label="视图切换">
        <button
          className={`seg-btn ${mode === "list" ? "on" : ""}`}
          title="列表视图（⌘⇧1）"
          onClick={() => onMode("list")}
        >
          <IconList size={14} />
        </button>
        <button
          className={`seg-btn ${mode === "card" ? "on" : ""}`}
          title="卡片视图（⌘⇧2）"
          onClick={() => onMode("card")}
        >
          <IconGrid size={14} />
        </button>
      </div>

      <button
        className="tb-btn ghost"
        onClick={onToggleTheme}
        title={
          pageTheme === "dark"
            ? "网页主题：暗色，点击切换为白色"
            : "网页主题：白色，点击切换为暗色"
        }
      >
        {pageTheme === "dark" ? <IconMoon size={13} /> : <IconSun size={13} />}
        {pageTheme === "dark" ? "暗色" : "白色"}
      </button>
      <button className="tb-btn" onClick={onRefresh} title="刷新（⌘R）">
        <IconRefresh size={13} className={loading ? "spin" : ""} />
        刷新
      </button>
      <button className="tb-btn ghost" onClick={onOpenSettings} title="设置（⌘,）">
        <IconSliders size={13} />
        设置
      </button>
    </div>
  );
}
