import { Alert, Button, Drawer, Empty, Spin, Table, Tag, Tooltip } from "antd";
import { useEffect, useMemo, useState } from "react";

import { call } from "../bridge";
import { statusLabel } from "../theme";
import type { NMPADeviceDetail } from "../types";
import type { app } from "../../wailsjs/go/models";

type ConsolidationDetailDrawerProps = {
  open: boolean;
  onClose: () => void;
  columns: string[];
  cells: string[];
  status: string;
  notes?: (app.ConflictCell | null)[];
  rowConflict?: string;
};

const PRIMARY_DI_NAMES = new Set(["primary di", "primary_di", "primarydi"]);
const CODE_NAMES = new Set([
  "catalog or reference number",
  "material_code",
  "material code",
  "code",
  "物料代码",
  "规格型号",
]);
const STATUS_NAMES = new Set(["status", "状态"]);

function normalize(value: string): string {
  return String(value ?? "").trim();
}

function isMissingValue(value: string): boolean {
  const text = normalize(value);
  return text === "" || text === "MISSING" || text === "缺失";
}

function renderValue(value: string) {
  return isMissingValue(value) ? <span className="cell-missing">缺失</span> : value;
}

function primaryDIIndex(columns: string[]): number {
  return columns.findIndex((title) => PRIMARY_DI_NAMES.has(title.trim().toLowerCase()));
}

function codeIndex(columns: string[]): number {
  return columns.findIndex((title) => CODE_NAMES.has(title.trim().toLowerCase()));
}

function conflictText(note: app.ConflictCell | null | undefined): string {
  if (!note?.source) return "";
  const candidates = (note.candidates ?? []).filter(Boolean).join(" / ");
  return candidates ? `${note.source}：${candidates}` : `${note.source} 的候选值不一致`;
}

function NMPADetailBody({ detail }: { detail: NMPADeviceDetail }) {
  const groups = detail.groups ?? [];
  const packages = detail.packages ?? [];
  const contacts = detail.contacts ?? [];
  const packageColumns = [
    { title: "包装 DI", dataIndex: "packageDi", key: "packageDi", ellipsis: true },
    { title: "包装类型", dataIndex: "packageType", key: "packageType", width: 100 },
    { title: "下级数量", dataIndex: "lowerLevelPackageQuantity", key: "lowerLevelPackageQuantity", width: 80 },
    { title: "下级包装标识", dataIndex: "lowerLevelPackageIdentifier", key: "lowerLevelPackageIdentifier", ellipsis: true },
  ];
  const contactColumns = [
    { title: "传真", dataIndex: "fax", key: "fax", ellipsis: true },
    { title: "邮箱", dataIndex: "email", key: "email", ellipsis: true },
    { title: "电话", dataIndex: "phone", key: "phone", width: 130 },
  ];

  return (
    <div className="nmpa-detail">
      <div className="nmpa-detail-tags">
        <Tag color="blue">{detail.versionStatus || "版本未知"}</Tag>
        <Tag>{detail.productCategory || "未分类"}</Tag>
        <span>共 {groups.reduce((sum, group) => sum + (group.fields?.length ?? 0), 0)} 个字段</span>
      </div>
      {groups.map((group) => (
        <section className="nmpa-detail-group" key={group.title}>
          <h4>{group.title}</h4>
          <div className="nmpa-detail-grid">
            {(group.fields ?? []).map((field) => (
              <div className="nmpa-detail-field" key={`${group.title}-${field.label}`}>
                <span>{field.label}</span>
                <strong title={field.value}>{field.value || "—"}</strong>
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="nmpa-detail-group">
        <h4>包装层级 <small>{packages.length} 条</small></h4>
        <Table
          className="nmpa-detail-table"
          tableLayout="fixed"
          size="small"
          rowKey="packageDi"
          columns={packageColumns}
          dataSource={packages}
          pagination={false}
          locale={{ emptyText: "无包装层级数据" }}
        />
      </section>
      <section className="nmpa-detail-group">
        <h4>联系人 <small>{contacts.length} 条</small></h4>
        <Table
          className="nmpa-detail-table"
          tableLayout="fixed"
          size="small"
          rowKey={(record) => `${record.phone}-${record.email}`}
          columns={contactColumns}
          dataSource={contacts}
          pagination={false}
          locale={{ emptyText: "无联系人数据" }}
        />
      </section>
    </div>
  );
}

/**
 * 数据整合结果行的单 Code 详情。
 *
 * 左侧展示整行全部字段；右侧只在行内存在 Primary DI 时查询本机药监库，
 * 用于人工核对。没有 Primary DI 时明确提示，不发起 NMPADetail 调用。
 */
export function ConsolidationDetailDrawer({
  open,
  onClose,
  columns,
  cells,
  status,
  notes = [],
  rowConflict = "",
}: ConsolidationDetailDrawerProps) {
  const [nmpaDetail, setNmpaDetail] = useState<NMPADeviceDetail | null>(null);
  const [nmpaLoading, setNmpaLoading] = useState(false);
  const [nmpaError, setNmpaError] = useState("");

  const primaryIndex = useMemo(() => primaryDIIndex(columns), [columns]);
  const primaryDI = primaryIndex >= 0 ? normalize(cells[primaryIndex]) : "";
  const hasPrimaryDI = primaryIndex >= 0 && !isMissingValue(primaryDI);
  const codeColIndex = useMemo(() => codeIndex(columns), [columns]);
  const codeValue = codeColIndex >= 0 ? normalize(cells[codeColIndex]) : "";
  const hasCode = codeColIndex >= 0 && !isMissingValue(codeValue);
  const statusIndex = useMemo(
    () => columns.findIndex((title) => STATUS_NAMES.has(title.trim().toLowerCase())),
    [columns],
  );
  const fields = useMemo(
    () =>
      columns
        .map((title, index) => ({ title, value: cells[index] ?? "", index }))
        .filter(({ index }) => index !== statusIndex),
    [columns, cells, statusIndex],
  );

  // 异常与阻塞字段统计
  const missingFields = useMemo(
    () => fields.filter(({ value }) => isMissingValue(value)),
    [fields],
  );
  const conflictFields = useMemo(
    () =>
      fields
        .filter(({ index }) => Boolean(notes[index]?.source))
        .map((f) => ({ ...f, conflict: conflictText(notes[f.index]) })),
    [fields, notes],
  );
  const hasIssues = missingFields.length > 0 || conflictFields.length > 0;

  // 核心字段与药监比对
  const diffItems = useMemo(() => {
    if (!nmpaDetail) return [];

    const findLocal = (keywords: string[]) => {
      for (const f of fields) {
        const t = f.title.toLowerCase();
        if (keywords.some((kw) => t.includes(kw))) return f.value.trim();
      }
      return "";
    };

    const findNmpa = (keywords: string[]) => {
      for (const group of nmpaDetail.groups ?? []) {
        for (const field of group.fields ?? []) {
          const l = (field.label ?? "").toLowerCase();
          if (keywords.some((kw) => l.includes(kw))) return (field.value ?? "").trim();
        }
      }
      return "";
    };

    const localSpec = findLocal(["catalog", "material_code", "规格", "型号"]);
    const nmpaSpec = findNmpa(["规格", "型号"]);

    const localCert = findLocal(["registration", "certificate", "注册证", "备案凭证"]);
    const nmpaCert = findNmpa(["注册证", "备案凭证"]);

    const localName = findLocal(["product name", "generic name", "产品名称", "通用名称"]);
    const nmpaName = findNmpa(["通用名称", "产品名称"]) || nmpaDetail.displayName || "";

    return [
      {
        label: "Primary DI",
        local: primaryDI,
        nmpa: nmpaDetail.primaryDi || "",
      },
      {
        label: "物料代码 / 规格型号",
        local: localSpec,
        nmpa: nmpaSpec,
      },
      {
        label: "注册证号",
        local: localCert,
        nmpa: nmpaCert,
      },
      {
        label: "产品名称",
        local: localName,
        nmpa: nmpaName,
      },
    ].map((item) => {
      const match =
        item.local && item.nmpa && item.local.toUpperCase() === item.nmpa.toUpperCase();
      const mismatch = Boolean(item.local && item.nmpa && !match);
      return { ...item, match, mismatch };
    });
  }, [nmpaDetail, fields, primaryDI]);

  useEffect(() => {
    if (!open) return;
    setNmpaDetail(null);
    setNmpaError("");
    if (!hasPrimaryDI) {
      setNmpaLoading(false);
      return;
    }
    let active = true;
    setNmpaLoading(true);
    void call<NMPADeviceDetail>("NMPADetail", primaryDI).then((detail) => {
      if (!active) return;
      setNmpaLoading(false);
      if (detail) {
        setNmpaDetail(detail);
      } else {
        setNmpaError("未找到匹配的药监数据，或本机没有查询药监数据的权限。");
      }
    });
    return () => {
      active = false;
    };
  }, [open, hasPrimaryDI, primaryDI]);

  return (
    <Drawer
      className="consolidation-drawer"
      open={open}
      onClose={onClose}
      width="min(96vw, 1160px)"
      zIndex={1100}
      title={
        <div className="consolidation-detail-title">
          <strong>详情</strong>
          {codeColIndex >= 0 ? (
            <>
              <span className="consolidation-detail-title-sep">-</span>
              <span className={`consolidation-detail-title-code${hasCode ? "" : " is-missing"}`}>
                {hasCode ? codeValue : "缺失"}
              </span>
            </>
          ) : null}
          <span className="consolidation-detail-title-sep">-</span>
          <span className={`consolidation-detail-title-di${hasPrimaryDI ? "" : " is-missing"}`}>
            {hasPrimaryDI ? primaryDI : "无 Primary DI"}
          </span>
        </div>
      }
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <div className="consolidation-detail-body">
        <div className="consolidation-detail-summary">
          <Tag className={`result-status result-status-${status}`}>{statusLabel(status)}</Tag>
          <span>整合字段 {fields.length} 个</span>
          {!hasPrimaryDI ? (
            <Tag>未查询药监数据</Tag>
          ) : nmpaLoading ? (
            <Tag>正在查询药监数据…</Tag>
          ) : nmpaDetail ? (
            <Tag color="green">药监已匹配</Tag>
          ) : (
            <Tag>药监未匹配</Tag>
          )}
        </div>

        {rowConflict ? (
          <Alert className="consolidation-detail-alert" type="warning" showIcon message={rowConflict} />
        ) : null}

        {hasIssues ? (
          <div className="consolidation-detail-issues" role="alert">
            <div className="detail-issues-header">
              <span>⚠️ 导出阻塞原因（{missingFields.length > 0 ? `缺失 ${missingFields.length} 项` : ""}{missingFields.length > 0 && conflictFields.length > 0 ? "，" : ""}{conflictFields.length > 0 ? `冲突 ${conflictFields.length} 项` : ""}）</span>
            </div>
            <div className="detail-issues-tags">
              {missingFields.map(({ title, index }) => (
                <Tag key={index} color="error" className="issue-pill">
                  缺失：{title}
                </Tag>
              ))}
              {conflictFields.map(({ title, index, conflict }) => (
                <Tag key={index} color="magenta" className="issue-pill">
                  冲突：{title} {conflict ? `(${conflict})` : ""}
                </Tag>
              ))}
            </div>
          </div>
        ) : null}

        {nmpaDetail && diffItems.length > 0 ? (
          <div className="detail-key-alignment">
            <div className="detail-alignment-header">
              <h4>核心身份与药监官方库比对</h4>
              <small>绿色表示完全一致，橙色表示存在差异</small>
            </div>
            <div className="detail-alignment-grid">
              {diffItems.map((item, idx) => (
                <div
                  key={idx}
                  className={`detail-alignment-row ${item.match ? "is-match" : item.mismatch ? "is-diff" : "is-missing"}`}
                >
                  <div className="alignment-label">{item.label}</div>
                  <div className="alignment-local">
                    <span className="source-tag">本地</span>
                    <strong title={item.local}>{renderValue(item.local)}</strong>
                  </div>
                  <div className="alignment-nmpa">
                    <span className="source-tag">药监</span>
                    <strong title={item.nmpa}>{renderValue(item.nmpa)}</strong>
                  </div>
                  <div className="alignment-status">
                    {item.match ? (
                      <Tag color="success">一致</Tag>
                    ) : item.mismatch ? (
                      <Tag color="warning">存在差异</Tag>
                    ) : (
                      <Tag>未完全录入</Tag>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <div className="consolidation-detail-compare">
          <section className="consolidation-detail-pane">
            <header>
              <h4>整合行字段</h4>
              <span>全部 {fields.length} 个字段</span>
            </header>
            <div className="consolidation-detail-fields">
              <div className="consolidation-detail-field consolidation-detail-status">
                <span>整合状态</span>
                <strong>{statusLabel(status)}</strong>
              </div>
              {fields.map(({ title, value, index }) => {
                const note = notes[index];
                const conflict = conflictText(note);
                return (
                  <div
                    className={`consolidation-detail-field${conflict ? " is-conflict" : ""}`}
                    key={`${title}-${index}`}
                  >
                    <span>{title}</span>
                    {conflict ? (
                      <Tooltip title={conflict} mouseEnterDelay={0.1}>
                        <strong>{renderValue(value)}</strong>
                      </Tooltip>
                    ) : (
                      <strong>{renderValue(value)}</strong>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          <section className="consolidation-detail-pane consolidation-detail-nmpa">
            <header>
              <h4>药监 UDI 数据</h4>
              <span>{hasPrimaryDI ? "按 Primary DI 查询本机药监库" : "无 Primary DI，跳过查询"}</span>
            </header>
            {!hasPrimaryDI ? (
              <Alert
                className="consolidation-detail-alert"
                type="info"
                showIcon
                message="该行没有 Primary DI，未查询药监数据。"
              />
            ) : nmpaLoading ? (
              <div className="nmpa-detail-loading"><Spin /></div>
            ) : nmpaError ? (
              <Alert className="consolidation-detail-alert" type="warning" showIcon message={nmpaError} />
            ) : nmpaDetail ? (
              <NMPADetailBody detail={nmpaDetail} />
            ) : (
              <Empty description="暂无药监数据" />
            )}
          </section>
        </div>
      </div>
    </Drawer>
  );
}
