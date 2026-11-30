// 数据整合结果表的行为测试：状态片筛选、查找框按整行匹配、两者叠加、空态文案。
//
// 真实渲染 + 真实点击，替代以前"在 Go 里 grep TSX 源码"的间接断言。

import { App as AntApp, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ConsolidationPanel, RecordExportPanel } from "../components/Panels";
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS } from "../tablePagination";
import type { app } from "../../wailsjs/go/models";

const COLUMNS = ["Primary DI", "Product Name", "Medical Insurance Code"];
const ROWS = [
  ["DI-001", "超声探头", "12345"],
  ["DI-002", "监护仪", "67890"],
  ["DI-003", "注射泵", ""],
];
const STATUSES = ["Ready", "Ready", "Incomplete"];
const COUNTS = { Ready: 2, Incomplete: 1, Duplicate: 0 };

const renderPanel = (locked = false) =>
  render(
    <AntApp>
      <ConsolidationPanel
        columns={COLUMNS}
        rows={ROWS}
        statuses={STATUSES}
        counts={COUNTS}
        locked={locked}
      />
    </AntApp>,
  );

const visibleCells = () =>
  Array.from(document.querySelectorAll(".ant-table-tbody .ant-table-row")).map(
    (row) => row.textContent ?? "",
  );

describe("数据整合结果表", () => {
  it("状态片用中文文案并显示各状态数量", () => {
    renderPanel();
    const chips = Array.from(document.querySelectorAll(".status-chip")).map((n) => n.textContent ?? "");
    expect(chips.some((text) => text.includes("合格") && text.includes("2"))).toBe(true);
    expect(chips.some((text) => text.includes("缺失") && text.includes("1"))).toBe(true);
    expect(chips.some((text) => text.includes("重复"))).toBe(true);
    // 没有冲突时不显示第四个片
    expect(chips.some((text) => text.includes("冲突"))).toBe(false);
  });

  it("点状态片只留下该状态的行，再点一次恢复全部", async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(visibleCells()).toHaveLength(3);

    await user.click(screen.getByRole("button", { name: /缺失/ }));
    const incomplete = visibleCells();
    expect(incomplete).toHaveLength(1);
    expect(incomplete[0]).toContain("DI-003");
    // 片上的 aria-pressed 标出当前筛选
    expect(screen.getByRole("button", { name: /缺失/ })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: /缺失/ }));
    expect(visibleCells()).toHaveLength(3);
  });

  it("查找框按整行任意单元格匹配（大小写不敏感）", async () => {
    const user = userEvent.setup();
    renderPanel();
    const search = screen.getByLabelText("查找表格内容");

    await user.type(search, "监护");
    await user.click(screen.getByRole("button", { name: "查找" }));
    expect(visibleCells()).toHaveLength(1);
    expect(visibleCells()[0]).toContain("DI-002");

    await user.clear(search);
    await user.type(search, "di-003");
    await user.click(screen.getByRole("button", { name: "查找" }));
    expect(visibleCells()).toHaveLength(1);
    expect(visibleCells()[0]).toContain("DI-003");
  });

  it("查找与状态片叠加生效，查不到时给专门空态", async () => {
    const user = userEvent.setup();
    renderPanel();
    await user.click(screen.getByRole("button", { name: /合格/ }));
    await user.type(screen.getByLabelText("查找表格内容"), "注射泵");
    await user.click(screen.getByRole("button", { name: "查找" }));
    // 注射泵是缺失行，与"合格"筛选叠加后应为空
    expect(visibleCells()).toHaveLength(0);
    expect(screen.getByText("没有找到匹配的数据")).toBeInTheDocument();
  });

  it("双击行打开单 Code 详情，并按 Primary DI 查询药监数据", async () => {
    const detailMock = vi.fn().mockResolvedValue({
      primaryDi: "DI-001",
      displayName: "超声探头",
      versionStatus: "新增",
      productCategory: "骨科植入物",
      groups: [
        {
          title: "标识与包装",
          fields: [{ label: "发码机构", value: "GS1" }],
        },
      ],
      packages: [
        {
          packageDi: "PKG-001",
          packageType: "盒",
          lowerLevelPackageQuantity: "1",
          lowerLevelPackageIdentifier: "DI-001",
        },
      ],
      contacts: [{ fax: "", email: "qa@example.com", phone: "123" }],
    });
    Object.defineProperty(window, "go", {
      configurable: true,
      writable: true,
      value: { app: { App: { NMPADetail: detailMock } } },
    });
    const user = userEvent.setup();
    renderPanel();
    await user.dblClick(screen.getByText("DI-001").closest("tr")!);

    expect(await screen.findByText("详情")).toBeInTheDocument();
    expect(detailMock).toHaveBeenCalledWith("DI-001");
    expect(await screen.findByText("发码机构")).toBeInTheDocument();
    expect(screen.getByText("药监已匹配")).toBeInTheDocument();
    expect(screen.getByText("PKG-001")).toBeInTheDocument();
    expect(screen.getByText("qa@example.com")).toBeInTheDocument();
  });

  it("详情标题在同一行展示 详情 - Code - Primary DI，且缺失字段标红", async () => {
    const user = userEvent.setup();
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["Catalog or Reference Number", "Primary DI", "Product Name", "Medical Insurance Code"]}
          rows={[["CODE-009", "DI-009", "监护仪", "MISSING"]]}
          statuses={["Incomplete"]}
          counts={{ Ready: 0, Incomplete: 1, Duplicate: 0 }}
        />
      </AntApp>,
    );
    await user.dblClick(screen.getByText("DI-009").closest("tr")!);
    const titleEl = (await screen.findByText("详情")).closest(".consolidation-detail-title");
    expect(titleEl).toHaveTextContent("详情-CODE-009-DI-009");
    const detailFields = document.querySelector(".consolidation-detail-fields") as HTMLElement;
    const missingBadge = detailFields.querySelector(".cell-missing");
    expect(missingBadge).toBeInTheDocument();
    expect(missingBadge).toHaveTextContent("缺失");
  });

  it("没有 Primary DI 时双击只显示本行字段，不查询药监数据", async () => {
    const detailMock = vi.fn();
    Object.defineProperty(window, "go", {
      configurable: true,
      writable: true,
      value: { app: { App: { NMPADetail: detailMock } } },
    });
    const user = userEvent.setup();
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["Product Name", "Medical Insurance Code"]}
          rows={[["监护仪", "12345"]]}
          statuses={["Ready"]}
          counts={COUNTS}
        />
      </AntApp>,
    );
    await user.dblClick(screen.getByText("监护仪").closest("tr")!);
    expect(await screen.findByText("该行没有 Primary DI，未查询药监数据。")).toBeInTheDocument();
    expect(detailMock).not.toHaveBeenCalled();
  });

  afterEach(() => {
    delete (window as { go?: unknown }).go;
  });

  it("每列表头有小漏斗，输入后按该列内容筛选", async () => {
    const user = userEvent.setup();
    renderPanel();
    // sticky 表头会克隆一份，只取第一个 thead 里的漏斗
    const firstThead = document.querySelector(".ant-table-thead");
    const filters = firstThead?.querySelectorAll(".th-filter, .th-filter-active");
    expect(filters).toHaveLength(COLUMNS.length);

    const headers = Array.from(firstThead?.querySelectorAll("th") ?? []);
    const primaryDI = headers.find((th) => th.textContent?.includes("Primary DI"));
    expect(primaryDI).toBeDefined();
    const filterIcon = primaryDI?.querySelector(".th-filter, .th-filter-active");
    expect(filterIcon).toBeInTheDocument();
    await user.click(filterIcon!);

    const input = await screen.findByPlaceholderText("筛选内容");
    await user.type(input, "DI-001");
    await waitFor(() => expect(visibleCells()).toHaveLength(1));
    expect(visibleCells()[0]).toContain("DI-001");

    await user.clear(input);
    await waitFor(() => expect(visibleCells()).toHaveLength(3));
  });

  it("没有数据时给空态而不是空表格", () => {
    render(
      <AntApp>
        <ConsolidationPanel columns={COLUMNS} rows={[]} statuses={[]} counts={{}} />
      </AntApp>,
    );
    expect(screen.getByText("暂无数据")).toBeInTheDocument();
    expect(document.querySelector(".ant-table-tbody")).toBeNull();
  });

  it("提供 emptyState 时渲染角色化引导，而不是通用暂无数据", () => {
    render(
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={[]}
          statuses={[]}
          counts={{}}
          emptyState={{
            title: "数据等待对齐",
            description: "共享盘上的新版本还没有全部取到本机，先完成「数据对齐」。",
          }}
        />
      </AntApp>,
    );
    const empty = document.querySelector(".consolidation-empty") as HTMLElement;
    expect(empty).not.toBeNull();
    expect(empty).toHaveAttribute("role", "status");
    expect(screen.getByText("数据等待对齐")).toBeInTheDocument();
    expect(screen.getByText("共享盘上的新版本还没有全部取到本机，先完成「数据对齐」。")).toBeInTheDocument();
    expect(document.querySelector(".consolidation-empty-art")).not.toBeNull();
    expect(screen.queryByText("暂无数据")).toBeNull();
    expect(empty.querySelector("button")).toBeNull();
  });

  it("导出当前视图把查找与状态筛选后的全部行交给回调（不是当前页）", async () => {
    const user = userEvent.setup();
    const onExportView = vi.fn();
    render(
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={ROWS}
          statuses={STATUSES}
          counts={COUNTS}
          onExportView={onExportView}
        />
      </AntApp>,
    );

    // 先筛「合格」，再在结果里找「监护仪」→ 只剩 DI-002
    await user.click(screen.getByRole("button", { name: /合格/ }));
    await user.type(screen.getByLabelText("查找表格内容"), "监护仪");
    await user.click(screen.getByRole("button", { name: "查找" }));
    await user.click(screen.getByRole("button", { name: "导出当前视图" }));

    await waitFor(() => expect(onExportView).toHaveBeenCalledTimes(1));
    expect(onExportView).toHaveBeenCalledWith(COLUMNS, [["DI-002", "监护仪", "67890"]]);
  });

  it("导出当前视图把 MISSING 按界面显示写成「缺失」", async () => {
    const user = userEvent.setup();
    const onExportView = vi.fn();
    render(
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={[["DI-004", "MISSING", ""]]}
          statuses={["Incomplete"]}
          counts={{ Incomplete: 1 }}
          onExportView={onExportView}
        />
      </AntApp>,
    );

    await user.click(screen.getByRole("button", { name: "导出当前视图" }));
    await waitFor(() => expect(onExportView).toHaveBeenCalledTimes(1));
    expect(onExportView).toHaveBeenCalledWith(COLUMNS, [["DI-004", "缺失", ""]]);
  });

  it("没有可导出的行时导出按钮禁用", async () => {
    const user = userEvent.setup();
    const onExportView = vi.fn();
    render(
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={ROWS}
          statuses={STATUSES}
          counts={COUNTS}
          onExportView={onExportView}
        />
      </AntApp>,
    );

    await user.click(screen.getByRole("button", { name: /缺失/ }));
    await user.type(screen.getByLabelText("查找表格内容"), "不存在");
    await user.click(screen.getByRole("button", { name: "查找" }));
    const button = screen.getByRole("button", { name: "导出当前视图" });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(onExportView).not.toHaveBeenCalled();
  });

  it("出现冲突时补一个冲突片", () => {
    render(
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={ROWS}
          statuses={STATUSES}
          counts={{ ...COUNTS, Conflict: 3 }}
        />
      </AntApp>,
    );
    expect(screen.getByRole("button", { name: /^冲突\s*3$/ }).textContent).toContain("3");
  });
});

// 冲突单元格的标记（AGENTS.md §11 第 5 步）：只有带提示的格套 .cell-conflict，
// 提示用结构化 Tooltip（来源/键/列 + 候选值表格）；没有提示的格在运行时实际是 null。
const CONFLICT_CELL: app.ConflictCell = {
  source: "UDI团队信息",
  key: "000MAT-001+DI-001",
  column: "Product Name",
  candidates: ["10", "999"],
};

// Wails 把 nil *ConflictCell 序列化成 null，测试要覆盖这种真实运行时数据。
const NULL_CONFLICTS: (app.ConflictCell | null)[][] = [
  [null, null, CONFLICT_CELL, null],
  [null, null, null, null],
];

describe("数据整合结果表的冲突单元格", () => {
  const renderWithConflicts = () =>
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["status", ...COLUMNS]}
          rows={[
            ["Conflict", "DI-001", "超声探头", "12345"],
            ["Incomplete", "DI-002", "MISSING", ""],
          ]}
          statuses={["Conflict", "Incomplete"]}
          counts={{ Ready: 0, Incomplete: 1, Duplicate: 0, Conflict: 1 }}
          conflicts={NULL_CONFLICTS as app.ConflictCell[][]}
        />
      </AntApp>,
    );

  it("只标记有提示的格", () => {
    renderWithConflicts();

    const marked = document.querySelectorAll(".cell-conflict");
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent("超声探头");
  });

  it("鼠标停上去立刻出结构化提示（来源/键/列 + 候选值表格）", async () => {
    const user = userEvent.setup();
    renderWithConflicts();

    await user.hover(document.querySelector(".cell-conflict") as HTMLElement);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("UDI团队信息");
    expect(tooltip).toHaveTextContent("000MAT-001+DI-001");
    expect(tooltip).toHaveTextContent("Product Name");
    expect(tooltip).toHaveTextContent("10");
    expect(tooltip).toHaveTextContent("999");
  });

  it("缺失格显示小号「缺失」标记，不套冲突样式", () => {
    renderWithConflicts();

    const missing = document.querySelectorAll(".cell-missing");
    expect(missing).toHaveLength(1);
    expect(missing[0]).toHaveTextContent("缺失");
    expect(missing[0]).not.toHaveClass("cell-conflict");
  });

  it("不传 conflicts（老调用方）时照常渲染，一个冲突标记都没有", () => {
    renderPanel();
    expect(document.querySelectorAll(".cell-conflict")).toHaveLength(0);
  });
});

// 状态列：真实数据固定首列，预览/旧调用方可能把它放在任意位置；表格统一挪到最左，
// 用中文胶囊显示，导出当前视图也跟随这个显示顺序与显示值。
describe("数据整合结果表的状态列", () => {
  it("状态列即使排在最后，也移到首列并显示中文胶囊", () => {
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["Primary DI", "status"]}
          rows={[["DI-001", "Incomplete"]]}
          statuses={["Incomplete"]}
          counts={{ Incomplete: 1 }}
        />
      </AntApp>,
    );

    const headers = Array.from(document.querySelectorAll(".ant-table-thead th")).map(
      (node) => node.textContent?.trim(),
    );
    expect(headers[0]).toBe("状态");
    const firstCell = document.querySelector(".result-row td");
    expect(firstCell).toHaveTextContent("缺失");
    expect(firstCell?.querySelector(".result-status-Incomplete")).not.toBeNull();
    expect(document.querySelector(".result-row")?.textContent).not.toContain("Incomplete");
  });

  it("导出当前视图时状态列在最左，值也翻译成中文", async () => {
    const user = userEvent.setup();
    const onExport = vi.fn();
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["Primary DI", "status"]}
          rows={[["DI-001", "Incomplete"]]}
          statuses={["Incomplete"]}
          counts={{ Incomplete: 1 }}
          onExportView={onExport}
        />
      </AntApp>,
    );

    await user.click(screen.getByRole("button", { name: "导出当前视图" }));
    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith(["状态", "Primary DI"], [["缺失", "DI-001"]]);
    });
  });
});

// 状态筛选片：出现冲突时是 4 个（最小窗口也要放得下，见 Go 契约里的宽度核算），
// 每个片悬停要说清「这个状态意味着什么」。
describe("数据整合结果表的状态筛选片", () => {
  const renderWithFourChips = () =>
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["status", ...COLUMNS]}
          rows={[["Conflict", "DI-001", "超声探头", "12345"]]}
          statuses={["Conflict"]}
          counts={{ Ready: 0, Incomplete: 1, Duplicate: 0, Conflict: 12 }}
        />
      </AntApp>,
    );

  it("四个状态片都在（冲突片不因宽度被丢掉）", () => {
    renderWithFourChips();
    const chips = Array.from(document.querySelectorAll(".status-chip"));
    expect(chips).toHaveLength(4);
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "合格 0",
      "缺失 1",
      "重复 0",
      "冲突 12",
    ]);
    // Tooltip 直接挂在片上（不加包裹元素），否则 grid 轨道会被多套一层、等宽口径就守不住了
    for (const chip of chips) {
      expect(chip.parentElement?.classList.contains("status-chips")).toBe(true);
    }
  });

  it("悬停每个片给出该状态的含义（不是只说「只看…」）", async () => {
    const user = userEvent.setup();
    renderWithFourChips();

    const conflictChip = Array.from(document.querySelectorAll(".status-chip")).find((chip) =>
      (chip.textContent ?? "").includes("冲突"),
    ) as HTMLElement;
    await user.hover(conflictChip);
    expect(await screen.findByText(/同一键的多条来源记录内容不一致/)).toBeInTheDocument();

    await user.hover(screen.getByRole("button", { name: /缺失/ }));
    expect(await screen.findByText(/有必填（或按条件必填）的单元格为空/)).toBeInTheDocument();

    await user.hover(screen.getByRole("button", { name: /合格/ }));
    expect(await screen.findByText(/只有合格行会写进导出文件/)).toBeInTheDocument();
  });
});

// 大批量行的分页行为：数据量大时表格卡顿的根因是"一次渲染全部行"，
// 所以这里固定：默认 100 行/页、可切 50/100/200/500、翻页只换当前页的行。
const BIG_ROWS = Array.from({ length: 250 }, (_, index) => [
  `DI-${String(index + 1).padStart(3, "0")}`,
  `产品 ${index + 1}`,
  String(10000 + index),
]);
const BIG_STATUSES = BIG_ROWS.map(() => "Ready");

// 与 main.tsx 一致：真实应用用中文 locale，分页按钮标题才是「上一页 / 下一页」
const renderBigPanel = () =>
  render(
    <ConfigProvider locale={zhCN}>
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={BIG_ROWS}
          statuses={BIG_STATUSES}
          counts={{ Ready: BIG_ROWS.length, Incomplete: 0, Duplicate: 0 }}
        />
      </AntApp>
    </ConfigProvider>,
  );

const renderedRowCount = () =>
  document.querySelectorAll(".ant-table-tbody .ant-table-row").length;

describe("数据整合结果表的分页", () => {
  it("默认只渲染 100 行（不是全部 250 行）", () => {
    renderBigPanel();
    expect(DEFAULT_PAGE_SIZE).toBe(100);
    expect(renderedRowCount()).toBe(100);
  });

  it("分页器给出总行数，并提供 50/100/200/500 四个每页行数选项", () => {
    renderBigPanel();
    expect(screen.getByText("共 250 行")).toBeTruthy();
    const options = PAGE_SIZE_OPTIONS;
    expect(options).toEqual([50, 100, 200, 500]);
    // antd 的分页器默认可切换每页行数（下拉里就是这四个选项）
    const sizeChanger = document.querySelector(".ant-pagination-options");
    expect(sizeChanger).toBeTruthy();
  });

  it("点「下一页」翻到第二页，只渲染这一页的行", async () => {
    const user = userEvent.setup();
    renderBigPanel();
    expect(visibleCells()[0]).toContain("DI-001");

    await user.click(screen.getByTitle("下一页"));
    const cells = visibleCells();
    expect(cells[0]).toContain("DI-101");
    expect(renderedRowCount()).toBe(100);
    // 最后一页只有 50 行
    await user.click(screen.getByTitle("下一页"));
    expect(visibleCells()[0]).toContain("DI-201");
    expect(renderedRowCount()).toBe(50);
  });

  it("点「上一页」能翻回去", async () => {
    const user = userEvent.setup();
    renderBigPanel();
    await user.click(screen.getByTitle("下一页"));
    expect(visibleCells()[0]).toContain("DI-101");
    await user.click(screen.getByTitle("上一页"));
    expect(visibleCells()[0]).toContain("DI-001");
  });

  it("查找会回到第一页（不会停在越界的空页上）", async () => {
    const user = userEvent.setup();
    renderBigPanel();
    await user.click(screen.getByTitle("下一页"));
    expect(visibleCells()[0]).toContain("DI-101");

    await user.type(screen.getByLabelText("查找表格内容"), "DI-001");
    await user.click(screen.getByRole("button", { name: "查找" }));
    const cells = visibleCells();
    expect(cells.length).toBeGreaterThan(0);
    expect(cells[0]).toContain("DI-001");
    expect(screen.getByText("共 1 行")).toBeTruthy();
  });

  it("查找框与三个筛选片在同一行（查找在左、筛选在右）", () => {
    renderBigPanel();
    const toolbar = document.querySelector(".table-toolbar");
    expect(toolbar).toBeTruthy();
    // 同一行里既有查找框、也有状态筛选片，且查找框排在筛选片前面
    const search = toolbar?.querySelector(".table-search");
    const strip = toolbar?.querySelector(".status-strip");
    expect(search).toBeTruthy();
    expect(strip).toBeTruthy();
    expect(toolbar?.querySelectorAll(".status-chip").length).toBe(3);
    expect(
      search!.compareDocumentPosition(strip!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});

describe("只读（没有整合权限）", () => {
  it("数据窗口顶部显示只读说明", () => {
    renderPanel(true);
    expect(
      screen.getByText("当前身份没有整合权限：这里只能查看，不能整合或导出。"),
    ).toBeInTheDocument();
  });

  it("有整合权限时不显示只读说明", () => {
    renderPanel(false);
    expect(screen.queryByText(/这里只能查看/)).toBeNull();
  });
});

describe("冲突的定位", () => {
  const renderWithConflict = () =>
    render(
      <AntApp>
        <ConsolidationPanel
          columns={["status", ...COLUMNS]}
          rows={[
            ["Ready", "DI-001", "超声探头", "12345"],
            ["Conflict", "DI-002", "监护仪", "999"],
          ]}
          statuses={["Ready", "Conflict"]}
          counts={{ Ready: 1, Incomplete: 0, Duplicate: 0, Conflict: 1 }}
          conflicts={[
            [null, null, null, null],
            [null, null, CONFLICT_CELL, null],
          ] as app.ConflictCell[][]}
        />
      </AntApp>,
    );

  it("冲突所在的列表头有小圆点", () => {
    renderWithConflict();
    // sticky 表头会渲染一份克隆，所以圆点至少一个
    expect(document.querySelectorAll(".conflict-dot").length).toBeGreaterThanOrEqual(1);
    // 冲突列是 Product Name（第二列）：它的表头（含 sticky 克隆）应当带圆点
    const headers = Array.from(document.querySelectorAll("th")).filter((th) =>
      (th.textContent ?? "").includes("Product Name"),
    );
    expect(headers.some((th) => th.querySelector(".conflict-dot") !== null)).toBe(true);
  });
});

// 记录导出从左侧模块列表移到底部：通过 recordExport prop 放进 ConsolidationPanel 的分页行左侧。
describe("记录导出", () => {
  it("RecordExportPanel 的按钮显示「导出」两个字", () => {
    render(
      <AntApp>
        <RecordExportPanel start="" end="" onStartChange={() => {}} onEndChange={() => {}} onReview={() => {}} />
      </AntApp>,
    );
    expect(screen.getByRole("button", { name: "导出" })).toBeInTheDocument();
  });

  it("RecordExportPanel 点击导出按钮触发 onReview", async () => {
    const user = userEvent.setup();
    const onReview = vi.fn();
    render(
      <AntApp>
        <RecordExportPanel start="" end="" onStartChange={() => {}} onEndChange={() => {}} onReview={onReview} />
      </AntApp>,
    );
    await user.click(screen.getByRole("button", { name: "导出" }));
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  it("ConsolidationPanel 把 recordExport 渲染在分页行左侧", () => {
    render(
      <AntApp>
        <ConsolidationPanel
          columns={COLUMNS}
          rows={ROWS}
          statuses={STATUSES}
          counts={COUNTS}
          recordExport={<div data-testid="record-export">记录导出</div>}
        />
      </AntApp>,
    );
    const pager = document.querySelector(".table-pager");
    expect(pager).toBeTruthy();
    expect(pager?.querySelector('[data-testid="record-export"]')).toBeInTheDocument();
  });

  it("没有提供 recordExport 时，分页行仍然保留（不占新高度）", () => {
    renderPanel();
    expect(document.querySelector(".table-pager")).toBeTruthy();
  });
});
