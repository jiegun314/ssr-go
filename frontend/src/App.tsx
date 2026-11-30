// 主界面：左列（数据导入 / 操作日志）+ 右列（数据整合 / 记录导出贴底）+ 底部状态栏 + 四个弹窗。
// 布局与原来一致；四个模块的容器换成 antd 的 Card（标题排版、边框、圆角都由 antd 给）。

import { Button, Card, Spin, Switch, Tag, Tooltip } from "antd";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Database,
  FileDown,
  Merge,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  REVIEW_PAGE_SIZE,
  SOURCES,
  call,
  defaultRange,
  onBusy,
  onEvent,
  toLogTime,
} from "./bridge";
import {
  ConsolidationPanel,
  ImportPanel,
  LoadingOverlay,
  LogPanel,
  MessageModal,
  RecordExportPanel,
  type MessageState,
} from "./components/Panels";
import { AlignPanel } from "./components/AlignPanel";
import { IconButton } from "./components/IconButton";
import { NMPAModal } from "./components/NMPAModal";
import { StatusModal } from "./components/StatusModal";
import { UpdateModal } from "./components/UpdateModal";
import { recordIconClick } from "./iconClicks";
import { LoginScreen } from "./components/LoginScreen";
import type { app, updater } from "../wailsjs/go/models";
import {
  AboutModal,
  HiddenModal,
  NotificationModal,
  ReviewModal,
  ShareRootModal,
  SettingsModal,
} from "./components/Modals";
import type {
  AboutInfo,
  ClearResult,
  NotificationPreview,
  NotificationResult,
  ConsolidateResult,
  ExportResult,
  ExportTarget,
  AlignResult,
  CleanupResult,
  DiagnosticsResult,
  ImportResult,
  ImportState,
  InitialState,
  LoginResult,
  LoginRole,
  SessionInfo,
  ShareOverview,
  ShareRootInfo,
  ShareStatus,
  SourceStatus,
  ReviewResult,
  SettingsChange,
  SettingsSaveResult,
  SettingsTab,
} from "./types";

/** 关于窗口图标上的点击计数：阈值与时间窗沿用原版，属行为契约，不要改这两个数值。 */


type ReviewSession = {
  kind: "source" | "cleaned-source" | "log" | "audit";
  query?: string;
  source: string;
  fileType: string;
  start: string;
  end: string;
};

export default function App() {
  const [imports, setImports] = useState<Record<string, ImportState>>({});
  const [log, setLog] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // 整合是唯一会阻塞整个工作区的长任务：单独一层遮罩，避免与导入/导出的全局载入条混在一起。
  const [consolidating, setConsolidating] = useState(false);
  const [message, setMessage] = useState<MessageState>(null);
  // 更新通知：preview 决定确认窗开不开；notified 记住本次会话发过哪些来源
  const [notifyPreview, setNotifyPreview] = useState<NotificationPreview | null>(null);
  const [notifying, setNotifying] = useState(false);
  const [notified, setNotified] = useState<Record<string, boolean>>({});

  const [columns, setColumns] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  // 单元格级冲突提示：与 rows 同形同序（空串 = 该格不冲突）
  const [conflicts, setConflicts] = useState<app.ConflictCell[][]>([]);
  // 行级冲突原因：与 rows 同形同序（空串 = 该行不冲突）
  const [rowConflicts, setRowConflicts] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  // 生成文件的门禁：只有合格（Ready）行会被导出，所以按全部行里的 Ready 数量算
  const readyCount = statuses.filter((status) => status === "Ready").length;

  const range = defaultRange(new Date());
  const [startDate, setStartDate] = useState(range.start);
  const [endDate, setEndDate] = useState(range.end);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [review, setReview] = useState<ReviewResult | null>(null);
  const reviewSession = useRef<ReviewSession | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nmpaOpen, setNmpaOpen] = useState(false);
  // 非 Admin 只能改「共享盘位置」；Admin 走完整参数设定
  const [shareRootOpen, setShareRootOpen] = useState(false);
  const [shareRootInfo, setShareRootInfo] = useState<ShareRootInfo | null>(null);
  const [savingShareRoot, setSavingShareRoot] = useState(false);
  const [tabs, setTabs] = useState<SettingsTab[]>([]);
  const [activeTab, setActiveTab] = useState("");
  const [editing, setEditing] = useState(false);
  const [editorValue, setEditorValue] = useState("");
  const [treePath, setTreePath] = useState<string[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);

  // 多人协作版（P1）：登录会话、登录页候选人、共享盘状态
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [roles, setRoles] = useState<LoginRole[]>([]);
  const [username, setUsername] = useState("");
  const [singleUser, setSingleUser] = useState(false);
  const [share, setShare] = useState<ShareStatus | null>(null);
  // 共享盘总览（对齐/待整合/最后整合时间）：SC 看全部，其他角色只看到自己那份的明细
  const [overview, setOverview] = useState<ShareOverview | null>(null);
  const [aligning, setAligning] = useState(false);
  const [autoAlign, setAutoAlign] = useState(true);
  const [statusOpen, setStatusOpen] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);

  const [aboutOpen, setAboutOpen] = useState(false);
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [updateRelease, setUpdateRelease] = useState<updater.ReleaseInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState<updater.Progress | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  // 左侧两个模块（数据导入 + 操作日志）可以整体收起，把整个窗口宽度让给右边的结果表
  const [leftCollapsed, setLeftCollapsed] = useState(false);

  const iconClicks = useRef<number[]>([]);
  const voiceRef = useRef<HTMLAudioElement>(null);

  useEffect(() => onBusy(setBusy), []);

  /* ---------- 载入与状态 ---------- */

  const refreshInitial = useCallback(async () => {
    const initial = await call<InitialState>("InitialState");
    if (!initial) return;
    setImports(initial.imports ?? {});
    setLog(initial.operationLog ?? "");
    setSession(initial.session ?? null);
    setRoles(initial.roles ?? []);
    setUsername(initial.username ?? "");
    setSingleUser(initial.singleUser ?? false);
    setShare(initial.share ?? null);
  }, []);

  useEffect(() => {
    void refreshInitial();
  }, [refreshInitial]);

  /* ---------- 登录与权限 ---------- */

  const handleLogin = useCallback(
    async (role: string, password: string) => {
      const result = await call<LoginResult>("Login", role, password);
      if (!result) return;
      setLog(result.log ?? "");
      if (result.failed) {
        setMessage({ title: result.title, message: result.message, failed: true });
        return;
      }
      setSession(result.session ?? null);
      await refreshInitial();
    },
    [refreshInitial],
  );

  const handleAdminLogin = useCallback(
    async (password: string, mode: "online" | "local") => {
      const result = await call<LoginResult>("LoginAdmin", password, mode);
      if (!result) return;
      setLog(result.log ?? "");
      if (result.failed) {
        setMessage({ title: result.title, message: result.message, failed: true });
        return;
      }
      setSession(result.session ?? null);
      await refreshInitial();
    },
    [refreshInitial],
  );

  const handleLogout = useCallback(async () => {
    const result = await call<LoginResult>("Logout");
    if (!result) return;
    setLog(result.log ?? "");
    setSession(result.session ?? null);
    await refreshInitial();
  }, [refreshInitial]);

  /** 共享盘异常（配置了共享盘但不健康）：锁住导入/发布与整合。 */
  const shareBlocked = Boolean(share && share.mode === "share" && !share.healthy);

  const handleRecheckShare = useCallback(async () => {
    const status = await call<ShareStatus>("RecheckShare");
    if (!status) return;
    setShare(status);
    if (!status.healthy) {
      setMessage({ title: "共享盘异常", message: status.detail, failed: true });
    }
  }, []);

  /** can 按后端下发的 actions 决定界面显隐（后端仍会再裁决一次）。 */
  const can = useCallback(
    (action: string) => Boolean(session?.actions?.includes(action)),
    [session],
  );

  /** 能导入/发布的来源（决定"载入文件"按钮）。 */
  const importableSources = SOURCES.filter((source) => {
    const action =
      source.key === "ra_input"
        ? "import:ra_input"
        : source.key === "global_udi_input"
          ? "import:global_udi_input"
          : "import:eama";
    return can(action);
  }).map((source) => source.key);

  /** 不能导入任何来源（Supply Chain）：模块改叫「数据来源」，显示取数状态而不是"尚未导入" */
  const alignMode = importableSources.length === 0;

  /** 能查看明细的来源：SC/Admin 看全部，其余只看自己那份。 */
  const viewableSources = can("review:any")
    ? SOURCES.map((source) => source.key)
    : importableSources;

  const shareInfo: Record<string, SourceStatus> = {};
  for (const item of overview?.sources ?? []) shareInfo[item.source] = item;

  /** 是否可以在整合前对齐（只有 SC/Admin 有 align 动作）。 */
  const canAlign = can("align");

  /** 标题栏里的"发布状态"：还有几份待对齐 / 几份未发布 / 全部已对齐。 */
  const alignSummary = (() => {
    const sources = overview?.sources ?? [];
    const pending = sources.filter((item) => Boolean(item.remoteVersion) && !item.aligned).length;
    const unpublished = sources.filter((item) => !item.remoteVersion).length;
    if (pending > 0) return { pending, text: `${pending} 份待对齐`, color: "orange" };
    if (unpublished > 0) return { pending, text: `${unpublished} 份未发布`, color: "default" };
    return { pending, text: "全部已对齐", color: "green" };
  })();
  /** 四份都已对齐（本地模式视为已对齐）。 */
  const allAligned =
    !overview?.enabled ||
    overview.sources.every((item) => Boolean(item.remoteVersion) && item.aligned);

  /** 只有 SC/Admin 能整合；其他身份的数据整合模块整卡灰掉（只读） */
  const canConsolidate = can("consolidate");
  /** 本机是否已经有可用的导入数据（用于区分“先导入”与“先对齐”）。 */
  const hasImportedSource = SOURCES.some(
    (source) => imports[source.key]?.state === "imported" || imports[source.key]?.state === "existing",
  );
  /** 数据整合空态：按权限与当前进度给出下一步，而不是所有角色都看到同一句“暂无数据”。 */
  const consolidationEmpty = !canConsolidate
    ? {
        title: "当前为只读视图",
        description: "有整合权限的同事完成整合后，结果会在这里显示。",
      }
    : !hasImportedSource
      ? {
          title: "还没有可整合的数据",
          description: alignMode
            ? "等待 RA / EAMA / UDI 发布后，在「数据对齐」里取回最新版本。"
            : "先在左侧导入 RA / UDI 数据，再开始整合。",
        }
      : !allAligned
        ? {
            title: "数据等待对齐",
            description: "共享盘上的新版本还没有全部取到本机，先完成「数据对齐」。",
          }
        : {
            title: "暂无整合结果",
            description: "点击右上角「整合」，生成可查看的结果表。",
          };
  const forceTitle = shareBlocked
    ? "共享盘异常：处理后再重跑"
    : !allAligned
      ? "还有数据未对齐：先在「数据对齐」里对齐"
      : "数据没变也重新整合并导出";

  // 自动对齐开关只按配置初始化一次：否则每轮询一次就把用户的手动开关重置回配置值
  const autoAlignInitialized = useRef(false);

  const refreshOverview = useCallback(async () => {
    const next = await call<ShareOverview>("ShareOverview");
    if (!next) return;
    setOverview(next);
    if (!autoAlignInitialized.current) {
      autoAlignInitialized.current = true;
      setAutoAlign(next.autoAlign ?? true);
    }
    if (next.status) setShare(next.status);
  }, []);

  const applyAlignResult = useCallback(
    (result: AlignResult) => {
      setLog(result.log ?? "");
      if (result.imports) {
        setImports((current) => ({
          ...current,
          ...(result.imports as unknown as Record<string, ImportState>),
        }));
      }
      if (result.message) {
        setMessage({ title: result.title, message: result.message, failed: result.failed });
      }
      void refreshOverview();
    },
    [refreshOverview],
  );

  const handleAlignAll = useCallback(async () => {
    setAligning(true);
    const result = await call<AlignResult>("AlignAll");
    setAligning(false);
    if (result) applyAlignResult(result);
  }, [applyAlignResult]);

  const handleAlign = useCallback(
    async (source: string) => {
      setAligning(true);
      const result = await call<AlignResult>("AlignSource", source);
      setAligning(false);
      if (result) applyAlignResult(result);
    },
    [applyAlignResult],
  );

  // 打开界面/切换身份后拉一次总览，之后按 pollSeconds 轮询（网络盘上文件监听不可靠）
  useEffect(() => {
    if (!session) return;
    void refreshOverview();
    const seconds = overview?.pollSeconds && overview.pollSeconds > 0 ? overview.pollSeconds : 30;
    const timer = window.setInterval(() => {
      void refreshOverview();
    }, Math.max(5, seconds) * 1000);
    const onFocus = () => {
      void refreshOverview();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
    // 只在登录/退出时重建定时器；轮询间隔用首次拿到的值
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // 自动对齐：开了开关、有未对齐的来源、且当前身份能对齐时，自动跑一次（15 秒内不重复）
  const lastAutoAlign = useRef(0);
  useEffect(() => {
    if (!session || !autoAlign || !overview?.enabled || !canAlign || aligning) return;
    const pendingAlign = overview.sources.some((item) => Boolean(item.remoteVersion) && !item.aligned);
    if (!pendingAlign) return;
    if (Date.now() - lastAutoAlign.current < 15000) return;
    lastAutoAlign.current = Date.now();
    void handleAlignAll();
  }, [session, autoAlign, overview, canAlign, aligning, handleAlignAll]);

  const applyImportStates = useCallback((next: Record<string, ImportState>) => {
    setImports((current) => ({ ...current, ...next }));
  }, []);

  const fail = useCallback((title: string, detail: string) => {
    setMessage({ title, message: detail, failed: true });
  }, []);

  /* ---------- 数据导入 ---------- */

  const handleImport = useCallback(
    async (source: string) => {
      const filePath = await call<string>("SelectImportFile", source);
      if (!filePath) return; // 取消
      const result = await call<ImportResult>("ImportSource", source, filePath);
      if (!result) return;
      setLog(result.log);
      void refreshOverview();
      if (result.state) applyImportStates({ [source]: result.state });
      setNotified((current) => ({ ...current, [source]: false }));
      // 成功时把结果摊成「信息类别 / 导入数量」两行，失败时只给原因（failed 让标题配红色图标）
      const category = SOURCES.find((item) => item.key === source)?.title ?? source;
      setMessage({
        title: result.title,
        message: result.message,
        failed: result.failed,
        details:
          !result.failed && typeof result.rowCount === "number"
            ? [
                { label: "信息类别", value: category },
                { label: "导入数量", value: `${result.rowCount.toLocaleString("zh-CN")} 行` },
                ...(result.droppedExpired
                  ? [
                      {
                        label: "失效注册证",
                        value: `已删除 ${result.droppedExpired.toLocaleString("zh-CN")} 行`,
                      },
                    ]
                  : []),
                ...(result.publishedVersion
                  ? [{ label: "发布版本", value: result.publishedVersion }]
                  : []),
              ]
            : undefined,
      });
    },
    [applyImportStates],
  );

  const handleNotify = useCallback(async (source: string) => {
    const preview = await call<NotificationPreview>("PreviewImportNotification", source);
    if (!preview) return;
    if (!preview.ready) {
      setMessage({ title: "暂不能发送", message: preview.reason ?? "", failed: true });
      return;
    }
    setNotifyPreview(preview);
  }, []);

  const confirmNotify = useCallback(async () => {
    if (!notifyPreview) return;
    const source = notifyPreview.source;
    setNotifying(true);
    const result = await call<NotificationResult>("SendImportNotification", source);
    setNotifying(false);
    if (!result) return;
    setLog(result.log ?? "");
    setNotifyPreview(null);
    setMessage({ title: result.title, message: result.message, failed: result.failed });
    if (!result.failed) {
      setNotified((current) => ({ ...current, [source]: true }));
    }
  }, [notifyPreview]);

  const handleClear = useCallback(async () => {
    const result = await call<ClearResult>("ClearImportedData");
    if (!result) return;
    setLog(result.log);
    setMessage({ title: result.title, message: result.message, failed: result.failed });
    if (!result.failed) await refreshInitial();
  }, [refreshInitial]);

  /* ---------- 数据回顾 ---------- */

  const loadReviewPage = useCallback(async (page: number, pageSize: number = REVIEW_PAGE_SIZE) => {
    const session = reviewSession.current;
    if (!session) return;
    const query = session.query ?? "";
    const result =
      session.kind === "log"
        ? await call<ReviewResult>("ReviewLog", session.start, session.end, page, pageSize, query)
        : session.kind === "audit"
          ? await call<ReviewResult>("ReviewAudit", page, pageSize, query)
          : session.kind === "cleaned-source"
            ? await call<ReviewResult>("ReviewCleanedSource", session.source, page, pageSize, query)
            : await call<ReviewResult>("ReviewSource", session.source, page, pageSize, query);
    if (!result) return;
    setLog(result.log);
    if (result.failed) {
      setMessage({ title: result.title, message: result.message, failed: result.failed });
      return;
    }
    setReview(result);
  }, []);

  const openSourceReview = useCallback(
    async (source: string) => {
      reviewSession.current = { kind: "source", source, fileType: source, start: "", end: "", query: "" };
      await loadReviewPage(1);
      setReviewOpen(true);
    },
    [loadReviewPage],
  );

  const openCleanedReview = useCallback(
    async (source: string) => {
      reviewSession.current = { kind: "cleaned-source", source, fileType: source, start: "", end: "", query: "" };
      await loadReviewPage(1);
      setReviewOpen(true);
    },
    [loadReviewPage],
  );

  const openAuditReview = useCallback(async () => {
    reviewSession.current = { kind: "audit", source: "", fileType: "", start: "", end: "", query: "" };
    await loadReviewPage(1);
    setReviewOpen(true);
  }, [loadReviewPage]);

  const handleCleanup = useCallback(
    async (keep: number) => {
      setCleaning(true);
      const result = await call<CleanupResult>("CleanupShareVersions", keep);
      setCleaning(false);
      if (!result) return;
      setLog(result.log ?? "");
      setMessage({ title: result.title, message: result.message, failed: result.failed });
      void refreshOverview();
    },
    [refreshOverview],
  );

  const handleReviewSearch = useCallback(
    (query: string) => {
      const session = reviewSession.current;
      if (!session) return;
      session.query = query;
      void loadReviewPage(1);
    },
    [loadReviewPage],
  );

  const openLogReview = useCallback(async () => {
    // 选中的起止两天都完整包含：起始补 00:00:00、结束补 23:59:59
    reviewSession.current = {
      kind: "log",
      source: "",
      fileType: "operation_log",
      start: toLogTime(startDate, false),
      end: toLogTime(endDate, true),
      query: "",
    };
    await loadReviewPage(1);
    setReviewOpen(true);
  }, [endDate, loadReviewPage, startDate]);

  const handleReviewExport = useCallback(async () => {
    const session = reviewSession.current;
    if (!session) return;
    // 拆两步：先选保存位置（载入图层显示"正在选择保存位置"），再真正写文件
    const choice = await call<ExportTarget>("SelectReviewExportTarget", session.fileType);
    if (!choice?.target) return;
    const result = await call<ExportResult>("ExportReviewData", session.fileType, choice.target);
    if (!result) return;
    setLog(result.log);
    setMessage({ title: result.title, message: result.message, failed: result.failed });
  }, []);

  /* ---------- 整合与导出 ---------- */

  const applyConsolidateResult = useCallback(
    (result: ConsolidateResult) => {
      setLog(result.log);
      if (result.failed) {
        setMessage({ title: result.title, message: result.message, failed: result.failed });
        return;
      }
      setColumns(result.columns ?? []);
      setRows(result.rows ?? []);
      setStatuses(result.statuses ?? []);
      setConflicts(result.conflicts ?? []);
      setRowConflicts(result.rowConflicts ?? []);
      const summary: Record<string, number> = {};
      for (const status of result.statuses ?? []) {
        summary[status] = (summary[status] ?? 0) + 1;
      }
      setCounts(summary);
      if (result.notice) {
        setMessage({ title: "提示", message: result.notice, failed: false });
      }
      // 整合成功后「待整合」标志要消失、最后整合时间要更新
      void refreshOverview();
    },
    [refreshOverview],
  );

  const handleConsolidate = useCallback(async () => {
    setConsolidating(true);
    try {
      const result = await call<ConsolidateResult>("Consolidate");
      if (result) applyConsolidateResult(result);
    } finally {
      setConsolidating(false);
    }
  }, [applyConsolidateResult]);

  const handleConsolidateForce = useCallback(async () => {
    setConsolidating(true);
    try {
      const result = await call<ConsolidateResult>("ConsolidateForce");
      if (result) applyConsolidateResult(result);
    } finally {
      setConsolidating(false);
    }
  }, [applyConsolidateResult]);

  const handleExportDiagnostics = useCallback(async () => {
    setExportingDiagnostics(true);
    const result = await call<DiagnosticsResult>("ExportDiagnostics");
    setExportingDiagnostics(false);
    if (!result) return;
    setLog(result.log ?? "");
    setMessage({ title: result.title, message: result.message, failed: result.failed });
  }, []);

  const handleExport = useCallback(async () => {
    const choice = await call<ExportTarget>("SelectExportTarget");
    if (!choice?.target) return; // 取消
    const result = await call<ExportResult>("Export", choice.defaultName, choice.target);
    if (!result) return;
    setLog(result.log);
    setMessage({ title: result.title, message: result.message, failed: result.failed });
  }, []);

  // 导出整合表当前视图：行来自前端筛选结果，列名即表头；与正式「生成文件」互不影响。
  const handleExportView = useCallback(async (viewColumns: string[], viewRows: string[][]) => {
    const choice = await call<ExportTarget>("SelectConsolidationViewExportTarget");
    if (!choice?.target) return; // 取消
    const result = await call<ExportResult>(
      "ExportConsolidationView",
      viewColumns,
      viewRows,
      choice.target,
    );
    if (!result) return;
    setLog(result.log);
    setMessage({ title: result.title, message: result.message, failed: result.failed });
  }, []);

  /* ---------- 参数设定 ---------- */

  const openSettings = useCallback(async () => {
    // 只有 Admin 能改完整配置；其它角色只允许设置本机的共享盘位置
    if (!can("settings:write")) {
      const info = await call<ShareRootInfo>("GetShareRoot");
      if (!info) return;
      setShareRootInfo(info);
      setShareRootOpen(true);
      return;
    }
    const loaded = await call<SettingsTab[]>("ConfigurationDocument");
    if (!Array.isArray(loaded) || loaded.length === 0) {
      fail("Error", "无法读取配置文件");
      return;
    }
    setTabs(loaded);
    setActiveTab(loaded[0].key);
    setEditing(false);
    setTreePath([]);
    setExpandedKeys(defaultExpandedKeys(loaded[0].tree));
    setSettingsOpen(true);
  }, [can, fail]);

  const saveShareRoot = useCallback(
    async (root: string) => {
      setSavingShareRoot(true);
      const result = await call<SettingsSaveResult>("SaveShareRoot", root);
      setSavingShareRoot(false);
      if (!result) return;
      setMessage({ title: result.title, message: result.message, failed: result.failed });
      if (result.failed) return;
      setShareRootOpen(false);
      await refreshInitial();
    },
    [refreshInitial],
  );

  const selectTab = useCallback(
    (key: string) => {
      const tab = tabs.find((item) => item.key === key);
      setActiveTab(key);
      setEditing(false);
      setTreePath([]);
      setExpandedKeys(defaultExpandedKeys(tab?.tree ?? []));
    },
    [tabs],
  );

  const toggleAll = useCallback(
    (expand: boolean) => {
      const tab = tabs.find((item) => item.key === activeTab);
      setExpandedKeys(expand ? allKeys(tab?.tree ?? []) : []);
    },
    [activeTab, tabs],
  );

  const saveSettings = useCallback(async () => {
    const result = await call<SettingsSaveResult>("SaveConfigurationFile", activeTab, editorValue);
    if (!result) return;
    setLog((current) => current);
    setMessage({ title: result.title, message: result.message, failed: result.failed });
    if (result.failed) return;
    const refreshed = await call<SettingsTab[]>("ConfigurationDocument");
    if (Array.isArray(refreshed) && refreshed.length > 0) {
      setTabs(refreshed);
      setExpandedKeys(defaultExpandedKeys(refreshed.find((tab) => tab.key === activeTab)?.tree ?? []));
    }
    setEditing(false);
  }, [activeTab, editorValue]);

  // 结构化保存：把表单里攒下的改动一次性提交，成功后热重载并刷新文档
  const saveSettingsValues = useCallback(
    async (changes: SettingsChange[]): Promise<boolean> => {
      const result = await call<SettingsSaveResult>("SaveSettingsValues", activeTab, changes);
      if (!result) return false;
      setMessage({ title: result.title, message: result.message, failed: result.failed });
      if (result.failed) return false;
      const refreshed = await call<SettingsTab[]>("ConfigurationDocument");
      if (Array.isArray(refreshed) && refreshed.length > 0) {
        setTabs(refreshed);
      }
      // 配置已热重载：来源规则 / 日志列都可能变了，顺手刷新界面状态
      await refreshInitial();
      return true;
    },
    [activeTab, refreshInitial],
  );

  /* ---------- 关于 / 附加窗口 ---------- */

  const openAbout = useCallback(async () => {
    const info = await call<AboutInfo>("About");
    if (!info?.version) return;
    setAbout(info);
    setAboutOpen(true);
  }, []);

  const stopVoice = useCallback(() => {
    const voice = voiceRef.current;
    if (!voice) return;
    voice.pause();
    voice.currentTime = 0;
  }, []);

  const handleIconClick = useCallback(() => {
    const result = recordIconClick(iconClicks.current, Date.now());
    iconClicks.current = result.times;
    if (!result.triggered) return;
    // 声音在同一个点击回调里播放：属于用户手势，不会被自动播放策略拦下
    const voice = voiceRef.current;
    if (voice) {
      voice.currentTime = 0;
      void voice.play().catch(() => undefined);
    }
    setAboutOpen(false);
    // 下一帧再打开：同一次点击的后续事件不会落到新出现的遮罩上（否则窗口会"闪一下就没了"）
    window.setTimeout(() => setHiddenOpen(true), 0);
  }, []);

  const closeHidden = useCallback(() => {
    stopVoice(); // 不能只靠关闭事件：个别引擎下它会延迟派发
    setHiddenOpen(false);
  }, [stopVoice]);

  const handleCheckUpdate = useCallback(async (manual = true) => {
    setCheckingUpdate(true);
    try {
      const release = await call<updater.ReleaseInfo>("CheckUpdate");
      if (release) {
        if (release.is_newer) {
          setUpdateRelease(release);
          setUpdateOpen(true);
        } else if (manual) {
          setMessage({
            title: "检查更新",
            message: `当前已是最新版本 (${release.current_version})`,
            failed: false,
          });
        }
      } else if (manual) {
        setMessage({
          title: "检查更新失败",
          message: "未能获取最新版本信息，请检查网络连接或稍后重试",
          failed: true,
        });
      }
    } catch (e) {
      if (manual) {
        setMessage({
          title: "检查更新失败",
          message: String(e),
          failed: true,
        });
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  const handleStartUpdate = useCallback(async (assetUrl: string) => {
    setDownloadingUpdate(true);
    await call<void>("StartUpdate", assetUrl);
  }, []);

  const handleApplyUpdateAndRestart = useCallback(async () => {
    await call<void>("ApplyUpdateAndRestart");
    // 若未能退出重启（例如权限不足或发生错误），弹出提示
    setMessage({
      title: "应用更新未完成",
      message: "未能自动完成替换并重启。请尝试退出程序后重新打开，或检查文件夹写入权限。",
      failed: true,
    });
  }, []);

  /* ---------- Go 侧事件 ---------- */

  useEffect(() => {
    // 每次 openSettings / openAbout 变化都会重新注册；必须清掉旧监听，
    // 否则菜单事件会打到登录前的旧闭包（Admin 也会弹出「共享盘位置」）。
    const unsubscribe = [
      onEvent("show-about", () => void openAbout()),
      onEvent("show-settings", () => void openSettings()),
      onEvent("log-updated", (text) => setLog(String(text ?? ""))),
      onEvent("update-available", (payload) => {
        const info = payload as updater.ReleaseInfo;
        if (info && info.is_newer) {
          setUpdateRelease(info);
          setUpdateOpen(true);
        }
      }),
      onEvent("update-progress", (payload) => {
        const prog = payload as updater.Progress;
        if (prog) {
          setUpdateProgress(prog);
          if (prog.status === "ready" || prog.status === "error") {
            setDownloadingUpdate(false);
          }
        }
      }),
      onEvent("show-message", (payload) => {
        const data = payload as { title?: string; message?: string; failed?: boolean } | undefined;
        if (!data) return;
        setMessage({
          title: data.title ?? "Info",
          message: data.message ?? "",
          failed: data.failed ?? false,
        });
      }),
    ];
    return () => {
      for (const off of unsubscribe) off();
    };
  }, [openAbout, openSettings]);

  // 多人模式（有 users.yaml）但没有会话 → 先登录；单机模式后端已自动建立会话，直接进主界面。
  if (roles.length > 0 && !session && !singleUser) {
    return (
      <>
        <LoginScreen
          roles={roles}
          username={username}
          onLogin={handleLogin}
          onAdminLogin={handleAdminLogin}
          busy={busy}
        />
        <LoadingOverlay text={busy} />
        <MessageModal state={message} onClose={() => setMessage(null)} />
      </>
    );
  }

  return (
    <>
      <div className="app-frame">
        <div className="app-shell">
          <div className={`columns${leftCollapsed ? " left-collapsed" : ""}`}>
          <div className="left">
            <Card
              className="card"
              size="small"
              title={alignMode ? "数据来源" : "数据导入"}
              extra={
                // 清空：只有危险红图标（无文字、无边框），标题栏里靠右，省下模块内那一行的高度；
                // 只有 Admin 有这个动作（权限矩阵 clear）
                can("clear") ? (
                  <IconButton
                    className="head-icon-action"
                    label="清空导入数据"
                    danger
                    icon={<Trash2 />}
                    onClick={handleClear}
                  />
                ) : null
              }
            >
              <ImportPanel
                states={imports}
                alignMode={alignMode}
                importableSources={importableSources}
                viewableSources={viewableSources}
                shareInfo={shareInfo}
                locked={shareBlocked}
                onImport={handleImport}
                onNotify={handleNotify}
                notified={notified}
                showNotify={
                  Boolean(session?.singleUser) ||
                  ["ra", "eama", "udi"].includes(session?.role ?? "")
                }
                onReview={openSourceReview}
                onReviewCleaned={openCleanedReview}
              />
            </Card>
            {/* 数据对齐模块：放在数据导入与操作日志之间，释放右侧大表纵向空间 */}
            {canAlign && overview?.enabled ? (
              <Card
                className="card align-card"
                size="small"
                title="数据对齐"
                extra={
                  <div className="align-head-extra">
                    <Tag className="align-status" color={alignSummary.color}>
                      {alignSummary.text}
                    </Tag>
                    <span className="align-auto">
                      <span className="align-auto-label">自动对齐</span>
                      <Switch size="small" checked={autoAlign} onChange={setAutoAlign} />
                    </span>
                    <IconButton
                      className="align-run"
                      label="全部对齐"
                      size="middle"
                      tooltip={
                        alignSummary.pending === 0
                          ? "没有需要对齐的来源"
                          : "把落后的来源都对齐到共享盘最新版本"
                      }
                      icon={<RefreshCw />}
                      loading={aligning}
                      disabled={aligning || alignSummary.pending === 0}
                      onClick={handleAlignAll}
                    />
                  </div>
                }
              >
                <AlignPanel sources={overview.sources} aligning={aligning} onAlign={handleAlign} />
              </Card>
            ) : null}
            {/* 操作日志住在左列最下面：按左列剩余高度撑满，窗口越高日志越长，不留空白 */}
            <LogPanel text={log} />
          </div>
          {/* 竖向分隔上的收起/展开按钮：收起后右侧结果表吃满整个窗口宽度 */}
          <Tooltip title={leftCollapsed ? "展开左侧面板" : "收起左侧面板"}>
            <Button
              className="left-toggle"
              aria-label={leftCollapsed ? "展开左侧面板" : "收起左侧面板"}
              aria-expanded={!leftCollapsed}
              icon={leftCollapsed ? <ChevronRight size={12} /> : <ChevronLeft size={12} />}
              onClick={() => setLeftCollapsed((current) => !current)}
            />
          </Tooltip>
          <div className="right">
            <Card
              className={`card grow consolidation-card${canConsolidate ? "" : " consolidation-card-locked"}`}
              size="small"
              title={
                <span className="consolidation-name">
                  数据整合
                  <span className="consolidation-hint">· 双击行查看单 Code 详情</span>
                </span>
              }
              extra={
                // D：标题靠左，右侧形成一条动作区：刷新 / 导出 / 白底红字「整合」。
                // 没有整合权限时只保留「只读」标签。
                canConsolidate ? (
                  <>
                    <IconButton
                      className="consolidation-force"
                      label="强制重跑"
                      size="small"
                      tooltip={forceTitle}
                      icon={<RefreshCw />}
                      disabled={shareBlocked || !allAligned || busy !== null || consolidating}
                      onClick={handleConsolidateForce}
                    />
                    <IconButton
                      className="consolidation-export"
                      label="生成文件"
                      size="small"
                      tooltip={
                        !can("export")
                          ? "当前身份没有导出权限"
                          : readyCount === 0
                            ? "还没有可导出的行（只有合格的行会导出）"
                            : "生成文件"
                      }
                      icon={<FileDown />}
                      disabled={!can("export") || readyCount === 0}
                      onClick={handleExport}
                    />
                    <Tooltip
                      title={
                        shareBlocked
                          ? "共享盘异常：处理后再整合"
                          : !allAligned
                            ? "还有数据未对齐：先在「数据对齐」里对齐"
                            : "整合数据"
                      }
                    >
                      <Button
                        className="consolidation-run"
                        type="primary"
                        size="small"
                        icon={<Merge size={14} />}
                        disabled={shareBlocked || !allAligned || consolidating}
                        onClick={handleConsolidate}
                      >
                        整合
                      </Button>
                    </Tooltip>
                  </>
                ) : (
                  <Tag className="consolidation-locked-tag">只读</Tag>
                )
              }
            >
              <ConsolidationPanel
                locked={!canConsolidate}
                columns={columns}
                rows={rows}
                statuses={statuses}
                counts={counts}
                conflicts={conflicts}
                rowConflicts={rowConflicts}
                onExportView={canConsolidate ? handleExportView : undefined}
                emptyState={consolidationEmpty}
                recordExport={
                  <RecordExportPanel
                    start={startDate}
                    end={endDate}
                    onStartChange={setStartDate}
                    onEndChange={setEndDate}
                    onReview={openLogReview}
                  />
                }
              />
            </Card>
          </div>
        </div>
        </div>

        {/* 底部状态栏：登录人 + 共享盘状态 + 切换身份（图标），贴着窗口最底部 */}
        <div className="status-bar">
          <span className="status-user">
            已登录：{session?.name ?? "—"}（{session?.roleLabel ?? "—"}）
          </span>
          {share ? (
            <span className={share.healthy ? "status-share" : "status-share status-share-bad"}>
              共享盘：{share.mode === "local" ? "本地模式" : share.healthy ? "正常" : "异常"}
            </span>
          ) : null}
          {overview?.lastConsolidation ? (
            <span className="status-consolidated">
              最后整合：{overview.lastConsolidation.at}（{overview.lastConsolidation.by}）
            </span>
          ) : null}
          {can("audit:any") ? (
            <Tooltip title="运行状态">
              <Button
                className="status-recheck"
                type="text"
                size="small"
                aria-label="运行状态"
                icon={<Activity size={13} />}
                onClick={() => {
                  void refreshOverview();
                  setStatusOpen(true);
                }}
              />
            </Tooltip>
          ) : null}
          {can("nmpa:view") ? (
            <Tooltip title="药监 UDI 参考库">
              <Button
                className="status-recheck"
                type="text"
                size="small"
                aria-label="药监 UDI 参考库"
                icon={<Database size={13} />}
                onClick={() => setNmpaOpen(true)}
              />
            </Tooltip>
          ) : null}
          {share?.mode === "share" ? (
            <Tooltip title="重新检查共享盘">
              <Button
                className="status-recheck"
                type="text"
                size="small"
                aria-label="重新检查共享盘"
                icon={<RefreshCw size={13} />}
                onClick={handleRecheckShare}
              />
            </Tooltip>
          ) : null}
          {session?.singleUser ? (
            <span className="status-share">单机模式（全权限）</span>
          ) : (
            <Tooltip title="切换身份">
              <Button
                className="status-switch"
                type="text"
                size="small"
                aria-label="切换身份"
                icon={<Users size={14} />}
                onClick={handleLogout}
              />
            </Tooltip>
          )}
        </div>
      </div>

      {/* 附加窗口的声音：loop 表示窗口开着就一直响；播放/停止见上面的点击与关闭逻辑 */}
      <audio id="puppy-voice" ref={voiceRef} src="puppy-voice.mp3" loop preload="auto" />

      {consolidating ? (
        <div className="consolidating-overlay" role="status" aria-live="polite" aria-label="正在整合数据">
          <div className="consolidating-card">
            <Spin size="large" />
            <span>正在整合数据，请稍候…</span>
          </div>
        </div>
      ) : null}

      <LoadingOverlay text={consolidating ? null : busy} />
      <MessageModal state={message} onClose={() => setMessage(null)} />
      <ReviewModal
        open={reviewOpen}
        result={review}
        exporting={false}
        onPage={loadReviewPage}
        onSearch={handleReviewSearch}
        onExport={handleReviewExport}
        onClose={() => setReviewOpen(false)}
      />
      <NotificationModal
        open={Boolean(notifyPreview)}
        preview={notifyPreview}
        sending={notifying}
        onSend={() => void confirmNotify()}
        onClose={() => {
          if (!notifying) setNotifyPreview(null);
        }}
      />
      <StatusModal
        open={statusOpen}
        report={overview}
        cleaning={cleaning}
        canCleanup={can("share:write")}
        onRecheck={() => void handleRecheckShare()}
        onCleanup={(keep) => void handleCleanup(keep)}
        onReviewAudit={() => void openAuditReview()}
        onExportDiagnostics={() => void handleExportDiagnostics()}
        exportingDiagnostics={exportingDiagnostics}
        onClose={() => setStatusOpen(false)}
      />
      <SettingsModal
        open={settingsOpen}
        tabs={tabs}
        activeKey={activeTab}
        editing={editing}
        editorValue={editorValue}
        path={treePath}
        expandedKeys={expandedKeys}
        onSelectTab={selectTab}
        onSelectNode={setTreePath}
        onExpandedChange={setExpandedKeys}
        onToggleAll={toggleAll}
        onStartEdit={() => {
          const tab = tabs.find((item) => item.key === activeTab);
          setEditorValue(tab?.raw ?? "");
          setEditing(true);
        }}
        onCancelEdit={() => setEditing(false)}
        onEditorChange={setEditorValue}
        onSave={saveSettings}
        onSaveValues={saveSettingsValues}
        onClose={() => setSettingsOpen(false)}
      />
      <ShareRootModal
        open={shareRootOpen}
        info={shareRootInfo}
        saving={savingShareRoot}
        onSave={(root) => void saveShareRoot(root)}
        onClose={() => setShareRootOpen(false)}
      />
      <AboutModal
        open={aboutOpen}
        info={about}
        onIconClick={handleIconClick}
        onClose={() => setAboutOpen(false)}
        onCheckUpdate={() => void handleCheckUpdate(true)}
        checkingUpdate={checkingUpdate}
      />
      <UpdateModal
        open={updateOpen}
        release={updateRelease}
        progress={updateProgress}
        downloading={downloadingUpdate}
        onStartUpdate={(url) => void handleStartUpdate(url)}
        onApplyAndRestart={() => void handleApplyUpdateAndRestart()}
        onClose={() => setUpdateOpen(false)}
      />
      <HiddenModal open={hiddenOpen} onClose={closeHidden} />
      <NMPAModal open={nmpaOpen} onClose={() => setNmpaOpen(false)} canManage={can("nmpa:manage")} />
    </>
  );
}

/** 前两层默认展开：打开就能看到顶层键与来源/字段轮廓，一千多行的配置不至于铺满整屏。 */
function defaultExpandedKeys(nodes: SettingsNodeList, depth = 0): string[] {
  if (depth > 1) return [];
  const keys: string[] = [];
  const walk = (list: SettingsNodeList, path: string[], level: number): void => {
    if (level > 1) return;
    for (const node of list) {
      const next = [...path, node.key];
      keys.push(next.map((part) => encodeURIComponent(part)).join("/"));
      if (node.children && node.children.length > 0) walk(node.children, next, level + 1);
    }
  };
  walk(nodes, [], depth);
  return keys;
}

function allKeys(nodes: SettingsNodeList): string[] {
  const keys: string[] = [];
  const walk = (list: SettingsNodeList, path: string[]): void => {
    for (const node of list) {
      const next = [...path, node.key];
      if (node.children && node.children.length > 0) {
        keys.push(next.map((part) => encodeURIComponent(part)).join("/"));
        walk(node.children, next);
      }
    }
  };
  walk(nodes, []);
  return keys;
}

type SettingsNodeList = import("./types").SettingsNode[];
