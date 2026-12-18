# Changelog

All notable changes to **ApolloMarkdown** will be documented in this file.

## [2.3.1] - 2026-12-18

### EGM 全面独立审计修复与工程门禁加固

#### 数据持久性与状态可靠性（P0 / P1）
- **关窗与自动保存保护**：修复自动保存模式下关闭存在冲突或保存失败标签忽略 `saveTab` 返回值导致丢失修改的问题；重构 `close-request` 为“先逐一确认所有脏标签、后统一清理关闭”的两阶段缓冲流程，并确保 `close-others` / `close-all` 遇取消即中止。
- **定时器与状态竞态清零**：抽离 `clearDocTimers` 统一清理草稿与自动保存定时器，消除保存/重载/另存间的数据回写竞态；增加并发打开去重锁与 `tabsRef` 同步维护；修复 `checkExternalChanges` 与 `saveTab` 竞态及 `StrictMode` 启动检查。
- **导航与编辑同步修复**：修复 `edit` 模式切换标签遗留旧大纲/进度、历史导航栈（`< >`）重开与删改错乱、全局搜索跳转 `160ms` 时序失效，以及 `EditorPane` 切换标签缓存恢复覆盖主题/字号/行号配置和重载污染撤销栈的问题。

#### 多格式导出与渲染管线（P0 / P1）
- **暗色导出与大文档支持**：为导出 HTML 注入 `data-dark` 与 `color-scheme` 修复暗色主题 Callout 与代码高亮配色；PDF/PNG 导出与打印改用 `0o600` 临时文件 `loadFile` 与独立 `partition` 隔离，彻底解除 `data:text/html` URL 2 MB 长度上限。
- **导出保真度与渲染竞态**：补充 Front Matter 卡片导出、远程图片占位降级、Word 嵌套列表缩进/Callout 分段/`Code` 样式与大图缩放；修复 `renderMarkdownIncremental` 异步增强竞态、Mermaid 并发初始化冲突、`scroll-smooth` 滚动同步互搏与 `content-visibility: auto` 导致的定位与截图截断。

#### 安全边界、跨平台与工程门禁（P0 / P1 / P2）
- **IPC 与文件系统安全闭环**：下线 `openDialog` / `browse` / `selectEntry` / `cancelPicker` / `listFolder` / `drafts` 废弃接口；加固 `saveDraft`/`restoreDraft` 路径授权与 `settings` Schema 校验；单文件打开改为 `fileImageBases` 隔离不再污染整个父目录 `roots`；拦截 UNC 路径与符号链接逃逸，支持 APFS/NTFS 纯大小写重命名与 Windows 路径大小写去重。
- **静态检查、CI 与回归测试**：ESLint 与 TypeScript 检查扩展至 `desktop/*.cjs` 与 `tests/*.ts`；新增 `.github/workflows/ci.yml`（macOS/Windows 双矩阵 PR 门禁）；锁定核心构建依赖并扩充回归单测（6 文件 29 用例）。

---

## [2.3.0] - 2026-12-15

### 排版精修、可交互面包屑导航与悬浮胶囊工具栏

#### 正文排版精修（P0）
- **标题与留白**：移除 `H1` 底部边框横线并调整字号阶梯与垂直节奏，阅读视野更通透。
- **极简引用块**：`.prose blockquote` 改用无底色透明背景配合左侧 `3px` 圆角短竖条，与 `.callout` 告警卡片清晰区隔。
- **列表与表格网格**：无序列表圆点（`::marker`）着主题强调色，有序列表启用等宽数字；表格补全极细列间纵线、柔和表头与表格内行内代码胶囊，并放宽第 2 列强制不换行以减少窄屏横向滚动。

#### 可交互面包屑、浏览历史与极简底栏（P1）
- **顶部可交互面包屑导航**：新增 `src/components/BreadcrumbBar.tsx` 与 `src/lib/breadcrumb.ts`，支持点击目录段/文档段下拉切换同目录与子目录 Markdown 文件，点击末尾章节段一键弹出本文大纲快速跳转。
- **文档浏览历史栈**：顶栏左侧新增 `< >` 后退/前进按钮组（支持 `Option/Alt + ← / →` 快捷键，支持跨标签页与已关闭文档自动重开）；顶栏右侧工具图标收拢进统一胶囊组。
- **阅读区与底栏降噪**：移除正文顶部静态眉行；底部状态栏精简为 `24px`，仅保留保存态指示点（含冲突操作）与进度/字数/阅读时长统计。

#### 悬浮胶囊编辑格式栏（P1.5）
- **分组胶囊工具栏**：重构 `EditorPane.tsx` 顶部格式条为 5 组圆角胶囊——动态跟随光标行的 `正文 / 标题 1–4` 下拉、`B / I / S / 行内代码`、链接、列表下拉（无序/有序/任务列表）以及 `+` 插入菜单（表格、引用块、代码块、插入图片、分割线）。

#### 关键修复与测试防回归
- **修复主进程启动 `SyntaxError`**：将 `desktop/main.cjs` 中的 `WIKI_SKIP_DIRS` 常量声明移出 `handlers` 对象字面量至顶层作用域。
- **测试补齐**：在 `tests/ipc-contract.test.ts` 中增加全部 `desktop/*.cjs` CommonJS 语法解析守卫；新增 `tests/breadcrumb.test.ts` 覆盖面包屑路径分段与文件筛选逻辑。

---

## [2.2.3] - 2026-12-13

### 新特性完善、关键缺陷修复与测试补齐

#### 新特性交付
- **YAML Front Matter 信息卡**：阅读区自动解析并渲染 `title`、`author`、`date`、`status`、`description`、`tags` 头部元信息卡片，并自动剥离正文中的 Front Matter 块。
- **搜索片段高亮与跳转联动**：全局工作区搜索结果片段直接高亮关键词；点击结果跳转后自动切至当前文档搜索并高亮正文匹配项。
- **外观面板一键重置与自定义图片目录**：外观面板新增「重置」恢复默认排版与主题；偏好设置支持自定义图片保存子目录（默认 `assets/`，可选 `images/`、`.assets/` 或自定义名称）。
- **Wiki 双向链接（`[[WikiLink]]`）**：支持 `[[DocName]]` 与 `[[DocName|Alias]]` 语法，按同目录优先、工作区递归兜底解析打开。

#### 关键修复与安全加固
- **修复 Word（`.docx`）导出崩溃**：修正 `desktop/exports.cjs` 中 `wordBodyFont` 作用域错误导致的 `ReferenceError`。
- **修复 `[[WikiLink]]` 阅读态点击失效与嵌套解析**：`markdown.ts` 改用 `href="#"` + `data-target` 与 `ReaderPane` 点击优先分流，避免 `DOMPurify` 剥离自定义协议；在 `desktop/preload.cjs` 白名单注册 `resolveWikiLink`；并在 `resolveWikiLink` 中支持 `[[sub/Doc]]` 相对子路径安全解析。
- **修正 Front Matter 文档行号偏移**：为 `parseMarkdownBlocks` 增加 Front Matter 行数偏移计算，保证大纲跳转、对照分屏双向滚动联动与搜索跳转行号与源码一致；并收紧 `---` 结束符行边界校验。
- **加固 `resolveWikiLink` 与图片目录校验**：`resolveWikiLink` 补充前置路径授权检查、空字节/反斜杠/`..` 逃逸拦截、最大 5 层递归深度限制及 `node_modules`/`.git`/`assets` 等目录跳过；`files.cjs` 抽离 `sanitizeImageFolder` 并同步应用到 `transferDocument`。
- **清理 Lint 门禁与性能优化**：移除 `AppearancePopover.tsx` 未使用导入；优化 `ReaderPane.tsx` 搜索高亮 `useEffect` 依赖避免破坏防抖；修复 `toggleTaskCheckboxInMarkdown` 代码围栏闭合长度校验；为窗口聚焦外部变更检测增加 2.5 秒节流；将 `mermaidCache` 升级为原生 `Map` LRU 淘汰。
- **测试覆盖扩展**：新增 `tests/exports.test.ts` 与 `tests/ipc-contract.test.ts`（守卫渲染进程 ↔ `preload.cjs` ↔ `main.cjs` IPC 契约一致性），并扩展 `tests/markdown.test.ts` 与 `tests/files.test.ts`（涵盖 `makeWord`、Front Matter 解析/行号、围栏长度、`[[WikiLink]]` 分词及 `imageFolder` 安全清洗）。

---

## [2.2.2] - 2026-12-04

### 专项复核问题清零与工程化基建

#### 启动、发布链路与工程基建
- **MIT 开源授权与质量门禁**：新增根级 `LICENSE`（MIT）与 `package.json` 授权声明；接入 ESLint（`npm run lint`）与 Vitest 核心单元测试（`npm run test`，覆盖 `files.cjs`、`links.cjs`、`markdown.ts` 与 `platform.ts`）。
- **幂等启动（`N1`）**：`desktop/main.cjs` 的 `bootstrap` 改用 `[...pendingFiles]` 只读返回，消除 StrictMode 或窗口重载二次挂载静默丢弃命令行传入文档的问题。
- **发布溯源与构建环境守卫（`N2`）**：锁定 `.github/workflows/release-win.yml` 仅在推送 `v*` 标签且通过 `package.json` 版本校验后上传 Release，并在 CI 中门禁 `lint` 与 `test`；`build:web` 显式指定 `--mode production` 防止外壳环境变量污染生产产物。

#### 导出保真与跨平台交互体验
- **导出链路全面补强（`D1`–`D4`）**：导出样式改为自动采集全部运行时 CSS 自定义变量（修复丢失 `--code-font` 与 `--md-line-strong`）；Word 导出新增表格对齐（左/中/右）、表头自动加粗及任务列表复选框（`☑` / `☐`）保留；Mermaid 转 PNG 按当前纸面底色填充，消除深色主题下的白方块。
- **目录与弹窗交互修复（`N3`、`N4`、`D5`）**：为 `OutlinePane` 补充文档级 `key` 彻底隔离跨文档折叠状态；全局快捷键屏蔽弹窗输入框与输入法组字期间的标签切换穿透；`LightboxModal` 改用原生 `{ passive: false }` 滚轮监听确保 `Ctrl/Cmd + 滚轮` 缩放不触发背景滚动。
- **平台化快捷键文案与代码洁净度（`N5`、`N7`、`N8`、`P1-4`）**：新增 `platform.ts` 在 Windows 上统一展示 `Ctrl / Alt` 快捷键提示；移除 `markdown.ts` 模块级 `activeHeadingId` 全局变量；补全后台错误提示、侧栏/分屏拖拽 `pointercancel` 与卸载清理，并移除冗余类型与死字段。

---

## [2.2.1] - 2026-12-03

### 本文目录优化、Windows 支持与核心缺陷修复

#### 本文目录（Outline）体验升级
- 修复长文档目录在 Flex 布局下条目被压缩裁切下半截文字的问题，恢复超长目录正常纵向滚动。
- 调整行高（`leading-[1.5]`）与字号阶梯，大章之间自动增加呼吸间距，并加入 H3/H4 左侧层级引导发丝线与克制的 `focus-visible` 焦点环。
- 新增大章折叠 / 展开与顶栏一键「折叠 / 展开全部章节」按钮；已折叠章节内包含当前阅读位置时保留柔和提示，`activeId` 变化时自动展开对应祖先并平滑滚动跟随。

#### Windows 构建与跨平台适配
- 新增多分辨率 `build/icon.ico`（16px–256px）及 `electron-builder` Windows（`x64` NSIS 安装版 + Portable 便携版）配置。
- 新增 GitHub Actions 自动构建发布工作流（`.github/workflows/release-win.yml`）。
- 补充 Windows 阅读/代码字体回退栈，以及 Word 导出 `Consolas` / `Microsoft YaHei` 跨平台字体适配。

#### 渲染管线、状态管理与安全性修复
- 修复表格对齐（`ta-left` / `ta-center` / `ta-right`）此前被净化规则剥离导致无效的问题。
- 升级 `Marked` 模块级单例、Keyed Diff 块复用，以及异步增强 `isStale` 跳过后清除 `blockKey` 强制重建。
- 修复重开已打开文件时未校验磁盘变更的问题；`checkExternalChanges` 改为并发检测并加入调用序号防竞态。
- 图片剪贴板/拖拽与选图 IPC 改传二进制 `Uint8Array`，消除大图序列化性能损耗。
- 将设置持久化与关标签副作用移出 `setState` updater；新增全局 `ErrorBoundary`、节流后台写错误提示、`QuickOpenModal` 长路径评分修正及 `LightboxModal` 二次 SVG 净化与 `Ctrl/Cmd` 滚轮缩放。

---

## [2.2.0] - 2026-11-27

### 静谧出版书房（Editorial Atelier）UI 正式重构

#### 出版级正文排版与阅读体验
- 重调 H1–H4 标题层级、字重与中文行高节奏，新增文档顶部元信息眉标与 `2px` 实时阅读进度发丝条。
- 升级引用块为书摘风排版；原生优化 GitHub 风格 Callouts（`NOTE` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION`）。
- 代码块升级为一体化语言顶栏（`.code-head`）+ 常驻轻态「复制代码」按钮 + 低饱和语法着色，不再遮挡首行代码。
- 表格包裹圆角容器（`.table-wrap`），首两列启用 `white-space: nowrap`，避免宽屏单栏下出现单字孤行换行。
- 欢迎空态页重构为左对齐「书房入口」，集成新建文档、打开工作区、打开文档与工作区文档速览列表。
- 底栏升级为精密书脚：全部数字启用 `tabular-nums` 等宽数字，实时展示当前章节面包屑与阅读进度%；无打开文档时自动隐藏右侧字数与时长统计，仅保留 `就绪 · 未打开文档`。

#### 纸面主题精校与外观面板
- 完整保留 7 套纸面主题与 7 种强调色解耦组合，精校 `night` / `midnight` 深色模式下的次级文字、发丝边界与代码块底色对比度。
- 外观浮层中的纸面色卡升级为带微缩侧栏与字行预览的卡片，深色浮层下浅色纸面同样一目了然。

#### 顶栏、专注模式、分屏与双侧栏精密化
- 42px 顶栏引入连续滑动模式分段指示器（阅读 / 编辑 / 对照）；无打开文档时目录按钮置为禁用非高亮态。
- 新增**专注阅读模式（Zen Mode，`⌥⌘Z`）**：一键收起左右双侧栏，并将顶栏与底栏淡化退隐至极低透明度，悬停或聚焦即刻恢复。
- 将对照模式的 `5px` 实心灰分屏杠重构为 `1px` 发丝线 + `11px` 隐形宽热区拖拽条；视口 `<= 1360px` 切入对照模式时自动收起右侧目录释放编辑与阅读空间。
- 左侧工作区文件树新增纵向 `1px` 缩进引导发丝线；右侧本文目录按 H1 / H2 / H3 区分字重与透明度阶梯。

---

## [2.1.0] - 2026-11-25

- 新增阅读版宽 4 档预设（居中 / 宽屏 / 超宽 / 平铺）与顶栏一键循环切换。
- 新增 GitHub 风格提示块、阅读态可勾选任务列表、图片与 Mermaid 流程图灯箱放大预览。
- 编辑区新增可开关行号槽与主题联动 Markdown 语法高亮；工作区支持子文件夹新建文档/子目录与文档重命名；支持 `⌘1–⌘9` 切标签与右键关闭其他/全部标签。
- 剥离构建期前端依赖，将 `app.asar` 从 181 MB 瘦身至 11 MB。

## [2.0.0] - 2026-11-25

- 基于 Electron 35 + React 19 + TypeScript + Tailwind CSS v4 + CodeMirror 6 完整重建工程。
- 重构侧栏工作区切换器、递归文件夹树与 `⌘P` 快速跳转。
- 新增 7 套纸面主题 × 7 种强调色 × 6 套阅读字体与块级增量 Diff 渲染、`mtime` 优先轻量冲突检测、单文档独立草稿持久化。
