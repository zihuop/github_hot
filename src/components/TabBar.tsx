import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  tabs: { key: string; label: string }[];
  active: string;
  onPick: (key: string) => void;
};

/** 页签行：箭头常驻（到边置灰），超长可滚动；滚轮也能横向滚 */
export default function TabBar({ tabs, active, onPick }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdge({ left: el.scrollLeft > 2, right: max > 2 && el.scrollLeft < max - 2 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure, tabs.length]);

  // 切换页签后把选中项滚进可视区，避免「点到了但看不见」
  useEffect(() => {
    const el = ref.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    const chip = el.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!chip) return;
    const left = chip.offsetLeft;
    const right = left + chip.offsetWidth;
    if (left < el.scrollLeft + 8) el.scrollTo({ left: Math.max(0, left - 8), behavior: "smooth" });
    else if (right > el.scrollLeft + el.clientWidth - 8)
      el.scrollTo({ left: right - el.clientWidth + 8, behavior: "smooth" });
  }, [active]);

  const nudge = (dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(170, el.clientWidth * 0.6), behavior: "smooth" });
  };

  return (
    <div className="tabwrap" ref={wrapRef}>
      <button
        className={`tab-arrow left ${edge.left ? "" : "off"}`}
        disabled={!edge.left}
        onClick={() => nudge(-1)}
        title="向前滚动"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 3.5 5.5 8l4.5 4.5" />
        </svg>
      </button>

      <div
        className="tabs"
        ref={ref}
        onWheel={(e) => {
          const el = ref.current;
          if (!el || el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY;
        }}
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            data-tab={t.key}
            className={`chip ${active === t.key ? "active" : ""}`}
            onClick={() => onPick(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <button
        className={`tab-arrow right ${edge.right ? "" : "off"}`}
        disabled={!edge.right}
        onClick={() => nudge(1)}
        title="继续滚动"
      >
        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 3.5 10.5 8 6 12.5" />
        </svg>
      </button>
    </div>
  );
}
