/* lui.js — 文内 LUI：划词菜单 / 对象悬浮菜单 / 区选小按钮 / 自由框选 / 双击 Ctrl·Cmd 唤起 /
   推荐 chips+渐进子推荐 / 过程面板 / 紫色高亮+决策条 / 任务沉淀进灵犀会话。
   四组件覆盖（PRD §4.1 五形态唤起）：
   - wps：划词菜单 / 图片对象菜单 / 表格区选小按钮 / 快捷键（全链路：文内改写+高亮+决策条）
   - et ：表格区选小按钮 / 快捷键（全链路：格级高亮+决策条）
   - wpp：对象悬浮菜单 / 缩略图整页入口 / 自由框选 / 快捷键（元素级高亮+决策条）
   - pdf：文本划词简化菜单 / 自由框选 / 快捷键（不改文内，剧本全走侧边栏交付）

   激活方式：Editors.render 末尾调 LUI.init(root, tab)；画布切 tab 全量重建，init 每次重新绑定。
   状态约定（随 tab.doc 走，切 tab 不丢）：
   - tab.doc.pendingAi   文内未决改动（editors.js 渲染时重建紫色高亮 .ai-diff）
   - tab.doc.luiDecision 决策条待决标志（true 时 init 恢复决策条）
   - tab.doc.luiCtx      上次改动区间（决策条「补充要求」再出输入框时复用）

   改这里：
   - 推荐 chips / 划词菜单快捷能力 → 下方 CHIPS / MENU_ITEMS / PDF_MENU_ITEMS 配置表
   - 剧本内容（步骤文案 / action） → mock/lui-scripts.js */
(function () {
  'use strict';

  var LUI = window.LUI = {};

  /* ══ 改这里：推荐 chips 配置（按 组件 × 场景 二维） ══
     一级为纯胶囊：点选把 prompt 置入输入框（可编辑），有 subs 的在其下方纵向列出二级推荐；
     二级点击 = 组合「prompt，子项」进输入框。chips 全程不直接发送，由用户点发送/Enter 执行。
     场景来自 Editors.getContext：selection(有选区，含表格单格划词) / cursor(光标) / table(内嵌表格) /
     image(图片) / toc(目录) / cells(et 区选) */
  var CHIPS = {
    wps: {
      selection: [
        { label: '搜索', prompt: '搜索这段文字的相关内容' },
        { label: '翻译', prompt: '翻译这段文字', subs: ['译成英文', '译成中文'] },
        { label: '润色', prompt: '润色这段文字', subs: ['更正式', '更口语', '精简'] },
        { label: '续写', prompt: '接着这段文字续写' },
      ],
      cursor: [
        { label: '批量修改', prompt: '批量修改这份文档' },
        { label: '排版美化', prompt: '美化这份文档的排版' },
        { label: '检查并修正文档', prompt: '检查并修正这份文档' },
        { label: '快速审阅文档', prompt: '快速审阅这份文档' },
        { label: '帮我改', prompt: '帮我改这份文档', subs: ['检查错别字', '精简内容', '调整语气'] },
      ],
      table: [ // 光标在文档内嵌表格中 / 选中表格
        { label: '美化表格', prompt: '美化这个表格', subs: ['改成三线表', '填充斑马纹'] },
        { label: '填写表格', prompt: '帮我填写这个表格' },
      ],
      image: [ // 点选图片占位块（均为交付类请求，剧本标 deliver:'sidebar'，直接拉侧边栏；prompt 即 label 以命中路由）
        { label: '编辑图片' },
        { label: '提取内容' },
        { label: '解释' },
      ],
      toc: [ // 点选目录块（PRD 4.2：光标在目录 → 更新目录）
        { label: '更新目录', prompt: '更新目录', subs: ['同步标题变化', '修正页码'] },
      ],
    },
    et: {
      cells: [], // 10 月需求按选区形态动态给推荐，见 chipsForContext
      chart: [
        { label: '美化图表样式', prompt: '美化图表样式' },
        { label: '调整图表内容', prompt: '调整图表内容' },
      ],
      cursor: [ // 单格 / 双击 Ctrl·Cmd
        { label: '快速建表', prompt: '快速建表' },
        { label: '数据清洗', prompt: '数据清洗' },
        { label: '分析数据', prompt: '分析数据' },
      ],
    },
    wpp: {
      elements: [ // 选中元素（形态②对象菜单 / ④自由框选命中）
        { label: '改写文案', prompt: '改写文案' },
        { label: '美化元素', prompt: '美化选中元素', subs: ['品牌强调色'] },
        { label: '解释' }, // 交付类，剧本 deliver:'sidebar'
      ],
      page: [ // 缩略图整页入口
        { label: '美化本页', prompt: '美化本页' },
        { label: '改写本页文案', prompt: '改写本页文案' },
        { label: '总结本页', prompt: '总结本页' }, // 交付类，deliver:'sidebar'
      ],
      cursor: [], // 无选中元素：无推荐（chips 区不渲染）
    },
    pdf: { // 阅读器不改文内：全部为交付类（deliver:'sidebar'，拉侧边栏承载）
      selection: [ // 文本划词
        { label: '翻译' }, { label: '解释' }, { label: '总结' },
      ],
      region: [ // 自由框选区域
        { label: '总结这个区域', prompt: '总结这个区域' },
        { label: '翻译' },
        { label: '提取文字', prompt: '提取文字' },
      ],
      page: [ // 整页入口（hover 页面右上 icon）
        { label: '总结本页', prompt: '总结本页' },
        { label: '翻译本页', prompt: '翻译' },
        { label: '提取文字', prompt: '提取文字' },
      ],
      cursor: [],
    },
  };

  /* ══ 改这里：划词菜单 AI 行快捷能力 ══
     点击直接按默认版本执行文内流程（翻译默认译成英文等，默认值在剧本侧配好）；只有「输入要求或提问」入口展开输入框 */
  var MENU_ITEMS = [
    { label: '搜索', send: '搜索：{sel}' },
    { label: '翻译', send: '翻译' },
    { label: '润色', send: '润色' },
    { label: '续写', send: '续写' },
  ];

  /* pdf 划词菜单：阅读器不出格式三行，单行 AI 行（「AI编辑」出输入框；直执行项全为交付类，拉侧边栏） */
  var PDF_MENU_ITEMS = [{ label: '翻译' }, { label: '解释' }, { label: '总结' }];

  /* 各组件画布锚点选择器（cur.docEl / fallbackCtx 用） */
  var DOC_SEL = { wps: '.wps-doc', et: '.et-grid-wrap', wpp: '.wpp-slide', pdf: '.pdf-doc' };
  var PAGE_SEL = { wps: '.wps-page', et: '.et-grid-wrap', wpp: '.wpp-slide', pdf: '.pdf-page' };

  /* 划词菜单格式行（改这里：图标用 icons.js 注册名；cmd 的 B/I/U 走 document.execCommand 真做，其余仅视觉） */
  var MENU_ROW1 = [
    { icon: 'copy', title: '复制' },
    { icon: 'paste', title: '粘贴', caret: true },
    'sep',
    { dd: 'Calibri (正文)' },   // 字体下拉（静态视觉）
    { dd: '五号' },             // 字号下拉（静态视觉）
    'sep',
    { icon: 'font_size_increase', title: '增大字号' },
    { icon: 'font_size_reduce', title: '减小字号' },
  ];
  var MENU_ROW2 = [
    { icon: 'cut', title: '剪切' },
    { icon: 'brush', title: '格式刷' },
    'sep',
    { icon: 'bold_wps', title: '加粗', cmd: 'bold' },
    { icon: 'italic', title: '斜体', cmd: 'italic' },
    { icon: 'underscore_wps', title: '下划线', cmd: 'underline' },
    'sep',
    { icon: 'highlight', title: '高亮', caret: true },
    { icon: 'color_font', title: '字体颜色', caret: true },
    { icon: 'line_spacing', title: '行距', caret: true },
    { icon: 'align_center', title: '对齐', caret: true },
  ];

  var DBL_KEY_GAP = 400; // 双击 Ctrl/Cmd 判定时长 ms（两次 keyup 间隔）
  var ET_ENTRY_SETTING = 'wps-ai-edit.et.quick-entry';
  var ET_SHORTCUT_SETTING = 'wps-ai-edit.et.double-control';

  /* ── 模块状态 ── */
  var cur = null;                              // 当前 { root, tab, editorMain, docEl }
  var menuEl = null, barEl = null;             // 浮层（position:fixed，挂 body）
  var objMenuEl = null, tblBtnEl = null;       // 图片对象菜单 / 表格区选小按钮（同挂 body）
  var liteRecEl = null;                        // icon 延展后的轻量推荐长条（与 icon 互斥）
  var liteHoldTimer = null;                    // 长条自动收回计时
  var litePaused = false;                      // 悬停长条时暂停收回
  var liteRemainMs = 0;                        // 暂停时剩余毫秒
  var liteHoldStartedAt = 0;
  var hasLiteOffered = false;                  // 本选区是否已主动延展过（收回后不再自动展）
  var lastLitePool = [];                       // 供收回后 hover tip 预览
  var lastEntryPos = null;                     // 轻量条/完整态共用：右下角锚点换算出的 left/top/width
  /* 锚点规则（现网图1）：选区外框右下角外侧
     - S0 icon：紧贴选区 right/bottom 外侧（略偏右下）
     - S1/S2：同一角点，面板右缘与 icon 右缘对齐，向左铺开、向下展开 */
  var hoverTipEl = null, settingsEl = null;    // 表格入口 hovertip / WPS AI 设置 mock
  var hoverTimer = null;
  var taskLayerEl = null;                       // L1 问数 / L2 翻译轻浮层
  var barCtx = null;
  var directResultCollapsed = false;            // 结果卡关闭后保留 AI 角标，不再次主动弹出
  var caretEl = null;                          // 光标态唤起时的闪烁光标标记（告诉用户从哪唤起）
  var panelEl = null, decisionEl = null;       // 挂 .editor-main 内
  var playing = null;                          // 进行中的文内任务 { id, stopped, askResolve }
  var keepSelRef = null;                       // 输入框激活期间包过 .lui-keep-sel 的 spans（getContext 产出，closeBar 时还原）
  var playSeq = 0;
  var bound = false;                           // 全局监听只绑一次
  var lastMod = { key: null, t: 0 };           // 双击 Ctrl/Cmd 判定

  function AU() { return window.Agent.utils; } // agent.js 的节奏参数/函数

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function storedOn(key) {
    try { return localStorage.getItem(key) !== 'off'; } catch (e) { return true; }
  }

  function storeOn(key, on) {
    try { localStorage.setItem(key, on ? 'on' : 'off'); } catch (e) {}
  }

  function etContextKey(ctx) {
    if (!ctx) return '';
    if (ctx.type === 'chart') return 'chart:' + (ctx.chartId || '');
    if (ctx.type === 'cells') return 'cells:' + (ctx.a1 || '');
    return 'cursor:' + (ctx.a1Start || '');
  }

  function cellAreaWithinRecommendScope(ctx) {
    if (!ctx || ctx.type !== 'cells') return false;
    var area = Math.max(1, (ctx.rows || 1) * (ctx.cols || 1));
    /* 主动推荐只处理端侧可快速判断的小选区。整表、复杂大块统一由 AI 角标承接。 */
    return ctx.selectionType !== 'sheet' &&
      area <= 500 && (ctx.rows || 1) <= 200 && (ctx.cols || 1) <= 20;
  }

  function dateLikeText(value) {
    var s = String(value || '').trim();
    return /^\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}$/.test(s) ||
      /^\d{4}年\d{1,2}月\d{1,2}日?$/.test(s) ||
      /^\d{1,2}月\d{1,2}日?$/.test(s);
  }

  function dateFormatSignature(value) {
    var s = String(value || '').trim();
    var separated = /^(\d{4})([\/.-])\d{1,2}\2\d{1,2}$/.exec(s);
    if (separated) return 'ymd-' + separated[2];
    if (/^\d{4}年\d{1,2}月\d{1,2}日?$/.test(s)) return 'ymd-cn';
    if (/^\d{1,2}月\d{1,2}日?$/.test(s)) return 'md-cn';
    return '';
  }

  function isIdentifierLike(value) {
    var s = String(value || '').trim();
    return /^[A-Z]{1,5}[-_]\d[\w-]*$/i.test(s) ||
      /^(?:INV|FY|PO|SKU|ID)[-_]?\d[\w-]*$/i.test(s) ||
      /^\+?\d[\d\s-]{6,}$/.test(s) ||
      /^https?:\/\//i.test(s) ||
      /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
  }

  function isForeignSentence(value) {
    var s = String(value || '').trim();
    if (!s || isIdentifierLike(s)) return false;
    var words = s.match(/[A-Za-z]{2,}/g) || [];
    return words.length >= 2 && /\s/.test(s);
  }

  function hasExactDuplicate(values) {
    var seen = {};
    return values.some(function (value) {
      if (!value) return false;
      if (seen[value]) return true;
      seen[value] = true;
      return false;
    });
  }

  function formatSignal(values) {
    var money = values.filter(function (value) { return /[¥￥$€]|元/.test(value); }).length;
    var percent = values.filter(function (value) { return /%$/.test(value); }).length;
    return {
      money: money >= 2 && money < values.length,
      percent: percent >= 2 && percent < values.length
    };
  }

  var EXTRACT_TARGETS = [
    { id: 'phone', label: '电话', header: /电话|手机|手机号/, regex: /(?:\+?86[-\s]?)?1[3-9](?:[-\s]?\d){9}/g },
    { id: 'email', label: '邮箱', header: /邮箱|邮件|email/i, regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig },
    { id: 'url', label: '网址', header: /网址|链接|url/i, regex: /https?:\/\/[^\s，,；;]+/ig }
  ];

  function headerTextForSelection(ctx) {
    if (!ctx || !ctx.range || !cur || !cur.tab || !cur.tab.doc) return '';
    var m = cur.tab.doc;
    var c = ctx.range.c1;
    var selectedFirst = String((m.cells && m.cells[String.fromCharCode(65 + c) + ctx.range.r1]) || '').trim();
    var headerCue = /日期|时间|金额|数量|单价|合计|电话|手机|邮箱|邮件|网址|链接|url|编号|订单|单据|发票|证件|身份证|邮编|工号|编码|城市|部门|标签|摘要|状态|联系人|名称/i;
    if (ctx.rows > 1 && headerCue.test(selectedFirst)) return selectedFirst;
    if (ctx.range.r1 > 1) {
      return String((m.cells && m.cells[String.fromCharCode(65 + c) + (ctx.range.r1 - 1)]) || '').trim();
    }
    return selectedFirst;
  }

  function extractTargetForContext(ctx) {
    if (!ctx || ctx.cols !== 1 || !cellAreaWithinRecommendScope(ctx)) return null;
    var header = headerTextForSelection(ctx);
    var target = EXTRACT_TARGETS.filter(function (x) { return x.header.test(header); })[0];
    if (!target) return null;
    var entries = liveCellEntries(ctx).filter(function (entry) {
      return !(ctx.hasHeader && entry.r === ctx.range.r1 && target.header.test(String(entry.text || '')));
    });
    if (entries.length < 2) return null;
    var results = [];
    for (var i = 0; i < entries.length; i++) {
      target.regex.lastIndex = 0;
      var matches = String(entries[i].text || '').match(target.regex) || [];
      if (matches.length !== 1) return null;
      results.push({ r: entries[i].r, c: entries[i].c, text: entries[i].text, line: matches[0].replace(/\s+/g, '') });
    }
    return { id: target.id, label: target.label, rows: results };
  }
  function hasClearExtractCue(ctx) {
    return !!extractTargetForContext(ctx);
  }

  function directTaskForContext(ctx) {
    if (!ctx || ctx.type !== 'cells' || !cellAreaWithinRecommendScope(ctx)) return null;
    var entries = liveCellEntries(ctx);
    if (entries.length < 2) return null;
    var area = Math.max(1, (ctx.rows || 1) * (ctx.cols || 1));
    if (entries.length !== area) return null;
    var values = entries.map(function (entry) { return String(entry.text || '').trim(); });
    if (values.some(function (value) { return !value; })) return null;
    var numericOnly = values.every(function (value) {
      return /^-?(?:\d+\.?\d*|\.\d+)$/.test(value);
    });
    var header = headerTextForSelection(ctx);
    var numericIdentifierHeader = /电话|手机|编号|订单|单据|发票|证件|身份证|邮编|工号|编码/.test(header);
    var hasLeadingZero = values.some(function (value) { return /^0\d+/.test(value); });
    if (numericOnly && !numericIdentifierHeader && !hasLeadingZero) {
      return { id: 'sum', title: '求和', layer: 'L1', intent: 'ask_calc' };
    }
    if (values.every(dateLikeText)) {
      var dateFormats = {};
      values.forEach(function (value) { dateFormats[dateFormatSignature(value)] = true; });
      if (Object.keys(dateFormats).length > 1) {
        return { id: 'date_format', title: '统一日期格式', layer: 'L1', intent: 'edit_date_format' };
      }
    }
    /* 外文整列是本期默认翻译方向；混合语言不自动出翻译结果。 */
    if (values.every(function (value) {
      return isForeignSentence(value) && !/[\u4e00-\u9fa5]/.test(value);
    })) {
      return { id: 'translate_zh', title: '翻译成中文', layer: 'L1', intent: 'translate_to_zh' };
    }
    /* 提取目标通常来自用户原始指令，不能仅凭选区内容唯一确定。
       电话、邮箱、网址等疑似字段统一进入 AI 输入框，不直接展示结果卡。 */
    return null;
  }

  /* 短指令库：短标题 + 完整任务句。只写「做什么/落到哪」，
     禁止「询问是否…」「先列出再执行」「可撤销」等实现口吻。 */
  var SHORT_CMDS = {
    tidy: { title: '整理数据', contentType: 'instruction', prompt: '整理选中区域：去掉多余空行空格，修正明显错位，保持原有业务含义不变。' },
    calc: { title: '计算分析', contentType: 'instruction', prompt: '对选中区域计算合计与平均值，并标出明显偏高或偏低的数值。' },
    beautify: { title: '美化表格', contentType: 'style', prompt: '美化选中区域：统一字体、边框与对齐，不改动单元格里的数据。' },
    create: { title: '新建表格', contentType: 'create_table', prompt: '在选区起点新建一张表，按需求生成列和示例内容。' },
    clone: { title: '做同款', contentType: 'create_table', prompt: '按已有表格结构，在选区起点生成一张同款表。' },
    chart: { title: '生成图表', contentType: 'instruction', prompt: '根据选中数据生成一张图表，放在选区附近。' },
    fill: { title: '填表明细', contentType: 'fill', prompt: '把粘贴内容或上传文件按选中表头自动对齐列名，填入表头下方空白明细区，表头保持不变。' },
    fill_down: { title: '向下填充', contentType: 'fill', prompt: '按上方已有内容的规律，向下填满选中区域内的空白单元格。' },
    seq_fill: { title: '序列填充', contentType: 'fill', prompt: '按选中区域已有的数字或日期规律继续填充序列。' },
    rename_hdr: { title: '改表头', contentType: 'instruction', prompt: '把选中表头改成更短、更好懂的名称，不改变各列原有含义。' },
    freeze: { title: '冻结首行', contentType: 'format', prompt: '冻结选中表头所在行，向下滚动时表头始终可见。' },
    header_style: { title: '强调表头', contentType: 'style', prompt: '把选中表头加粗并加上底色，下方数据样式保持不变。' },
    split_col: { title: '拆分列', contentType: 'instruction', prompt: '把选中列按逗号、竖线等分隔符拆成多列，并为新列写上表头。' },
    dedupe: { title: '去重', contentType: 'instruction', prompt: '找出选中列中的重复值，用底色标出重复行。' },
    fill_blank: { title: '填空值', contentType: 'fill', prompt: '为选中列的空白单元格补上合理内容，优先沿用上方同类值。' },
    highlight: { title: '条件高亮', contentType: 'format', prompt: '在选中列里高亮异常值和较大的数值，方便一眼看出重点。' },
    col_sum: { title: '本列汇总', contentType: 'instruction', prompt: '在选中列下方写出合计、平均值和计数。' },
    money_format: { title: '统一金额格式', contentType: 'format', prompt: '统一选中区域的金额格式，保留数值含义不变。' },
    percent_format: { title: '统一百分比格式', contentType: 'format', prompt: '统一选中区域的百分比格式，保留数值含义不变。' },
    insert_row: { title: '插同类行', contentType: 'instruction', prompt: '在选中行下方插入一行，列结构与本行相同，内容先留空。' },
    del_empty: { title: '删空行', contentType: 'instruction', prompt: '删除选中范围内的空白行，只保留有内容的行。' },
    row_to_col: { title: '行转列', contentType: 'instruction', prompt: '把选中行的内容转成一列字段列表。' },
    explain_fx: { title: '解释公式', contentType: 'instruction', prompt: '用白话说明选中单元格公式在算什么，以及用到了哪些单元格。' },
    check_fx: { title: '查公式错', contentType: 'instruction', prompt: '检查选中区域里的公式，找出算错、引用不一致的地方并列出问题。' },
    fix_fx: { title: '统一公式', contentType: 'instruction', prompt: '把选中区域里同类公式改成同一套写法，并填充到数据末行。' },
    fx_to_val: { title: '转成数值', contentType: 'instruction', prompt: '把选中公式变成纯数值结果，显示内容保持不变。' },
    to_num: { title: '转成数字', contentType: 'instruction', prompt: '把选中单元格里的文本数字、货币、百分号转成可计算的数字。' },
    translate: { title: '翻译', contentType: 'instruction', prompt: '把选中文本译成英文；若已是英文则译成中文，专有名词保持原样。' },
    batch_edit: { title: '批量修改', contentType: 'instruction', prompt: '按同一规则批量修改选中内容，例如统一替换、去掉前缀或改年份。' },
    merge_cells: { title: '合并单元格', contentType: 'instruction', prompt: '合并选中单元格并居中，保留左上角的文字。' },
    extract: { title: '提取文字', contentType: 'instruction', layer: 'L2', prompt: '提取选中单元格中的文字。' },
    classify: { title: '分类标注', contentType: 'instruction', prompt: '按内容给选中列分类，并在旁列写入类别标签。' },
    pivot: { title: '做汇总', contentType: 'instruction', prompt: '按科目或部门汇总选中数据，给出合计与占比。' },
    sort_filter: { title: '排序筛选', contentType: 'instruction', prompt: '为选中数据开启筛选，并按金额从高到低排序。' }
  };

  /* 规则层标准意图库：id 稳定；prompt 与 SHORT 同为可执行任务句。 */
  var RULE_CMDS = {
    sum: { title: '求和', layer: 'L1', intent: 'ask_calc', prompt: '计算选中区域的求和结果。' },
    avg: { title: '平均值', layer: 'L1', intent: 'ask_calc_avg', prompt: '计算选中区域的平均值。' },
    total: { title: '合计', layer: 'L1', intent: 'ask_view', prompt: '计算选中区域的合计。' },
    sum_view: { title: '仅告知合计', layer: 'L1', intent: 'ask_view', prompt: '计算选中区域合计，只告诉我结果，不要改表格。' },
    analyze: { title: '汇总分析', layer: 'L3', intent: 'ask_analyze', prompt: '按分类汇总选中数据，计算合计和占比，并给出简要结论。' },
    fill_down: { title: '向下填充', layer: 'L3', intent: 'fill_cells', prompt: '按上方已有内容的规律，向下填满选中区域内的空白单元格。' },
    fill_seq: { title: '填充序号', layer: 'L3', intent: 'fill_cells_seq', prompt: '在选中区域按顺序填入序号。' },
    fill_blank: { title: '填充空白', layer: 'L3', intent: 'fill_cells_blank', prompt: '为选中区域的空白单元格补上合理内容，优先沿用上方同类值。' },
    translate: { title: '翻译', layer: 'L2', intent: 'edit_text_translate', prompt: '把选中文本译成英文；若已是英文则译成中文，专有名词保持原样。' },
    translate_zh: { title: '译成中文', layer: 'L2', intent: 'edit_text_translate_zh', prompt: '把选中文本翻译成中文，专有名词保持原样。' },
    translate_en: { title: '译成英文', layer: 'L2', intent: 'edit_text_translate_en', prompt: '把选中文本翻译成英文，专有名词保持原样。' },
    polish: { title: '完善文案', layer: 'L3', intent: 'edit_text_polish', prompt: '在保持原意的前提下，把选中文案写得更完整通顺，并写回选区。' },
    merge: { title: '合并单元格', intent: 'edit_struct', prompt: '合并选中单元格并居中，保留左上角的文字。' },
    center_span: { title: '跨列居中', intent: 'edit_struct', prompt: '把选中区域做跨列居中，文字内容不要改。' },
    mark_red: { title: '条件标色', layer: 'L3', intent: 'edit_style_mark', prompt: '把选中区域里大于平均值的数值标成红色。' },
    beautify: { title: '美化表格', intent: 'edit_style', prompt: '美化选中区域：统一字体、边框与对齐，不改动单元格里的数据。' },
    unhide: { title: '取消隐藏', intent: 'edit_style', prompt: '取消选中范围内被隐藏的行或列，让内容重新显示。' },
    row_height: { title: '调节行距', intent: 'edit_style', prompt: '按内容多少调节选中区域行高，让文字完整显示。' },
    tidy: { title: '整理数据', intent: 'tidy', prompt: '整理选中区域：去掉多余空行空格，修正明显错位，保持原有业务含义不变。' },
    sort: { title: '排序', layer: 'L3', intent: 'tidy_sort', prompt: '按选中列排序，让数据按从高到低或字母顺序排列。' },
    batch: { title: '批量修改', layer: 'L3', intent: 'tidy_batch', prompt: '按同一规则批量修改选中内容，例如统一替换、去掉前缀或改年份。' },
    to_num: { title: '转为数字', layer: 'L3', intent: 'edit_value', prompt: '把选中单元格里的文本数字转成可计算的数字，显示样式尽量保持不变。' },
    extract: { title: '提取文字', layer: 'L2', intent: 'edit_text_extract', prompt: '提取选中单元格中的文字。' },
    split: { title: '分列', layer: 'L3', intent: 'edit_struct_split', prompt: '把选中列按逗号、竖线等分隔符拆成多列，原列内容保持不动。' },
    dedupe: { title: '去重', layer: 'L3', intent: 'tidy_dedupe', prompt: '找出选中列中的重复值，用底色标出重复行。' },
    fill_form: { title: '填表明细', layer: 'L3', intent: 'build_fill', prompt: '把粘贴内容或上传文件按选中表头自动对齐列名，填入表头下方空白明细区，表头保持不变。' },
    create: { title: '新建表格', layer: 'L3', intent: 'build_table_create', prompt: '在选区起点新建一张表，按需求生成列和示例内容。' },
    clone: { title: '做同款', layer: 'L3', intent: 'build_table_clone', prompt: '按已有表格结构，在选区起点生成一张同款表。' },
    chart: { title: '生成图表', layer: 'L3', intent: 'build_chart', prompt: '根据选中数据生成一张图表，放在选区附近。' },
    explain_fx: { title: '解释公式', intent: 'formula', prompt: '用白话说明选中单元格公式在算什么，以及用到了哪些单元格。' },
    check_fx: { title: '查公式错', intent: 'formula', prompt: '检查选中区域里的公式，找出算错、引用不一致的地方并列出问题。' }
  };

  var BUILD_CMD_IDS = { create: 1, clone: 1, fill_form: 1, chart: 1 };

  /* 置入文案：只写可执行任务句；缺材料不靠文案教用户操作 */
  function buildCmdPrompt(id, ctx) {
    ctx = ctx || {};
    var anchor = ctx.anchorA1 || ctx.a1Start || 'A1';
    var range = ctx.rangeA1 || ctx.a1 || anchor;
    var headers = ctx.headerCells || [];
    var sheetHeaders = ctx.sheetHeaderCells || [];
    var sheetRange = ctx.sheetDataRange || '';
    var emptySel = ctx.shape === 'empty_block' || (ctx.emptyRatio >= 0.75 && !ctx.hasHeader);
    var scope = range ? ('选区 ' + range) : '选中区域';
    if (id === 'create') {
      return '在 ' + anchor + ' 起新建一张表，列和内容按下列需求生成：费用台账，含日期、科目、金额、部门';
    }
    if (id === 'clone') {
      if (emptySel || (!headers.length && sheetHeaders.length)) {
        var ref = sheetHeaders.length
          ? ('表头「' + sheetHeaders.slice(0, 8).join('、') + '」')
          : (sheetRange ? ('数据区 ' + sheetRange) : '已有表格');
        return '参考当前工作表' + ref + '的结构，在 ' + anchor + ' 起生成一张同款表。';
      }
      return '按选区 ' + range + ' 的结构，在 ' + anchor + ' 起生成一张同款表。';
    }
    if (id === 'fill_form' || id === 'fill') {
      var hdr = headers.length ? headers.join('、') : '（表头）';
      return '把粘贴内容或上传文件按表头「' + hdr + '」自动对齐列名，填入表头下方空白明细区，表头保持不变。';
    }
    if (id === 'chart') {
      if (emptySel || (!ctx.hasPlottableData && ctx.sheetHasPlottableData)) {
        return '参考当前工作表' + (sheetRange ? ('数据区 ' + sheetRange) : '已有数据') +
          '，在 ' + anchor + ' 附近生成相关图表。';
      }
      return '根据选区 ' + range + ' 生成一张图表，放在选区附近。';
    }
    if (id === 'beautify') {
      return '美化' + scope + '：统一字体、边框与对齐，不改动单元格里的数据。';
    }
    if (id === 'tidy') {
      return '整理' + scope + '：去掉多余空行空格，修正明显错位，保持原有业务含义不变。';
    }
    if (id === 'dedupe') {
      return '找出' + scope + '中的重复值，用底色标出重复行。';
    }
    if (id === 'translate' || id === 'translate_en' || id === 'translate_zh') {
      if (id === 'translate_zh') return '把' + scope + '的文本翻译成中文，专有名词保持原样。';
      if (id === 'translate_en') return '把' + scope + '的文本翻译成英文，专有名词保持原样。';
      return '把' + scope + '的文本译成英文；若已是英文则译成中文，专有名词保持原样。';
    }
    if (id === 'extract') {
      return '提取' + scope + '中的文字。';
    }
    if (id === 'split') {
      return '把' + scope + '按逗号、竖线等分隔符拆成多列，原列内容保持不动。';
    }
    if (id === 'batch' || id === 'batch_edit') {
      return '按同一规则批量修改' + scope + '的内容，例如统一替换、去掉前缀或改年份。';
    }
    if (id === 'fill_down') {
      return '按上方已有内容的规律，向下填满' + scope + '内的空白单元格。';
    }
    if (id === 'sort') {
      return '对' + scope + '按关键字段排序。';
    }
    if (id === 'sum') return '计算' + scope + '的求和结果。';
    if (id === 'avg') return '计算' + scope + '的平均值。';
    if (id === 'mark_red') return '把' + scope + '里大于平均值的数值标成红色。';
    if (id === 'analyze') {
      return ctx.numCount === 0
        ? '按选中内容分类统计数量和占比，并给出简要结论。'
        : '按分类汇总' + scope + '，计算合计和占比，并给出简要结论。';
    }
    var cmd = RULE_CMDS[id] || SHORT_CMDS[id];
    return (cmd && cmd.prompt) || '';
  }

  function shortCmd(id, ctx) {
    var s = RULE_CMDS[id] || SHORT_CMDS[id];
    if (!s) return null;
    return {
      id: id,
      title: s.title,
      label: s.title,
      short: s.title,
      prompt: buildCmdPrompt(id, ctx),
      contentType: s.contentType,
      intent: s.intent || id,
      layer: s.layer || 'L3',
      action: 'fill_prompt'
    };
  }
  function shortCmds(ids, ctx) {
    return ids.map(function (id) { return shortCmd(id, ctx); }).filter(Boolean).slice(0, 4);
  }

  /* 交互方案：A 就绪即出（推荐）/ B 常驻不收回 / C 图标待命 / D 旧延展对比 */
  function demoVariant() {
    var v = (window.DEMO_VARIANT || 'A').toUpperCase();
    if (v !== 'A' && v !== 'AP' && v !== 'B' && v !== 'C' && v !== 'D') v = 'A';
    return v;
  }
  function previewVariant() { return demoVariant() === 'AP'; }
  LUI.getDemoVariant = demoVariant;
  LUI.setDemoVariant = function (v) {
    window.DEMO_VARIANT = String(v || 'A').toUpperCase();
    try { localStorage.setItem('lui_demo_variant', window.DEMO_VARIANT); } catch (e) {}
    if (cur && cur.tab && cur.tab.type === 'et') {
      clearDwellTimer(); clearLiteHold(); closeLiteRec(false, true); hasLiteOffered = false;
      var ctx = Editors.getContext(cur.tab);
      if (ctx && ctx.type === 'cells') LUI.onTblRangeSel(cur.tab);
      else if (ctx && ctx.type === 'chart') LUI.onEtChartSel(cur.tab);
    }
  };

  /* 按选区 shape 分轨。建表类（create/clone/fill_form/chart）只出现在
     empty_block / header_only / header_sparse；密实明细禁止出现。 */
  function liteIdsForShape(shape, ctx) {
    ctx = ctx || {};
    var emptyish = ctx.emptyRatio >= 0.35;
    var headers = ctx.headerCells || [];
    var ids;
    /* 空白/仅表头机制优先：不被 canExtract/canSplit 抢走 */
    if (shape === 'empty_block' || shape === 'header_only' || shape === 'header_sparse') {
      if (shape === 'empty_block') {
        /* 纯空白：不推美化/整理；做同款/图表可参考工作表已有内容 */
        ids = ['create'];
        if (ctx.hasStructure || ctx.sheetHasStructure) ids.push('clone');
        if (ctx.hasPlottableData || ctx.sheetHasPlottableData) ids.push('chart');
      } else if (shape === 'header_only') {
        ids = [];
        if (headers.length >= 1) ids.push('fill_form');
        if (ctx.hasStructure || headers.length >= 1 || ctx.sheetHasStructure) ids.push('clone');
        ids.push('create');
        if (ctx.hasPlottableData || ctx.sheetHasPlottableData) ids.push('chart');
        else if (headers.length >= 1) ids.push('beautify');
      } else {
        /* header_sparse：有表头+部分空，美化/图表才有操作对象 */
        ids = [];
        if (headers.length >= 1) ids.push('fill_form');
        if (ctx.hasStructure || headers.length >= 1 || ctx.sheetHasStructure) ids.push('clone');
        if (ctx.hasPlottableData || ctx.sheetHasPlottableData) ids.push('chart');
        else if (headers.length >= 1) ids.push('beautify');
        ids.push('create');
      }
      var seen = {};
      var uniq = [];
      ids.forEach(function (id) {
        if (!id || seen[id]) return;
        if (id === 'template' || id === 'fill') return;
        if (id === 'fill_form' && headers.length < 1) return;
        if (id === 'clone' && !(ctx.hasStructure || headers.length >= 1 || ctx.sheetHasStructure)) return;
        if (id === 'chart' && !(ctx.hasPlottableData || ctx.sheetHasPlottableData)) return;
        /* 纯空白禁止美化/整理/填表明细 */
        if (shape === 'empty_block' && (id === 'beautify' || id === 'tidy' || id === 'fill_form')) return;
        seen[id] = true;
        uniq.push(id);
      });
      /* 仅 header_only / header_sparse 可用美化凑满；empty 不凑 */
      if (shape !== 'empty_block') {
        ['beautify', 'tidy'].forEach(function (pad) {
          if (uniq.length >= 4) return;
          if (pad === 'tidy' && headers.length < 1) return;
          if (!seen[pad]) { seen[pad] = true; uniq.push(pad); }
        });
      }
      return uniq.slice(0, 4);
    }
    var extractCue = hasClearExtractCue(ctx);
    /* 内容信号：只有目标字段和内容都明确时才推荐提取；混合联系信息不触发。 */
    if (ctx.canSplit && extractCue) {
      ids = ['split', 'extract', 'tidy', 'batch'];
    } else if (ctx.canSplit) {
      ids = ['split', 'tidy', 'batch', 'dedupe'];
    } else if (extractCue) {
      ids = ['extract', 'tidy', 'batch', 'translate'];
    } else {
      var header = headerTextForSelection(ctx);
      var categoricalHeader = /状态|科目|部门|城市|类别|类型|等级|标签|名称/.test(header);
      switch (shape) {
        case 'header_with_body':
          ids = emptyish
            ? ['fill_down', 'tidy', 'sum', 'beautify']
            : ['sum', 'tidy', 'beautify', 'sort']; break;
        case 'whole_col':
        case 'numeric_col':
          ids = ctx.numCount > ctx.textCount
            ? ['sum', 'mark_red', 'sort']
            : categoricalHeader
              ? (ctx.dupLikely
                ? ['dedupe', 'analyze', 'sort_filter', 'tidy']
                : ['analyze', 'sort_filter', 'tidy', 'beautify'])
              : (ctx.dupLikely
                ? ['dedupe', 'tidy', 'sort_filter', 'batch']
                : ['translate', 'tidy', 'batch', 'beautify']);
          break;
        case 'text_col':
          ids = categoricalHeader
            ? (ctx.dupLikely
              ? ['dedupe', 'analyze', 'sort_filter', 'tidy']
              : ['analyze', 'sort_filter', 'tidy', 'beautify'])
            : (ctx.dupLikely
              ? ['dedupe', 'tidy', 'sort_filter', 'batch']
              : ['translate', 'tidy', 'batch', 'beautify']);
          break;
        case 'whole_row':
        case 'single_row':
          ids = ['tidy', 'sort', 'beautify', 'unhide']; break;
        case 'multi_row':
          ids = ['tidy', 'sort', 'unhide', 'beautify']; break;
        case 'formula_block':
          ids = ['sum', 'explain_fx', 'to_num', 'check_fx']; break;
        case 'data_block_num':
          ids = emptyish
            ? ['sum', 'fill_down', 'mark_red', 'tidy']
            : ['sum', 'mark_red', 'sort']; break;
        case 'data_block_text':
          ids = categoricalHeader
            ? (ctx.dupLikely
              ? ['dedupe', 'analyze', 'sort_filter', 'tidy']
              : ['analyze', 'sort_filter', 'tidy', 'beautify'])
            : (ctx.dupLikely
              ? ['dedupe', 'tidy', 'sort_filter', 'batch']
              : ['translate', 'tidy', 'batch', 'beautify']);
          break;
        case 'data_block_mixed':
          ids = ['sum', 'tidy', 'beautify', 'sort']; break;
        case 'data_block':
        default:
          ids = ['sum', 'tidy', 'beautify', 'sort']; break;
      }
    }
    /* 密实明细：强制剔除建表类 / 套模板 */
    ids = ids.filter(function (id) {
      return !BUILD_CMD_IDS[id] && id !== 'template' && id !== 'fill';
    });
    if (emptyish && shape !== 'header_with_body' &&
        ids.indexOf('fill_down') < 0 && !extractCue && !ctx.canSplit) {
      ids.splice(1, 0, 'fill_down');
    }
    if (ctx.selectionType === 'column' && ctx.sizeBucket === '1000_plus' && ctx.numCount > 0) {
      ids = ['sum'].concat(ids.filter(function (id) { return id !== 'sum'; }));
    }
    if ((ctx.selectionType === 'row' || ctx.selectionType === 'sheet') && ctx.sizeBucket === '1000_plus') {
      ids = ids.filter(function (id) { return id !== 'beautify'; });
      ids.push('unhide', 'row_height');
    }
    return ids.filter(Boolean).slice(0, 4);
  }

  /* 现网几何级联（legacy）：本期已用选区短推荐替掉固定二级，函数保留备查，运行时不调用 */
  function geomCascadeChips(shape, ctx) {
    var sub = function (label, prompt) { return { label: label, prompt: prompt }; };
    var tidy2d = {
      label: '整理数据', contentType: 'instruction', prompt: '帮我整理选中的数据',
      subs: [
        sub('批量修改', '帮我整理选中的数据，按【规则】批量修改，其他内容不变。'),
        sub('录入匹配项', '帮我整理选中的数据，根据【对应关系】，填充到目标列，匹配不到留空。'),
        sub('删除清理', '帮我整理选中的数据，删除重复、空白或不需要的内容，保留有效数据。')
      ]
    };
    var calc = {
      label: '计算分析', contentType: 'instruction', prompt: '分析这部分数据',
      subs: [
        sub('汇总统计', '分析这部分数据，按【分类】汇总【数量/金额】，并计算合计和占比'),
        sub('对比变化', '分析这部分数据，对比【两组数据/时间段】，找出主要差异和变化'),
        sub('计算结果', '分析这部分数据，根据【计算规则】生成公式，并填入对应列')
      ]
    };
    var beautify = {
      label: '美化表格', contentType: 'style', prompt: '美化选中区域',
      subs: [
        sub('统一样式', '美化选中区域，同类内容的字体、颜色、边框、对齐保持一致。'),
        sub('打印适配', '美化选中区域，完整清晰地打印在一页内')
      ]
    };
    var tidyCol = {
      label: '整理数据', contentType: 'instruction', prompt: '帮我整理选中的数据',
      subs: [
        sub('批量修改', '帮我整理选中的数据，按【规则】批量修改，其他内容不变'),
        sub('删除清理', '帮我整理选中的数据，删除重复、空白或不需要的内容，保留有效数据'),
        sub('录入匹配项', '帮我整理选中的数据，根据【对应关系】，填充到目标列，匹配不到留空')
      ]
    };
    var mark = {
      label: '标记高亮', contentType: 'format', prompt: '按条件标记数据',
      subs: [
        sub('标记重复项', '按条件标记数据，找出选中区域中的重复数据并突出显示'),
        sub('标记异常值', '按条件标记数据，找出明显异常的数据并突出显示')
      ]
    };
    var tidyRow = {
      label: '整理数据', contentType: 'instruction', prompt: '帮我整理选中的数据',
      subs: [
        sub('插入新行', '帮我整理选中的数据，按【规则】插入新行，新行复制原始行的内容'),
        sub('删除清理', '帮我整理选中的数据，删除重复、空白或不需要的行'),
        sub('调整行顺序', '帮我整理选中的数据，按【规则】调整顺序')
      ]
    };
    var fmtRow = {
      label: '调整格式', contentType: 'format', prompt: '调整选中区域的格式，不改变数据',
      subs: [
        sub('调整行高', '调整选中区域的格式，不改变数据，使行高适应内容'),
        sub('套用格式', '调整选中区域的格式，不改变数据，将选中行的格式套用到【目标行】')
      ]
    };
    if (shape === 'whole_col' || shape === 'numeric_col' || shape === 'text_col') {
      return [tidyCol, mark, calc];
    }
    if (shape === 'whole_row' || shape === 'single_row' || shape === 'multi_row') {
      return [tidyRow, mark, fmtRow];
    }
    if (shape === 'empty_block' || shape === 'header_only' || shape === 'header_sparse') {
      var boost = [];
      if (shape !== 'empty_block' && SHORT_CMDS.fill) {
        boost.push({ label: '填表明细', prompt: buildCmdPrompt('fill_form', ctx), contentType: 'fill' });
      }
      if (SHORT_CMDS.create) {
        boost.push({ label: '新建表格', prompt: buildCmdPrompt('create', ctx), contentType: 'create_table' });
      }
      if (SHORT_CMDS.clone) {
        boost.push({ label: SHORT_CMDS.clone.title, prompt: buildCmdPrompt('clone', ctx), contentType: 'create_table' });
      }
      return boost.concat([beautify, tidy2d]).slice(0, 4);
    }
    if (shape === 'formula_block') {
      return [calc, {
        label: '解释公式', contentType: 'instruction', prompt: SHORT_CMDS.explain_fx.prompt
      }, {
        label: '转成数字', contentType: 'instruction', prompt: SHORT_CMDS.to_num.prompt
      }];
    }
    /* 二维明细默认 = 现网 2d 三件套 */
    return [tidy2d, calc, beautify];
  }

  function recPoolForContext(ctx) {
    if (!cur || !cur.tab || cur.tab.type !== 'et' || ctx.type !== 'cells') {
      var tabType = cur && cur.tab ? cur.tab.type : 'et';
      var legacy = ((CHIPS[tabType] || {})[ctx.type] || (CHIPS[tabType] || {}).cursor) || [];
      if (!cur || !cur.tab) return { lite: shortCmds(liteIdsForShape(ctx.shape, ctx), ctx).slice(0, 4), full: [], shape: ctx.shape };
      return { lite: legacy.slice(0, 3), full: legacy };
    }
    var shape = ctx.shape || (ctx.headerLike ? 'header_with_body' : (ctx.emptyRatio >= 0.75 ? 'empty_block' : 'data_block'));
    /* 先判总门槛：整表、超量、复杂混合和结构不明不进入主动推荐。 */
    if (!cellAreaWithinRecommendScope(ctx)) return { lite: [], full: [], shape: shape };
    var entries = liveCellEntries(ctx);
    var values = entries.map(function (entry) { return String(entry.text || '').trim(); }).filter(Boolean);
    var area = Math.max(1, (ctx.rows || 1) * (ctx.cols || 1));
    var filledCount = entries.length;
    var structuredRectangle = ctx.rows >= 2 && ctx.cols >= 2 && ctx.hasHeader &&
      area <= 120 && ctx.rows <= 12 && ctx.cols <= 8;
    var mixedRectangle = ctx.rows >= 2 && ctx.cols >= 2 &&
      ctx.numCount > 0 && ctx.textCount > 0 &&
      !(shape === 'header_only' || shape === 'header_sparse' || structuredRectangle);
    if (mixedRectangle || (shape === 'data_block_mixed' && !structuredRectangle) ||
        shape === 'whole_row' || shape === 'multi_row') {
      return { lite: [], full: [], shape: shape };
    }

    var dataEntries = entries.filter(function (entry) {
      return !(ctx.hasHeader && entry.r === ctx.range.r1);
    });
    var rawDataValues = dataEntries.map(function (entry) {
      return String(entry.text || '');
    }).filter(function (value) { return value.trim() !== ''; });
    var dataValues = dataEntries.map(function (entry) {
      return String(entry.text || '').trim();
    }).filter(Boolean);

    function numericValue(value) {
      var normalized = String(value || '').trim()
        .replace(/[¥￥$€,，\s]/g, '').replace(/元$/, '').replace(/%$/, '');
      return normalized !== '' && !isNaN(Number(normalized));
    }

    function analysisCue() {
      if (!structuredRectangle || ctx.cols < 3 || dataEntries.length < 6) return false;
      var numericCols = 0, textCols = 0;
      for (var c = ctx.range.c1; c <= ctx.range.c2; c++) {
        var column = dataEntries.filter(function (entry) { return entry.c === c; });
        if (!column.length) continue;
        var numeric = column.filter(function (entry) { return numericValue(entry.text); }).length;
        if (numeric / column.length >= 0.8) numericCols++;
        else textCols++;
      }
      return numericCols >= 2 && textCols >= 1;
    }

    function sortFilterCue() {
      if (!structuredRectangle || ctx.cols !== 2 || dataEntries.length < 4) return false;
      var numericCols = 0;
      for (var c = ctx.range.c1; c <= ctx.range.c2; c++) {
        var column = dataEntries.filter(function (entry) { return entry.c === c; });
        if (column.length && column.filter(function (entry) {
          return numericValue(entry.text);
        }).length / column.length >= 0.8) numericCols++;
      }
      return numericCols === 1;
    }

    function formatCue() {
      if (ctx.cols !== 1 || dataValues.length < 3 || filledCount !== area) return '';
      var moneySymbols = dataValues.filter(function (value) { return /^[¥￥$€]/.test(value); }).length;
      var plainNumbers = dataValues.filter(function (value) { return /^-?\d+(?:\.\d+)?$/.test(value); }).length;
      if (moneySymbols > 0 && plainNumbers > 0 && moneySymbols + plainNumbers === dataValues.length) return 'money_format';
      var percent = dataValues.filter(function (value) { return /%$/.test(value); }).length;
      var decimals = dataValues.filter(function (value) {
        return /^0(?:\.\d+)?$|^1(?:\.0+)?$/.test(value);
      }).length;
      if (percent > 0 && decimals > 0 && percent + decimals === dataValues.length) return 'percent_format';
      return '';
    }

    function cleanupCue() {
      if (ctx.cols !== 1 || rawDataValues.length < 3) return false;
      return rawDataValues.filter(function (value) {
        return /^\s|\s$/.test(value) || /\S\s+\S/.test(value) && /[\u4e00-\u9fa5]\s+[\u4e00-\u9fa5]/.test(value);
      }).length / rawDataValues.length >= 0.2;
    }

    function sequenceFillCue() {
      if (ctx.cols !== 1 || !ctx.range || area < 4 || area > 100) return false;
      var ordered = [];
      for (var r = ctx.range.r1; r <= ctx.range.r2; r++) {
        var hit = entries.filter(function (entry) { return entry.r === r; })[0];
        ordered.push(hit ? String(hit.text || '').trim() : '');
      }
      var firstBlank = ordered.indexOf('');
      if (firstBlank < 2 || ordered.slice(firstBlank).some(Boolean)) return false;
      var n1 = Number(ordered[firstBlank - 2]), n2 = Number(ordered[firstBlank - 1]);
      return !isNaN(n1) && !isNaN(n2) && n1 !== n2;
    }

    var extractCue = hasClearExtractCue(ctx);
    /* 提取对象不明确时不进入主动推荐；明确字段由后续精确规则承接。 */
    if (ctx.canExtract && !extractCue && !stableDelimiter()) {
      return { lite: [], full: [], shape: shape };
    }

    function stableDelimiter() {
      if (ctx.cols !== 1 || values.length < 2 || filledCount !== area) return false;
      var delimiters = [',', '，', '|', '｜', '/', ';', '；'];
      for (var d = 0; d < delimiters.length; d++) {
        var sep = delimiters[d];
        var widths = values.map(function (value) {
          return value.split(sep).map(function (x) { return x.trim(); }).filter(Boolean).length;
        });
        if (widths.every(function (width) { return width >= 2 && width === widths[0]; })) return true;
      }
      return false;
    }

    function fillDownCue() {
      if (ctx.cols !== 1 || !ctx.range || !cur || !cur.tab || !cur.tab.doc) return false;
      if (ctx.emptyRatio < 0.35 || area > 200) return false;
      var m = cur.tab.doc;
      var c = String.fromCharCode(65 + ctx.range.c1);
      var above1 = String((m.cells && m.cells[c + Math.max(1, ctx.range.r1 - 1)]) || '').trim();
      var above2 = String((m.cells && m.cells[c + Math.max(1, ctx.range.r1 - 2)]) || '').trim();
      if (/^=/.test(above1) || ctx.formulaCount >= 1) return true;
      var n1 = Number(above1), n2 = Number(above2);
      return above1 && above2 && !isNaN(n1) && !isNaN(n2);
    }

    function independentBlankCue() {
      if (shape !== 'empty_block' || filledCount || area < 4 || area > 100 ||
          !ctx.range || !cur || !cur.tab || !cur.tab.doc) return false;
      var m = cur.tab.doc;
      function valueAt(r, c) {
        if (r < 1 || c < 0 || !m.cells) return '';
        return String(m.cells[String.fromCharCode(65 + c) + r] || '').trim();
      }
      for (var c = Math.max(0, ctx.range.c1 - 1); c <= Math.min(23, ctx.range.c2 + 1); c++) {
        if (valueAt(ctx.range.r1 - 1, c) || valueAt(ctx.range.r2 + 1, c)) return false;
      }
      for (var r = ctx.range.r1; r <= ctx.range.r2; r++) {
        if (valueAt(r, ctx.range.c1 - 1) || valueAt(r, ctx.range.c2 + 1)) return false;
      }
      return true;
    }

    var ids = [];
    var formatId = formatCue();
    if (fillDownCue()) {
      ids = ['fill_down'];
    } else if (sequenceFillCue()) {
      ids = ['fill_seq'];
    } else if (independentBlankCue()) {
      ids = ['create'];
    } else if (extractCue) {
      ids = ['extract'];
    } else if ((shape === 'header_only' || shape === 'header_sparse') &&
               (ctx.headerCells || []).length >= 2 && (ctx.headerCells || []).length <= 10 &&
               area <= 100) {
      ids = ['fill_form'];
    } else if (stableDelimiter()) {
      ids = ['split'];
    } else if (ctx.cols === 1 && values.length >= 3 && filledCount === area &&
               hasExactDuplicate(values)) {
      ids = ['dedupe'];
    } else if (formatId) {
      ids = [formatId];
    } else if (cleanupCue()) {
      ids = ['tidy'];
    } else if (analysisCue()) {
      ids = ['analyze'];
    } else if (sortFilterCue()) {
      ids = ['sort'];
    }

    var lite = ids.map(function (id) { return shortCmd(id, ctx); }).filter(Boolean);
    /* S1/hover/S2 同一套短标题；推荐替掉现网固定二级，不再挂 subs */
    var full = lite.map(function (c) {
      var title = c.title || c.label || '';
      return {
        label: title,
        prompt: c.prompt || title,
        contentType: c.contentType || 'instruction',
        layer: c.layer || 'L3',
        id: c.id,
        intent: c.intent,
        action: c.action || 'fill_prompt',
        desc: c.prompt || title,
        subs: null
      };
    });
    return { lite: lite, full: full, shape: shape };
  }
  function filterLegacyStructureRecs(pool, ctx) {
    if (!pool) return [];
    var headers = (ctx && ctx.headerCells) || [];
    var shape = ctx && ctx.shape;
    var allowStructure = !!(ctx && (ctx.shape === 'whole_row' || ctx.shape === 'single_row') &&
      ctx.selectionType === 'row' && ctx.sizeBucket === '2_10');
    return pool.filter(function (x) {
      var id = x && x.id;
      var title = (x && (x.title || x.label)) || '';
      var prompt = (x && x.prompt) || '';
      /* 硬拦截：套模板已废弃，任何残留池都不展示 */
      if (id === 'template' || title === '套模板' || /套模板|套成可用表|可编辑表/.test(title + prompt)) return false;
      /* 纯空白：禁美化/整理/填表明细；做同款/图表可保留（参考工作表内容） */
      if (shape === 'empty_block') {
        if (id === 'beautify' || id === 'tidy' || title === '美化表格' || title === '整理数据') return false;
        if (id === 'fill_form' || id === 'fill' || title === '填表明细') return false;
        if ((id === 'clone' || title === '做同款') && !(ctx.sheetHasStructure || ctx.hasStructure)) return false;
        if ((id === 'chart' || title === '生成图表') && !(ctx.sheetHasPlottableData || ctx.hasPlottableData)) return false;
      }
      /* 填表明细 = 按表头整体向下生成明细；无表头不出 */
      if (id === 'fill_form' || id === 'fill' || title === '填表明细') {
        if (headers.length < 1) return false;
      }
      if (allowStructure) return true;
      return id !== 'merge' && id !== 'merge_cells' && id !== 'center_span' &&
        title !== '合并单元格' && title !== '跨列居中';
    }).map(function (x) {
      /* 旧 fill 条目归一到 fill_form，并刷新置入文案 */
      if (!x) return x;
      if (x.id === 'fill' || ((x.title || x.label) === '填表明细' && x.id !== 'fill_form')) {
        return shortCmd('fill_form', ctx) || x;
      }
      if (BUILD_CMD_IDS[x.id] || x.id === 'beautify' || x.id === 'tidy') {
        var refreshed = shortCmd(x.id, ctx);
        return refreshed || x;
      }
      return x;
    });
  }
  /* 规则验收入口：不改现有 UI，供 Demo 控制台/场景面板读取 4 条结果。 */
  LUI.getRecs = function (ctx) {
    ctx = ctx || {};
    var pool = recPoolForContext(Object.assign({
      type: 'cells',
      selectionType: 'range',
      sizeBucket: '11_100',
      shape: 'data_block_mixed',
      emptyRatio: 0,
      numCount: 0,
      textCount: 0,
      hasHeader: false,
      hasFormula: false
    }, ctx));
    return pool.lite.map(function (x) {
      return { id: x.id, title: x.title, prompt: x.prompt };
    });
  };

  function chipsForContext(ctx) {
    function fallbackChips() {
      var ids = ctx && ctx.shape === 'formula_block'
        ? ['tidy', 'fill_down', 'beautify', 'batch']
        : ['tidy', 'batch', 'beautify', 'analyze'];
      return ids.map(function (id) { return shortCmd(id, ctx); }).filter(Boolean);
    }
    function normalize(items) {
      return (items || []).map(function (c) {
        return {
          label: c.title || c.label || '',
          prompt: c.prompt || c.title || c.label || '',
          contentType: c.contentType || 'instruction',
          layer: c.layer || 'L3',
          id: c.id,
          intent: c.intent,
          action: c.action || 'fill_prompt',
          desc: c.prompt || '',
          subs: null
        };
      });
    }
    function sameId(a, b) {
      return !!a && !!b && a.id === b.id;
    }
    function isExcludedDirectTask(item, direct) {
      if (!item || !direct) return false;
      var id = item.id || '';
      var directId = direct.id || '';
      if (directId === 'translate_zh' || directId === 'translate_en' || directId === 'translate') {
        return id === 'translate' || id === 'translate_zh' || id === 'translate_en';
      }
      if (directId === 'sum') return id === 'avg';
      if (directId === 'date_format') {
        return id === 'date_format' || id === 'translate' || id === 'translate_zh' || id === 'translate_en';
      }
      return id === directId;
    }

    /*
     * 输入框推荐分两层：
     * 1. 直接结果任务或已主动展示的精确推荐，保持在首位；
     * 2. 同一选区由模型规则计算出的候选池，用于补齐到 3～4 条。
     *
     * 只有两层都没有结果时，才使用兜底指令。这样不会出现“主动推荐 1 条
     * 加固定兜底 3 条”的混合结果；直接结果卡关闭后保留原任务并沿用同一套模型候选池。
     */
    var pool = recPoolForContext(ctx);
    var active = [];
    if (cur.tab.type === 'et' && ctx && ctx.type === 'cells' && lastLitePool && lastLitePool.length) {
      active = active.concat(lastLitePool);
    }
    active = active.concat(pool.lite || []);
    var direct = directTaskForContext(ctx);
    var hasActiveRecommendation = active.length > 0 || !!direct;
    var candidates = [];
    var seen = {};
    if (direct) {
      var directChip = direct.id === 'translate_zh' || direct.id === 'translate_en'
        ? Object.assign({}, direct, { title: '翻译', label: '翻译' })
        : direct.id === 'sum' ? (shortCmd('sum', ctx) || direct) : direct;
      seen[directChip.id] = true;
      candidates.push(directChip);
    }
    function addModelItems(items) {
      filterLegacyStructureRecs(items || [], ctx).forEach(function (c) {
        if (!c || !c.id || seen[c.id] || isExcludedDirectTask(c, direct)) return;
        seen[c.id] = true;
        candidates.push(c);
      });
    }
    addModelItems(active);
    if (hasActiveRecommendation) {
      /* liteIdsForShape 只提供方案内任务大类的特征候选。 */
      addModelItems(shortCmds(liteIdsForShape(ctx.shape, ctx), ctx));
    }
    if (!hasActiveRecommendation) return fallbackChips();
    if (candidates.length < 4) {
      /* 候选不足时只用方案内固定指令补齐，不新增任务大类。 */
      addModelItems(fallbackChips());
    }
    return normalize(candidates.slice(0, 4));
  }

  function placeholderFor(ctx) {
    if (cur.tab.type !== 'et') return '描述您想做的任何更改…';
    if (ctx.type === 'chart') return '说说你想怎么调整这个图表';
    if (ctx.type === 'cells') return '说说你想怎么处理这块数据';
    return '描述你想做的任何更改';
  }

  function fallbackPrefillForContext(ctx) {
    if (!ctx || ctx.type !== 'cells') return '';
    if (ctx.canExtract) {
      return '提取选中区域中的【对象】，按【清理规则】处理，并将结果写入【目标位置】。';
    }
    return '';
  }

  /* ════════════ 入口 ════════════ */

  LUI.init = function (root, tab) {
    playSeq++; playing = null; // 切 tab/重渲染 = 打断在播任务（已应用的改动留在 pendingAi 里）
    closeFloats('switch'); closeHoverTip(); closeSettings(); closePanel(); closeDecision();
    bindGlobal();
    if (!DOC_SEL[tab.type]) { cur = null; return; }
    cur = { root: root, tab: tab, editorMain: root.querySelector('.editor-main'),
      docEl: root.querySelector(DOC_SEL[tab.type]) };
    // 文本划词：wps / pdf（et/wpp 画布禁了原生选择，走各自的选区/对象模型）
    if (cur.docEl && (tab.type === 'wps' || tab.type === 'pdf')) cur.docEl.addEventListener('mouseup', onDocMouseUp);
    // 决策条恢复：切 tab 再切回，pendingAi 高亮随渲染重建，决策条按标志位补挂
    if (tab.doc && tab.doc.pendingAi && tab.doc.luiDecision) showDecision();
  };

  /* 决策条同步出口（editor-api.js 在动作产生 pendingAi 后调用）：
     侧边栏剧本链路改了文内 → 出决策条；文内面板播放中跳过（播放收尾时统一出）；已有条则不重复出 */
  LUI.syncDecision = function (tab) {
    if (!cur || cur.tab !== tab || playing || decisionEl) return;
    if (tab.type === 'et') return; // 10 月表格链路：过程与决策全部由 cowork 侧边栏承接
    if (!tab.doc.pendingAi) return;
    tab.doc.luiDecision = true;
    showDecision();
  };

  /* ════════════ 唤起：划词 / 双击 Ctrl·Cmd ════════════ */

  function onDocMouseUp() {
    setTimeout(function () { // 等浏览器选区落定再读
      if (!cur || !cur.root.isConnected || barEl || playing) return;
      var ctx = Editors.getContext(cur.tab);
      if (ctx && ctx.type === 'selection' && ctx.text.trim()) {
        if (cur.tab.type === 'pdf') showPdfMenu(ctx); // pdf 阅读器：单行 AI 行菜单
        else showMenu(ctx);                           // wps：三行浮动工具栏
      } else closeMenu(); // 未出划词菜单：只收菜单（对象菜单/区选按钮/输入框各有自己的生命周期，别误杀）
    }, 0);
  }

  function bindGlobal() {
    if (bound) return;
    bound = true;
    // 点浮层外任何地方：收起菜单/输入框/对象菜单/区选按钮（capture，抢在画布交互前判定）
    document.addEventListener('mousedown', function (e) {
      if (menuEl && !menuEl.contains(e.target)) closeMenu();
      if (barEl && !barEl.contains(e.target) && (!settingsEl || !settingsEl.contains(e.target))) closeBar('blur');
      if (objMenuEl && !objMenuEl.contains(e.target) && !(barEl && barEl.contains(e.target) && barCtx && barCtx.type === 'chart')) closeObjMenu();
      if (tblBtnEl && !tblBtnEl.contains(e.target) && !(liteRecEl && liteRecEl.contains(e.target))) closeTblBtn();
      if (liteRecEl && !liteRecEl.contains(e.target) && !(tblBtnEl && tblBtnEl.contains(e.target))) closeLiteRec();
      if (settingsEl && !settingsEl.contains(e.target) && (!hoverTipEl || !hoverTipEl.contains(e.target))) closeSettings();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && (menuEl || barEl)) { closeFloats('escape'); e.stopPropagation(); }
    }, true);
    // 双击 Ctrl / Cmd：400ms 内两次 keyup → 光标就近位置出输入框
    document.addEventListener('keyup', function (e) {
      if (e.key !== 'Control' && e.key !== 'Meta') return;
      var now = Date.now();
      var dbl = lastMod.key === e.key && now - lastMod.t < DBL_KEY_GAP;
      lastMod = { key: e.key, t: now };
      if (!dbl || !cur || !cur.root.isConnected || playing) return;
      if (cur.tab.type === 'et' && !storedOn(ET_SHORTCUT_SETTING)) return;
      if (barEl) { barEl.querySelector('.lui-bar-input').focus(); return; }
      var ctx = Editors.getContext(cur.tab) || fallbackCtx();
      openBar(ctx, '');
    });
    // 选区塌缩（方向键/点击等）→ 收菜单
    document.addEventListener('selectionchange', function () {
      if (!menuEl || !cur) return;
      var sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) closeMenu();
    });
    // 滚动/缩放：et 入口全链路重钉右下角；其它浮层仍关
    window.addEventListener('scroll', function () {
      closeMenu(); closeObjMenu();
      if (cur && cur.tab && cur.tab.type === 'et') repositionEtEntryCluster();
      else closeTblBtn();
    }, true);
    window.addEventListener('resize', function () {
      if (cur && cur.tab && cur.tab.type === 'et') repositionEtEntryCluster();
      else if (barEl && barCtx) placeEtBar(barCtx);
    });
  }

  /* 图片对象悬浮菜单（PRD 4.1 形态②）：首项「AI编辑」+ 原生操作图标（视觉）。
     editors.js bindWps 点选图片后调用（kind='image'，elm=图片块；null=取消选中收起） */
  LUI.onObjectSelect = function (tab, kind, elm) {
    if (!cur || cur.tab !== tab) return;
    closeObjMenu();
    if (kind !== 'image' || !elm || playing) return;
    objMenuEl = el('<div class="lui-obj-menu">' + aiEntryHtml() +
      '<span class="lui-menu-sep"></span>' +
      '<span class="lui-menu-fmt" title="裁剪（仅视觉）">' + icon('crop', 16) + '</span>' +
      '<span class="lui-menu-fmt" title="替换（仅视觉）">' + icon('replace_pic', 16) + '</span>' +
      '<span class="lui-menu-fmt" title="对齐（仅视觉）">' + icon('align_center', 16) + '</span>' +
    '</div>');
    document.body.appendChild(objMenuEl);
    placeFixed(objMenuEl, elm.getBoundingClientRect(), true); // 图片上方
    objMenuEl.addEventListener('mousedown', function (e) { e.preventDefault(); }); // 不抢图片选中态
    objMenuEl.querySelector('.lui-ai-btn').addEventListener('click', function () {
      var ctx = Editors.getContext(cur.tab); // image 场景（is-selected 在）
      if (ctx) openBar(ctx, '');
    });
  };

  /* 表格区选小按钮（PRD 4.1 形态③）：区选完成只先出轻量入口（选区左下角「AI编辑」单按钮胶囊），
     点击才唤起输入框（表格场景 chips）；单格/无区选不出。
     wps 内嵌表格：bindWps 区选 mouseup 后调用（tab.doc.tblSel 已写）；
     et：bindEt 的 document mouseup 落定后调用（读 tab.doc.selRange）。 */
  LUI.onTblRangeSel = function (tab) {
    if (!cur || cur.tab !== tab || playing) return;
    if (barEl) {
      if (taskLayerEl === barEl || barEl.classList.contains('lui-bar-task')) {
        var activeCtx = tab.type === 'et' && window.Editors && Editors.getContext
          ? Editors.getContext(tab) : null;
        if (activeCtx && barCtx && activeCtx.type === 'cells' && barCtx.type === 'cells' &&
            activeCtx.a1 === barCtx.a1) return;
        closeTaskLayer();
      }
      else return; // 普通输入框已开：保留草稿，不重建入口
    }
    if (tab.type === 'et' && !storedOn(ET_ENTRY_SETTING)) return;
    if (tblBtnEl) return; // 按钮已在且区选未变（含按钮自身点击前的 mouseup）：不重建，重建会让 click 无法派发
    closeTblBtn();
    var m = tab.doc;
    var cell = null, rng = null, bi = -1;
    if (tab.type === 'wps') {
      if (!m.tblSel) return;
      bi = m.tblSel.blockIdx;
      rng = m.tblSel;
      var tbl = cur.docEl.childNodes[bi];
      var tr = tbl && tbl.rows && tbl.rows[rng.r2];
      cell = tr && tr.cells[rng.c1]; // 选区左下角格
    } else { // et：selRange 非空即区选（单选 selRange=null）
      if (!m.selRange) return;
      rng = m.selRange;
      var etCtx = Editors.getContext(tab);
      if (!etCtx || etCtx.type !== 'cells') return;
      var rangeKey = 'cells:' + etCtx.a1;
      if (m.etAiActiveRangeKey !== rangeKey) {
        clearLiteHold();
        closeLiteRec(false, true);
        if (barEl && barCtx && barCtx.type === 'cells') {
          /* 输入框草稿保留，推荐 chips 在 openBar 的新上下文中重绘。 */
          var draftInput = barEl.querySelector('.lui-bar-input');
          if (draftInput && cur && cur.tab && cur.tab.doc) {
            cur.tab.doc.etAiDraft = { text: draftInput.value || '' };
          }
        }
        lastLitePool = [];
        directResultCollapsed = false;
        m.etDirectShownKey = null;
        m.etDirectResultKey = null;
        m.etDirectResultItem = null;
        m.etAiActiveRangeKey = rangeKey;
      }
      if (m.etAiSentKey === rangeKey) return; // 当前选区已发送：入口隐藏，直到选区变化
      var directItem = directTaskForContext(etCtx);
      if (directItem && m.etDirectShownKey !== rangeKey && !directResultCollapsed && !window.DEMO_DEFER_DIRECT) {
        m.etDirectShownKey = rangeKey;
        m.etDirectResultKey = rangeKey;
        m.etDirectResultItem = directItem;
        /* 区选在 mouseup 中落定；延后一拍挂结果卡，避免随后同一次 click
           被全局“点空白关闭浮层”逻辑当成外部点击立即关闭。 */
        setTimeout(function () {
          if (!cur || cur.tab !== tab || !tab.doc || tab.doc.etAiActiveRangeKey !== rangeKey) return;
          var latest = Editors.getContext(tab);
          if (!latest || latest.type !== 'cells' || ('cells:' + latest.a1) !== rangeKey) return;
          showLayerTask(latest, directItem);
        }, 0);
        return;
      }
      cell = cur.root.querySelector('td[data-r="' + rng.r2 + '"][data-c="' + rng.c2 + '"]');
    }
    if (!cell) return;
    var rect = cell.getBoundingClientRect();
    var etCtx0 = tab.type === 'et' ? Editors.getContext(tab) : null;
    var selRect = (etCtx0 && etCtx0.rect) ? etCtx0.rect : rect;
    tblBtnEl = el('<div class="lui-tbl-btn' + (tab.type === 'et' ? ' lui-et-tbl-btn' : '') + '">' + (tab.type === 'et' ? etIconEntryHtml() : aiEntryHtml()) + '</div>');
    document.body.appendChild(tblBtnEl);
    /* 图1：icon 锚在选区右下角外侧（全链路统一 resolveSelRect） */
    var iconPos = anchorIconAtSelBR(etCtx0 || selRect, tblBtnEl.offsetWidth || 32, tblBtnEl.offsetHeight || 32);
    tblBtnEl.style.right = 'auto';
    tblBtnEl.style.left = iconPos.left + 'px';
    tblBtnEl.style.top = iconPos.top + 'px';
    lastEntryPos = { left: iconPos.left, top: iconPos.top, width: ICON_SLOT, anchorRight: iconPos.left + ICON_SLOT, mode: 'icon', pinRight: false };
    tblBtnEl.addEventListener('mousedown', function (e) { e.preventDefault(); }); // 不塌选区
    if (tab.type === 'et') setupEtEntryHover(tblBtnEl.querySelector('.lui-et-entry'));
    tblBtnEl.querySelector('.lui-ai-btn').addEventListener('click', function () {
      clearDwellTimer();
      clearLiteHold();
      closeLiteRec(false);
      var ctx = tab.type === 'wps'
        ? { type: 'table', text: '', blockIdx: bi, start: 0, end: 0,
            tblRange: { r1: rng.r1, c1: rng.c1, r2: rng.r2, c2: rng.c2 }, rect: rect }
        : (Editors.getContext(tab) || fallbackCtx());
      /* 结果卡关闭后的二次唤起统一进入输入框，不重复打开已关闭的结果。 */
      openBar(ctx, ''); // 点 icon → 空输入框+场景推荐+常用/收藏
    });
    /* 确认清单主路径 A/B：松手不开场 icon，直接短指令；C/D 才先见 icon */
    if (tab.type === 'et') {
      var vEntry = demoVariant();
      /* 保留 icon 锚点；出 S1 后由 placeLiteAtSelBR 覆盖。勿在此用 520 宽预写 lastEntryPos */
      if ((vEntry === 'A' || vEntry === 'AP' || vEntry === 'B') && !hasLiteOffered) {
        var pendingPool = etCtx0 && etCtx0.type === 'cells'
          ? (recPoolForContext(etCtx0).lite || []) : [];
        /* 低确定性没有主动推荐时，AI 图标必须立即可见，不能先隐藏再等待空结果。 */
        tblBtnEl.style.display = pendingPool.length ? 'none' : '';
      }
      scheduleDwellLite(tab);
    }
  };

  var dwellTimer = null;
  function clearDwellTimer() { if (dwellTimer) { clearTimeout(dwellTimer); dwellTimer = null; } }
  function clearLiteHold() {
    if (liteHoldTimer) { clearTimeout(liteHoldTimer); liteHoldTimer = null; }
    litePaused = false; liteRemainMs = 0; liteHoldStartedAt = 0;
  }
  function holdMs() {
    var v = demoVariant();
    if (v === 'B') return 0; // 常驻：不自动收回
    if (window.DEMO_LITE_HOLD_MS != null) return Math.max(0, window.DEMO_LITE_HOLD_MS);
    return 5000;
  }
  function dwellMs() {
    var v = demoVariant();
    if (v === 'C') return -1; // 图标待命：不自动出条
    if (v === 'D') {
      if (window.DEMO_DWELL_MS != null) return Math.max(0, window.DEMO_DWELL_MS);
      return 2000;
    }
    /* A/B：直接出短指令，不经 icon；无额外等待 */
    if (window.DEMO_DWELL_MS != null) return Math.max(0, window.DEMO_DWELL_MS);
    return 0;
  }
  function entryPanelW() {
    return Math.min(460, Math.max(280, window.innerWidth - 16));
  }
  var ANCHOR_GAP_X = 6;
  var ANCHOR_GAP_Y = 4;
  var ICON_SLOT = 28; /* 与 .lui-et-entry 28px 一致 */
  function normalizeSelRect(r) {
    if (!r) return null;
    var left = r.left, top = r.top;
    var right = r.right != null ? r.right : (r.left + (r.width || 0));
    var bottom = r.bottom != null ? r.bottom : (r.top + (r.height || 0));
    return { left: left, top: top, right: right, bottom: bottom, width: right - left, height: bottom - top };
  }
  /* 图1 角点：选区绿框右下外侧。全链路只认这个点，禁止 left=8 整条左漂 */
  function resolveSelRect(selOrCtx) {
    if (cur && cur.root) {
      var overlay = cur.root.querySelector('.et-range-border');
      if (overlay && !overlay.hidden) {
        var or = overlay.getBoundingClientRect();
        if (or.width > 1 && or.height > 1) return normalizeSelRect(or);
      }
    }
    if (selOrCtx && selOrCtx.rect) return normalizeSelRect(selOrCtx.rect);
    return normalizeSelRect(selOrCtx);
  }
  function brOrigin(sel) {
    var rg = sel && sel.range;
    sel = resolveSelRect(sel);
    if (!sel) return null;
    /*
     * 表格选区的锚点不是所有场景都在右下角：
     * - 普通矩形：沿用现网右下角；
     * - 整列：列头/选区顶部右侧，避免图标跑到表格底部；
     * - 整行/多行：选区左下侧，避免图标跑到最右侧。
     *
     * range 来自 ET 的标准化选区。用 c2/r2 的边界判断，避免给普通
     * 矩形选区增加额外状态字段，也不影响 WPS 文字内表格。
     */
    var wholeCol = !!(rg && rg.r1 === 1 && rg.r2 >= 40);
    var wholeRow = !!(rg && rg.c1 === 0 && rg.c2 >= 20);
    if (wholeCol) {
      return { x: sel.right + ANCHOR_GAP_X, y: sel.top + ANCHOR_GAP_Y, sel: sel, mode: 'whole-col' };
    }
    if (wholeRow) {
      return { x: sel.left + ANCHOR_GAP_X, y: sel.bottom + ANCHOR_GAP_Y, sel: sel, mode: 'whole-row' };
    }
    return { x: sel.right + ANCHOR_GAP_X, y: sel.bottom + ANCHOR_GAP_Y, sel: sel, mode: 'rect' };
  }
  /* S0：icon 左上角钉在角点 */
  function anchorIconAtSelBR(sel, iw, ih) {
    var o = brOrigin(sel);
    if (!o) return { left: 8, top: 8 };
    iw = iw || ICON_SLOT; ih = ih || ICON_SLOT;
    var left = o.x;
    var top = o.y;
    if (left + iw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - iw);
    if (top + ih > window.innerHeight - 8) top = Math.max(8, o.sel.bottom - ih - ANCHOR_GAP_Y);
    if (top < 8) top = 8;
    return { left: left, top: top };
  }
  /* S1：logo 左上角永远钉在图1角点，只向右展开；右侧不够就压缩 maxWidth，禁止向左翻折（翻折会整条贴到选区左侧） */
  function placeLiteAtSelBR(elm, sel) {
    if (!elm) return false;
    var o = brOrigin(sel);
    if (!o) return false;
    var room = Math.max(120, window.innerWidth - 8 - o.x);
    elm.style.right = 'auto';
    elm.style.left = o.x + 'px';
    elm.style.width = 'max-content';
    elm.style.maxWidth = Math.min(520, room) + 'px';
    var top = o.y;
    elm.style.top = '0px';
    elm.style.visibility = 'hidden';
    var h = Math.ceil(elm.offsetHeight) || 36;
    var w = Math.min(Math.ceil(elm.offsetWidth) || 240, Math.min(520, room));
    if (top + h > window.innerHeight - 8) top = Math.max(8, o.sel.bottom - h - ANCHOR_GAP_Y);
    if (top < 8) top = 8;
    elm.style.top = top + 'px';
    elm.style.visibility = 'visible';
    lastEntryPos = { left: o.x, top: top, width: w, anchorRight: o.x + w, mode: 'lite', pinRight: false };
    return true;
  }
  /* S2：推荐行钉在 S1 原位不跳；输入卡片叠在推荐上方 */
  function placeFullAtSelBR(elm, sel, pinChips, fromPos) {
    if (!elm) return false;
    var o = brOrigin(sel);
    if (!o) return false;
    var left = (fromPos && fromPos.left != null) ? fromPos.left : o.x;
    var chipTop = (fromPos && fromPos.top != null) ? fromPos.top : o.y;
    var roomRight = Math.max(200, window.innerWidth - 8 - left);
    var want = entryPanelW();
    if (fromPos && fromPos.width) want = Math.max(want, fromPos.width);
    if (elm.classList && elm.classList.contains('lui-bar-task')) {
      var taskKind = elm.getAttribute('data-task-kind') || '';
      want = Math.min(want, taskKind === 'calc' ? 390 : 430);
    }
    want = Math.min(Math.max(want, 320), roomRight);
    elm.style.maxWidth = 'calc(100vw - 16px)';
    elm.style.width = want + 'px';
    elm.style.left = left + 'px';
    elm.style.right = 'auto';
    elm.style.visibility = 'hidden';
    elm.style.top = '0px';
    var chipsRow = elm.querySelector('.lui-chips-row');
    var top = chipsRow ? (chipTop - chipsRow.offsetTop) : chipTop;
    if (top < 8) top = 8;
    if (top + elm.offsetHeight > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - 8 - (elm.offsetHeight || 96));
    }
    elm.style.top = top + 'px';
    elm.style.visibility = 'visible';
    lastEntryPos = { left: left, top: chipTop, width: want, anchorRight: left + want, mode: 'full', pinRight: false };
    return true;
  }
  function panelPosFromSelBR(sel, width) {
    var o = brOrigin(sel);
    if (!o) return null;
    var roomRight = Math.max(200, window.innerWidth - 8 - o.x);
    var want = width || entryPanelW();
    var top = o.y;
    if (top + 72 > window.innerHeight - 8) top = Math.max(8, o.sel.top - 72);
    if (want <= roomRight || roomRight >= 280) {
      var w = Math.min(want, roomRight);
      return { left: o.x, top: top, width: w, anchorRight: o.x + w, mode: 'full', pinRight: false };
    }
    var anchorRight = Math.min(window.innerWidth - 8, o.x + ICON_SLOT);
    var w2 = Math.min(want, Math.max(200, anchorRight - 8));
    return { left: anchorRight - w2, top: top, width: w2, anchorRight: anchorRight, mode: 'full', pinRight: true };
  }
  function refreshAnchorFromCtx(ctx) {
    if (!ctx || ctx.type !== 'cells') return lastEntryPos;
    lastEntryPos = panelPosFromSelBR(ctx, entryPanelW());
    return lastEntryPos;
  }
  function captureEntryPos() {
    if (cur && cur.tab && cur.tab.type === 'et') {
      var ctx = Editors.getContext(cur.tab);
      if (ctx && ctx.type === 'cells') return refreshAnchorFromCtx(ctx);
    }
    return lastEntryPos;
  }
  function syncEntryPosFrom(elm) {
    if (!elm) return;
    var r = elm.getBoundingClientRect();
    if (!r.width) return;
    var mode = 'lite';
    if (elm.classList && elm.classList.contains('lui-tbl-btn')) mode = 'icon';
    if (elm.classList && elm.classList.contains('lui-bar')) mode = 'full';
    lastEntryPos = {
      left: r.left, top: r.top, width: r.width, anchorRight: r.right,
      mode: mode, pinRight: false
    };
  }
  function placeEtEntryPanel(elm, pinChips) {
    if (cur && cur.tab && cur.tab.type === 'et') {
      var ctx = Editors.getContext(cur.tab);
      if (ctx && ctx.type === 'cells') {
        var keep = (lastEntryPos && (lastEntryPos.mode === 'lite' || lastEntryPos.mode === 'full')) ? lastEntryPos : null;
        return placeFullAtSelBR(elm, ctx, pinChips, keep);
      }
    }
    var pos = lastEntryPos || captureEntryPos();
    if (!pos) return false;
    elm.style.width = pos.width + 'px';
    elm.style.maxWidth = 'calc(100vw - 16px)';
    if (pos.pinRight && pos.anchorRight != null) {
      elm.style.left = 'auto';
      elm.style.right = (window.innerWidth - pos.anchorRight) + 'px';
    } else {
      elm.style.right = 'auto';
      elm.style.left = pos.left + 'px';
    }
    var top = pos.top;
    if (pinChips) {
      var chipsRow = elm.querySelector('.lui-chips-row');
      if (chipsRow) top = pos.top - chipsRow.offsetTop;
    }
    if (top < 8) top = 8;
    elm.style.top = top + 'px';
    return true;
  }
  function placeEtBar(ctx) {
    if (!barEl || !ctx) return;
    if (ctx.type === 'chart') placeChartBar(barEl, ctx.rect);
    else if (ctx.type === 'cells') {
      var keep = (lastEntryPos && (lastEntryPos.mode === 'lite' || lastEntryPos.mode === 'full' || lastEntryPos.mode === 'icon'))
        ? lastEntryPos : null;
      if (placeFullAtSelBR(barEl, ctx, false, keep)) return;
    }
    else if (barEl.classList.contains('lui-bar-et-entry') && placeEtEntryPanel(barEl, false)) return;
    else placeFixed(barEl, ctx.rect, false);
  }
  /* 滚动/缩放时重钉 S0/S1/S2，不关入口 */
  function repositionEtEntryCluster() {
    if (!cur || cur.tab.type !== 'et') return;
    var ctx = Editors.getContext(cur.tab);
    if (!ctx || ctx.type !== 'cells') return;
    if (liteRecEl) placeLiteAtSelBR(liteRecEl, ctx);
    if (tblBtnEl && tblBtnEl.style.display !== 'none') {
      var ip = anchorIconAtSelBR(ctx, tblBtnEl.offsetWidth || ICON_SLOT, tblBtnEl.offsetHeight || ICON_SLOT);
      tblBtnEl.style.right = 'auto';
      tblBtnEl.style.left = ip.left + 'px';
      tblBtnEl.style.top = ip.top + 'px';
    }
    if (barEl) placeEtBar(ctx);
  }
  function scheduleDwellLite(tab) {
    clearDwellTimer();
    clearLiteHold();
    if (hasLiteOffered && demoVariant() !== 'B') return; // 已收过一次：A/C/D 不再自动出；B 常驻另议
    var ms = dwellMs();
    if (ms < 0) return; // C：只留 icon
    if (ms === 0) {
      var ctx0 = Editors.getContext(tab);
      if (ctx0 && ctx0.type === 'cells') showLiteRec(tab, ctx0);
      return;
    }
    var keyAtSchedule = tab.doc && tab.doc.selRange
      ? (tab.doc.selRange.r1 + ':' + tab.doc.selRange.c1 + ':' + tab.doc.selRange.r2 + ':' + tab.doc.selRange.c2)
      : '';
    dwellTimer = setTimeout(function () {
      dwellTimer = null;
      if (!cur || cur.tab !== tab || barEl || playing) return;
      if (hasLiteOffered && demoVariant() !== 'B') return;
      var rg = tab.doc.selRange;
      if (!rg) return;
      var keyNow = rg.r1 + ':' + rg.c1 + ':' + rg.r2 + ':' + rg.c2;
      if (keyNow !== keyAtSchedule) return;
      var ctx = Editors.getContext(tab);
      if (ctx && ctx.type === 'cells') showLiteRec(tab, ctx);
    }, ms);
  }

  function markRecReady() {
    hasLiteOffered = true;
    if (tblBtnEl) {
      var btn = tblBtnEl.querySelector('.lui-et-entry');
      if (btn) btn.setAttribute('data-rec-ready', '1');
    }
  }

  function closeLiteRec(restoreIcon, instant) {
    clearLiteHold();
    if (!liteRecEl) {
      if (restoreIcon && tblBtnEl) tblBtnEl.style.display = '';
      return;
    }
    var node = liteRecEl;
    liteRecEl = null;
    function finish() {
      if (node && node.parentNode) node.remove();
      if (restoreIcon && tblBtnEl) {
        tblBtnEl.style.display = '';
        if (cur && cur.tab && cur.tab.type === 'et') {
          var ctxR = Editors.getContext(cur.tab);
          if (ctxR && ctxR.type === 'cells') {
            var ipR = anchorIconAtSelBR(ctxR, tblBtnEl.offsetWidth || ICON_SLOT, tblBtnEl.offsetHeight || ICON_SLOT);
            tblBtnEl.style.right = 'auto';
            tblBtnEl.style.left = ipR.left + 'px';
            tblBtnEl.style.top = ipR.top + 'px';
          }
        }
        tblBtnEl.classList.remove('is-fading-in');
        void tblBtnEl.offsetWidth;
        tblBtnEl.classList.add('is-fading-in');
      }
    }
    if (instant) { finish(); return; }
    node.classList.add('is-fading-out');
    setTimeout(finish, 220);
  }

  function scheduleLiteCollapse(tab, ctx) {
    clearLiteHold();
    var ms = holdMs();
    if (ms <= 0) return;
    liteRemainMs = ms;
    liteHoldStartedAt = Date.now();
    liteHoldTimer = setTimeout(function () {
      liteHoldTimer = null;
      if (!liteRecEl || barEl) return;
      markRecReady();
      closeLiteRec(true); // 淡出收回为 icon
    }, ms);
  }

  function pauseLiteCollapse() {
    if (!liteHoldTimer || litePaused) return;
    litePaused = true;
    clearTimeout(liteHoldTimer); liteHoldTimer = null;
    liteRemainMs = Math.max(0, liteRemainMs - (Date.now() - liteHoldStartedAt));
  }
  function resumeLiteCollapse(tab, ctx) {
    if (!litePaused || !liteRecEl) return;
    litePaused = false;
    if (liteRemainMs <= 0) {
      markRecReady();
      closeLiteRec(true);
      return;
    }
    liteHoldStartedAt = Date.now();
    liteHoldTimer = setTimeout(function () {
      liteHoldTimer = null;
      if (!liteRecEl || barEl) return;
      markRecReady();
      closeLiteRec(true);
    }, liteRemainMs);
  }

  function showLiteRec(tab, ctx, opts) {
    opts = opts || {};
    closeLiteRec(false, true);
    /* 用户正在读 hover tip：推荐出现时不关 tip，等指针离开入口区域再关 */
    var keepTip = !!(hoverTipEl && hoverTipEl.isConnected && !opts.fromHover);
    if (!keepTip) closeHoverTip();
    if (!ctx || ctx.type !== 'cells' || barEl) return;
    /* 直接结果优先于推荐浮条：数字、日期、外文都不再先展示旧推荐。 */
    var directItem = tab.type === 'et' ? directTaskForContext(ctx) : null;
    if (directItem && !directResultCollapsed && !window.DEMO_DEFER_DIRECT) {
      if (tblBtnEl) tblBtnEl.style.display = 'none';
      if (tab.doc) {
        tab.doc.etDirectResultKey = etContextKey(ctx);
        tab.doc.etDirectResultItem = directItem;
        tab.doc.etDirectShownKey = etContextKey(ctx);
      }
      showLayerTask(ctx, directItem);
      return;
    }
    var deferredDirect = tab.type === 'et' ? directTaskForContext(ctx) : null;
    var pool = lastLitePool.length && opts.fromHover
      ? lastLitePool
      : (recPoolForContext(ctx).lite || []);
    if (window.DEMO_DEFER_DIRECT && deferredDirect && !pool.some(function (x) { return x.id === deferredDirect.id; })) {
      pool.unshift(deferredDirect);
    }
    pool = filterLegacyStructureRecs(pool, ctx);
    if (pool.length < 4) {
      var freshPool = filterLegacyStructureRecs(recPoolForContext(ctx).lite || [], ctx);
      freshPool.forEach(function (c) {
        if (pool.length >= 4 || pool.some(function (x) { return x.id === c.id; })) return;
        pool.push(c);
      });
    }
    if (!pool.length) {
      /* 低确定性场景：推荐条不出现，恢复为 AI 图标入口。 */
      if (tblBtnEl) tblBtnEl.style.display = '';
      return;
    }
    pool = pool.slice(0, 2);
    lastLitePool = pool.slice();
    if (tblBtnEl) tblBtnEl.style.display = 'none';
    /* S1/hover 与 S2 同形态：短标题 + 类型色，无分类字 */
    liteRecEl = el(
      '<div class="lui-lite-rec is-morph" role="listbox" aria-label="选区快捷指令">' +
        '<button type="button" class="lui-lite-logo" title="打开输入框" aria-label="打开输入框">' +
          icon('lingxi_logo_m', 16) +
        '</button>' +
        '<div class="lui-lite-rec-items">' +
          pool.map(function (it, i) {
            var title = it.title || it.label || '';
            return '<button type="button" class="lui-lite-item is-short" data-i="' + i + '" data-type="' + esc(it.contentType || '') + '">' +
              '<span class="lui-lite-label">' + esc(title) + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</div>');
    document.body.appendChild(liteRecEl);
    if (!placeLiteAtSelBR(liteRecEl, ctx)) {
      var ip = anchorIconAtSelBR(ctx);
      liteRecEl.style.right = 'auto';
      liteRecEl.style.left = ip.left + 'px';
      liteRecEl.style.top = ip.top + 'px';
    }
    liteRecEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
    liteRecEl.addEventListener('mouseenter', pauseLiteCollapse);
    liteRecEl.addEventListener('mouseleave', function () {
      closeChipPromptTip();
      if (!hoverTipEl) resumeLiteCollapse(tab, ctx);
      setTimeout(function () {
        if (hoverTipEl && !entryClusterHovered(tblBtnEl && tblBtnEl.querySelector('.lui-et-entry'))) closeHoverTip();
      }, 220);
    });
    function goFull(pre) {
      markRecReady();
      closeChipPromptTip();
      if (liteRecEl) syncEntryPosFrom(liteRecEl);
      if (pre) adoptRecItem(ctx, pre, true);
      else openBar(ctx, '');
    }
    liteRecEl.querySelector('.lui-lite-logo').addEventListener('click', function () { goFull(null); });
    Array.prototype.forEach.call(liteRecEl.querySelectorAll('.lui-lite-item'), function (btn) {
      var item = pool[+btn.getAttribute('data-i')];
      var fullPrompt = (item && (item.prompt || item.title || item.label)) || '';
      btn.addEventListener('mouseenter', function () {
        pauseLiteCollapse();
        showChipPromptTip(btn, fullPrompt);
      });
      btn.addEventListener('mouseleave', function () { closeChipPromptTip(); });
      btn.addEventListener('click', function () {
        if (window.DEMO_DEFER_DIRECT && item && deferredDirect && item.id === deferredDirect.id) {
          markRecReady();
          closeLiteRec(false);
          showLayerTask(ctx, item);
          return;
        }
        goFull(item);
      });
    });
    /* B 常驻不收回；其余方案展示后计时收回。悬停/读 tip 时暂停 */
    if (holdMs() > 0) {
      scheduleLiteCollapse(tab, ctx);
      if (keepTip) pauseLiteCollapse();
    } else {
      markRecReady();
    }
  }

  function closeTaskLayer() {
    if (taskLayerEl) {
      if (taskLayerEl === barEl) {
        taskLayerEl = null;
        closeBar('task');
        directResultCollapsed = true;
        restoreResultIcon();
        return;
      }
      taskLayerEl.remove();
      taskLayerEl = null;
      directResultCollapsed = true;
      restoreResultIcon();
    } else if (barEl && barEl.classList && barEl.classList.contains('lui-bar-task')) {
      closeBar('task');
      directResultCollapsed = true;
      restoreResultIcon();
    }
  }

  function restoreResultIcon() {
    if (!cur || !cur.tab || cur.tab.type !== 'et' || !cur.tab.doc || !cur.tab.doc.selRange) return;
    /* 直接结果路径在结果卡出现前没有创建入口按钮；关闭结果卡后重新走一次
       选区入口创建逻辑，确保 AI 角标可见并承接输入框，而不是只恢复一个不存在的旧节点。 */
    if (!tblBtnEl) {
      LUI.onTblRangeSel(cur.tab);
      setTimeout(function () {
        if (cur && cur.tab && cur.tab.type === 'et' && cur.tab.doc && cur.tab.doc.selRange && !tblBtnEl) {
          LUI.onTblRangeSel(cur.tab);
        }
      }, 0);
      return;
    }
    if (tblBtnEl) {
      tblBtnEl.style.display = '';
      var ctx = Editors.getContext(cur.tab);
      if (ctx && ctx.type === 'cells') {
        var pos = anchorIconAtSelBR(ctx, tblBtnEl.offsetWidth || ICON_SLOT, tblBtnEl.offsetHeight || ICON_SLOT);
        tblBtnEl.style.right = 'auto';
        tblBtnEl.style.left = pos.left + 'px';
        tblBtnEl.style.top = pos.top + 'px';
      }
    }
  }
  /* 双向译文表：每项两侧自动识别中/英，不依赖写入顺序；覆盖台账英文摘要+状态/科目等 */
  var TRANSLATE_PAIRS = [
    ['Customer visit in East China', '华东客户拜访'],
    ['Channel dinner with partner', '渠道伙伴晚宴'],
    ['Office supplies purchase', '办公用品采购'],
    ['Shenzhen roadshow travel', '深圳巡展差旅'],
    ['Campaign sync meeting', '活动同步会议'],
    ['Renewal discussion travel', '续约沟通差旅'],
    ['Internal training workshop', '内部培训工作坊'],
    ['Follow-up customer visit', '客户回访'],
    ['Appreciation dinner', '答谢宴'],
    ['Printer cartridge refill', '打印机硒鼓补充'],
    ['Joint visit with channel', '渠道联合拜访'],
    ['Local transportation', '市内交通'],
    ['Afternoon tea with prospect', '潜客下午茶'],
    ['Chengdu customer travel', '成都客户差旅'],
    ['Workstation accessories', '工位配件'],
    ['Pre-signing hospitality', '签约前招待'],
    ['Channel quarterly review', '渠道季度复盘'],
    ['Sales enablement course', '销售赋能课程'],
    ['Expansion opportunity visit', '扩容机会拜访'],
    ['Partner appreciation', '伙伴答谢'],
    ['Monthly office restock', '月度办公补货'],
    ['Pending itinerary', '行程待定'],
    ['Sales Dept', '销售部'], ['Marketing Dept', '市场部'], ['General Affairs', '综合部'],
    ['HR Dept', '人资部'], ['Finance Dept', '财务部'],
    ['Travel', '差旅'], ['Entertainment', '招待'], ['Office', '办公'], ['Training', '培训'], ['Transport', '交通'],
    ['Reimbursed', '已报销'], ['Awaiting invoice', '待发票'], ['In approval', '审批中'], ['Draft', '草稿'],
    ['Received in stock', '已入库'],
    ['Beijing', '北京'], ['Shanghai', '上海'], ['Shenzhen', '深圳'], ['Guangzhou', '广州'], ['Hangzhou', '杭州'], ['Chengdu', '成都']
  ];
  function looksEnglish(text) {
    var t = String(text || '');
    var en = (t.match(/[A-Za-z]/g) || []).length;
    var zh = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
    return en > zh;
  }
  function pairEnZh(pair) {
    var a = String(pair[0] || '');
    var b = String(pair[1] || '');
    var aZh = /[\u4e00-\u9fa5]/.test(a);
    var bZh = /[\u4e00-\u9fa5]/.test(b);
    if (aZh && !bZh) return { zh: a, en: b };
    if (!aZh && bZh) return { en: a, zh: b };
    return { en: a, zh: b };
  }
  function translateOne(text, toLang) {
    var s = String(text || '').trim();
    if (!s) return s;
    var i, sides, from, to, fromLen;
    /* 整句精确匹配 */
    for (i = 0; i < TRANSLATE_PAIRS.length; i++) {
      sides = pairEnZh(TRANSLATE_PAIRS[i]);
      from = toLang === 'zh' ? sides.en : sides.zh;
      to = toLang === 'zh' ? sides.zh : sides.en;
      if (from && s === from) return to;
      if (to && s === to) return s;
    }
    /* 子串替换：按源侧长度降序，避免短词截断长句 */
    var out = s;
    var ordered = TRANSLATE_PAIRS.slice().map(pairEnZh).sort(function (a, b) {
      fromLen = toLang === 'zh' ? a.en.length : a.zh.length;
      return (toLang === 'zh' ? b.en.length : b.zh.length) - fromLen;
    });
    for (i = 0; i < ordered.length; i++) {
      sides = ordered[i];
      from = toLang === 'zh' ? sides.en : sides.zh;
      to = toLang === 'zh' ? sides.zh : sides.en;
      if (from && out.indexOf(from) >= 0) out = out.split(from).join(to);
    }
    return out;
  }
  function demoTranslateLines(ctx, lang) {
    var entries = liveCellEntries(ctx);
    var parts = entries.length
      ? entries.map(function (e) { return String(e.text || '').trim(); }).filter(Boolean)
      : String(ctx && ctx.text || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) return ['（选区无文本）'];
    return parts.map(function (s) { return translateOne(s, lang); });
  }
  function writeTranslateReplace(ctx, lines) {
    if (!cur || !cur.tab || !ctx || !ctx.range || !window.EditorAPI) return Promise.resolve(false);
    var entries = liveCellEntries(ctx);
    if (!entries.length) return Promise.resolve(false);
    var chain = Promise.resolve(true);
    entries.forEach(function (en, i) {
      var val = lines[i] != null ? lines[i] : '';
      chain = chain.then(function () {
        return EditorAPI.apply(cur.tab.id, {
          type: 'et.fillRange',
          anchor: colLetter(en.c) + en.r,
          rows: [[val]]
        }, ctx);
      });
    });
    return chain.then(function () { return true; });
  }
  function demoCalcValue(ctx, kind) {
    var nums = String(ctx && ctx.text || '').match(/-?\d+(?:\.\d+)?/g) || [];
    var vals = nums.map(Number).filter(function (n) { return !isNaN(n); });
    if (!vals.length) vals = [860, 1280, 320, 1460];
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    if (kind === 'avg') return Math.round(sum / vals.length);
    if (kind === 'count') return vals.length;
    if (kind === 'max') return Math.max.apply(null, vals);
    if (kind === 'min') return Math.min.apply(null, vals);
    return sum;
  }
  function formatCalcDisplay(kind, val) {
    if (kind === 'count') return String(val);
    return '¥' + Number(val).toLocaleString('en-US');
  }
  function calcFormulaFor(kind, a1) {
    var r = a1 || 'A1';
    if (kind === 'avg') return '=AVERAGE(' + r + ')';
    if (kind === 'count') return '=COUNT(' + r + ')';
    return '=SUM(' + r + ')';
  }
  function writeCalcBeside(ctx, value, place) {
    if (!cur || !cur.tab || !ctx || !ctx.range || !window.EditorAPI) return Promise.resolve(false);
    return EditorAPI.apply(cur.tab.id, {
      type: 'et.calcRange',
      range: ctx.range,
      place: place || 'below',
      value: value
    }, ctx);
  }
  /* 字段值必须是源文本子串，禁止编造；优先返回原文片段（含「元」等） */
  function onlyIfInSource(src, val) {
    if (!val) return '';
    return String(src).indexOf(String(val)) >= 0 ? String(val) : '';
  }
  /* 只读选区真实单元格 */
  function liveCellEntries(ctx) {
    if (cur && cur.tab && cur.tab.type === 'et' && window.Editors && Editors.getContext) {
      var live = Editors.getContext(cur.tab);
      if (live && live.type === 'cells' && live.cellEntries && live.cellEntries.length) return live.cellEntries;
      if (live && live.type === 'cells' && live.range) {
        var m = cur.tab.doc;
        var rg = live.range;
        var list = [];
        for (var r = rg.r1; r <= rg.r2; r++) {
          for (var c = rg.c1; c <= rg.c2; c++) {
            var addr = String.fromCharCode(65 + Math.min(c, 23)) + r;
            var v = m.cells[addr];
            if (v != null && String(v).trim() !== '') list.push({ r: r, c: c, text: String(v) });
          }
        }
        if (list.length) return list;
      }
    }
    if (ctx && ctx.cellEntries && ctx.cellEntries.length) return ctx.cellEntries;
    return [];
  }
  function normalizeDateValue(value) {
    var s = String(value || '').trim();
    var m;
    if ((m = /^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/.exec(s))) {
      return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    }
    if ((m = /^(\d{4})年(\d{1,2})月(\d{1,2})日?$/.exec(s))) {
      return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    }
    if ((m = /^(\d{1,2})月(\d{1,2})日?$/.exec(s))) {
      return '2026-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
    }
    return s;
  }

  function demoDateRows(ctx) {
    return liveCellEntries(ctx).map(function (en) {
      var src = String(en.text || '').trim();
      return { r: en.r, c: en.c, text: src, line: normalizeDateValue(src) };
    }).filter(function (x) { return x.text && x.line; }).slice(0, 5);
  }

  function writeDateFormat(ctx, rows) {
    if (!cur || !cur.tab || !ctx || !ctx.range || !window.EditorAPI) return Promise.resolve(false);
    var list = rows || [];
    var chain = Promise.resolve(true);
    list.forEach(function (row) {
      chain = chain.then(function () {
        return EditorAPI.apply(cur.tab.id, {
          type: 'et.fillRange',
          anchor: colLetter(row.c) + row.r,
          rows: [[row.line]]
        }, ctx);
      });
    });
    return chain;
  }

  /* 提取直接结果只使用前置判断已经确认的单一目标字段。 */
  function demoExtractRows(ctx, extractTarget) {
    if (extractTarget && extractTarget.rows) return extractTarget.rows.slice();
    var target = extractTargetForContext(ctx);
    if (target && target.rows) return target.rows.slice();
    var entries = [];
    return entries.map(function (en) {
      var src = String(en.text || '');
      return {
        r: en.r,
        c: en.c,
        text: src,
        line: '',
        cols: []
      };
    });
  }
  function demoExtractLines(ctx) {
    var rows = demoExtractRows(ctx);
    if (!rows.length) return ['选区内没有可提取的文字'];
    return rows.map(function (x) { return x.line; });
  }
  function demoSplitRows(ctx) {
    var entries = liveCellEntries(ctx);
    var rows = [];
    entries.forEach(function (en) {
      var chunk = String(en.text || '').trim();
      if (!chunk || /^(业务标签|联系信息|日期|科目)$/.test(chunk)) return;
      /* 只按真实分隔符切开，结果段必须来自原文 */
      if (!/[,，|｜/;；]/.test(chunk)) return;
      var parts = chunk.split(/[,，|｜/;；]/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (parts.length < 2) return;
      rows.push({ r: en.r, c: en.c, cols: parts });
    });
    return rows.slice(0, 40);
  }
  function colLetter(c) {
    c = Math.max(0, Math.min(25, c | 0));
    return String.fromCharCode(65 + c);
  }
  /* 从选区右侧起找一段空列，避免盖住业务标签等已有列 */
  function findEmptyBesideCol(ctx, width) {
    width = Math.max(1, width || 1);
    var rg = ctx.range;
    var m = cur && cur.tab && cur.tab.doc;
    var start = rg.c2 + 1;
    function cellAt(r, c) {
      if (!m || c > 23) return '';
      return m.cells[String.fromCharCode(65 + c) + r] || '';
    }
    function colBusy(c) {
      if (cellAt(1, c)) return true;
      for (var r = rg.r1; r <= Math.min(rg.r2, rg.r1 + 40); r++) {
        if (cellAt(r, c)) return true;
      }
      return false;
    }
    while (start <= 24 - width) {
      var ok = true;
      for (var w = 0; w < width; w++) {
        if (colBusy(start + w)) { ok = false; break; }
      }
      if (ok) return start;
      start++;
    }
    return Math.min(rg.c2 + 1, 23);
  }
  /* 提取写旁列：原样写入一列，与源行对齐，不加解析列名 */
  function writeExtractBeside(ctx, extractRows) {
    if (!cur || !cur.tab || !ctx || !ctx.range || !window.EditorAPI) return Promise.resolve(false);
    var rows = extractRows;
    if (!rows || !rows.length) return Promise.resolve(false);
    var startC = findEmptyBesideCol(ctx, 1);
    if (startC > 23) return Promise.resolve(false);
    if (typeof rows[0] === 'string') {
      return EditorAPI.apply(cur.tab.id, {
        type: 'et.fillRange',
        anchor: colLetter(startC) + ctx.range.r1,
        rows: rows.map(function (x) { return [x]; })
      }, ctx).then(function () { return true; });
    }
    var chain = Promise.resolve(true);
    rows.forEach(function (row) {
      if (!row || row.r == null) return;
      var val = row.line != null ? row.line : ((row.cols && row.cols[0]) || '');
      chain = chain.then(function () {
        return EditorAPI.apply(cur.tab.id, {
          type: 'et.fillRange',
          anchor: colLetter(startC) + row.r,
          rows: [[val]]
        }, ctx);
      });
    });
    return chain.then(function () { return true; });
  }
  function writeSplitBeside(ctx, splitRows) {
    if (!cur || !cur.tab || !ctx || !ctx.range || !window.EditorAPI) return Promise.resolve(false);
    var rows = splitRows || [];
    if (!rows.length) return Promise.resolve(false);
    var width = 1;
    rows.forEach(function (row) {
      var cols = row.cols || row;
      if (cols && cols.length > width) width = cols.length;
    });
    var startC = findEmptyBesideCol(ctx, width);
    if (startC > 25) return Promise.resolve(false);
    var chain = Promise.resolve(true);
    rows.forEach(function (row) {
      var r = row.r != null ? row.r : ctx.range.r1;
      var cols = (row.cols || row).slice();
      while (cols.length < width) cols.push('');
      chain = chain.then(function () {
        return EditorAPI.apply(cur.tab.id, {
          type: 'et.fillRange',
          anchor: colLetter(startC) + r,
          rows: [cols]
        }, ctx);
      });
    });
    return chain.then(function () { return true; });
  }
  function resolveRecItem(item, ctx) {
    if (!item) return item;
    var title = item.title || item.label || '';
    var id = item.id || '';
    if (!id) {
      Object.keys(RULE_CMDS).some(function (k) {
        if (RULE_CMDS[k].title === title) { id = k; return true; }
        return false;
      });
      if (!id && /提取/.test(title)) id = 'extract';
      if (!id && /翻译|译成/.test(title)) id = 'translate';
      if (!id && /求和|合计/.test(title)) id = 'sum';
      if (!id && /平均/.test(title)) id = 'avg';
      if (!id && /计数|个数/.test(title)) id = 'count';
      if (!id && title === '分列') id = 'split';
      if (!id && title === '新建表格') id = 'create';
      if (!id && title === '填表明细') id = 'fill_form';
      if (!id && title === '做同款') id = 'clone';
      if (!id && title === '生成图表') id = 'chart';
    }
    var rule = id && RULE_CMDS[id];
    if (!rule) return item;
    /* 有选区上下文时统一走 buildCmdPrompt，避免缓存旧的实现口吻文案 */
    var prompt = ctx ? buildCmdPrompt(id, ctx) : (item.prompt || rule.prompt);
    return {
      id: id,
      title: item.title || rule.title,
      label: item.label || item.title || rule.title,
      prompt: prompt,
      contentType: item.contentType || rule.contentType,
      intent: rule.intent || item.intent || id,
      layer: rule.layer || item.layer || 'L3',
      action: 'fill_prompt',
      extractTarget: item.extractTarget || null
    };
  }

  /* 推荐点击统一：只置入画布圈选输入框，不跳侧栏、不把选区写进侧栏输入框 */
  function placeRecIntoCanvasBar(ctx, item) {
    item = resolveRecItem(item, ctx) || item;
    var id = item.id || '';
    if (id === 'fill') id = 'fill_form';
    var text = item.prompt || (BUILD_CMD_IDS[id] ? buildCmdPrompt(id, ctx) : '') ||
      item.label || item.title || '';
    openBar(ctx, text);
  }
  function taskKindOf(item) {
    item = resolveRecItem(item) || item;
    var id = (item && item.id) || '';
    var intent = (item && item.intent) || '';
    var title = (item && (item.title || item.label)) || '';
    var layer = (item && item.layer) || 'L3';
    /* 提取需要用户补充对象和写入位置，只作为推荐指令，不直接打开结果卡。 */
    if (id === 'extract' || intent === 'edit_text_extract' || /提取/.test(title)) return '';
    if (id === 'date_format' || intent === 'edit_date_format' || /日期格式|统一日期/.test(title)) return 'date_format';
    /* 分列：直接执行写入，不进结果预览面板 */
    if (id === 'split' || intent === 'edit_struct_split' || title === '分列') return '';
    if (layer === 'L1' || /ask_calc|ask_view/.test(intent) || /求和|平均|合计|计数/.test(title)) return 'calc';
    if (/translate/.test(id) || /translate/.test(intent) || /翻译|译成/.test(title)) return 'translate';
    return '';
  }
  /* 本期直接出结果三类：A 聚合问数 / B 翻译 / C 日期格式。提取只进入输入框。 */
  function showLayerTask(ctx, item) {
    closeTaskLayer();
    /* 打开任务面板时重读当前选区，避免用旧 ctx 抽到选区外内容 */
    if (cur && cur.tab && cur.tab.type === 'et' && window.Editors && Editors.getContext) {
      var liveCtx = Editors.getContext(cur.tab);
      if (liveCtx && liveCtx.type === 'cells') ctx = liveCtx;
    }
    item = resolveRecItem(item, ctx);
    var kind = taskKindOf(item);
    if (!kind) return false;
    directResultCollapsed = false;
    closeLiteRec(false, true);
    closeMenu(); closeTblBtn(); closeHoverTip(); closeChipPromptTip();
    if (barEl) closeBar('replace');
    barCtx = ctx;
    var CALC_MODES = [
      { id: 'sum', title: '求和' },
      { id: 'avg', title: '平均值' },
      { id: 'count', title: '计数' }
    ];
    var taskTitle = item.title || (kind === 'translate' ? '翻译' : kind === 'extract' ? '提取文字' : kind === 'date_format' ? '统一日期格式' : '求和');
    var calcKind = /平均/.test(taskTitle) ? 'avg' : (/计数|个数/.test(taskTitle) ? 'count' : 'sum');
    var calcVal = demoCalcValue(ctx, calcKind);
    /* 翻译：自动检测源文语种，默认译向对立语言；显式「译成中文/英文」优先 */
    var sampleText = '';
    if (kind === 'translate') {
      var liveEntries = liveCellEntries(ctx);
      sampleText = liveEntries.length
        ? liveEntries.map(function (e) { return e.text; }).join('\n')
        : String(ctx && ctx.text || '');
    }
    var lang = /英文|English/.test(taskTitle) ? 'en' : 'zh';
    var extractRows = kind === 'extract' ? demoExtractRows(ctx, item.extractTarget) : [];
    var dateRows = kind === 'date_format' ? demoDateRows(ctx) : [];
    var rangeLabel = (ctx && (ctx.a1 || ctx.a1Start)) || '';
    function resultHtml() {
      if (kind === 'translate') {
        return demoTranslateLines(ctx, lang).map(function (line) {
          return '<div class="lui-task-line">' + esc(line) + '</div>';
        }).join('');
      }
      if (kind === 'extract') {
        if (!extractRows.length) {
          return '<div class="lui-task-line">选区内没有可提取的文字</div>';
        }
        return extractRows.map(function (row) {
          return '<div class="lui-task-compare"><span>' + esc(row.text) + '</span><b>→</b><span>' + esc(row.line) + '</span></div>';
        }).join('');
      }
      if (kind === 'date_format') {
        if (!dateRows.length) return '<div class="lui-task-line">选区内没有可识别的日期</div>';
        return '<div class="lui-task-date-head"><span>原值</span><span>统一为 YYYY-MM-DD</span></div>' +
          dateRows.map(function (row) {
            return '<div class="lui-task-compare"><span>' + esc(row.text) + '</span><b>→</b><span>' + esc(row.line) + '</span></div>';
          }).join('');
      }
      return '<div class="lui-task-value">' + esc(formatCalcDisplay(calcKind, calcVal)) + '</div>' +
        (rangeLabel ? '<div class="lui-task-range">' + esc(rangeLabel) + '</div>' : '');
    }
    var headHtml;
    if (kind === 'calc') {
      headHtml = '<div class="lui-task-head lui-task-head-modes">' +
        '<div class="lui-task-modes" role="tablist">' +
          CALC_MODES.map(function (m) {
            return '<button type="button" class="lui-task-mode' + (m.id === calcKind ? ' is-on' : '') +
              '" data-calc-mode="' + m.id + '" role="tab">' + esc(m.title) + '</button>';
          }).join('') +
        '</div>' +
        '<button type="button" class="lui-task-close" data-task-close aria-label="关闭">×</button></div>';
    } else {
      headHtml = '<div class="lui-task-head"><b>' + esc(taskTitle) + '</b>' +
        '<button type="button" class="lui-task-close" data-task-close aria-label="关闭">×</button></div>';
    }
    var toolsHtml;
    if (kind === 'translate') {
      toolsHtml = '<button type="button" data-task-apply>替换选区</button>' +
        '<button type="button" class="is-ghost" data-task-copy>复制</button>' +
        '<button type="button" class="is-ghost" data-task-regen>重新生成</button>';
    } else if (kind === 'extract') {
      toolsHtml = '<button type="button" data-task-side>写到旁列</button>' +
        '<button type="button" class="is-ghost" data-task-copy>复制</button>';
    } else if (kind === 'date_format') {
      toolsHtml = '<button type="button" data-task-date-apply>应用到选区</button>' +
        '<button type="button" class="is-ghost" data-task-copy>复制</button>';
    } else {
      toolsHtml = '<button type="button" data-task-below>写到下方</button>' +
        '<button type="button" data-task-right>写到右侧</button>' +
        '<button type="button" data-task-formula>插入公式</button>' +
        '<button type="button" class="is-ghost" data-task-copy>复制</button>';
    }
    barEl = el(
      '<div class="lui-bar lui-bar-et-entry lui-bar-task" data-task-layer="' + (item.layer || '') + '" data-task-kind="' + kind + '">' +
        '<div class="lui-task-panel">' +
          headHtml +
          (kind === 'translate'
            ? '<div class="lui-task-langs">' +
                '<button type="button" class="lui-task-lang" data-src-lang>自动检测</button>' +
                '<span class="lui-task-arrow">→</span>' +
                '<button type="button" class="lui-task-lang is-target" data-tgt-lang>' + (lang === 'en' ? 'English' : '中文') + '</button>' +
              '</div>'
            : '') +
          '<div class="lui-task-result" data-task-result>' + resultHtml() + '</div>' +
          '<div class="lui-task-tools">' + toolsHtml + '</div>' +
          '<div class="lui-task-follow">' +
            '<input class="lui-task-follow-input" type="text" placeholder="继续补充要求…" />' +
            '<button type="button" class="lui-task-follow-send" data-task-send aria-label="发送">' + icon('paper_plane', 14) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>');
    document.body.appendChild(barEl);
    taskLayerEl = barEl;
    placeEtBar(ctx);
    function refreshResult() {
      var box = barEl.querySelector('[data-task-result]');
      if (box) box.innerHTML = resultHtml();
    }
    function copyText() {
      if (kind === 'translate') return demoTranslateLines(ctx, lang).join('\n');
      if (kind === 'extract') return extractRows.map(function (r) { return r.line; }).join('\n');
      if (kind === 'date_format') return dateRows.map(function (r) { return r.line; }).join('\n');
      return String(calcVal);
    }
    barEl.querySelector('[data-task-close]').addEventListener('click', function () { closeTaskLayer(); });
    Array.prototype.forEach.call(barEl.querySelectorAll('[data-calc-mode]'), function (btn) {
      btn.addEventListener('click', function () {
        calcKind = btn.getAttribute('data-calc-mode');
        calcVal = demoCalcValue(ctx, calcKind);
        Array.prototype.forEach.call(barEl.querySelectorAll('[data-calc-mode]'), function (x) {
          x.classList.toggle('is-on', x === btn);
        });
        refreshResult();
      });
    });
    var tgt = barEl.querySelector('[data-tgt-lang]');
    if (tgt) {
      tgt.addEventListener('click', function () {
        if (kind === 'translate' && /翻译成中文/.test(taskTitle)) return;
        lang = lang === 'en' ? 'zh' : 'en';
        tgt.textContent = lang === 'en' ? 'English' : '中文';
        refreshResult();
      });
    }
    barEl.querySelector('[data-task-copy]').addEventListener('click', function () {
      try { navigator.clipboard.writeText(copyText()); } catch (e) {}
      toastLite('已复制');
    });
    var regen = barEl.querySelector('[data-task-regen]');
    if (regen) regen.addEventListener('click', function () { refreshResult(); });
    var applyBtn = barEl.querySelector('[data-task-apply]');
    if (applyBtn) applyBtn.addEventListener('click', function () {
      var lines = demoTranslateLines(ctx, lang);
      writeTranslateReplace(ctx, lines).then(function (ok) {
        toastLite(ok === false ? '替换选区失败' : '已替换选区');
        closeTaskLayer();
      });
    });
    var sideBtn = barEl.querySelector('[data-task-side]');
    if (sideBtn) sideBtn.addEventListener('click', function () {
      writeExtractBeside(ctx, extractRows).then(function (ok) {
        toastLite(ok === false ? '写到旁列失败' : '已按源行写入旁列');
        closeTaskLayer();
      });
    });
    var dateApplyBtn = barEl.querySelector('[data-task-date-apply]');
    if (dateApplyBtn) dateApplyBtn.addEventListener('click', function () {
      writeDateFormat(ctx, dateRows).then(function (ok) {
        toastLite(ok === false ? '应用日期格式失败' : '已统一日期格式');
        closeTaskLayer();
      });
    });
    function onWrite(place, label, value) {
      writeCalcBeside(ctx, value != null ? value : calcVal, place).then(function (ok) {
        toastLite(ok === false ? (label + '失败') : label);
        closeTaskLayer();
      });
    }
    var belowBtn = barEl.querySelector('[data-task-below]');
    if (belowBtn) belowBtn.addEventListener('click', function () { onWrite('below', '已写到选区下方'); });
    var rightBtn = barEl.querySelector('[data-task-right]');
    if (rightBtn) rightBtn.addEventListener('click', function () { onWrite('right', '已写到选区右侧'); });
    var formulaBtn = barEl.querySelector('[data-task-formula]');
    if (formulaBtn) formulaBtn.addEventListener('click', function () {
      onWrite('below', '已在下方插入公式', calcFormulaFor(calcKind, rangeLabel));
    });
    barEl.querySelector('[data-task-send]').addEventListener('click', function () {
      var v = (barEl.querySelector('.lui-task-follow-input').value || '').trim();
      if (!v) return;
      var modeTitle = CALC_MODES.filter(function (m) { return m.id === calcKind; })[0];
      submit(ctx, (item.prompt || (modeTitle && modeTitle.title) || taskTitle) + '。补充：' + v);
    });
    barEl.querySelector('.lui-task-follow-input').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        barEl.querySelector('[data-task-send]').click();
      }
    });
    return true;
  }

  /*
   * 推荐指令点击统一规范（画布内闭环，不跳侧栏）：
   * 1) 计算 / 翻译 / 日期 / 窄范围提取 → 任务结果面板
   * 2) 分列、去重、填充、新建表格、填表明细 → 置入圈选输入框，不直发
   * 禁止：打开侧栏、把选区/表头塞进侧栏输入框
   */
  function adoptRecItem(ctx, item, fromLite) {
    if (!item) return;
    item = resolveRecItem(item, ctx);
    if (showLayerTask(ctx, item)) return;
    placeRecIntoCanvasBar(ctx, item);
    if (previewVariant()) showPreviewForItem(ctx, item);
  }

  /* A+ 演示：只有用户点击明确的“看效果”意图后，才展示同类型预览。
     这是占位数据，不代表最终推荐规则；不改变 A 默认链路。 */
  function previewKind(item) {
    var s = String((item && (item.title || item.label || '')) + ' ' + (item && item.contentType || ''));
    if (/美化|样式|格式/.test(s)) return 'style';
    if (/同款|新建表格|填表明细/.test(s)) return 'template';
    if (/汇总|趋势|图表|看板/.test(s)) return 'chart';
    return '';
  }
  function showPreviewForItem(ctx, item) {
    var kind = previewKind(item);
    if (!kind || !barEl) return;
    var row = barEl.querySelector('.lui-preview-row');
    if (!row) return;
    var data = {
      style: [
        { title: '清爽商务', desc: '浅色表头 · 金额列突出', tone: 'blue' },
        { title: '重点汇总', desc: '分组层级 · 合计高亮', tone: 'purple' },
        { title: '轻量数据', desc: '低对比度 · 适合持续录入', tone: 'green' }
      ],
      template: [
        { title: '费用台账', desc: '日期 · 科目 · 金额 · 部门', tone: 'blue' },
        { title: '项目进度', desc: '负责人 · 状态 · 截止日期', tone: 'purple' },
        { title: '销售汇总', desc: '客户 · 区域 · 金额 · 环比', tone: 'green' }
      ],
      chart: [
        { title: '柱状对比', desc: '按分类比较金额', tone: 'blue' },
        { title: '趋势折线', desc: '按日期观察变化', tone: 'purple' },
        { title: '占比环图', desc: '查看分类构成', tone: 'green' }
      ]
    }[kind];
    var currentIndex = 0;
    function renderPreview() {
      var x = data[currentIndex];
      row.innerHTML = '<div class="lui-preview-head"><span>' +
      (kind === 'style' ? '推荐样式' : kind === 'template' ? '推荐模板' : '推荐图表') +
      '</span><small>已按当前选区生成预览</small></div>' +
      '<div class="lui-preview-cards">' +
        '<button type="button" class="lui-preview-card is-selected tone-' + x.tone + '" data-preview-kind="' + kind + '">' +
          '<span class="lui-preview-thumb is-live">' +
            (kind === 'chart'
              ? '<i class="mini-chart"><b></b><b></b><b></b><b></b></i>'
              : '<i class="mini-table"><b></b><b></b><b></b><b></b><b></b></i>') +
          '</span>' +
          '<span class="lui-preview-card-copy"><b>' + esc(x.title) + '</b><small>' + esc(x.desc) + '</small></span>' +
        '</button>' +
      '</div>' +
      '<div class="lui-preview-actions">' +
        '<button type="button" data-preview-apply>应用</button>' +
        '<button type="button" data-preview-adjust>调整</button>' +
        '<button type="button" data-preview-cancel>取消</button>' +
      '</div>' +
      '<div class="lui-preview-scope"><span>应用到</span><button type="button" class="is-current">当前选区</button><button type="button">当前工作表</button></div>';
      wirePreviewActions(x);
    }
    function wirePreviewActions(x) {
      row.querySelector('[data-preview-adjust]').addEventListener('click', function () {
        var input = barEl.querySelector('.lui-bar-input');
        input.value = '请按“' + x.title + '”的效果处理当前选区。';
        input.classList.remove('is-chip-preview');
        autoGrowInput(input);
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      });
      row.querySelector('[data-preview-cancel]').addEventListener('click', function () {
        row.hidden = true;
        row.classList.remove('is-visible');
      });
      row.querySelector('[data-preview-apply]').addEventListener('click', function () {
        var scope = row.querySelector('.lui-preview-scope .is-current').textContent;
        toastLite('已应用「' + x.title + '」到' + scope);
        row.hidden = true;
        row.classList.remove('is-visible');
      });
      Array.prototype.forEach.call(row.querySelectorAll('.lui-preview-scope button'), function (scopeBtn) {
        scopeBtn.addEventListener('click', function () {
          Array.prototype.forEach.call(row.querySelectorAll('.lui-preview-scope button'), function (y) { y.classList.remove('is-current'); });
          scopeBtn.classList.add('is-current');
        });
      });
    }
    renderPreview();
    row.hidden = false;
    row.classList.add('is-visible');
  }

  function toastLite(msg) {
    var t = document.getElementById('lui-lite-toast');
    if (!t) {
      t = el('<div id="lui-lite-toast" class="lui-lite-toast"></div>');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastLite._t);
    toastLite._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  /* 表格选区/图表切换时清理旧入口、旧草稿和「当前选区已发送」标记。 */
  LUI.onEtSelectionChanged = function (tab) {
    if (!cur || cur.tab !== tab || tab.type !== 'et') return;
    closeTaskLayer();
    clearDwellTimer();
    clearLiteHold();
    closeLiteRec(false);
    hasLiteOffered = false;
    lastLitePool = [];
    lastEntryPos = null;
    closeTblBtn(); closeObjMenu(); closeHoverTip();
    var ctx = Editors.getContext(tab);
    var key = etContextKey(ctx);
    if (tab.doc.etAiSentKey && tab.doc.etAiSentKey !== key) tab.doc.etAiSentKey = '';
    if (tab.doc.etAiDraft && tab.doc.etAiDraft.key !== key) tab.doc.etAiDraft = null;
  };

  /* 列宽/布局变了但选区未变：只重锚入口与短指令，不拆选区状态 */
  LUI.syncEtSelChrome = function (tab) {
    if (!cur || cur.tab !== tab || tab.type !== 'et') return;
    var ctx = Editors.getContext(tab);
    if (!ctx || ctx.type !== 'cells' || !ctx.rect) return;
    if (tblBtnEl) {
      var iconPos = anchorIconAtSelBR(ctx, tblBtnEl.offsetWidth || ICON_SLOT, tblBtnEl.offsetHeight || ICON_SLOT);
      tblBtnEl.style.left = iconPos.left + 'px';
      tblBtnEl.style.top = iconPos.top + 'px';
      var mode = (lastEntryPos && lastEntryPos.mode) || 'icon';
      lastEntryPos = {
        left: iconPos.left, top: iconPos.top, width: ICON_SLOT,
        anchorRight: iconPos.left + ICON_SLOT, mode: mode, pinRight: false
      };
    }
    if (liteRecEl) placeLiteAtSelBR(liteRecEl, ctx);
    if (barEl && barCtx && barCtx.type === 'cells') {
      barCtx = ctx;
      placeEtBar(ctx);
    }
  };

  /* 入口 B：表格图表对象悬浮菜单。仅单选图表时出现，首项为「AI 编辑」。 */
  LUI.onEtChartSel = function (tab) {
    if (!cur || cur.tab !== tab || tab.type !== 'et' || playing || !storedOn(ET_ENTRY_SETTING)) return;
    closeObjMenu(); closeTblBtn();
    var ctx = Editors.getContext(tab);
    if (!ctx || ctx.type !== 'chart') return;
    objMenuEl = el('<div class="lui-obj-menu lui-et-chart-menu">' +
      '<button type="button" class="lui-ai-btn lui-et-chart-ai" aria-label="AI 编辑">' + icon('lingxi_logo_m', 16) + '<span>AI 编辑</span></button>' +
      '<span class="lui-menu-sep"></span>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="图表样式" title="图表样式（仅视觉）">' + icon('chart_change_style', 16) + '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span></button>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="文字样式" title="文字样式（仅视觉）">' + icon('color_font', 16) + '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span></button>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="筛选" title="筛选（仅视觉）">' + icon('filter', 16) + '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span></button>' +
      '<span class="lui-menu-sep"></span>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="填充颜色" title="填充颜色（仅视觉）">' + icon('color_paint', 16) + '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span></button>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="轮廓颜色" title="轮廓颜色（仅视觉）">' + icon('color_border', 16) + '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span></button>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="格式刷" title="格式刷（仅视觉）">' + icon('brush', 16) + '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span></button>' +
      '<span class="lui-menu-sep"></span>' +
      '<button type="button" class="lui-menu-fmt lui-et-chart-tool" aria-label="图表设置" title="图表设置（仅视觉）">' + icon('setup', 16) + '</button></div>');
    document.body.appendChild(objMenuEl);
    placeFixed(objMenuEl, ctx.rect, true);
    objMenuEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
    setupEtEntryHover(objMenuEl.querySelector('.lui-et-chart-ai'));
    objMenuEl.querySelector('.lui-ai-btn').addEventListener('click', function () {
      openBar(ctx, '', { keepObjMenu: true });
    });
  };

  /* 取不到 Selection 时的兜底位置：页面/网格/舞台居中偏下 */
  function fallbackCtx() {
    var page = cur.root.querySelector(PAGE_SEL[cur.tab.type]);
    var r = (page || cur.editorMain).getBoundingClientRect();
    var cy = r.top + r.height * 0.62;
    return { type: 'cursor', text: '', blockIdx: -1, start: 0, end: 0,
      rect: { left: r.left + r.width / 2, right: r.left + r.width / 2, top: cy, bottom: cy + 8, width: 0, height: 0 } };
  }

  /* wpp 对象悬浮菜单（PRD 4.1 形态②）：editors.js bindWpp 的 paintSel 包装在每次选中变化后调用。
     首项「AI编辑」+ 按首个元素类型给原生操作图标（视觉）；多选作用于整个选中集；取消选中即收 */
  var lastObjKey = '';
  LUI.onWppSel = function (tab) {
    if (!cur || cur.tab !== tab || tab.type !== 'wpp') return;
    var ids = (tab.doc.selIds || []).slice();
    var key = ids.join(',');
    if (!ids.length || playing) { lastObjKey = ''; closeObjMenu(); return; }
    if (barEl) return; // 输入框已开（如框选直接出框），不再叠菜单
    if (objMenuEl && key === lastObjKey) return; // 同一次选中的重复 paint（拖动跟随），不重建
    lastObjKey = key;
    closeObjMenu();
    var ctx = Editors.getContext(tab);
    if (!ctx || ctx.type !== 'elements') return;
    var e0 = (tab.doc.slides[tab.doc.current].elements || []).filter(function (e) { return e.id === ids[0]; })[0] || {};
    var ops = { text: ['align_center', 'font_size_increase'], image: ['crop', 'replace_pic'] }[e0.type]
      || ['design_mode_24', 'brush'];
    objMenuEl = el('<div class="lui-obj-menu">' + aiEntryHtml() +
      '<span class="lui-menu-sep"></span>' +
      ops.map(function (ic) { return '<span class="lui-menu-fmt" title="对象操作（仅视觉）">' + icon(ic, 16) + '</span>'; }).join('') +
    '</div>');
    document.body.appendChild(objMenuEl);
    placeFixed(objMenuEl, ctx.rect, true); // 选中集上方
    objMenuEl.addEventListener('mousedown', function (e) { e.preventDefault(); }); // 不抢选中态
    objMenuEl.querySelector('.lui-ai-btn').addEventListener('click', function () { openBar(ctx, ''); });
  };

  /* 自由框选完成（PRD 4.1 形态④，editors.js 拖框松开后调用）：
     wpp = 命中元素已进 selIds（elements 场景）；pdf = 区域（region 场景）。框下方直接出输入框 */
  LUI.onLasso = function (tab, rect) {
    if (!cur || cur.tab !== tab || playing) return;
    var ctx;
    if (tab.type === 'wpp') {
      ctx = Editors.getContext(tab); // elements（selIds 已由框选写入）
      if (!ctx) return;
    } else {
      ctx = { type: 'region', text: '', blockIdx: -1, start: 0, end: 0, rect: rect };
    }
    ctx.rect = rect; // 输入框锚定框下方
    openBar(ctx, '');
  };

  /* pdf 整页入口（与演示缩略图一致）：hover 页面右上 icon → 输入框锚定 icon 下方，page 场景 chips */
  LUI.onPdfPage = function (tab, rect) {
    if (!cur || cur.tab !== tab || playing) return;
    openBar({ type: 'page', text: '本页', blockIdx: -1, start: 0, end: 0, rect: rect }, '');
  };

  /* 缩略图整页入口（演示特有）：主画布已切到该页（editors 侧完成），输入框贴着该缩略图卡片下方。
     rect 由调用方传入（editors 在切页重建缩略图 DOM 前已取好，避免取到脱离文档节点的全 0 rect） */
  LUI.onPageEntry = function (tab, rect, i) {
    if (!cur || cur.tab !== tab || playing) return;
    // ids = 该页全部元素（整页粒度动作 美化本页/改写本页文案 经 editor-api 注入坐标用）
    var ids = (tab.doc.slides[i].elements || []).map(function (e) { return e.id; });
    openBar({ type: 'page', text: '第 ' + (i + 1) + ' 页', pageIdx: i, ids: ids, blockIdx: -1, start: 0, end: 0,
      rect: rect }, '');
  };

  /* ════════════ 划词浮动菜单 ════════════ */

  /* 格式行单个按钮/下拉/分隔线 → HTML */
  function fmtHtml(item) {
    if (item === 'sep') return '<span class="lui-menu-sep"></span>';
    if (item.dd) { // 字体/字号静态下拉
      return '<span class="lui-menu-dd">' + esc(item.dd) + icon('arrow_down_s', 12) + '</span>';
    }
    return '<span class="lui-menu-fmt" title="' + esc(item.title) + '"' +
      (item.cmd ? ' data-cmd="' + item.cmd + '"' : '') + '>' +
      icon(item.icon, 16) + (item.caret ? '<span class="lui-caret">' + icon('arrow_down_s', 12) + '</span>' : '') +
      '</span>';
  }

  /* 「✨ 编辑」入口按钮：划词菜单 AI 行首项 / 对象菜单首项 / 区选小按钮 / pdf 菜单，四处统一形态（PRD 4.1）。
     图标用灵犀彩色渐变 logo（lingxi_logo_m），与侧边栏/ribbon 品牌一致；文字用低饱和 AI 紫（--kd-color-ai-normal） */
  function aiEntryHtml() {
    return '<span class="lui-ai-btn">' + icon('lingxi_logo_m', 16) + '<span class="lui-ai-label">编辑</span></span>';
  }

  function etIconEntryHtml() {
    return '<button type="button" class="lui-ai-btn lui-et-entry" aria-label="选区助手" data-rec-ready="0">' + icon('lingxi_logo_m', 16) + '</button>';
  }

  function entryHoverCopy() {
    return {
      title: 'AI 编辑',
      desc: '选中区域后，用一句话告诉 AI 要做什么'
    };
  }

  function setEtEntryEnabled(on) {
    storeOn(ET_ENTRY_SETTING, on);
    closeHoverTip(); closeTblBtn(); closeObjMenu();
    if (!on) { if (barEl && cur && cur.tab.type === 'et') closeBar('feature-off'); return; }
    if (!cur || cur.tab.type !== 'et') return;
    var ctx = Editors.getContext(cur.tab);
    if (ctx && ctx.type === 'chart') LUI.onEtChartSel(cur.tab);
    else if (ctx && ctx.type === 'cells') LUI.onTblRangeSel(cur.tab);
  }

  function closeHoverTip() {
    if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
    if (hoverTipEl) { hoverTipEl.remove(); hoverTipEl = null; }
    /* tip 关掉后，若长条还在且因 tip 暂停了收回，继续计时 */
    if (liteRecEl && litePaused && cur && cur.tab) {
      resumeLiteCollapse(cur.tab, Editors.getContext(cur.tab));
    }
  }

  function entryClusterHovered(anchor) {
    if (hoverTipEl && hoverTipEl.matches(':hover')) return true;
    if (anchor && anchor.isConnected && anchor.matches(':hover')) return true;
    if (tblBtnEl && tblBtnEl.style.display !== 'none' && tblBtnEl.matches(':hover')) return true;
    if (liteRecEl && liteRecEl.matches(':hover')) return true;
    return false;
  }

  function setupEtEntryHover(anchor) {
    if (!anchor) return;
    var scheduleClose = function () { setTimeout(function () {
      if (hoverTipEl && !entryClusterHovered(anchor)) closeHoverTip();
    }, 220); };
    anchor.addEventListener('mouseenter', function () {
      if (hoverTimer || hoverTipEl || liteRecEl || barEl) return;
      var ready = hasLiteOffered || anchor.getAttribute('data-rec-ready') === '1' || demoVariant() === 'C';
      /* 推荐已出现过 / C 图标待命：hover 直接唤回短指令条，不再出 tip */
      if (ready && cur && cur.tab && cur.tab.type === 'et') {
      hoverTimer = setTimeout(function () {
        hoverTimer = null;
          if (!anchor.isConnected || liteRecEl || barEl) return;
          var ctx = Editors.getContext(cur.tab);
          if (ctx && ctx.type === 'cells') showLiteRec(cur.tab, ctx, { fromHover: true });
        }, 280);
        return;
      }
      hoverTimer = setTimeout(function () {
        hoverTimer = null;
        if (!anchor.isConnected || liteRecEl || barEl) return;
        var copy = entryHoverCopy();
        hoverTipEl = el('<div class="lui-entry-tip" role="tooltip">' +
          '<div class="lui-entry-tip-title">' + esc(copy.title) + '</div>' +
          '<div class="lui-entry-tip-desc">' + esc(copy.desc) + '</div>' +
          '<div class="lui-entry-tip-sep"></div>' +
          '<div class="lui-entry-setting">' + icon('setup', 16) + '<span>设置</span>' + icon('arrow_right_s', 12) +
            '<div class="lui-entry-submenu"><button type="button" data-close-et-entry>关闭快捷入口</button>' +
            '<div class="lui-entry-tip-sep"></div><span>可在 <button type="button" data-open-et-settings>WPS AI 设置</button> 中重新开启</span></div>' +
          '</div></div>');
        document.body.appendChild(hoverTipEl);
        hoverTipEl.style.zIndex = '10070';
        var r = anchor.getBoundingClientRect();
        placeFixed(hoverTipEl, r, r.bottom > window.innerHeight / 2);
        hoverTipEl.addEventListener('mouseenter', function () { pauseLiteCollapse(); });
        hoverTipEl.addEventListener('mouseleave', scheduleClose);
        hoverTipEl.querySelector('[data-close-et-entry]').addEventListener('click', function () { setEtEntryEnabled(false); });
        hoverTipEl.querySelector('[data-open-et-settings]').addEventListener('click', function () { showEtSettings(); });
      }, 500);
    });
    anchor.addEventListener('mouseleave', function () {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      scheduleClose();
    });
  }

  function setupEtSettingsHover(anchor) {
    if (!anchor) return;
    var scheduleClose = function () { setTimeout(function () {
      if (hoverTipEl && !hoverTipEl.matches(':hover') && !anchor.matches(':hover')) closeHoverTip();
    }, 200); };
    anchor.addEventListener('mouseenter', function () {
      if (hoverTimer || hoverTipEl) return;
      hoverTimer = setTimeout(function () {
        hoverTimer = null;
        if (!anchor.isConnected) return;
        hoverTipEl = el('<div class="lui-entry-tip lui-setting-popover" role="group" aria-label="快捷入口设置">' +
          '<button type="button" class="lui-setting-popover-close" data-close-et-entry>关闭快捷入口</button>' +
          '<div class="lui-entry-tip-sep"></div>' +
          '<div class="lui-setting-popover-help">可在 <button type="button" data-open-et-settings>WPS AI 设置</button> 中重新开启</div>' +
          '</div>');
        document.body.appendChild(hoverTipEl);
        var r = anchor.getBoundingClientRect();
        placeFixed(hoverTipEl, r, true);
        hoverTipEl.addEventListener('mouseenter', function () {});
        hoverTipEl.addEventListener('mouseleave', scheduleClose);
        hoverTipEl.querySelector('[data-close-et-entry]').addEventListener('click', function () { setEtEntryEnabled(false); });
        hoverTipEl.querySelector('[data-open-et-settings]').addEventListener('click', function () { showEtSettings(); });
      }, 500);
    });
    anchor.addEventListener('mouseleave', scheduleClose);
  }

  function closeSettings() { if (settingsEl) { settingsEl.remove(); settingsEl = null; } }

  function showEtSettings() {
    closeHoverTip(); closeSettings();
    settingsEl = el('<div class="lui-et-settings" role="region" aria-label="WPS AI 设置">' +
      '<div class="lui-et-settings-head"><span>WPS AI 设置</span><button type="button" aria-label="关闭">' + icon('symbol_cross_two', 16) + '</button></div>' +
      '<div class="lui-et-settings-subtitle">AI 表格助手</div>' +
      '<div class="lui-et-setting-row"><span><b>显示选区推荐与编辑入口</b><small>选中单元格或图表后显示</small></span>' +
        '<button type="button" class="lui-setting-switch' + (storedOn(ET_ENTRY_SETTING) ? ' is-on' : '') + '" data-setting="entry" role="switch" aria-checked="' + storedOn(ET_ENTRY_SETTING) + '"><i></i></button></div>' +
      '<div class="lui-et-setting-row"><span><b>Ctrl + Ctrl 快捷唤起</b><small>在画布内打开输入框</small></span>' +
        '<button type="button" class="lui-setting-switch' + (storedOn(ET_SHORTCUT_SETTING) ? ' is-on' : '') + '" data-setting="shortcut" role="switch" aria-checked="' + storedOn(ET_SHORTCUT_SETTING) + '"><i></i></button></div></div>');
    document.body.appendChild(settingsEl);
    settingsEl.querySelector('.lui-et-settings-head button').addEventListener('click', closeSettings);
    Array.prototype.forEach.call(settingsEl.querySelectorAll('.lui-setting-switch'), function (sw) {
      sw.addEventListener('click', function () {
        var on = !sw.classList.contains('is-on');
        sw.classList.toggle('is-on', on); sw.setAttribute('aria-checked', String(on));
        if (sw.getAttribute('data-setting') === 'entry') setEtEntryEnabled(on);
        else storeOn(ET_SHORTCUT_SETTING, on);
      });
    });
  }

  /* pdf 划词菜单：单行 AI 行（阅读器不出格式行；直执行项全为交付类，拉侧边栏） */
  function showPdfMenu(ctx) {
    closeFloats();
    var html = '<div class="lui-menu"><div class="lui-menu-row">' + aiEntryHtml() + '<span class="lui-menu-sep"></span>';
    PDF_MENU_ITEMS.forEach(function (it, i) {
      html += '<span class="lui-menu-item" data-pi="' + i + '">' + esc(it.label) + '</span>';
    });
    html += '</div></div>';
    menuEl = el(html);
    document.body.appendChild(menuEl);
    placeFixed(menuEl, ctx.rect, true);
    menuEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
    menuEl.querySelector('.lui-ai-btn').addEventListener('click', function () { openBar(ctx, ''); });
    Array.prototype.forEach.call(menuEl.querySelectorAll('[data-pi]'), function (itemEl) {
      itemEl.addEventListener('click', function () {
        submit(ctx, PDF_MENU_ITEMS[+itemEl.getAttribute('data-pi')].label);
      });
    });
  }

  function showMenu(ctx) {
    closeFloats();
    // 三行浮动工具栏（对齐 docs/screenshots/划词菜单.png）：格式行 ×2 + AI 行（首项「AI编辑」出输入框，其余直执行）
    var html = '<div class="lui-menu">' +
      '<div class="lui-menu-row">' + MENU_ROW1.map(fmtHtml).join('') + '</div>' +
      '<div class="lui-menu-row">' + MENU_ROW2.map(fmtHtml).join('') + '</div>' +
      '<div class="lui-menu-row lui-menu-row-ai">' + aiEntryHtml() + '<span class="lui-menu-sep"></span>';
    MENU_ITEMS.forEach(function (it, i) {
      html += '<span class="lui-menu-item" data-i="' + i + '">' + esc(it.label) + '</span>';
    });
    html += '<span class="lui-menu-item" data-more="1">' + icon('more', 16) + '</span></div></div>';
    menuEl = el(html);
    document.body.appendChild(menuEl);
    placeFixed(menuEl, ctx.rect, true); // 默认放选区上方，放不下则下方

    /* 菜单上按下鼠标不抢走文档焦点/选区（execCommand 与划词选区都依赖它） */
    menuEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
    /* B/I/U 真做（contenteditable 原生支持，input 事件会触发模型回写，textContent 口径不变） */
    Array.prototype.forEach.call(menuEl.querySelectorAll('[data-cmd]'), function (btn) {
      btn.addEventListener('click', function () { document.execCommand(btn.getAttribute('data-cmd')); });
    });
    menuEl.querySelector('.lui-ai-btn').addEventListener('click', function () { openBar(ctx, ''); });
    menuEl.querySelector('[data-more]').addEventListener('click', function () { openBar(ctx, ''); });
    /* 快捷能力：点击直接按默认版本执行，不展开输入框 */
    Array.prototype.forEach.call(menuEl.querySelectorAll('[data-i]'), function (itemEl) {
      itemEl.addEventListener('click', function () {
        var it = MENU_ITEMS[+itemEl.getAttribute('data-i')];
        submit(ctx, it.send.replace('{sel}', ctx.text));
      });
    });
  }

  /* ════════════ 单行输入框 + chips ════════════ */

  /* opts: { bare: 不带 chips（补充要求形态）, cover: 覆盖定位锚 rect（决策条位置）, onBack: 返回按钮回调 } */
  function openBar(ctx, prefill, opts) {
    opts = opts || {};
    var etCells = !!(cur && cur.tab && cur.tab.type === 'et' && ctx && ctx.type === 'cells');
    /* 先从 S1/S0 实测坐标，避免 captureEntryPos 按 520 重算导致位置/宽度跳变 */
    var fromLitePos = null;
    if (etCells) {
      if (liteRecEl && liteRecEl.isConnected) syncEntryPosFrom(liteRecEl);
      else if (tblBtnEl && tblBtnEl.isConnected && tblBtnEl.style.display !== 'none') syncEntryPosFrom(tblBtnEl);
      if (lastEntryPos) fromLitePos = {
        left: lastEntryPos.left, top: lastEntryPos.top, width: lastEntryPos.width,
        mode: lastEntryPos.mode, pinRight: false
      };
    }
    if (opts.keepObjMenu) { closeMenu(); closeTblBtn(); closeBar('replace'); }
    else closeFloats('replace');
    if (fromLitePos) lastEntryPos = fromLitePos;
    barCtx = ctx;
    /* 选区保持：焦点进输入框后原生选区会消失，先在文内包 .lui-keep-sel 浅底（closeBar 时还原）。
       spans 覆盖选区涉及的全部块/单元格（全选、跨段都能完整保持）。
       ★ 顺序：ctx 坐标已在 getContext 时从模型算好，包 span 不改 textContent，rewriteRange 不受影响 */
    if (ctx.type === 'selection' && ctx.spans && ctx.spans.length) {
      Editors.setKeepSel(cur.tab, ctx.spans, true);
      keepSelRef = ctx.spans;
    }
    clearDwellTimer();
    clearLiteHold();
    closeLiteRec(false, true);
    var chips = opts.bare ? null : chipsForContext(ctx);
    if (chips && !chips.length) chips = null;
    /* 完整态对齐现网：无设置齿轮。关入口只走 S0 tip。常用=个人资产，见 loadFrequentStore */
    var showFrequent = cur.tab.type === 'et' && ctx.type === 'cells' && !opts.bare;
    var frequentBtn = showFrequent
      ? '<div class="lui-bar-frequent-wrap">' +
          '<button type="button" class="lui-bar-frequent" aria-haspopup="menu" aria-expanded="false" title="常用指令">' +
            '常用指令' + icon('arrow_down_s', 12) +
          '</button>' +
          '<div class="lui-frequent-menu" role="menu" hidden></div>' +
        '</div>'
      : '';
    var plusBtn = etCells
      ? '<div class="lui-bar-plus-wrap">' +
          '<button type="button" class="lui-bar-plus" title="添加" aria-label="添加" aria-haspopup="menu" aria-expanded="false">' +
            '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>' +
          '</button>' +
          '<div class="lui-bar-plus-menu" role="menu" hidden>' +
            '<button type="button" role="menuitem" data-plus="file">本地文件/云文档</button>' +
          '</div>' +
        '</div>'
      : '';
    /* et 区选：指令在输入框上方；点 L1/L2 与 S1 同路径进任务面板，不单独置入 prompt */
    var chipsHtml = chips ? '<div class="lui-chips-row"><div class="lui-chips"></div></div>' : '';
    barEl = el(
      '<div class="lui-bar' + (etCells ? ' lui-bar-et-entry' : '') + '">' +
        (etCells ? chipsHtml : '') +
        '<div class="lui-bar-card">' +
          (opts.onBack
            ? '<button type="button" class="lui-bar-back" title="返回">' + icon('arrow_left_s', 16) + '</button>'
            : '') +
          plusBtn +
          '<textarea class="lui-bar-input" rows="1" placeholder="' + esc(placeholderFor(ctx)) + '" spellcheck="false"></textarea>' +
          frequentBtn +
          '<button type="button" class="lui-bar-send" title="发送" aria-label="发送" hidden disabled>' + icon('paper_plane', 16) + '</button>' +
        '</div>' +
        (!etCells ? chipsHtml : '') +
        (etCells && !opts.bare ? '<div class="lui-preview-row" hidden></div>' : '') +
      '</div>');
    document.body.appendChild(barEl);
    if (opts.cover) placeCover(barEl, opts.cover);
    else if (etCells) placeEtBar(ctx);
    else if (cur.tab.type === 'et' && ctx.type === 'chart') placeChartBar(barEl, ctx.rect);
    else placeFixed(barEl, ctx.rect, !!opts.above);

    var input = barEl.querySelector('.lui-bar-input');
    var sendBtn = barEl.querySelector('.lui-bar-send');
    function syncSendVisible() {
      var has = !!String(input.value || '').trim();
      sendBtn.disabled = !has;
      if (has) sendBtn.removeAttribute('hidden');
      else sendBtn.setAttribute('hidden', '');
    }
    if (ctx.type === 'cursor' && cur.tab.type === 'wps' && ctx.rect) {
      caretEl = el('<span class="lui-caret-blink"></span>');
      caretEl.style.left = ctx.rect.left + 'px';
      caretEl.style.top = ctx.rect.top + 'px';
      caretEl.style.height = (ctx.rect.height || 16) + 'px';
      document.body.appendChild(caretEl);
    }
    var draft = cur.tab.type === 'et' && cur.tab.doc.etAiDraft
      ? cur.tab.doc.etAiDraft.text : '';
    input.classList.remove('is-chip-preview', 'is-chip-committed');
    input.value = prefill || draft || '';
    syncSendVisible();
    autoGrowInput(input);
    input.focus();
    if (input.value) input.setSelectionRange(input.value.length, input.value.length);
    else input.select();

    var backBtn = barEl.querySelector('.lui-bar-back');
    if (backBtn) backBtn.addEventListener('click', function () { closeBar(); opts.onBack(); });
    input.addEventListener('input', function () { syncSendVisible(); autoGrowInput(input); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && input.value.trim()) {
        e.preventDefault();
        submit(ctx, input.value.trim());
      } else if (e.key === 'Tab' && !e.shiftKey && chips) {
        var firstChip = barEl.querySelector('.lui-chip');
        if (firstChip) { e.preventDefault(); firstChip.focus(); }
      }
    });
    sendBtn.addEventListener('click', function () { if (input.value.trim()) submit(ctx, input.value.trim()); });
    wirePlusMenu(barEl);

    if (chips) paintChips(barEl.querySelector('.lui-chips'), chips, ctx, input, sendBtn, syncSendVisible);
    wireFrequentMenu(barEl, input, sendBtn);
  }

  function wirePlusMenu(root) {
    var wrap = root.querySelector('.lui-bar-plus-wrap');
    if (!wrap) return;
    var btn = wrap.querySelector('.lui-bar-plus');
    var menu = wrap.querySelector('.lui-bar-plus-menu');
    function closePlus() {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.hidden) {
        menu.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
      } else closePlus();
    });
    menu.addEventListener('click', function (e) {
      e.stopPropagation();
      closePlus();
      toastLite('Demo：附件入口示意');
    });
    document.addEventListener('mousedown', function onDoc(e) {
      if (!root.isConnected) { document.removeEventListener('mousedown', onDoc); return; }
      if (!wrap.contains(e.target)) closePlus();
    });
  }

  /* ── 常用指令：置顶轻量面板 + 添加指令管理面板 ──
     轻量：只出已置顶（≤4），点置入不直发；管理页负责添加、删除和置顶。 */
  var FREQ_STORE_KEY = 'lui_et_cmds_v3';
  var PIN_MAX = 4;
  var freqMenuApi = null; /* 当前完整态常用指令面板 API，供 closeFloats 关闭 */

  function newCmdId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  function shortLabelFromPrompt(p) {
    var t = String(p || '').replace(/\s+/g, ' ').trim();
    if (t.length <= 18) return t;
    return t.slice(0, 18) + '…';
  }
  function normalizeCmdItem(it) {
    if (!it || typeof it !== 'object') return null;
    var prompt = String(it.prompt || '').trim();
    if (!prompt) return null;
    return {
      id: it.id || newCmdId(),
      prompt: prompt,
      label: it.label || shortLabelFromPrompt(prompt),
      source: it.source === 'custom' ? 'custom' : 'favorite',
      pinned: !!it.pinned,
      pinnedAt: it.pinnedAt || 0,
      ts: it.ts || Date.now()
    };
  }
  function loadCmdStore() {
    try {
      var raw = localStorage.getItem(FREQ_STORE_KEY);
      var o = raw ? JSON.parse(raw) : null;
      if (o && Array.isArray(o.items)) {
        return { items: o.items.map(normalizeCmdItem).filter(Boolean) };
      }
      /* 迁移 v2 fav → items（不置顶） */
      try {
        var old2 = JSON.parse(localStorage.getItem('lui_et_frequent_v2') || 'null');
        if (old2 && Array.isArray(old2.fav) && old2.fav.length) {
          var items = old2.fav.map(function (f) {
            return normalizeCmdItem({
              prompt: f.prompt, label: f.label, source: 'favorite', pinned: false, ts: f.ts
            });
          }).filter(Boolean);
          var store = { items: items };
          saveCmdStore(store);
          return store;
        }
      } catch (e2) {}
      /* Mock 用户历史沉淀：首次打开面板时直接呈现已有表格指令。 */
      var seeded = [
        '整理选中区域，去掉多余空行和空格',
        '把选中列统一为 YYYY-MM-DD 日期格式',
        '按逗号拆分选中列',
        '向下填充选中区域的公式',
        '标记选中区域里的重复项'
      ].map(function (prompt, index) {
        return normalizeCmdItem({
          id: 'mock-history-' + index,
          prompt: prompt,
          source: 'favorite',
          pinned: index < 2,
          pinnedAt: index < 2 ? Date.now() - index : 0,
          ts: Date.now() - index
        });
      });
      saveCmdStore({ items: seeded });
      return { items: seeded };
    } catch (e) { return { items: [] }; }
  }
  function saveCmdStore(store) {
    try {
      localStorage.setItem(FREQ_STORE_KEY, JSON.stringify({ items: (store && store.items) || [] }));
    } catch (e) {}
  }
  function listPinnedCmds() {
    return loadCmdStore().items
      .filter(function (x) { return x.pinned; })
      .sort(function (a, b) { return (b.pinnedAt || 0) - (a.pinnedAt || 0); })
      .slice(0, PIN_MAX);
  }
  function listAllCmds(q) {
    var qq = String(q || '').trim().toLowerCase();
    return loadCmdStore().items
      .filter(function (x) {
        if (!qq) return true;
        return (x.label + ' ' + x.prompt).toLowerCase().indexOf(qq) >= 0;
      })
      .sort(function (a, b) {
        if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
        if (a.pinned && b.pinned) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
        return (b.ts || 0) - (a.ts || 0);
      });
  }
  function findCmdByPrompt(prompt) {
    var text = String(prompt || '').trim();
    var items = loadCmdStore().items;
    for (var i = 0; i < items.length; i++) {
      if (items[i].prompt === text) return items[i];
    }
    return null;
  }
  function isFavorited(prompt) {
    return !!findCmdByPrompt(prompt);
  }
  function toggleFavorite(prompt, label) {
    var text = String(prompt || '').trim();
    if (!text) return false;
    var store = loadCmdStore();
    var i, hit = -1;
    for (i = 0; i < store.items.length; i++) {
      if (store.items[i].prompt === text) { hit = i; break; }
    }
    if (hit >= 0) {
      store.items.splice(hit, 1);
      saveCmdStore(store);
      return false;
    }
    store.items.unshift(normalizeCmdItem({
      prompt: text,
      label: label || shortLabelFromPrompt(text),
      source: 'favorite',
      pinned: false,
      ts: Date.now()
    }));
    saveCmdStore(store);
    return true;
  }
  function addCustomCmd(prompt) {
    var text = String(prompt || '').trim();
    if (!text) return null;
    var exist = findCmdByPrompt(text);
    if (exist) return exist;
    var store = loadCmdStore();
    var row = normalizeCmdItem({
      prompt: text,
      label: shortLabelFromPrompt(text),
      source: 'custom',
      pinned: false,
      ts: Date.now()
    });
    store.items.unshift(row);
    saveCmdStore(store);
    return row;
  }
  function updateCmd(id, prompt) {
    var text = String(prompt || '').trim();
    if (!text) return false;
    var store = loadCmdStore();
    for (var i = 0; i < store.items.length; i++) {
      if (store.items[i].id === id) {
        store.items[i].prompt = text;
        store.items[i].label = shortLabelFromPrompt(text);
        store.items[i].source = 'custom';
        store.items[i].ts = Date.now();
        saveCmdStore(store);
        return true;
      }
    }
    return false;
  }
  function removeCmd(id) {
    var store = loadCmdStore();
    var next = store.items.filter(function (x) { return x.id !== id; });
    if (next.length === store.items.length) return false;
    saveCmdStore({ items: next });
    return true;
  }
  function setCmdPinned(id, pinned) {
    var store = loadCmdStore();
    var pinnedCount = store.items.filter(function (x) { return x.pinned; }).length;
    for (var i = 0; i < store.items.length; i++) {
      if (store.items[i].id !== id) continue;
      if (pinned && !store.items[i].pinned && pinnedCount >= PIN_MAX) {
        toastLite('最多可置顶 ' + PIN_MAX + ' 条指令');
        return false;
      }
      store.items[i].pinned = !!pinned;
      store.items[i].pinnedAt = pinned ? Date.now() : 0;
      saveCmdStore(store);
      return true;
    }
    return false;
  }
  LUI.isFavorited = isFavorited;
  LUI.toggleFavorite = toggleFavorite;

  function closeCmdManage() {
    if (freqMenuApi && freqMenuApi.close) freqMenuApi.close();
  }

  function renderLiteCmdMenuHtml() {
    var pinned = listPinnedCmds();
    var html = '<div class="lui-frequent-sec">置顶指令</div>';
    if (!pinned.length) {
      html += '<div class="lui-frequent-empty">暂无置顶。可在「添加指令」里添加并置顶</div>';
    } else {
      pinned.forEach(function (it) {
        html += '<button type="button" class="lui-frequent-item" data-cmd-id="' + esc(it.id) + '" title="' + esc(it.prompt) + '">' +
          '<span class="lui-frequent-item-lab">' + esc(it.label || shortLabelFromPrompt(it.prompt)) + '</span>' +
          '</button>';
      });
    }
    html += '<button type="button" class="lui-frequent-more" data-open-manage>添加指令</button>';
    return html;
  }

  function renderManageShellHtml() {
    return '<div class="lui-cmd-manage-hd">' +
      '<button type="button" class="lui-cmd-back" data-back title="返回">‹</button>' +
      '<div class="lui-cmd-manage-title">添加指令 <span class="lui-cmd-manage-count"></span></div>' +
      '<button type="button" class="lui-cmd-manage-x" data-close aria-label="关闭">×</button>' +
    '</div>' +
    '<div class="lui-cmd-combo-bar">' +
      '<input class="lui-cmd-combo" type="text" placeholder="输入新的表格指令" />' +
      '<button type="button" class="lui-cmd-add-ok" data-add-ok>添加</button>' +
    '</div>' +
    '<div class="lui-cmd-tip">添加后可收藏、置顶或删除。最多置顶 ' + PIN_MAX + ' 条</div>' +
    '<div class="lui-cmd-manage-body"></div>';
  }

  function cmdRowHtml(it) {
    var tag = it.source === 'custom' ? '<span class="lui-cmd-tag">自定义</span>' : '';
    return '<div class="lui-cmd-row" data-id="' + esc(it.id) + '">' +
      '<button type="button" class="lui-cmd-row-main" data-adopt title="' + esc(it.prompt) + '">' +
        '<span class="lui-cmd-row-lab">' + esc(it.label || shortLabelFromPrompt(it.prompt)) + '</span>' + tag +
      '</button>' +
      '<div class="lui-cmd-row-acts">' +
        '<button type="button" class="lui-cmd-ico" data-del title="删除">🗑</button>' +
        '<button type="button" class="lui-cmd-ico' + (it.pinned ? ' is-on' : '') + '" data-pin title="' +
          (it.pinned ? '取消置顶' : '置顶（最多' + PIN_MAX + '条）') + '">' + (it.pinned ? '★' : '☆') + '</button>' +
      '</div>' +
    '</div>';
  }

    /* 常用指令 / 添加指令：同一菜单容器内切视图，锚点不变 */
  function wireFrequentMenu(root, input, sendBtn) {
    var wrap = root.querySelector('.lui-bar-frequent-wrap');
    if (!wrap) return;
    var btn = wrap.querySelector('.lui-bar-frequent');
    var menu = wrap.querySelector('.lui-frequent-menu');
    var mode = 'lite';
    var manageQ = '';
    var freqPreviewSaved = null;
    var freqPreviewActive = false;
    var suppressFreqPreview = false;

    function clearFreqPreview() {
      if (!freqPreviewActive) {
        input.classList.remove('is-chip-preview');
        return;
      }
      input.value = freqPreviewSaved != null ? freqPreviewSaved : '';
      input.classList.remove('is-chip-preview');
      freqPreviewActive = false;
      freqPreviewSaved = null;
      if (sendBtn) {
        var has = !!String(input.value || '').trim();
        sendBtn.disabled = !has;
        if (has) sendBtn.removeAttribute('hidden');
        else sendBtn.setAttribute('hidden', '');
      }
      autoGrowInput(input);
    }
    function showFreqPreview(text) {
      if (suppressFreqPreview) return;
      if (!freqPreviewActive) {
        freqPreviewSaved = input.value;
        freqPreviewActive = true;
      }
      input.value = text || '';
      input.classList.remove('is-chip-committed');
      input.classList.add('is-chip-preview');
      autoGrowInput(input);
      if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.setAttribute('hidden', '');
      }
    }
    function fillFromItem(prompt) {
      suppressFreqPreview = true;
      freqPreviewActive = false;
      freqPreviewSaved = null;
      input.classList.remove('is-chip-preview');
      input.value = prompt || '';
      if (sendBtn) {
        var has = !!input.value.trim();
        sendBtn.disabled = !has;
        if (has) sendBtn.removeAttribute('hidden');
        else sendBtn.setAttribute('hidden', '');
      }
      autoGrowInput(input);
      closeMenu();
      /* 关菜单后再清一次预显态并聚焦，避免 focus 引发的二次 hover 把字刷灰 */
      input.classList.remove('is-chip-preview');
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
      setTimeout(function () { suppressFreqPreview = false; }, 0);
    }
    function ensurePanes() {
      if (menu.getAttribute('data-panes') === '1') return;
      menu.innerHTML =
        '<div class="lui-freq-pane" data-pane="lite"></div>' +
        '<div class="lui-freq-pane" data-pane="manage" hidden></div>';
      menu.setAttribute('data-panes', '1');
    }
    function pane(name) {
      ensurePanes();
      return menu.querySelector('[data-pane="' + name + '"]');
    }
    function closeMenu() {
      clearFreqPreview();
      suppressFreqPreview = false;
      mode = 'lite';
      manageQ = '';
      menu.classList.remove('is-manage');
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      wrap.classList.remove('is-open');
    }
    function ensureOpen() {
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      wrap.classList.add('is-open');
    }
    function showLiteView() {
      mode = 'lite';
      manageQ = '';
      var lite = pane('lite');
      var manage = pane('manage');
      menu.classList.remove('is-manage');
      lite.innerHTML = renderLiteCmdMenuHtml();
      lite.hidden = false;
      manage.hidden = true;
      ensureOpen();
      bindLiteItems(lite);
    }
    function showManageView() {
      mode = 'manage';
      var lite = pane('lite');
      var manage = pane('manage');
      menu.classList.add('is-manage');
      if (!manage.getAttribute('data-bound')) {
        manage.innerHTML = renderManageShellHtml();
        manage.setAttribute('data-bound', '1');
        bindManageView(manage);
      }
      lite.hidden = true;
      manage.hidden = false;
      ensureOpen();
      paintManageBody();
      var comboFocus = manage.querySelector('.lui-cmd-combo');
      if (comboFocus) setTimeout(function () { comboFocus.focus(); }, 0);
    }
    function bindLiteItems(rootEl) {
      var root = rootEl || pane('lite');
      Array.prototype.forEach.call(root.querySelectorAll('[data-cmd-id]'), function (item) {
        item.addEventListener('mouseenter', function () {
          var id = item.getAttribute('data-cmd-id');
          var pinned = listPinnedCmds();
          for (var i = 0; i < pinned.length; i++) {
            if (pinned[i].id === id) {
              showFreqPreview(pinned[i].prompt);
              return;
            }
          }
        });
        item.addEventListener('mouseleave', function (e) {
          if (e.relatedTarget && root.contains(e.relatedTarget)) return;
          clearFreqPreview();
        });
        item.addEventListener('click', function () {
          var id = item.getAttribute('data-cmd-id');
          var pinned = listPinnedCmds();
          for (var i = 0; i < pinned.length; i++) {
            if (pinned[i].id === id) {
              freqPreviewActive = false;
              freqPreviewSaved = null;
              input.classList.remove('is-chip-preview');
              fillFromItem(pinned[i].prompt);
              return;
            }
          }
        });
      });
      var more = root.querySelector('[data-open-manage]');
      if (more) {
        more.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          showManageView();
        });
      }
    }
    function paintManageBody() {
      var manage = pane('manage');
      var body = manage.querySelector('.lui-cmd-manage-body');
      var countEl = manage.querySelector('.lui-cmd-manage-count');
      if (!body || !countEl) return;
      var all = listAllCmds('');
      countEl.textContent = '共' + loadCmdStore().items.length + '条';
      if (!all.length) {
        body.innerHTML = '<div class="lui-cmd-empty">暂无指令。上方输入后点添加，或从侧栏收藏</div>';
      } else {
        body.innerHTML = all.map(cmdRowHtml).join('');
      }
      Array.prototype.forEach.call(body.querySelectorAll('[data-adopt]'), function (b) {
        b.addEventListener('click', function () {
          var row = b.closest('.lui-cmd-row');
          var id = row && row.getAttribute('data-id');
          var items = loadCmdStore().items;
          for (var i = 0; i < items.length; i++) {
            if (items[i].id === id) {
              fillFromItem(items[i].prompt);
              return;
            }
          }
        });
      });
      Array.prototype.forEach.call(body.querySelectorAll('[data-pin]'), function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var row = b.closest('.lui-cmd-row');
          var id = row && row.getAttribute('data-id');
          var items = loadCmdStore().items;
          for (var i = 0; i < items.length; i++) {
            if (items[i].id === id) {
              setCmdPinned(id, !items[i].pinned);
              paintManageBody();
              return;
            }
          }
        });
      });
      Array.prototype.forEach.call(body.querySelectorAll('[data-del]'), function (b) {
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var row = b.closest('.lui-cmd-row');
          var id = row && row.getAttribute('data-id');
          if (id && removeCmd(id)) {
            toastLite('已删除');
            paintManageBody();
          }
        });
      });
    }
    function bindManageView(rootEl) {
      var root = rootEl || pane('manage');
      var backBtn = root.querySelector('[data-back]');
      var closeBtn = root.querySelector('[data-close]');
      var combo = root.querySelector('.lui-cmd-combo');
      var addOk = root.querySelector('[data-add-ok]');
      if (backBtn) {
        backBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          showLiteView();
        });
      }
      if (closeBtn) {
        closeBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          closeMenu();
        });
      }
      function tryAddFromCombo() {
        if (!combo) return;
        var text = String(combo.value || '').trim();
        if (!text) return;
        if (addCustomCmd(text)) {
          combo.value = '';
          manageQ = '';
          toastLite('已添加');
          paintManageBody();
        } else {
          toastLite('已存在或无效');
        }
      }
      if (addOk) addOk.addEventListener('click', tryAddFromCombo);
      if (combo) {
        combo.addEventListener('input', function () {
        /* 输入框只用于新增，不承担搜索。 */
        });
        combo.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            tryAddFromCombo();
          }
        });
      }
    }

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.hidden) showLiteView();
      else closeMenu();
    });
    document.addEventListener('mousedown', function onDoc(e) {
      if (!root.isConnected) { document.removeEventListener('mousedown', onDoc); return; }
      if (!wrap.contains(e.target)) closeMenu();
    });
    freqMenuApi = { close: closeMenu, showLite: showLiteView, showManage: showManageView };
  }

  /* 多行时向上长高：卡在推荐行顶不变，整框 top 上移 */
  function rePinEtBarToChips() {
    if (!barEl || !lastEntryPos || lastEntryPos.top == null) return;
    if (!(cur && cur.tab && cur.tab.type === 'et')) return;
    var chipsRow = barEl.querySelector('.lui-chips-row');
    if (!chipsRow) return;
    var top = lastEntryPos.top - chipsRow.offsetTop;
    if (top < 8) top = 8;
    barEl.style.top = top + 'px';
  }
  function autoGrowInput(input) {
    if (!input) return;
    input.style.height = 'auto';
    var maxH = 120;
    var next = Math.max(22, Math.min(input.scrollHeight, maxH));
    input.style.height = next + 'px';
    input.style.overflowY = input.scrollHeight > maxH ? 'auto' : 'hidden';
    rePinEtBarToChips();
  }

  /* 推荐 chips：点击只置入输入框，不直发；选区推荐已替掉现网固定二级，不再展开 subs */
  function contentTypeTag(t) {
    if (t === 'create_table') return '建表';
    if (t === 'template') return '模板';
    if (t === 'style') return '样式';
    if (t === 'format') return '格式';
    if (t === 'fill') return '填表';
    if (t === 'instruction') return '指令';
    return '';
  }

  function paintChips(box, chips, ctx, input, sendBtn, syncSend) {
    var previewSaved = null;
    var previewActive = false;
    /* 点击置入后指针仍在 chip 上会再触发 mouseenter，禁止把已提交文案重新标成灰字 */
    var suppressHoverPreview = false;
    function afterFill() {
      if (syncSend) syncSend();
      else {
        var has = !!String(input.value || '').trim();
        sendBtn.disabled = !has;
        if (has) sendBtn.removeAttribute('hidden');
        else sendBtn.setAttribute('hidden', '');
      }
      autoGrowInput(input);
    }
    function endPreviewMode() {
      previewActive = false;
      previewSaved = null;
      input.classList.remove('is-chip-preview');
    }
    function clearInputPreview() {
      if (!previewActive) {
        input.classList.remove('is-chip-preview');
        return;
      }
      input.value = previewSaved != null ? previewSaved : '';
      endPreviewMode();
      afterFill();
    }
    function showInputPreview(text) {
      if (suppressHoverPreview) return;
      if (!previewActive) {
        previewSaved = input.classList.contains('is-chip-preview') ? previewSaved : input.value;
        previewActive = true;
      }
      input.value = text || '';
      input.classList.add('is-chip-preview');
      autoGrowInput(input);
      if (sendBtn) {
        sendBtn.disabled = true;
        sendBtn.setAttribute('hidden', '');
      }
    }
    function commitChipText(text) {
      suppressHoverPreview = true;
      endPreviewMode();
      input.value = text || '';
      input.classList.add('is-chip-committed');
      afterFill();
      input.focus();
      try { input.setSelectionRange(input.value.length, input.value.length); } catch (e) {}
    }
    box.innerHTML = '<div class="lui-chip-list">' + chips.map(function (c, i) {
      return '<button type="button" class="lui-chip" data-i="' + i + '"' +
        (c.contentType ? ' data-type="' + esc(c.contentType) + '"' : '') + '>' +
        '<span class="lui-chip-label">' + esc(c.label) + '</span></button>';
    }).join('') + '</div>';
    box.addEventListener('mouseleave', function () {
      suppressHoverPreview = false;
      clearInputPreview();
    });
    Array.prototype.forEach.call(box.querySelectorAll('.lui-chip'), function (chipEl) {
      chipEl.addEventListener('mouseenter', function () {
        var chip = chips[+chipEl.getAttribute('data-i')];
        /* 即时结果类：hover 不置入；若从 L3 滑过来，清掉残留灰字预显 */
        if (chip.layer === 'L1' || chip.layer === 'L2') {
          clearInputPreview();
          return;
        }
        showInputPreview(chip.prompt || chip.label || '');
      });
      chipEl.addEventListener('mouseleave', function (e) {
        if (e.relatedTarget && box.contains(e.relatedTarget)) return;
        clearInputPreview();
      });
      chipEl.addEventListener('click', function () {
        var chip = resolveRecItem(chips[+chipEl.getAttribute('data-i')], ctx);
        endPreviewMode();
        suppressHoverPreview = true;
        if (showLayerTask(ctx, chip)) return;
        Array.prototype.forEach.call(box.querySelectorAll('.lui-chip'), function (x) { x.classList.remove('is-open'); });
        chipEl.classList.add('is-open');
        var id = chip.id || '';
        if (id === 'fill') id = 'fill_form';
        var text = chip.prompt || (BUILD_CMD_IDS[id] ? buildCmdPrompt(id, ctx) : '') ||
          chip.label || chip.title || '';
        commitChipText(text);
        if (previewVariant()) showPreviewForItem(ctx, chip);
      });
    });
    input.addEventListener('input', function onUserType() {
      suppressHoverPreview = false;
      input.classList.remove('is-chip-committed');
      if (previewActive || input.classList.contains('is-chip-preview')) endPreviewMode();
    });
    var chipEls = box.querySelectorAll('.lui-chip');
    if (chipEls.length) chipEls[chipEls.length - 1].addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); if (!sendBtn.hidden) sendBtn.focus(); }
    });
  }

  /* S1 指令 hover：图2 气泡预显完整 prompt */
  var chipPromptTipEl = null;
  function closeChipPromptTip() {
    if (chipPromptTipEl) { chipPromptTipEl.remove(); chipPromptTipEl = null; }
  }
  function showChipPromptTip(anchor, text) {
    closeChipPromptTip();
    var t = String(text || '').trim();
    if (!anchor || !t) return;
    chipPromptTipEl = el('<div class="lui-chip-prompt-tip" role="tooltip"></div>');
    chipPromptTipEl.textContent = t;
    document.body.appendChild(chipPromptTipEl);
    var r = anchor.getBoundingClientRect();
    var tw = chipPromptTipEl.offsetWidth;
    var th = chipPromptTipEl.offsetHeight;
    var left = r.left + r.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));
    var top = r.top - th - 10;
    var below = false;
    if (top < 8) {
      top = r.bottom + 10;
      below = true;
    }
    chipPromptTipEl.style.left = left + 'px';
    chipPromptTipEl.style.top = top + 'px';
    chipPromptTipEl.classList.toggle('is-below', below);
  }

  /* ════════════ 分流与文内流程 ════════════ */

  function submit(ctx, text) {
    var submitTab = cur && cur.tab;
    if (submitTab && submitTab.type === 'et') {
      submitTab.doc.etAiSentKey = etContextKey(ctx);
      submitTab.doc.etAiDraft = null;
    }
    closeFloats('send'); // 含 closeBar → 还原 .lui-keep-sel
    if (!text || !cur) return;
    acceptPending(); // 新一轮输入默认采纳上一轮：保留内容、清高亮/决策条，保证只有一批 pending
    var script = routeInline(text);
    /* 转侧边栏两种情形（原则：改动文内→文内闭环；只产出内容不动文内→侧边栏承载）：
       1) 侧边栏已拉起；2) 剧本标了 deliver:'sidebar'（交付类请求，如图片解释/提取内容）。
       该链路消息只由侧边栏 play 产生，不 record（record 只用于文内闭环完成的任务沉淀） */
    if (cur.tab.type === 'et' || script.deliver === 'sidebar' || (window.Agent && Agent.isOpen())) {
      goSidebar(ctx, text);
      return;
    }
    playInline(ctx, text, script);
  }

  /* 转侧边栏：展开（若折叠）+ sendText 播放。不再把选区/表头拼进输入文案 */
  function goSidebar(ctx, text) {
    if (!Agent.isOpen()) Agent.toggle();
    Agent.sendText(cur.tab.id, text, ctx);
    if (cur.tab.type === 'et' && ctx.type === 'chart' && storedOn(ET_ENTRY_SETTING)) {
      setTimeout(function () { if (cur && cur.tab.type === 'et' && cur.tab.doc.chartSelected) LUI.onEtChartSel(cur.tab); }, 300);
    }
  }

  /* 还有未决 pendingAi 时先自动采纳：内容保留，高亮/批注栏/决策条清掉（重渲染，LUI.init 会重建 cur） */
  function acceptPending() {
    var d = cur.tab.doc;
    if (!d || !d.pendingAi) return;
    d.pendingAi = null;
    d.luiDecision = false;
    Editors.render(cur.root, cur.tab);
  }

  /* 关键词路由：命中当前组件的文内剧本；否则兜底 */
  function routeInline(text) {
    var conf = window.LUI_SCRIPTS[cur.tab.type] || window.LUI_SCRIPTS.wps;
    var lower = text.toLowerCase();
    for (var i = 0; i < conf.scripts.length; i++) {
      var sc = conf.scripts[i];
      for (var j = 0; j < sc.match.length; j++) {
        if (lower.indexOf(sc.match[j].toLowerCase()) >= 0) return sc;
      }
    }
    return conf.fallback;
  }

  function playInline(ctx, userText, script) {
    closeDecision(); // 面板与决策条都在底部，播放时先收条（luiDecision 标志保留，播完重新出）
    var tab = cur.tab;
    var id = ++playSeq;
    playing = { id: id, stopped: false, askResolve: null };
    // state 跨 ask 分支共享：tools=已执行 tool_call 文案（沉淀摘要用），doneText=最终回复
    var state = { tools: [], doneText: '', sidebarText: null, customText: null };

    panelEl = el(
      '<div class="lui-panel">' +
        '<div class="lui-panel-steps"></div>' +
        '<div class="lui-panel-foot">' +
          '<span class="lui-panel-star">' + icon('animation_path_four_pointed_star_display', 16) + '</span>' +
          '<span class="lui-panel-working ag-shimmer">WPS AI 正在工作</span>' +
          '<button type="button" class="lui-stop" title="停止"><i></i></button>' +
        '</div>' +
      '</div>');
    cur.editorMain.appendChild(panelEl);
    // 停止：中断播放收面板；已应用的改动保留，出决策条
    panelEl.querySelector('.lui-stop').addEventListener('click', function () {
      if (!playing) return;
      playing.stopped = true;
      if (playing.askResolve) { playing.askResolve(null); playing.askResolve = null; }
    });

    runSteps(ctx, script.steps, id, state).then(function () {
      if (!playing || playing.id !== id) return; // 已被切 tab/新任务打断
      playing = null;
      closePanel();
      var d = tab.doc;
      if (state.customText != null) { submit(ctx, state.customText); return; } // 澄清卡片自定义答案 = 当新指令重新发起
      if (state.sidebarText != null) { goSidebar(ctx, state.sidebarText); return; } // 转侧边栏：不 record（去重）
      // 任务结束沉淀：指令 + 已执行步骤摘要 + 结果文本 → 灵犀会话
      Agent.record(tab.id, { userText: userText, stepLabels: state.tools,
        resultText: state.doneText || '任务已停止，已生成的改动保留在文档中。' });
      // 有未决改动（wps: 改写/表格格级/整表/批注/目录；et: 格级 cellRanges）→ 出决策条；luiCtx 记「最新改动位置」，补充要求继续改同一片
      if (d.pendingAi) {
        var lc = null;
        var p = d.pendingAi;
        if (p.ranges && p.ranges.length) {
          var lastR = p.ranges[p.ranges.length - 1];
          var blk = d.blocks[lastR.blockIdx] || {};
          lc = { type: 'selection', blockIdx: lastR.blockIdx, start: lastR.start, end: lastR.end,
            text: (blk.h || blk.p || '').slice(lastR.start, lastR.end) };
        } else if (p.cellRanges && p.cellRanges.length) {
          var cr = p.cellRanges[p.cellRanges.length - 1];
          lc = tab.type === 'et'
            ? { type: 'cells', blockIdx: -1, start: 0, end: 0, text: '', range: { r1: cr.r1, c1: cr.c1, r2: cr.r2, c2: cr.c2 } }
            : { type: 'table', blockIdx: cr.blockIdx, start: 0, end: 0, text: '' };
        } else if (p.annotations && p.annotations.length) {
          var la = p.annotations[p.annotations.length - 1];
          lc = { type: 'selection', blockIdx: la.blockIdx, start: la.start, end: la.end, text: '' };
        } else if (p.tocBlocks && p.tocBlocks.length) {
          lc = { type: 'toc', blockIdx: p.tocBlocks[p.tocBlocks.length - 1], start: 0, end: 0, text: '' };
        } else if (p.styledTables && p.styledTables.length) {
          lc = { type: 'table', blockIdx: p.styledTables[p.styledTables.length - 1], start: 0, end: 0, text: '' };
        } else if (p.elementIds && p.elementIds.length) { // wpp：元素级改动
          lc = { type: 'elements', ids: p.elementIds.slice(), blockIdx: -1, start: 0, end: 0, text: '' };
        } else if (p.imageBlocks && p.imageBlocks.length) { // wps 图片假编辑
          lc = { type: 'image', blockIdx: p.imageBlocks[p.imageBlocks.length - 1], start: 0, end: 0, text: '' };
        }
        if (lc) {
          d.luiCtx = lc;
          d.luiDecision = true;
          showDecision();
        }
      }
    });
  }

  function stopped(id) {
    return !playing || playing.id !== id || playing.stopped || !panelEl || !panelEl.isConnected;
  }

  function selShort(ctx) {
    var t = ctx.text || '';
    return t ? (t.length > 12 ? t.slice(0, 12) + '…' : t) : '（未选中文字）';
  }

  /* 逐步播放剧本（ask 分支递归进来，共享 state） */
  async function runSteps(ctx, steps, id, state) {
    var box = panelEl.querySelector('.lui-panel-steps');
    for (var i = 0; i < steps.length; i++) {
      if (stopped(id)) return;
      var def = steps[i];
      var content = (def.content || '').replace('{sel}', selShort(ctx));

      if (def.type === 'thinking') {
        await playThinking(box, content, id);
      } else if (def.type === 'tool_call') {
        await playTool(box, ctx, def, content, id, state);
      } else if (def.type === 'ask') {
        var r = await playAsk(box, def, content, id);
        if (stopped(id) || !r) return;
        if (r.custom) { state.customText = r.custom; return; } // 自定义答案 = 新指令
        var opt = r.opt;
        if (opt.sidebar) { state.sidebarText = opt.sidebar; return; }
        if (opt.steps) await runSteps(ctx, opt.steps, id, state);
      } else { // understanding / done：正文流式
        await playText(box, content, id);
        if (def.type === 'done') state.doneText = content;
      }
      if (stopped(id)) return;
      await AU().sleep(AU().GAP);
    }
  }

  /* thinking：typewrite 播思考内容，播完折叠为「思考已完成 ›」（点击可展开） */
  async function playThinking(box, content, id) {
    var node = el(
      '<div class="lui-step lui-step-thinking">' +
        '<span class="ag-thinking-head"><span class="lui-th-label">思考中…</span>' +
        '<span class="lui-th-caret">' + icon('arrow_down_s', 12) + '</span></span>' +
        '<div class="ag-thinking-body"></div>' +
      '</div>');
    box.appendChild(node);
    scrollBox(box);
    var open = true;
    var body = node.querySelector('.ag-thinking-body');
    node.querySelector('.ag-thinking-head').addEventListener('click', function () {
      open = !open;
      node.querySelector('.lui-th-label').textContent = open ? '思考中…' : '思考已完成';
      node.querySelector('.lui-th-caret').innerHTML = icon(open ? 'arrow_down_s' : 'arrow_right_s', 12);
      body.hidden = !open;
    });
    await typeText(box, body, content, id);
    open = false;
    node.querySelector('.lui-th-label').textContent = '思考已完成';
    node.querySelector('.lui-th-caret').innerHTML = icon('arrow_right_s', 12);
    body.hidden = true;
  }

  /* tool_call：shimmer 停留（节奏同侧边栏），结束时经 EditorAPI.apply 让画布真实变化。
     action 是 wps.rewriteRange 且省略坐标时注入当前选区；insertAt:'end' = 在选区末尾插入 */
  async function playTool(box, ctx, def, content, id, state) {
    var node = el(
      '<div class="lui-step lui-step-tool">' +
        '<span class="lui-tool-icon">' + icon('equipment_computer', 14) + '</span>' +
        '<span class="lui-tool-text ag-shimmer"></span>' +
      '</div>');
    node.querySelector('.lui-tool-text').textContent = content;
    box.appendChild(node);
    scrollBox(box);
    await AU().sleep(AU().toolDelay(content));
    if (stopped(id)) return;
    // 剧本 action 省略坐标时由 editor-api.js 统一注入（传唤起时捕获的 ctx；规则见其头注释）
    if (def.action && window.EditorAPI) await EditorAPI.apply(cur.tab.id, def.action, ctx);
    node.querySelector('.lui-tool-text').classList.remove('ag-shimmer');
    state.tools.push(content);
  }

  /* understanding / done：正文逐字流式（复用 .ag-dot 光标节奏） */
  async function playText(box, content, id) {
    var node = el('<div class="lui-step lui-step-text"></div>');
    box.appendChild(node);
    scrollBox(box);
    await typeText(box, node, content, id);
  }

  /* ask 澄清卡片弹窗（单选，对齐 docs/screenshots/澄清设计稿.png）：
     ask 触发时过程面板隐藏，原位置（文档区居中靠底部）替换为独立澄清卡片弹窗；
     确认=按选中项（未选=推荐项）；跳过=推荐项；自定义输入=文本当新指令。
     结束后卡片移除、面板恢复，并往步骤流回写一条「你的回答：xxx」。
     返回 { opt } / { custom } / null（停止中断）。 */
  function playAsk(box, def, content, id) {
    var optsHtml = def.options.map(function (opt, i) {
      return '<div class="lui-ask-opt" data-i="' + i + '">' +
        '<span class="lui-ask-no">' + (i + 1) + '</span>' +
        '<span class="lui-ask-label">' + esc(opt.label) + '</span>' +
        (opt.recommend ? '<span class="lui-ask-tag">推荐</span>' : '') +
        '<span class="lui-ask-desc">' + esc(opt.desc || '') + '</span>' +
      '</div>';
    }).join('');
    var card = el(
      '<div class="lui-panel lui-ask-modal">' + // 复用面板定位（文档区居中靠底部）
        '<div class="lui-ask-title"></div>' +
        '<div class="lui-ask-opts">' + optsHtml + '</div>' +
        '<div class="lui-ask-custom">' + icon('pen', 14) +
          '<input class="lui-ask-custom-input" placeholder="输入你的答案" spellcheck="false"></div>' +
        '<div class="lui-ask-foot">' +
          '<button type="button" class="lui-ask-skip">跳过</button>' +
          '<button type="button" class="lui-ask-ok">确认</button>' +
        '</div>' +
      '</div>');
    card.querySelector('.lui-ask-title').textContent = content;
    panelEl.hidden = true; // 面板隐藏，卡片弹窗替换其位置
    cur.editorMain.appendChild(card);

    var picked = -1;
    var customInput = card.querySelector('.lui-ask-custom-input');
    Array.prototype.forEach.call(card.querySelectorAll('.lui-ask-opt'), function (optEl) {
      optEl.addEventListener('click', function () { // 单选：与自定义输入互斥
        picked = +optEl.getAttribute('data-i');
        customInput.value = '';
        Array.prototype.forEach.call(card.querySelectorAll('.lui-ask-opt'), function (x) { x.classList.remove('is-sel'); });
        optEl.classList.add('is-sel');
      });
    });
    customInput.addEventListener('input', function () { // 输入自定义 → 清选项选中
      if (!customInput.value.trim()) return;
      picked = -1;
      Array.prototype.forEach.call(card.querySelectorAll('.lui-ask-opt'), function (x) { x.classList.remove('is-sel'); });
    });
    function recommended() {
      for (var i = 0; i < def.options.length; i++) if (def.options[i].recommend) return def.options[i];
      return def.options[0];
    }
    return new Promise(function (resolve) {
      if (playing) playing.askResolve = resolve; // 停止按钮可中断等待（resolve(null)）
      var done = false;
      function finish(result, answerText) {
        if (done) return;
        done = true;
        card.remove();
        panelEl.hidden = false; // 恢复过程面板
        // 用户回答回写进步骤流
        var echo = el('<div class="lui-step lui-ask-echo"></div>');
        echo.textContent = '你的回答：' + answerText;
        box.appendChild(echo);
        scrollBox(box);
        if (playing) playing.askResolve = null;
        resolve(result);
      }
      card.querySelector('.lui-ask-ok').addEventListener('click', function () {
        var custom = customInput.value.trim();
        if (custom) finish({ custom: custom }, custom);
        else {
          var opt = picked >= 0 ? def.options[picked] : recommended();
          finish({ opt: opt }, opt.label);
        }
      });
      card.querySelector('.lui-ask-skip').addEventListener('click', function () {
        var opt = recommended();
        finish({ opt: opt }, '跳过，按推荐处理：' + opt.label);
      });
      customInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); card.querySelector('.lui-ask-ok').click(); }
      });
    });
  }

  /* 逐字流式：节奏参数复用 Agent.utils；被打断时立即收尾返回 */
  function typeText(box, elm, content, id) {
    var dot = null, shown = 0;
    return new Promise(function (resolve) {
      (function tick() {
        if (stopped(id)) { if (dot) dot.remove(); resolve(); return; }
        shown = Math.min(content.length, shown + AU().TYPE_CHARS);
        elm.textContent = content.slice(0, shown);
        scrollBox(box);
        if (shown < content.length) {
          if (!dot) dot = el('<span class="ag-dot"></span>');
          elm.appendChild(dot); // 光标跟在文字尾部
          AU().sleep(AU().typeDelay()).then(tick);
        } else {
          if (dot) dot.remove();
          resolve();
        }
      })();
    });
  }

  function scrollBox(box) { box.scrollTop = box.scrollHeight; }

  /* ════════════ 决策条 ════════════ */

  function showDecision() {
    if (!cur) return;
    closeDecision();
    // 胶囊条：✓完成(AI 紫主按钮) + 撤销(图标) + 补充要求(图标) + 分隔线 + 「内容由 AI 生成」
    decisionEl = el(
      '<div class="lui-decision">' +
        '<button type="button" class="lui-btn lui-btn-primary" data-act="done">' + icon('tick_shape', 14) + '完成</button>' +
        '<button type="button" class="lui-btn lui-btn-icon" data-act="undo" title="撤销">' + icon('arrow_revoke', 16) + '</button>' +
        '<button type="button" class="lui-btn lui-btn-icon" data-act="more" title="补充要求">' + icon('bubble_add_three', 16) + '</button>' +
        '<span class="lui-decision-sep"></span>' +
        '<span class="lui-decision-tip">内容由 AI 生成</span>' +
      '</div>');
    cur.editorMain.appendChild(decisionEl);
    decisionEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var tab = cur.tab, d = tab.doc;
      var act = btn.getAttribute('data-act');
      if (act === 'done') { // 完成：采纳改动（保留内容），清高亮/批注 + 收条，重渲染当前页
        d.pendingAi = null; d.luiDecision = false;
        Editors.render(cur.root, tab);
      } else if (act === 'undo') { // 撤销：回滚 undo 快照（wps=blocks+摘回本批批注；et=cells+cellStyles；wpp=slides）+ 收条
        var p = d.pendingAi;
        if (tab.type === 'et') {
          d.cells = p.undo.cells;
          d.cellStyles = p.undo.cellStyles;
        } else if (tab.type === 'wpp') {
          d.slides = p.undo;
        } else {
          if (p.annotations.length && d.comments) {
            d.comments.splice(d.comments.length - p.annotations.length);
          }
          d.blocks = p.undo;
        }
        d.pendingAi = null; d.luiDecision = false;
        Editors.render(cur.root, tab);
      } else if (act === 'more') {
        // 补充要求：单行输入框覆盖在决策条位置（决策条先收、同锚点出框），不带 chips；
        // 最左返回按钮回到决策条（不发送、不改动）。提交时按「新一轮默认采纳上一轮」处理（submit → acceptPending）
        var rect = decisionEl.getBoundingClientRect();
        var lc = d.luiCtx || { type: 'cursor', text: '', blockIdx: -1, start: 0, end: 0 };
        // 锚点 rect：wps=块元素；et=选区左下角格
        var anchorRect = fallbackCtx().rect;
        if (lc.type === 'cells' && lc.range) {
          var ctd = cur.root.querySelector('td[data-r="' + lc.range.r2 + '"][data-c="' + lc.range.c1 + '"]');
          if (ctd) anchorRect = ctd.getBoundingClientRect();
        } else if (lc.blockIdx >= 0 && cur.docEl) {
          var bnode = cur.docEl.childNodes[lc.blockIdx];
          if (bnode && bnode.nodeType === 1) anchorRect = bnode.getBoundingClientRect();
        }
        var spans = lc.blockIdx >= 0 && lc.end > lc.start ? [{ blockIdx: lc.blockIdx, start: lc.start, end: lc.end }] : [];
        closeDecision();
        openBar({ type: lc.type, text: lc.text, blockIdx: lc.blockIdx, start: lc.start, end: lc.end,
          range: lc.range, spans: spans, rect: anchorRect }, '', { bare: true, cover: rect, onBack: function () { showDecision(); } });
      }
    });
  }

  /* ════════════ 浮层工具 ════════════ */

  /* fixed 定位：preferAbove=true 默认放 rect 上方（划词菜单），否则下方（输入框）；放不下自动翻面，左右钳在视口内 */
  function placeFixed(elm, rect, preferAbove) {
    var w = elm.offsetWidth, h = elm.offsetHeight;
    var left = preferAbove ? rect.left : rect.left + rect.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    var top = preferAbove ? rect.top - h - 8 : rect.bottom + 8;
    if (preferAbove && top < 8) top = rect.bottom + 8;
    if (!preferAbove && top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 8);
    top = Math.max(8, Math.min(top, window.innerHeight - h - 8));
    elm.style.left = left + 'px';
    elm.style.top = top + 'px';
  }

  /* 覆盖定位：中心对齐锚 rect（补充要求输入框覆盖决策条用），钳在视口内 */
  function placeCover(elm, rect) {
    var w = elm.offsetWidth, h = elm.offsetHeight;
    elm.style.left = Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 8)) + 'px';
    elm.style.top = Math.max(8, Math.min(rect.top + rect.height / 2 - h / 2, window.innerHeight - h - 8)) + 'px';
  }

  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function closeObjMenu() { closeHoverTip(); if (objMenuEl) { objMenuEl.remove(); objMenuEl = null; } }
  function closeTblBtn() {
    clearDwellTimer(); clearLiteHold(); closeLiteRec(false); closeHoverTip();
    if (tblBtnEl) { tblBtnEl.remove(); tblBtnEl = null; }
  }
  function closeBar(reason) {
    var hadEtBar = !!(barEl && cur && cur.tab.type === 'et');
    if (barEl && cur && cur.tab.type === 'et') {
      var input = barEl.querySelector('.lui-bar-input');
      var value = input ? input.value.trim() : '';
      if (reason === 'blur' && value) cur.tab.doc.etAiDraft = { key: etContextKey(barCtx), text: value };
      else if (reason === 'escape' || reason === 'switch' || reason === 'send' || reason === 'feature-off') cur.tab.doc.etAiDraft = null;
    }
    if (keepSelRef && cur) { // 还原选区保持 span（只重刷涉及块/格 DOM，模型不动）
      Editors.setKeepSel(cur.tab, keepSelRef, false);
      keepSelRef = null;
    }
    if (caretEl) { caretEl.remove(); caretEl = null; }
    if (taskLayerEl === barEl) taskLayerEl = null;
    if (barEl) { barEl.remove(); barEl = null; }
    barCtx = null;
    if (hadEtBar && (reason === 'escape' || reason === 'blur') && storedOn(ET_ENTRY_SETTING)) {
      setTimeout(function () {
        if (!cur || cur.tab.type !== 'et') return;
        var ctx = Editors.getContext(cur.tab);
        if (ctx && ctx.type === 'chart') LUI.onEtChartSel(cur.tab);
        else if (ctx && ctx.type === 'cells') LUI.onTblRangeSel(cur.tab);
      }, 0);
    }
  }

  /* 图表输入框：优先放底边外侧并与图表左边界对齐，空间不足时翻到上方。 */
  function placeChartBar(elm, rect) {
    var w = elm.offsetWidth, h = elm.offsetHeight;
    var left = Math.max(8, Math.min(rect.left, window.innerWidth - w - 8));
    var top = rect.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, rect.top - h - 8);
    elm.style.left = left + 'px'; elm.style.top = top + 'px';
  }
  function closeFloats(reason) { closeChipPromptTip(); closeTaskLayer(); closeCmdManage(); closeMenu(); closeObjMenu(); closeTblBtn(); closeBar(reason); }
  function closePanel() { if (panelEl) { panelEl.remove(); panelEl = null; } }
  function closeDecision() { if (decisionEl) { decisionEl.remove(); decisionEl = null; } }
})();
