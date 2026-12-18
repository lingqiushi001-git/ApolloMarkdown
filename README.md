# ApolloMarkdown

> 界面退隐，文字成为唯一主角 — 本地优先的静谧出版书房级 Markdown 阅读与写作应用。

ApolloMarkdown 是一款基于 **Electron 35 + React 19 + TypeScript + Tailwind CSS v4 + CodeMirror 6** 构建的本地优先（Local-first）Markdown 桌面应用，专为长文阅读、技术写作与本地知识库管理打磨。

## 核心特性

- **静谧出版书房（Editorial Atelier）视觉体系**
  - **7 套纸面主题 × 7 种强调色解耦组合**：跟随系统、纯净白、暖纸色、护眼青、柔和灰、经典深色、深邃墨黑，精校深浅模式下的次级文字与发丝边界对比度；外观面板内置微缩侧栏与字行预览色卡。
  - **6 套中英文阅读字体 + 3 套代码/编辑字体**：无衬线、书卷宋体、优雅楷体、冬青黑体、柔和圆体、等宽排版；阅读字号与编辑区字号独立可调。
  - **4 档阅读版宽预设 + 自定义像素滑块**：居中（720px）/ 宽屏（960px）/ 超宽（1200px）/ 平铺（100%），支持顶栏一键循环切换。
- **出版级 Markdown 渲染与交互**
  - 优化 H1–H4 中文排版节奏与行高、书摘风引用块、GitHub 风格 Callouts（`NOTE` / `TIP` / `IMPORTANT` / `WARNING` / `CAUTION`）。
  - 代码块采用一体化语言顶栏 + 常驻轻态复制按钮 + 低饱和语法着色。
  - 圆角表格自动优化首两列不换行，消除宽屏单字孤行；支持 KaTeX 数学公式、Mermaid 流程图、图片与图表全屏灯箱缩放预览、阅读态可勾选任务列表。
  - **YAML Front Matter 与 `[[WikiLink]]` 双向链接**：自动解析并展示头部元信息卡片，支持 `[[Doc]]`、`[[sub/Doc|别名]]` 与 `[[Doc#章节]]` 快速跳转。
  - 顶部 `2px` 实时阅读进度发丝条、可交互面包屑导航（目录/同级文档下拉切换与章节快跳）及极简底栏（保存态指示点 + 字数与阅读进度%）。
- **高效本地工作区与专注写作**
  - 侧栏工作区切换器（最近工作区、固定工作区、递归子文件夹树带纵向 `1px` 缩进引导发丝线）、子文件夹新建文档/子目录、文档重命名、`⌘P` 模糊快开。
  - 顶栏连续滑动模式分段指示器（阅读 / 编辑 / 对照），后退/前进历史导航（`⌥←` / `⌥→`），`1px` 发丝分屏热区（双击恢复 50/50，视口 `<= 1360px` 切对照自动收起目录），双向行级滚动联动；编辑区内置分组悬浮胶囊格式工具栏。
  - **专注阅读模式（Zen Mode，`⌥⌘Z`）**：一键收起左右双侧栏并将顶栏/底栏淡化退隐，悬停即刻恢复。
- **严谨的本地文件安全与多格式导出**
  - 块级增量 Diff 渲染、`mtime` 优先轻量冲突检测、单文档独立原子草稿持久化、防符号链接劫持原子写入、关联图片按内容哈希归档。
  - 原生支持 **PDF / Word (`.docx`) / 单文件 HTML / PNG 长图 / 打印** 导出。

## 常用快捷键

> macOS 使用 `⌘ / ⌥`，Windows 使用 `Ctrl / Alt`。

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘N` | 新建 Markdown 文档 |
| `⌘O` / `⌘⇧O` | 打开本地文档 / 切换工作区文件夹 |
| `⌘P` | 工作区文档快速跳转 |
| `⌥←` / `⌥→` | 后退 / 前进文档浏览历史 |
| `⌘S` / `⌘⇧S` | 保存 / 另存为 |
| `⌘E` / `⌘⇧E` | 切换阅读与编辑 / 对照分屏 |
| `⌘\` / `⌘⇧L` | 收起或展开左侧工作区 / 右侧本文目录 |
| `⌥⌘Z` | 进入 / 退出专注阅读模式（Zen Mode） |
| `⌘F` / `⌘⇧F` | 当前文档查找 / 工作区全局检索 |
| `⌘1` – `⌘9` | 快速切换已打开标签页 |

## 开发与打包

```bash
npm ci
npm run dev        # 启动前端开发服务器
npm run lint       # ESLint 检查 src / desktop / tests
npm run typecheck  # TypeScript 类型检查
npm test           # 运行 Vitest 单元测试
npm run build:web  # TypeScript 类型检查 + Vite 生产构建
npm run build      # 打包 macOS Apple Silicon (.app)
npm run dist:win   # 打包 Windows x64 安装包（NSIS + Portable .exe）
```

### Windows 自动构建与发布（GitHub Actions）

- 仓库内置 [.github/workflows/ci.yml](.github/workflows/ci.yml)（PR 与 `main` 分支自动门禁）及 [.github/workflows/release-win.yml](.github/workflows/release-win.yml)：推送 `v*` 标签且通过 `package.json` 版本校验时，会在 `windows-latest` 环境自动编译并产出 `x64` 的 NSIS 安装包与 Portable 便携版 `.exe`，随后自动上传至对应 GitHub Release（手动 `workflow_dispatch` 仅构建产物 Artifact）。
