(function () {
  'use strict';
  const A = window.MESIqr, $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const duration = ms => {
    if (ms == null || !Number.isFinite(ms)) return '—';
    const sec = Math.round(ms / 1000);
    return `${Math.floor(sec / 3600)}:${String(Math.floor(sec % 3600 / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  };
  const hours = ms => ms == null ? '—' : (ms / 3600000).toFixed(4);
  let initialized = false, context, groups = A.defaults;
  function table(headers, body) { return `<table><thead><tr>${headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>`; }
  function initialize() {
    $('machine-iqr-alerts').innerHTML = `<h2>異常與等待提醒</h2>
      <p>加工使用已配對單段工時；站間等待使用共用的扣除後等待工時。無效等待不納入統計，IQR 警示不刪除工時或改變完成判定。</p>
      <p>至少 20 筆；Q1／Q3 採 Excel PERCENTILE.INC 線性插值。黃色：&gt; Q3＋IQR；紅色：&gt; Q3＋1.5 IQR。等於黃色上限正常、等於紅色上限黃色。IQR＝0 不自動警示。</p>
      <details id="iqr-alert-details"><summary id="iqr-alert-count">警示明細</summary><div id="iqr-alerts" class="table-shell"></div></details>
      <details><summary>各族群樣本數與門檻（小時）</summary><div id="iqr-bases" class="table-shell"></div></details>
      <details><summary>統計族群備份／調整</summary><p>沿用 G01～G22，G21、G22 不參與。可匯入原有 MES-IQR-族群設定.json。</p><button type="button" id="iqr-group-export">匯出族群設定</button><input id="iqr-group-import" type="file" accept=".json"><p id="iqr-message" role="status"></p></details>`;
    try {
      const text = localStorage.getItem('mes_iqr_families_v1');
      if (text) { const parsed = JSON.parse(text); A.familyMap(parsed.groups || parsed); groups = parsed.groups || parsed; }
    } catch (_) { $('iqr-message').textContent = '族群設定格式無效，暫用已確認 G01～G22；原設定未覆寫。'; }
    $('machine-iqr-alerts').addEventListener('click', event => { const button = event.target.closest('[data-iqr-order]'); if (button) context.jump(button.dataset.iqrOrder); });
    $('iqr-bell').onclick = () => { $('iqr-alert-details').open = true; $('machine-iqr-alerts').scrollIntoView({ behavior: 'smooth' }); };
    $('iqr-group-export').onclick = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'mes-iqr-families', version: 1, groups }, null, 2)], { type: 'application/json;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = 'MES-IQR-族群設定.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    $('iqr-group-import').onchange = async () => {
      try {
        const file = $('iqr-group-import').files[0]; if (!file) return;
        const parsed = JSON.parse(await file.text());
        if (parsed.kind !== 'mes-iqr-families' || parsed.version !== 1) throw new Error('族群備份格式不符');
        A.familyMap(parsed.groups); localStorage.setItem('mes_iqr_families_v1', JSON.stringify(parsed)); groups = parsed.groups;
        refreshAnalysis(); $('iqr-message').textContent = '族群設定已儲存。';
      } catch (e) { $('iqr-message').textContent = `未套用：${e.message}`; }
    };
    initialized = true;
  }
  function refreshAnalysis() {
    const analysis = A.analyze(context.orders, groups);
    const yellow = analysis.alerts.filter(r => r.level === 'yellow').length, red = analysis.alerts.filter(r => r.level === 'red').length;
    $('iqr-bell').textContent = `提醒：黃色 ${yellow}／紅色 ${red}`;
    $('iqr-alert-count').textContent = `警示明細：黃色 ${yellow} 筆、紅底 ${red} 筆`;
    $('iqr-alerts').innerHTML = table(['製令單號', '品名規格', '種類', '機台／站間組合', '族群', '實際時間', 'Q1', 'Q3', 'IQR', '黃色上限', '紅色上限', '超出時間', '原因', '樣本數'], analysis.alerts.map(r => `<tr class="iqr-${r.level}"><td><button type="button" class="link-button" data-iqr-order="${esc(r.workOrderNo)}">${esc(r.workOrderNo)}</button></td>${[r.productSpec, r.type, r.machine, r.group, duration(r.value), duration(r.base.q1), duration(r.base.q3), duration(r.base.iqr), duration(r.base.yellow), duration(r.base.red), duration(r.excess), r.level === 'red' ? '超過 Q3＋1.5×IQR' : '超過 Q3＋IQR', r.base.n].map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join(''));
    $('iqr-bases').innerHTML = table(['類型', '族群', '樣本數', 'Q1 小時', 'Q3 小時', 'IQR 小時', '黃色上限 小時', '紅色上限 小時', '狀態'], [...analysis.processingGroups.map(g => ({ ...g, type: '加工' })), ...analysis.waitingGroups.map(g => ({ ...g, type: '扣除後等待工時' }))].map(g => `<tr>${[g.type, g.group, g.n, hours(g.q1), hours(g.q3), hours(g.iqr), hours(g.yellow), hours(g.red), g.status].map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join(''));
  }
  window.MESIqrPanel = { getGroups: () => groups, refresh(next) { context = next; if (!initialized) initialize(); refreshAnalysis(); } };
})();
