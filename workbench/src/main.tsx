import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles.css";

class WorkbenchErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  private resetAndReload = () => {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k?.startsWith("shotcraft-workbench-project-v1")) localStorage.removeItem(k);
      }
    } catch { /* ignore */ }
    window.location.reload();
  };

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 32, fontFamily: "system-ui, sans-serif", color: "#f5f5f7", background: "#141416", minHeight: "100vh" }}>
          <h2 style={{ marginBottom: 12 }}>工作台遇到异常渲染状态</h2>
          <p style={{ color: "#a1a1aa", marginBottom: 16 }}>
            错误信息：{this.state.error.message || String(this.state.error)}
          </p>
          <button
            type="button"
            onClick={this.resetAndReload}
            style={{ padding: "8px 16px", background: "#f59e0b", color: "#111", border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 600 }}
          >
            清除异常本地缓存并重置工作台
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// 不包 <React.StrictMode>：工作台永远跑在 dev server 上（导出也走它），StrictMode 会把每个
// Remotion Player / 缩略图挂载两遍，首屏十几个 1080p 场景闪一轮，用户看到的就是"闪"。
ReactDOM.createRoot(document.getElementById("root")!).render(
  <WorkbenchErrorBoundary>
    <App />
  </WorkbenchErrorBoundary>,
);
