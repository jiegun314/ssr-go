import { Alert, Button, Modal, Progress, Space, Tag } from "antd";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type { updater } from "../../wailsjs/go/models";

export type UpdateModalProps = {
  open: boolean;
  release: updater.ReleaseInfo | null;
  progress: updater.Progress | null;
  downloading: boolean;
  onStartUpdate: (assetUrl: string) => void;
  onApplyAndRestart: () => void;
  onClose: () => void;
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(1)} ${units[idx]}`;
}

function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return "0 B/s";
  return `${formatBytes(bytesPerSec)}/s`;
}

export function UpdateModal({
  open,
  release,
  progress,
  downloading,
  onStartUpdate,
  onApplyAndRestart,
  onClose,
}: UpdateModalProps) {
  const isReady = progress?.status === "ready";
  const isError = progress?.status === "error";

  return (
    <Modal
      open={open}
      centered
      maskClosable={!downloading}
      closable={!downloading}
      onCancel={onClose}
      width={520}
      title={
        <Space size={8} align="center">
          <RefreshCw size={18} style={{ color: "var(--brand-blue, #1677ff)" }} />
          <span>软件更新</span>
        </Space>
      }
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          {isReady ? (
            <>
              <Button onClick={onClose}>稍后重启</Button>
              <Button
                type="primary"
                icon={<CheckCircle2 size={16} />}
                onClick={onApplyAndRestart}
              >
                立即重启生效
              </Button>
            </>
          ) : downloading ? (
            <Button disabled loading>
              正在下载更新包...
            </Button>
          ) : (
            <>
              {release?.asset_url && (
                <Button
                  onClick={() => {
                    if (release.asset_url) {
                      window.open(release.asset_url, "_blank");
                    }
                  }}
                >
                  在浏览器中下载
                </Button>
              )}
              <Button onClick={onClose}>稍后提醒</Button>
              <Button
                type="primary"
                icon={<Download size={16} />}
                disabled={!release?.asset_url}
                onClick={() => {
                  if (release?.asset_url) {
                    onStartUpdate(release.asset_url);
                  }
                }}
              >
                立即更新
              </Button>
            </>
          )}
        </div>
      }
    >
      <div style={{ padding: "8px 0" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "var(--surface-sunken, #f1f5f9)",
            padding: "8px 14px",
            borderRadius: 6,
            marginBottom: 14,
          }}
        >
          <div>
            <span style={{ color: "#64748b", marginRight: 6 }}>当前版本:</span>
            <Tag>{release?.current_version || "—"}</Tag>
          </div>
          <ArrowRight size={16} style={{ color: "#94a3b8" }} />
          <div>
            <span style={{ color: "#64748b", marginRight: 6 }}>最新版本:</span>
            <Tag color="green">{release?.tag_name || release?.version}</Tag>
          </div>
        </div>

        <Alert
          type="success"
          showIcon
          icon={<ShieldCheck size={18} style={{ color: "#16a34a" }} />}
          message="数据与参数保护已激活"
          description="本次更新将自动保留您的数据库、历史整合记录与个性化参数设置，无需重新配置。"
          style={{ marginBottom: 14 }}
        />

        {release?.release_notes && (
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                fontWeight: 600,
                marginBottom: 6,
                color: "#334155",
              }}
            >
              更新内容：
            </div>
            <div
              style={{
                maxHeight: 180,
                overflowY: "auto",
                background: "var(--surface-sunken, #f8fafc)",
                padding: "10px 12px",
                borderRadius: 6,
                border: "1px solid var(--border-color, #e2e8f0)",
                lineHeight: 1.6,
                whiteSpace: "pre-wrap",
                color: "#1e293b",
              }}
            >
              {release.release_notes}
            </div>
          </div>
        )}

        {(downloading || progress?.status === "downloading") && (
          <div style={{ marginTop: 12, marginBottom: 8 }}>
            <Progress
              percent={Math.floor(progress?.percentage || 0)}
              status={isError ? "exception" : "active"}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                color: "#64748b",
                marginTop: 4,
              }}
            >
              <span>
                {formatBytes(progress?.downloaded_bytes || 0)} /{" "}
                {formatBytes(progress?.total_bytes || 0)}
              </span>
              <span>{formatSpeed(progress?.speed_bytes_per_sec || 0)}</span>
            </div>
          </div>
        )}

        {isReady && (
          <Alert
            type="info"
            showIcon
            message="更新包已准备就绪"
            description="更新包已解压完毕，点击下方按钮将完成自替换并重启应用。"
            style={{ marginTop: 8 }}
          />
        )}

        {isError && (
          <Alert
            type="error"
            showIcon
            message="更新失败"
            description={progress?.error || "下载或解压过程中遇到错误"}
            style={{ marginTop: 8 }}
          />
        )}
      </div>
    </Modal>
  );
}
