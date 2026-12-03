import { useEffect, useState } from "react";
import type { AppState } from "../lib/store";

type Props = {
  state: AppState;
  onClose: () => void;
  /** 返回 true 表示保存成功并可以关闭面板 */
  onSave: (patch: { token: string }) => Promise<boolean>;
  onResetSeen: () => void;
  onResetBlocked: () => void;
  onClearLibrary: () => void;
};

export default function SettingsSheet({
  state,
  onClose,
  onSave,
  onResetSeen,
  onResetBlocked,
  onClearLibrary,
}: Props) {
  const [token, setToken] = useState(state.token);
  const [busy, setBusy] = useState(false);
  /** 危险操作需要点两次：第一次进入待确认，第二次才真的清空 */
  const [pending, setPending] = useState<"seen" | "blocked" | "library" | null>(null);

  const dangerButton = (
    key: "seen" | "blocked" | "library",
    label: string,
    count: number,
    action: () => void
  ) => (
    <button
      className="tb-btn ghost"
      onClick={() => {
        if (pending === key) {
          action();
          setPending(null);
        } else {
          setPending(key);
        }
      }}
    >
      {pending === key ? `再次点击确认清空${label}` : `清空${label}（${count}）`}
    </button>
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mask" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>设置</h3>
        <div className="sub">数据全部保存在本机，不上传任何地方。</div>

        <div className="field">
          <label>GitHub Token（可选，强烈建议）</label>
          <input
            value={token}
            spellCheck={false}
            placeholder="ghp_xxx 或 github_pat_xxx"
            onChange={(e) => setToken(e.target.value.trim())}
          />
          <div className="hint">
            匿名调用 Search API 只有 10 次/分钟、60 次/小时；配置 token 后为 5000 次/小时。
            在 GitHub → Settings → Developer settings → Personal access tokens 生成。只读浏览无需勾选权限；
            需要在应用内 Star 时，classic token 请勾选 public_repo（或 repo）。
          </div>
        </div>

        <div className="sheet-section">本机数据</div>
        <div className="danger-row">
          {dangerButton("seen", "已读标记", Object.keys(state.seen).length, onResetSeen)}
          {dangerButton("blocked", "忽略列表", Object.keys(state.blocked).length, onResetBlocked)}
          {dangerButton("library", "收藏", Object.keys(state.library).length, onClearLibrary)}
        </div>
        {pending && <div className="hint">再点一次同一个按钮才会清空；点其他按钮可取消。</div>}

        <div className="sheet-actions">
          <button className="tb-btn ghost" onClick={onClose}>
            取消
          </button>
          <button
            className="tb-btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                if (await onSave({ token })) onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "校验中…" : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
