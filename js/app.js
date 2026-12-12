(() => {
  'use strict';

  /* ================= 数据层 ================= */
  const STORE_KEY = 'office-supply-demo.v1';

  // 示例数据：「办公用品库存台账」，列顺序与导入模板一致。
  const EXAMPLE_ROWS = [
    ['A4复印纸', '纸品', '500张/包', 50, 10, 'A区'],
    ['黑色中性笔', '文具', '0.5mm', 8, 20, 'B区'],
    ['文件夹', '收纳', 'A4', 30, 10, 'B区'],
    ['便签纸', '文具', '100张/本', 5, 10, 'C区'],
    ['订书机', '办公设备', '标准型', 15, 5, 'A区'],
    ['透明胶带', '文具', '12mm', 25, 10, 'C区'],
    ['剪刀', '办公设备', '170mm', 12, 5, 'A区'],
    ['文件袋', '收纳', 'A4', 40, 10, 'B区'],
    ['铅笔', '文具', 'HB', 60, 15, 'C区'],
    ['计算器', '办公设备', '标准型', 6, 5, 'A区'],
  ];

  // Excel 表头 → 平台字段。表头允许常见别名，空格、星号、括号备注会被忽略。
  const FIELDS = [
    { key: 'name',     label: '用品名称', required: true,  aliases: ['用品名称', '名称', '物品名称', '品名', '用品'] },
    { key: 'category', label: '分类',     required: true,  aliases: ['分类', '类别', '用品分类', '类型'] },
    { key: 'spec',     label: '规格',     required: false, aliases: ['规格', '规格型号', '型号'] },
    { key: 'stock',    label: '库存数量', required: true,  numeric: true, aliases: ['库存数量', '库存', '当前库存', '库存量', '数量'] },
    { key: 'warn',     label: '预警值',   required: true,  numeric: true, aliases: ['预警值', '库存预警值', '预警数量', '安全库存', '预警'] },
    { key: 'location', label: '存放位置', required: false, aliases: ['存放位置', '位置', '库位', '存放地点'] },
  ];

  const state = loadState();

  function exampleState() {
    const now = Date.now();
    const items = EXAMPLE_ROWS.map(([name, category, spec, stock, warn, location], index) => ({
      id: `example-${index + 1}`, name, category, spec, stock, warn, location, updatedAt: now,
    }));
    return { items, log: [], meta: { example: true } };
  }

  function loadState() {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw !== null) return JSON.parse(raw);
    const initial = exampleState();
    localStorage.setItem(STORE_KEY, JSON.stringify(initial));
    return initial;
  }
  function save() {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    refreshChrome();
  }
  function addLog(type, text) {
    state.log.unshift({ type, text, at: Date.now() });
    state.log.length = Math.min(state.log.length, 30);
  }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const isLow = (it) => it.stock < it.warn;
  const itemKey = (name, spec) => `${String(name).trim().toLowerCase()}\u0001${String(spec || '').trim().toLowerCase()}`;
  const lowItems = () => state.items.filter(isLow);
  const categories = () => {
    const seen = new Map();
    for (const it of state.items) seen.set(it.category, (seen.get(it.category) || 0) + 1);
    return [...seen.entries()];
  };

  /* ================= 小工具 ================= */
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id) => `<svg class="ico"><use href="#i-${id}"/></svg>`;
  const fmt = (n) => Number(n).toLocaleString('zh-CN');
  const dash = (s) => (s ? esc(s) : '<span style="color:var(--faint)">—</span>');

  function highlight(text, q) {
    if (!q) return esc(text);
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length));
  }

  function timeAgo(ts) {
    const d = new Date(ts);
    const diff = (Date.now() - ts) / 1000;
    const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    if (diff < 60) return '刚刚';
    if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
    if (new Date().toDateString() === d.toDateString()) return `今天 ${hm}`;
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  }

  function toast(text, kind = 'ok') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = icon(kind === 'error' ? 'alert' : 'check') + `<span>${esc(text)}</span>`;
    $('#toasts').append(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, kind === 'error' ? 4200 : 2600);
  }

  function confirmBox(title, text, okLabel = '确定') {
    const dlg = $('#confirmDialog');
    $('#confirmTitle').textContent = title;
    $('#confirmText').textContent = text;
    $('#confirmOk').textContent = okLabel;
    dlg.returnValue = '';
    dlg.showModal();
    return new Promise((resolve) => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true }));
  }

  function countUp(root) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelectorAll('[data-count]').forEach((el) => {
      const target = Number(el.dataset.count);
      if (reduce || target === 0) { el.textContent = fmt(target); return; }
      const t0 = performance.now();
      const step = (t) => {
        const p = Math.min(1, (t - t0) / 700);
        el.textContent = fmt(Math.round(target * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /* ================= 界面状态与路由 ================= */
  const ui = { view: 'overview', q: '', cat: '全部', lowOnly: false, sort: { key: null, dir: 1 }, flashId: null, pending: null, mode: 'merge' };
  const view = $('#view');

  const VIEWS = {
    overview:  { title: '数据总览',   crumb: '工作台 / 总览',     render: renderOverview },
    inventory: { title: '库存列表',   crumb: '工作台 / 库存',     render: renderInventory },
    alerts:    { title: '库存预警',   crumb: '工作台 / 预警',     render: renderAlerts },
    import:    { title: 'Excel 导入', crumb: '数据 / 导入台账',   render: renderImport },
  };

  function route() {
    const name = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
    const changed = name !== ui.view;
    ui.view = name;
    document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === name));
    $('#pageTitle').textContent = VIEWS[name].title;
    $('#crumb').textContent = VIEWS[name].crumb;
    document.title = `库存云台 · ${VIEWS[name].title}`;
    view.style.animation = 'none';
    void view.offsetWidth;
    view.style.animation = '';
    VIEWS[name].render();
    if (changed) window.scrollTo({ top: 0 });
  }
  const go = (name) => { if (location.hash.slice(1) === name) route(); else location.hash = name; };

  function refreshChrome() {
    const low = lowItems().length;
    const badge = $('#navAlertBadge');
    badge.hidden = low === 0;
    badge.textContent = low;
    const n = state.items.length;
    $('#storageInfo').textContent = n ? `${n} 种用品 · 刷新不丢失` : '尚无数据，请先导入';
  }

  /* ================= 数据总览 ================= */
  function renderOverview() {
    if (!state.items.length) {
      view.innerHTML = `
        <section class="card welcome">
          <div class="welcome-main">
            <span class="eyebrow">开始使用</span>
            <h2>把 Excel 台账，<br>变成随手可查的库存平台</h2>
            <p>导入现有的办公用品库存表，平台会自动统计库存、标出需要补货的用品，修改后数据实时保存在本浏览器。</p>
            <ol class="steps">
              <li><span><b>导入台账</b>：上传包含用品名称、分类、规格、库存数量、预警值、存放位置的 .xlsx 文件</span></li>
              <li><span><b>查询维护</b>：按名称搜索、按分类筛选，随时新增或修改用品</span></li>
              <li><span><b>关注预警</b>：库存低于预警值的用品自动标记「库存不足」</span></li>
            </ol>
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <a class="btn btn-primary" href="#import">${icon('upload')}导入 Excel 台账</a>
              <button class="btn btn-outline" data-action="add">${icon('plus')}手动新增用品</button>
            </div>
          </div>
          <div class="welcome-art" aria-hidden="true">
            <div class="art-stack">
              <div class="art-card a"><small>当前库存总量</small><div class="big">0</div><div class="l blue"></div><div class="l"></div><div class="l s"></div></div>
              <div class="art-card b"><small>库存不足</small><div class="big red">0</div><div class="l"></div><div class="l s"></div></div>
            </div>
          </div>
        </section>`;
      return;
    }

    const items = state.items;
    const low = lowItems();
    const total = items.reduce((s, it) => s + it.stock, 0);
    const cats = categories();
    const hour = new Date().getHours();
    const greet = hour < 6 ? '夜深了' : hour < 12 ? '上午好' : hour < 18 ? '下午好' : '晚上好';
    const last = state.meta.lastImport;

    const lowSorted = [...low].sort((a, b) => a.stock / a.warn - b.stock / b.warn).slice(0, 5);
    const catStats = cats.map(([c, n]) => ({ c, n, sum: items.filter((it) => it.category === c).reduce((s, it) => s + it.stock, 0) }))
      .sort((a, b) => b.sum - a.sum);
    const maxSum = Math.max(1, ...catStats.map((x) => x.sum));

    view.innerHTML = `
      <section class="hero">
        <div>
          <h2>${greet}，今天${low.length ? `有 <span class="num">${low.length}</span> 种用品需要补货` : '库存状态良好'}</h2>
          <p>${low.length ? '库存低于预警值的用品已自动标红，建议尽快安排采购。' : '所有用品库存均不低于预警值，继续保持。'}</p>
          <div class="hero-meta">
            ${last ? `<span class="chip">${icon('file')}最近导入：${esc(last.file)}</span><span class="chip">${icon('clock')}${timeAgo(last.at)}</span>` : `<span class="chip">${icon('clock')}${state.meta.example ? '已载入示例台账' : '数据已保存在本浏览器'}</span>`}
          </div>
        </div>
        <a class="btn" href="#inventory">查看库存列表 ${icon('arrow')}</a>
      </section>

      <section class="kpis">
        <article class="card kpi">
          <div class="kpi-top"><span class="kpi-label">用品种类总数</span><span class="kpi-icon">${icon('layers')}</span></div>
          <div class="kpi-value"><span data-count="${items.length}">0</span><small>种</small></div>
          <div class="kpi-foot">覆盖 ${cats.length} 个分类</div>
        </article>
        <article class="card kpi">
          <div class="kpi-top"><span class="kpi-label">当前库存总量</span><span class="kpi-icon">${icon('box')}</span></div>
          <div class="kpi-value"><span data-count="${total}">0</span><small>件</small></div>
          <div class="kpi-foot">平均每种 ${fmt(Math.round(total / items.length))} 件</div>
        </article>
        <button class="card kpi ${low.length ? 'is-alert' : 'is-calm'}" data-action="goto" data-to="alerts" type="button">
          <div class="kpi-top"><span class="kpi-label">库存不足用品</span><span class="kpi-icon">${icon(low.length ? 'alert' : 'check')}</span></div>
          <div class="kpi-value"><span data-count="${low.length}">0</span><small>种</small></div>
          <div class="kpi-foot">${low.length ? '库存数量低于预警值 · 点击查看明细' : '全部用品达到预警值'}</div>
        </button>
      </section>

      <section class="grid-2">
        <article class="card">
          <div class="card-head">
            <div><h3>预警关注</h3><p>按库存紧张程度排序</p></div>
            ${low.length ? `<a class="link-btn" href="#alerts">全部预警 ${icon('arrow')}</a>` : ''}
          </div>
          ${lowSorted.length ? `<ul class="alert-list">${lowSorted.map((it) => `
            <li class="alert-item">
              <div class="alert-name">${esc(it.name)}<span>${esc(it.spec)} · ${esc(it.location || '未填位置')}</span></div>
              <span class="alert-gap">还差 ${fmt(it.warn - it.stock)} 件</span>
              <div class="meter"><i style="width:${Math.max(4, (it.stock / it.warn) * 100)}%"></i></div>
              <div class="meter-cap"><span>当前 <b class="num">${fmt(it.stock)}</b></span><span>预警值 <b class="num">${fmt(it.warn)}</b></span></div>
            </li>`).join('')}</ul>`
          : `<div class="empty-mini">${icon('check')}没有库存不足的用品</div>`}
        </article>

        <article class="card">
          <div class="card-head"><div><h3>分类库存分布</h3><p>各分类的库存件数与种类数</p></div></div>
          <ul class="cat-list">${catStats.map((x) => `
            <li class="cat-row">
              <span class="cat-name">${esc(x.c)}</span>
              <div class="cat-bar"><i style="width:${(x.sum / maxSum) * 100}%"></i></div>
              <span class="cat-num num">${fmt(x.sum)} 件<small>${x.n} 种</small></span>
            </li>`).join('')}
          </ul>
        </article>
      </section>

      <section class="card">
        <div class="card-head"><div><h3>最近操作</h3><p>导入、新增、修改和删除记录</p></div></div>
        ${state.log.length ? `<ul class="timeline">${state.log.slice(0, 6).map((l) => `
          <li><span class="dot ${esc(l.type)}"></span><span>${esc(l.text)}</span><time>${timeAgo(l.at)}</time></li>`).join('')}</ul>`
        : '<div class="empty-mini">暂无操作记录</div>'}
      </section>`;
    countUp(view);
  }

  /* ================= 库存列表 ================= */
  function renderInventory() {
    view.innerHTML = `
      <section class="card">
        <div class="toolbar">
          <div class="search">
            ${icon('search')}
            <input id="searchInput" type="search" placeholder="搜索用品名称，例如：黑色中性笔" value="${esc(ui.q)}" autocomplete="off" aria-label="搜索用品名称" />
            <button class="icon-btn clear" data-action="clear-search" aria-label="清除搜索" ${ui.q ? '' : 'hidden'}>${icon('x')}</button>
          </div>
          <div class="chips" id="catChips" role="group" aria-label="按分类筛选"></div>
          <span class="spacer"></span>
          <label class="switch"><input type="checkbox" id="lowOnly" ${ui.lowOnly ? 'checked' : ''} />只看库存不足</label>
          ${workbookActions()}
        </div>
        <div class="table-wrap">
          <table class="grid stack" aria-label="库存列表">
            <thead>
              <tr>
                <th>${sortBtn('name', '用品名称')}</th>
                <th>分类</th>
                <th>规格</th>
                <th class="r">${sortBtn('stock', '当前库存')}</th>
                <th class="r">${sortBtn('warn', '预警值')}</th>
                <th>存放位置</th>
                <th>状态</th>
                <th class="r">操作</th>
              </tr>
            </thead>
            <tbody id="rows"></tbody>
          </table>
        </div>
        <div id="tableEmpty"></div>
        <div class="table-foot" id="tableFoot"></div>
      </section>`;
    renderTable();
  }

  function sortBtn(key, label) {
    const on = ui.sort.key === key;
    const arrow = on ? (ui.sort.dir === 1 ? '▲' : '▼') : '↕';
    return `<button data-action="sort" data-key="${key}" ${on ? `data-dir="${ui.sort.dir}"` : ''}>${label}<span class="sort">${arrow}</span></button>`;
  }

  function filtered() {
    const q = ui.q.trim().toLowerCase();
    let list = state.items.filter((it) =>
      (!q || it.name.toLowerCase().includes(q)) &&
      (ui.cat === '全部' || it.category === ui.cat) &&
      (!ui.lowOnly || isLow(it)));
    if (ui.sort.key) {
      const k = ui.sort.key;
      list = [...list].sort((a, b) => (k === 'name' ? a.name.localeCompare(b.name, 'zh-CN') : a[k] - b[k]) * ui.sort.dir);
    }
    return list;
  }

  function renderTable() {
    const cats = categories();
    if (ui.cat !== '全部' && !cats.some(([c]) => c === ui.cat)) ui.cat = '全部';
    $('#catChips').innerHTML = [['全部', state.items.length], ...cats]
      .map(([c, n]) => `<button class="chip-btn" data-action="cat" data-cat="${esc(c)}" aria-pressed="${ui.cat === c}">${esc(c)}<em>${n}</em></button>`).join('');

    const list = filtered();
    const q = ui.q.trim();
    $('#rows').innerHTML = list.map((it) => {
      const low = isLow(it);
      const ratio = Math.min(1, it.stock / Math.max(1, it.warn * 2));
      return `
        <tr class="${low ? 'low' : ''} ${ui.flashId === it.id ? 'flash' : ''}" data-id="${it.id}">
          <td class="c-name"><span class="cell-name">${highlight(it.name, q)}</span></td>
          <td data-label="分类"><span class="tag tag-cat">${esc(it.category)}</span></td>
          <td data-label="规格" class="cell-muted">${dash(it.spec)}</td>
          <td data-label="当前库存" class="r"><span class="cell-stock"><span class="mini" aria-hidden="true"><i style="width:${ratio * 100}%"></i></span><b>${fmt(it.stock)}</b></span></td>
          <td data-label="预警值" class="r num cell-muted">${fmt(it.warn)}</td>
          <td data-label="存放位置"><span class="cell-loc">${icon('pin')}${dash(it.location)}</span></td>
          <td class="c-status">${low ? '<span class="tag tag-low">库存不足</span>' : '<span class="tag tag-ok">正常</span>'}</td>
          <td class="r c-actions"><span class="actions">
            <button class="icon-btn" data-action="edit" data-id="${it.id}" aria-label="编辑 ${esc(it.name)}" title="编辑">${icon('edit')}</button>
            <button class="icon-btn danger" data-action="delete" data-id="${it.id}" aria-label="删除 ${esc(it.name)}" title="删除">${icon('trash')}</button>
          </span></td>
        </tr>`;
    }).join('');
    ui.flashId = null;

    const empty = $('#tableEmpty');
    if (!state.items.length) {
      empty.innerHTML = `<div class="empty">${icon('file')}<h4>还没有库存数据</h4><p>导入 Excel 台账，或手动新增第一条用品</p>
        <div style="display:inline-flex;gap:10px"><a class="btn btn-primary" href="#import">${icon('upload')}导入 Excel</a><button class="btn btn-outline" data-action="add">${icon('plus')}新增用品</button></div></div>`;
    } else if (!list.length) {
      empty.innerHTML = `<div class="empty">${icon('search')}<h4>没有找到匹配的用品</h4><p>换个关键词，或清除筛选条件再试</p><button class="btn btn-outline" data-action="reset-filter">清除筛选</button></div>`;
    } else empty.innerHTML = '';

    const lowN = list.filter(isLow).length;
    $('#tableFoot').innerHTML = state.items.length
      ? `<span>共 <b class="num">${state.items.length}</b> 种用品，当前显示 <b class="num">${list.length}</b> 种${lowN ? `，其中 <b class="num" style="color:var(--red)">${lowN}</b> 种库存不足` : ''}</span><span>修改后自动保存</span>`
      : '';
    const clear = $('.search .clear');
    if (clear) clear.hidden = !ui.q;
  }

  /* ================= 库存预警 ================= */
  function renderAlerts() {
    const low = [...lowItems()].sort((a, b) => a.stock / a.warn - b.stock / b.warn);
    if (!state.items.length) {
      view.innerHTML = `<section class="card"><div class="empty">${icon('bell')}<h4>还没有库存数据</h4><p>导入 Excel 台账后，这里会列出库存不足的用品</p><a class="btn btn-primary" href="#import">${icon('upload')}导入 Excel</a></div></section>`;
      return;
    }
    view.innerHTML = `
      <div class="alert-banner ${low.length ? '' : 'ok'}">
        ${icon(low.length ? 'alert' : 'check')}
        <div>${low.length
          ? `<b>${low.length} 种用品库存不足</b>，合计还差 <b class="num">${fmt(low.reduce((s, it) => s + it.warn - it.stock, 0))}</b> 件才能达到预警值。规则：库存数量低于预警值即提醒。`
          : '<b>全部用品库存充足</b>，没有低于预警值的用品。'}</div>
      </div>
      ${low.length ? `<section class="alert-cards">${low.map((it) => `
        <article class="card a-card">
          <div class="a-card-head">
            <div><h4>${esc(it.name)}</h4><div class="sub">${esc(it.category)} · ${esc(it.spec || '—')} · ${esc(it.location || '未填位置')}</div></div>
            <span class="tag tag-low">库存不足</span>
          </div>
          <div class="a-nums">
            <div><span>当前库存</span><b>${fmt(it.stock)}</b></div>
            <div><span>预警值</span><b>${fmt(it.warn)}</b></div>
            <div class="neg"><span>缺口</span><b>${fmt(it.warn - it.stock)}</b></div>
          </div>
          <button class="btn btn-outline" data-action="restock" data-id="${it.id}">${icon('edit')}调整库存</button>
        </article>`).join('')}</section>` : ''}`;
  }

  /* ================= Excel 导入与下载 ================= */
  function workbookActions() {
    return `<div class="workbook-actions">
      <button class="btn btn-outline" type="button" data-action="download-template">${icon('file')}下载模板</button>
      <button class="btn btn-outline" type="button" data-action="export-excel" ${state.items.length ? '' : 'disabled'}>${icon('download')}导出 Excel</button>
    </div>`;
  }

  function downloadWorkbook(template) {
    if (/wxwork|MicroMessenger/i.test(navigator.userAgent)) {
      $('#downloadHelp').showModal();
      return;
    }
    const headers = FIELDS.map(({ label }) => label);
    const rows = [headers];
    let name = '办公用品库存台账模板.xlsx';
    if (!template) {
      headers.push('状态');
      for (const item of state.items) {
        rows.push([...FIELDS.map(({ key }) => item[key]), isLow(item) ? '库存不足' : '正常']);
      }
      const now = new Date();
      const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map((part) => String(part).padStart(2, '0')).join('-');
      name = `办公用品库存台账_${date}.xlsx`;
    }
    const url = URL.createObjectURL(XlsxWriter.create(rows));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderImport() {
    view.innerHTML = `
      <div class="import-grid">
        <section class="card">
          <div class="card-head"><div><h3>上传库存台账</h3><p>读取你选择的真实 Excel 文件，确认无误后再写入平台</p></div></div>
          <label class="drop" id="drop">
            <input type="file" id="fileInput" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="选择 Excel 文件" />
            <span class="drop-icon">${icon('upload')}</span>
            <h4 id="dropTitle">点击选择，或把 .xlsx 文件拖到这里</h4>
            <p>文件只在本浏览器内读取，不会上传到任何服务器</p>
          </label>
          <p class="file-notice" id="fileNotice" role="status"></p>
          ${workbookActions()}
        </section>
        <section class="card">
          <div class="card-head"><div><h3>表格要求</h3><p>第一行为字段名，顺序不限</p></div></div>
          <ul class="fields">${FIELDS.map((f) => `<li>${icon('check')}${f.label}<em>${f.numeric ? '非负整数' : f.required ? '必填' : '可留空'}</em></li>`).join('')}</ul>
          <ul class="rules">
            <li>缺少字段、数量不是数字的行会被指出，不会悄悄导入</li>
            <li>同一文件中名称和规格都相同的行视为重复</li>
            <li>已有数据时，可选择合并更新或整表替换</li>
          </ul>
        </section>
      </div>
      <div id="importResult"></div>`;
    $('#fileInput').addEventListener('cancel', () => handleFile(null));
    renderImportResult();
  }

  function normHeader(v) {
    return String(v ?? '').replace(/[（(][^）)]*[）)]/g, '').replace(/[\s　*＊:：]/g, '').toLowerCase();
  }

  function analyzeWorkbook(wb, file) {
    const base = { fileName: file.name, size: file.size };
    let best = null;
    for (const sheet of wb.sheets) {
      const header = sheet.rows.find((r) => r.cells.filter((c) => c !== null && c !== '').length >= 2);
      if (!header) continue;
      const names = header.cells.map(normHeader);
      const map = {};
      for (const f of FIELDS) {
        const idx = names.findIndex((h) => h && f.aliases.some((a) => normHeader(a) === h));
        if (idx >= 0) map[f.key] = idx;
      }
      const score = Object.keys(map).length;
      if (!best || score > best.score) best = { sheet, header, map, score };
    }
    if (!best) return { ...base, fatal: '文件里没有找到表头和数据，请确认第一行是字段名。' };

    const missing = FIELDS.filter((f) => !(f.key in best.map)).map((f) => f.label);
    if (missing.length) {
      return { ...base, sheetName: best.sheet.name, fatal: `工作表「${best.sheet.name}」缺少字段：${missing.join('、')}。请补全表头后重新上传。` };
    }

    const rows = [];
    const seen = new Map();
    for (const r of best.sheet.rows) {
      if (r.rowNumber <= best.header.rowNumber) continue;
      const pick = (k) => r.cells[best.map[k]] ?? null;
      if (FIELDS.every((f) => pick(f.key) === null || pick(f.key) === '')) continue;

      const rec = {};
      const errors = [];
      for (const f of FIELDS) {
        const v = pick(f.key);
        if (v !== null && typeof v === 'object') { errors.push(`${f.label}单元格是错误值（${v.error}）`); rec[f.key] = f.numeric ? null : ''; continue; }
        if (f.numeric) {
          const s = typeof v === 'number' ? String(v) : String(v ?? '').trim().replace(/,/g, '');
          if (s === '') { errors.push(`${f.label}为空`); rec[f.key] = null; }
          else if (!/^\d+(\.0+)?$/.test(s)) { errors.push(`${f.label}「${v}」不是有效的非负整数`); rec[f.key] = null; }
          else rec[f.key] = Number(s);
        } else {
          rec[f.key] = typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? '').trim();
          if (f.required && !rec[f.key]) errors.push(`${f.label}为空`);
        }
      }
      if (rec.name) {
        const k = itemKey(rec.name, rec.spec);
        if (seen.has(k)) errors.push(`与第 ${seen.get(k)} 行重复（名称和规格相同）`);
        else seen.set(k, r.rowNumber);
      }
      rows.push({ rowNumber: r.rowNumber, rec, errors });
    }
    if (!rows.length) return { ...base, sheetName: best.sheet.name, fatal: `工作表「${best.sheet.name}」只有表头，没有数据行。` };

    const valid = rows.filter((r) => !r.errors.length);
    return { ...base, sheetName: best.sheet.name, rows, valid: valid.length, invalid: rows.length - valid.length };
  }

  async function handleFile(file) {
    const notice = $('#fileNotice');
    if (!file) {
      notice.textContent = '未选择文件，请选择 .xlsx 库存台账后再导入。';
      return;
    }
    notice.textContent = '';
    const drop = $('#drop');
    if (!/\.xlsx$/i.test(file.name)) {
      ui.pending = { fileName: file.name, size: file.size, fatal: '只支持 .xlsx 格式。旧版 .xls 或 CSV 请先在 Excel 中「另存为 .xlsx」。' };
      renderImportResult();
      toast('文件格式不支持', 'error');
      return;
    }
    drop.classList.add('busy');
    $('#dropTitle').textContent = `正在读取 ${file.name} …`;
    let pending;
    try {
      pending = analyzeWorkbook(await XlsxReader.read(file), file);
    } catch (err) {
      const msg = err instanceof XlsxReader.XlsxError ? err.message : '读取文件失败，请检查文件是否可打开，再重新选择。';
      pending = { fileName: file.name, size: file.size, fatal: msg };
    }
    if (!drop.isConnected) return;
    drop.classList.remove('busy');
    $('#dropTitle').textContent = '点击选择，或把 .xlsx 文件拖到这里';
    ui.pending = pending;
    renderImportResult();
    $('#importResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (ui.pending.fatal) toast('文件未通过检查，未导入任何数据', 'error');
  }

  function mergePlan(validRows) {
    const existing = new Map(state.items.map((it) => [itemKey(it.name, it.spec), it]));
    let add = 0, update = 0;
    for (const r of validRows) existing.has(itemKey(r.rec.name, r.rec.spec)) ? update++ : add++;
    return { add, update };
  }

  function renderImportResult() {
    const box = $('#importResult');
    const p = ui.pending;
    if (!box) return;
    if (!p) { box.innerHTML = ''; return; }
    const sizeKb = `${Math.max(1, Math.round(p.size / 1024))} KB`;

    if (p.fatal) {
      box.innerHTML = `
        <section class="card result">
          <div class="result-head">
            <span class="file-badge" style="background:var(--red-soft);color:var(--red)">${icon('file')}</span>
            <div><h3>${esc(p.fileName)}</h3><p>${sizeKb}${p.sheetName ? ` · 工作表「${esc(p.sheetName)}」` : ''}</p></div>
          </div>
          <div class="error-box" style="margin-bottom:22px"><b>${icon('alert')}无法导入</b>${esc(p.fatal)}</div>
        </section>`;
      return;
    }

    const validRows = p.rows.filter((r) => !r.errors.length);
    const hasData = state.items.length > 0;
    const plan = mergePlan(validRows);
    const errs = p.rows.filter((r) => r.errors.length);

    box.innerHTML = `
      <section class="card result">
        <div class="result-head">
          <span class="file-badge">${icon('file')}</span>
          <div><h3>${esc(p.fileName)}</h3><p>${sizeKb} · 读取工作表「${esc(p.sheetName)}」</p></div>
          <div class="stats">
            <span class="stat">数据行<b>${p.rows.length}</b></span>
            <span class="stat good">可导入<b>${p.valid}</b></span>
            <span class="stat ${p.invalid ? 'bad' : ''}">有问题<b>${p.invalid}</b></span>
          </div>
        </div>
        ${errs.length ? `<div class="error-box"><b>${icon('alert')}以下 ${errs.length} 行有问题，不会被导入</b><ul>${errs.slice(0, 8).map((r) => `<li>第 ${r.rowNumber} 行：${esc(r.errors.join('；'))}</li>`).join('')}${errs.length > 8 ? `<li>……另有 ${errs.length - 8} 行</li>` : ''}</ul></div>` : ''}
        <div class="table-wrap" style="margin-top:8px">
          <table class="grid" aria-label="导入预览">
            <thead><tr><th>行号</th>${FIELDS.map((f) => `<th class="${f.numeric ? 'r' : ''}">${f.label}</th>`).join('')}<th>检查结果</th></tr></thead>
            <tbody>${p.rows.map((r) => `
              <tr class="${r.errors.length ? 'bad' : (r.rec.stock < r.rec.warn ? 'low' : '')}">
                <td class="num cell-muted">${r.rowNumber}</td>
                ${FIELDS.map((f) => `<td class="${f.numeric ? 'r num' : ''}">${r.rec[f.key] === null ? '<span style="color:var(--red)">?</span>' : f.numeric ? fmt(r.rec[f.key]) : dash(r.rec[f.key])}</td>`).join('')}
                <td>${r.errors.length ? `<span class="err-msg">${esc(r.errors.join('；'))}</span>` : (r.rec.stock < r.rec.warn ? '<span class="tag tag-low">库存不足</span>' : `<span class="ok-msg">${icon('check')}</span>`)}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="result-actions">
          <span class="note">${hasData ? `平台现有 ${state.items.length} 种用品` : '确认后数据将保存在本浏览器'}</span>
          ${hasData && p.valid ? `
            <div class="mode" role="radiogroup" aria-label="导入方式">
              <label><input type="radio" name="mode" value="merge" ${ui.mode === 'merge' ? 'checked' : ''}><span>合并更新（新增 ${plan.add} · 更新 ${plan.update}）</span></label>
              <label><input type="radio" name="mode" value="replace" ${ui.mode === 'replace' ? 'checked' : ''}><span>整表替换</span></label>
            </div>` : ''}
          <button class="btn btn-quiet" data-action="import-cancel">取消</button>
          <button class="btn btn-primary" data-action="import-commit" ${p.valid ? '' : 'disabled'}>
            ${icon('check')}${p.invalid ? `跳过 ${p.invalid} 行问题数据，导入 ${p.valid} 条` : `确认导入 ${p.valid} 条`}
          </button>
        </div>
      </section>`;
  }

  function commitImport() {
    const p = ui.pending;
    const validRows = p.rows.filter((r) => !r.errors.length);
    const now = Date.now();
    const mode = state.items.length ? ui.mode : 'replace';
    let detail;
    if (mode === 'replace') {
      state.items = validRows.map((r) => ({ id: uid(), ...r.rec, updatedAt: now }));
      detail = `共 ${validRows.length} 条`;
    } else {
      const index = new Map(state.items.map((it) => [itemKey(it.name, it.spec), it]));
      let add = 0, update = 0;
      for (const r of validRows) {
        const hit = index.get(itemKey(r.rec.name, r.rec.spec));
        if (hit) { Object.assign(hit, r.rec, { updatedAt: now }); update++; }
        else { state.items.push({ id: uid(), ...r.rec, updatedAt: now }); add++; }
      }
      detail = `新增 ${add} 条、更新 ${update} 条`;
    }
    state.meta.lastImport = { file: p.fileName, sheet: p.sheetName, count: validRows.length, at: now };
    addLog('import', `导入「${p.fileName}」：${detail}${p.invalid ? `，跳过 ${p.invalid} 行问题数据` : ''}`);
    save();
    ui.pending = null;
    ui.q = ''; ui.cat = '全部'; ui.lowOnly = false;
    toast(`导入成功：${detail}`);
    go('inventory');
  }

  /* ================= 新增 / 编辑 ================= */
  const dlg = $('#itemDialog');
  const form = $('#itemForm');
  let editing = null;

  function openItemDialog(item, focusField) {
    editing = item;
    form.reset();
    form.querySelectorAll('.field').forEach((f) => { f.classList.remove('invalid'); f.querySelector('.err').textContent = ''; });
    $('#itemDialogTitle').textContent = item ? '编辑用品' : '新增用品';
    $('#itemDialogSub').textContent = item ? `正在修改「${item.name}」· 上次更新 ${timeAgo(item.updatedAt)}` : '填写用品信息，保存后立即进入库存列表';
    $('#itemSubmit').textContent = item ? '保存修改' : '添加用品';
    $('#categoryList').innerHTML = categories().map(([c]) => `<option value="${esc(c)}">`).join('');
    const v = item || { name: '', category: '', spec: '', stock: 0, warn: 10, location: '' };
    for (const k of ['name', 'category', 'spec', 'stock', 'warn', 'location']) form.elements[k].value = v[k];
    updateFormHint();
    dlg.showModal();
    const target = form.elements[focusField || 'name'];
    target.focus();
    target.select();
  }

  function updateFormHint() {
    const s = form.elements.stock.value.trim();
    const w = form.elements.warn.value.trim();
    const hint = $('#formHint');
    if (/^\d+$/.test(s) && /^\d+$/.test(w)) {
      const low = Number(s) < Number(w);
      hint.className = `form-hint span-2 ${low ? 'low' : ''}`;
      hint.textContent = low
        ? `库存 ${s} 低于预警值 ${w}，保存后会标记为「库存不足」`
        : `库存 ${s} 不低于预警值 ${w}，状态为正常`;
    } else hint.textContent = '';
  }

  function validateForm() {
    const data = {};
    const errors = {};
    for (const k of ['name', 'category', 'spec', 'location']) data[k] = form.elements[k].value.trim();
    if (!data.name) errors.name = '请填写用品名称';
    if (!data.category) errors.category = '请填写分类';
    for (const k of ['stock', 'warn']) {
      const raw = form.elements[k].value.trim();
      if (!/^\d+$/.test(raw)) errors[k] = raw === '' ? '请填写数量' : '请输入不小于 0 的整数';
      else data[k] = Number(raw);
    }
    if (data.name && !errors.name) {
      const key = itemKey(data.name, data.spec);
      const dup = state.items.find((it) => it !== editing && itemKey(it.name, it.spec) === key);
      if (dup) errors.name = '已存在同名同规格的用品，请直接编辑那一条';
    }
    form.querySelectorAll('.field').forEach((f) => {
      const input = f.querySelector('input');
      const msg = errors[input.name] || '';
      f.classList.toggle('invalid', !!msg);
      f.querySelector('.err').textContent = msg;
    });
    const first = Object.keys(errors)[0];
    if (first) { form.elements[first].focus(); return null; }
    return data;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = validateForm();
    if (!data) return;
    const now = Date.now();
    if (editing) {
      const labels = { name: '名称', category: '分类', spec: '规格', stock: '库存', warn: '预警值', location: '位置' };
      const changes = Object.keys(labels).filter((k) => editing[k] !== data[k])
        .map((k) => `${labels[k]} ${editing[k] === '' ? '空' : editing[k]} → ${data[k] === '' ? '空' : data[k]}`);
      if (!changes.length) { dlg.close(); toast('没有改动'); return; }
      const oldName = editing.name;
      Object.assign(editing, data, { updatedAt: now });
      addLog('edit', `修改「${oldName}」：${changes.join('，')}`);
      ui.flashId = editing.id;
      toast(isLow(editing) ? `已保存，「${editing.name}」仍库存不足` : `已保存「${editing.name}」`);
    } else {
      const item = { id: uid(), ...data, updatedAt: now };
      state.items.unshift(item);
      addLog('add', `新增「${item.name}」，库存 ${item.stock}`);
      ui.flashId = item.id;
      toast(`已添加「${item.name}」`);
    }
    save();
    dlg.close();
    route();
  });

  form.addEventListener('input', (e) => {
    if (e.target.name === 'stock' || e.target.name === 'warn') updateFormHint();
    const f = e.target.closest('.field');
    if (f && f.classList.contains('invalid')) { f.classList.remove('invalid'); f.querySelector('.err').textContent = ''; }
  });
  form.addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const input = form.elements.stock;
      const cur = /^\d+$/.test(input.value.trim()) ? Number(input.value) : 0;
      input.value = Math.max(0, cur + Number(step.dataset.step));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (e.target.closest('[data-close]')) dlg.close();
  });

  /* ================= 事件绑定 ================= */
  async function removeItem(id) {
    const it = state.items.find((x) => x.id === id);
    if (!it) return;
    const ok = await confirmBox(`删除「${it.name}」？`, `该用品（${it.spec || '无规格'}，库存 ${it.stock}）将从平台移除，无法撤销。`, '删除');
    if (!ok) return;
    state.items = state.items.filter((x) => x.id !== id);
    addLog('delete', `删除「${it.name}」`);
    save();
    toast(`已删除「${it.name}」`);
    route();
  }

  view.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const { action, id } = el.dataset;
    const item = id && state.items.find((x) => x.id === id);
    switch (action) {
      case 'add': openItemDialog(null); break;
      case 'edit': openItemDialog(item); break;
      case 'restock': openItemDialog(item, 'stock'); break;
      case 'delete': removeItem(id); break;
      case 'goto': go(el.dataset.to); break;
      case 'cat': ui.cat = el.dataset.cat; renderTable(); break;
      case 'sort': {
        const k = el.dataset.key;
        if (ui.sort.key !== k) ui.sort = { key: k, dir: 1 };
        else if (ui.sort.dir === 1) ui.sort.dir = -1;
        else ui.sort = { key: null, dir: 1 };
        renderInventory();
        break;
      }
      case 'clear-search': ui.q = ''; $('#searchInput').value = ''; renderTable(); $('#searchInput').focus(); break;
      case 'reset-filter': ui.q = ''; ui.cat = '全部'; ui.lowOnly = false; renderInventory(); break;
      case 'download-template': downloadWorkbook(true); break;
      case 'export-excel': downloadWorkbook(false); break;
      case 'import-cancel': ui.pending = null; renderImportResult(); break;
      case 'import-commit': commitImport(); break;
    }
  });

  view.addEventListener('input', (e) => {
    if (e.target.id === 'searchInput') { ui.q = e.target.value; renderTable(); }
  });
  view.addEventListener('change', (e) => {
    if (e.target.id === 'lowOnly') { ui.lowOnly = e.target.checked; renderTable(); }
    if (e.target.id === 'fileInput') { handleFile(e.target.files[0]); e.target.value = ''; }
    if (e.target.name === 'mode') ui.mode = e.target.value;
  });
  for (const type of ['dragenter', 'dragover']) {
    view.addEventListener(type, (e) => { const d = e.target.closest('#drop'); if (d) { e.preventDefault(); d.classList.add('over'); } });
  }
  view.addEventListener('dragleave', (e) => { const d = e.target.closest('#drop'); if (d && !d.contains(e.relatedTarget)) d.classList.remove('over'); });
  view.addEventListener('drop', (e) => {
    const d = e.target.closest('#drop');
    if (!d) return;
    e.preventDefault();
    d.classList.remove('over');
    handleFile(e.dataTransfer.files[0]);
  });

  $('#topAddBtn').addEventListener('click', () => openItemDialog(null));
  $('#clearDataBtn').addEventListener('click', async () => {
    if (!state.items.length && !state.log.length) { toast('当前没有本地数据'); return; }
    const ok = await confirmBox('清空本地数据？', `将删除本浏览器中保存的 ${state.items.length} 种用品和全部操作记录，无法撤销。原 Excel 文件不受影响。`, '清空');
    if (!ok) return;
    state.items = []; state.log = []; state.meta = {};
    save();
    toast('本地数据已清空');
    go('overview');
  });
  $('#restoreDemoBtn').addEventListener('click', async () => {
    const ok = await confirmBox('恢复示例数据？', '将用原台账中的示例数据替换本浏览器里的库存和操作记录。', '恢复');
    if (!ok) return;
    Object.assign(state, exampleState());
    Object.assign(ui, { q: '', cat: '全部', lowOnly: false, sort: { key: null, dir: 1 }, flashId: null, pending: null, mode: 'merge' });
    save();
    toast('已恢复示例数据');
    go('overview');
  });

  window.addEventListener('scroll', () => $('.topbar').classList.toggle('scrolled', window.scrollY > 4), { passive: true });
  window.addEventListener('hashchange', route);

  $('#today').textContent = new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  refreshChrome();
  ui.view = null;
  route();
})();
