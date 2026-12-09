# 选区多意图推荐 Demo · 稳定基线

## 目标
WPS 表格「选区多意图推荐」可交互 Demo：按选区内容推 L1/L2/L3 指令；画布内闭环完成计算/翻译/提取/分列/填表明细等；可对外分享验收。

## 约束
- 改动范围：`demo/selection-multi-intent/` → 同步 `demo/publish-github-pages/` → push Pages；资源 `?v=` cache-bust。
- 无侧栏链路（L1/L2/分列/画布置入）禁止改成跳侧栏；用户主动发送、侧栏已开等原有侧栏发送逻辑保留。
- 推荐点击禁止：打开侧栏、把选区/表头拼进侧栏输入框。
- 正式汇报 ste80；中文回复。

## 核心规则（推荐点击）
1. L1 计算 / L2 翻译·提取 → 任务结果面板（翻译可替换选区；提取写旁列用原文；计算可写下方/右侧/插公式）。
2. 分列 → 无预览，直接写旁列。
3. 其余（新建表格/做同款/填表明细/图表/美化/整理…）→ 置入圈选输入框，不直发。
入口：`adoptRecItem` / chip 点击；建表类统一 `placeRecIntoCanvasBar`。

## 选区与推荐
- shape：`empty_block` → 新建表格优先；`header_only` / `header_sparse` → 填表明细优先；密实明细不出建表类。
- 费用台账分区承载：金额求和、英文摘要翻译、联系信息提取、业务标签分列。
- 主表明细下 3 张空壳子表（仅表头+框线）：圈表头或整表推「填表明细」。
- 填表明细完整指令：粘贴内容或上传文件 → 按表头对齐列名 → 写入空白明细区，表头不变。

## 交互定稿
- 指令面板同锚点/同字号；‹ 回置顶列表；无大块留白跳动。
- 置入文案点击后黑字；hover 才灰预显；L1/L2 hover 不置入。
- 插入公式后选区框随列宽刷新（`etFitColWidth` + paintSel）。

## 发布与分享
- 源站：GitHub Pages（`publish-github-pages`）。
- 对外分享短链（抹姓名/仓库路径）：https://tinyurl.com/22dosttu  
  备用：https://v.gd/SNmk8Q 、https://clck.ru/3XPP5B  
- 中性域名（`*.netlify.app`）需 Netlify Drop/登录后部署；未完成则继续用短链。

## 验收标准
- [ ] 金额列→求和面板；英文摘要→真译+可替换；联系信息→原文提取可旁列；业务标签→分列直写旁列。
- [ ] 空壳子表表头/整表→「填表明细」；置入文案含粘贴/上传+对齐表头；不跳侧栏。
- [ ] 空白区→新建表格；密实明细无建表类。
- [ ] 推荐点击不进侧栏、不载选区进侧栏输入；发送类侧栏链路仍可用。
- [ ] ‹ 回列表；公式后绿框对齐；chip 点击黑字。
- [ ] 硬刷新后 `?v=` 指向本次资源；短链可打开当前 Demo。

## 关键路径
- 源：`demo/selection-multi-intent/`（主逻辑 `js/lui.js`，选区 `js/editors.js`，数据 `js/mock-files.js`）
- 发布：`demo/publish-github-pages/`
- Skill：`selection-demo-release`
