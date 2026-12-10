import React, { useCallback, useEffect, useState } from "react";

export const CoverStudioModal: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);

  const requestClose = useCallback(() => {
    if (dirty && !window.confirm("封面工作台有尚未保存到交付包的改动，确定直接关闭吗？")) {
      return;
    }
    setDirty(false);
    setOpen(false);
  }, [dirty]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data && typeof e.data === "object" && e.data.type === "cover-studio-dirty") {
        setDirty(Boolean(e.data.dirty));
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("message", onMessage);
    };
  }, [open, requestClose]);

  return (
    <>
      <button className="btn" onClick={() => setOpen(true)} title="8 平台封面制作与发布交付包">
        封面与发布包
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="8 平台封面与发布交付工作台"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 999,
            background: "rgba(5, 7, 11, 0.78)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) requestClose();
          }}
        >
          <div
            style={{
              width: "96vw",
              height: "94vh",
              borderRadius: 14,
              overflow: "hidden",
              background: "#0B0D12",
              border: "1px solid rgba(255,255,255,0.14)",
              boxShadow: "0 24px 80px rgba(0,0,0,0.75)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                height: 44,
                padding: "0 14px",
                background: "#131722",
                borderBottom: "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: 13,
                color: "#E2E8F0",
              }}
            >
              <strong>8 平台封面与发布交付包工作台（抖音 / 小红书 / 视频号 / B站 / 公众号 / 今日头条 / 知乎 / YouTube）</strong>
              <div style={{ display: "flex", gap: 8 }}>
                <a
                  className="btn"
                  href="/cover-studio.html"
                  target="_blank"
                  rel="noreferrer"
                  style={{ textDecoration: "none" }}
                >
                  新标签打开
                </a>
                <button className="btn" onClick={requestClose}>
                  关闭 (Esc)
                </button>
              </div>
            </div>
            <iframe
              src="/cover-studio.html"
              title="8 平台封面与发布交付包"
              style={{ flex: 1, width: "100%", border: "none", background: "#0B0D12" }}
            />
          </div>
        </div>
      )}
    </>
  );
};
