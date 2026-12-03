import { IconFire, IconGrid, IconList, IconRefresh, IconSliders } from "./icons";

export type ViewMode = "list" | "card";

type Props = {
  loading: boolean;
  hint: string;
  mode: ViewMode;
  onMode: (m: ViewMode) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
};

export default function TitleBar({
  loading,
  hint,
  mode,
  onMode,
  onRefresh,
  onOpenSettings,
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
