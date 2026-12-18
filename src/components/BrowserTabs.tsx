import { useEffect, useRef, useState } from "react";
import { IconCopy, IconRefresh } from "./icons";

export type WebTab = { id: string; title: string; url: string };

type TabsProps = {
  tabs: WebTab[];
  active: string;
  onHome: () => void;
  onActivate: (id: string) => void;
  onClose: (id: string) => void;
  /** 关闭其它标签，保留 keepId（"home" 表示只留首页） */
  onCloseOthers: (keepId: string) => void;
  /** 刷新指定标签（"home" 刷新榜单） */
  onReload: (id: string) => void;
};

type Menu = { x: number; y: number; id: string };

/** 浏览器式标签条：固定一个「首页」+ 若干网页标签 */
export function BrowserTabs({
  tabs,
  active,
  onHome,
  onActivate,
  onClose,
  onCloseOthers,
  onReload,
}: TabsProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Menu | null>(null);

  // 切换/新开标签后把当前标签滚进可视区，标签多到溢出时也能看到「红框」在哪
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const tab = strip.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (!tab) return;
    const box = strip.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    if (r.left < box.left) {
      strip.scrollBy({ left: r.left - box.left - 8, behavior: "smooth" });
    } else if (r.right > box.right) {
      strip.scrollBy({ left: r.right - box.right + 8, behavior: "smooth" });
    }
  }, [active, tabs.length]);

  // 点击别处 / Esc / 窗口变化时收起右键菜单
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(null);
    };
    const onResize = () => setMenu(null);
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [menu]);

  const openMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    // 挡住 WebKit 自带的「重新载入」菜单，换成本应用的标签菜单
    const width = 168;
    const height = 96;
    // 网页标签是原生子 webview，从工具栏下方（120px）开始盖住 HTML；
    // 有网页标签时把菜单收在这条区域里，避免下半截被 webview 吃掉
    const bottom = active === "home" ? window.innerHeight - 8 : 118;
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - width - 8));
    const y = Math.max(6, Math.min(e.clientY, bottom - height));
    setMenu({ x, y, id });
  };

  return (
    <>
    <div className="btabs" onContextMenu={(e) => e.preventDefault()}>
      <button
        className={`btab home ${active === "home" ? "on" : ""}`}
        data-tab="home"
        onClick={onHome}
        onContextMenu={(e) => openMenu(e, "home")}
        title="首页 · 榜单"
      >
        <span className="btab-dot" />
        首页
      </button>
      <div
        className="btabs-scroll"
        ref={stripRef}
        onWheel={(e) => {
          const el = stripRef.current;
          if (!el || el.scrollWidth <= el.clientWidth) return;
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY;
        }}
      >
        {tabs.map((t) => (
          <div
            key={t.id}
            data-tab={t.id}
            className={`btab ${active === t.id ? "on" : ""}`}
            onClick={() => onActivate(t.id)}
            onContextMenu={(e) => openMenu(e, t.id)}
            title={t.url}
          >
            <span className="btab-title">{t.title || hostOf(t.url) || "加载中…"}</span>
            <button
              className="btab-close"
              title="关闭标签（⌘W）"
              onClick={(e) => {
                e.stopPropagation();
                onClose(t.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>

      {menu && (
        <div
          className="ctxmenu"
          ref={menuRef}
          role="menu"
          style={{ left: menu.x, top: menu.y }}
        >
          <button
            role="menuitem"
            onClick={() => {
              onReload(menu.id);
              setMenu(null);
            }}
          >
            刷新
          </button>
          <button
            role="menuitem"
            disabled={menu.id === "home"}
            title={menu.id === "home" ? "首页不能关闭" : "⌘W"}
            onClick={() => {
              if (menu.id === "home") return;
              onClose(menu.id);
              setMenu(null);
            }}
          >
            关闭
          </button>
          <button
            role="menuitem"
            disabled={menu.id === "home" && tabs.length === 0}
            title="保留首页，关闭其它网页标签"
            onClick={() => {
              if (menu.id === "home" && tabs.length === 0) return;
              onCloseOthers(menu.id);
              setMenu(null);
            }}
          >
            关闭其他
          </button>
        </div>
      )}
    </>
  );
}

type NavProps = {
  url: string;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onCopy: () => void;
  onExternal: () => void;
};

/** 网页标签的工具条：后退 / 前进 / 刷新 / 地址（点击复制） / 用浏览器打开 */
export function WebNav({ url, onBack, onForward, onReload, onCopy, onExternal }: NavProps) {
  // 网页标签盖住了提示条，复制反馈直接做在地址栏上
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1400);
    return () => window.clearTimeout(t);
  }, [copied]);

  return (
    <div className="webnav">
      <button className="tb-btn ghost icon" onClick={onBack} title="后退（⌘[）">
        <Arrow dir="left" />
      </button>
      <button className="tb-btn ghost icon" onClick={onForward} title="前进（⌘]）">
        <Arrow dir="right" />
      </button>
      <button className="tb-btn ghost icon" onClick={onReload} title="刷新（⌘R）">
        <IconRefresh size={13} />
      </button>
      <button
        className={`webnav-url ${copied ? "copied" : ""}`}
        onClick={() => {
          if (!url) return;
          onCopy();
          setCopied(true);
        }}
        title={`${url}\n点击复制地址`}
      >
        {copied ? <Check /> : <IconCopy size={12} className="webnav-copy" />}
        <span className="webnav-host">{hostOf(url)}</span>
        <span className="webnav-path">{pathOf(url)}</span>
        {copied && <span className="webnav-tip">已复制</span>}
      </button>
      <button className="tb-btn ghost" onClick={onExternal} title="用默认浏览器打开">
        浏览器打开
      </button>
    </div>
  );
}

function Check() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="webnav-copy"
    >
      <path d="M3 8.5 6.2 12 13 4.5" />
    </svg>
  );
}

function Arrow({ dir }: { dir: "left" | "right" }) {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={dir === "left" ? "M10 3.5 5.5 8l4.5 4.5" : "M6 3.5 10.5 8 6 12.5"} />
    </svg>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function pathOf(url: string) {
  try {
    const u = new URL(url);
    const p = `${u.pathname}${u.search}`;
    return p === "/" ? "" : p;
  } catch {
    return "";
  }
}
