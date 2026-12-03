import { useEffect, useRef, useState } from "react";
import type { Feed } from "../lib/feeds";
import { IconFire, IconInbox } from "./icons";

export type RailItem =
  | { kind: "overview" }
  | { kind: "feed"; feed: Feed }
  | { kind: "lib" };

type Props = {
  /** overview | feed:<key> | lib */
  active: string;
  libCount: number;
  feeds: Feed[];
  onSelect: (item: RailItem) => void;
  /** 把 fromKey 拖到 toKey 的位置 */
  onReorder: (fromKey: string, toKey: string) => void;
};

export default function Sidebar({ active, libCount, feeds, onSelect, onReorder }: Props) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  dragRef.current = dragKey;
  const startPos = useRef<{ x: number; y: number } | null>(null);

  // WKWebView 里 HTML5 拖放对普通按钮支持不稳，改用指针事件自己算落点
  useEffect(() => {
    if (!dragKey) return;
    let armed = false;
    const onMove = (e: MouseEvent) => {
      const s = startPos.current;
      if (!s) return;
      // 先要有 4px 以上的位移才算真的在拖，避免单击手柄就改顺序
      if (!armed) {
        if (Math.abs(e.clientX - s.x) < 4 && Math.abs(e.clientY - s.y) < 4) return;
        armed = true;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const item = el?.closest<HTMLElement>("[data-feed-key]");
      const target = item?.dataset.feedKey;
      if (target && target !== dragRef.current) {
        onReorder(dragRef.current ?? "", target);
      }
    };
    const onUp = () => setDragKey(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    document.body.style.cursor = "grabbing";
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    };
  }, [dragKey, onReorder]);

  return (
    <aside className="rail">
      <div className="rail-group">聚合</div>
      <button
        className={`rail-item ${active === "overview" ? "active" : ""}`}
        onClick={() => onSelect({ kind: "overview" })}
      >
        <span className="rail-badge" style={{ background: "linear-gradient(145deg,#f2555a,#ff9f43)" }}>
          <IconFire size={12} />
        </span>
        <span className="rail-label">综合热榜</span>
      </button>

      <div className="rail-group">
        榜单
        <span className="rail-hint">拖动可排序</span>
      </div>
      {feeds.map((f) => (
        <button
          key={f.key}
          data-feed-key={f.key}
          className={`rail-item draggable ${active === `feed:${f.key}` ? "active" : ""} ${
            dragKey === f.key ? "dragging" : ""
          }`}
          onClick={() => onSelect({ kind: "feed", feed: f })}
          title={`${f.sources.length} 个源 · 拖动左侧手柄可调整顺序`}
        >
          <span
            className="rail-grip"
            aria-hidden
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              startPos.current = { x: e.clientX, y: e.clientY };
              setDragKey(f.key);
            }}
          >
            <Grip />
          </span>
          <span className="rail-badge" style={{ background: f.accent }}>
            {f.badge}
          </span>
          <span className="rail-label">{f.title}</span>
          <span className="rail-count">{f.sources.length}</span>
        </button>
      ))}

      <div className="rail-group">我的</div>
      <button
        className={`rail-item ${active === "lib" ? "active" : ""}`}
        onClick={() => onSelect({ kind: "lib" })}
      >
        <span className="rail-badge" style={{ background: "linear-gradient(145deg,#5ac8fa,#3d7bfd)" }}>
          <IconInbox size={12} />
        </span>
        <span className="rail-label">收藏夹</span>
        <span className="rail-count">{libCount || ""}</span>
      </button>
    </aside>
  );
}

function Grip() {
  return (
    <svg width="8" height="12" viewBox="0 0 8 12" fill="currentColor">
      <circle cx="2" cy="2.5" r="1" />
      <circle cx="6" cy="2.5" r="1" />
      <circle cx="2" cy="6" r="1" />
      <circle cx="6" cy="6" r="1" />
      <circle cx="2" cy="9.5" r="1" />
      <circle cx="6" cy="9.5" r="1" />
    </svg>
  );
}
