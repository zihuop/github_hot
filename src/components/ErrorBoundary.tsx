import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

/** 兜底：任何渲染异常都给出可恢复界面，避免整窗白屏 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("界面渲染异常", error, info);
  }

  render() {
    const { error } = this.state;
    if (error) {
      return (
        <div className="crash">
          <div className="crash-title">界面出错了</div>
          <div className="crash-msg">{error.message || "未知错误"}</div>
          <button className="tb-btn" onClick={() => this.setState({ error: null })}>
            重试
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
