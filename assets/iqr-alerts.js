(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MESIqr = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  // Equipment identity is shared by the existing IQR groups, not by work schedules.
  function machineId(value) {
    const id = String(value || '').normalize('NFKC').replace(/\s/g, '').toUpperCase();
    const aliases = { 'D4(原L16改)': 'D4', 'D5(原L15改)': 'D5', 'D6(原L14改)': 'D6', 'D7(原L13改)': 'D7', 'D8(原L12改)': 'D8', 'M1(原L19改)': 'M1', 'M2(原L18改)': 'M2', 'YB-63LL(無)': 'YB-63LL' };
    return aliases[id] || id;
  }
  const definitions = [
    ['一般傳統車床', 'L2 L3 L4 L5 L6 L7 L8 L9 L10'], ['加高傳統車床', 'L1'], ['傳統立式車床', 'L11'],
    ['懸臂鑽床', 'D1 D2 D3'], ['大型鑽床', 'D4 D5 D6'], ['小型鑽床', 'D7 D8 D9 D10 D11 D12 D15 D16'],
    ['大型傳統銑床', 'M1 M2 M5'], ['傳統臥式銑床', 'HM1'], ['龍門銑床', 'YC-1'], ['CNC立式車床', 'YC-2 ACME'],
    ['CNC大型車床', 'YH-28L'], ['CNC小型車床', 'VYURN-26 YTURN-20'], ['CNC銑床', 'AWEABM1600'],
    ['CNC龍門銑床', 'CHM4020NC'], ['CNC搪孔複合機', 'R2-1 R2-2'], ['CNC線割機', 'DW-68AC DW-810'],
    ['傳統插床', 'SM1 SM2'], ['傳統刨床', 'P1'], ['傳統滾牙機', 'HTRM1'], ['切試棒專用鑽床', 'D14'],
    ['待確認設備', 'D13'], ['停用／無設備', 'YB-63LL'],
  ];
  const defaults = definitions.map(([name, ids], i) => ({ code: `G${String(i + 1).padStart(2, '0')}`, name, ids: ids.split(' ') }));
  function familyMap(groups = defaults) {
    if (!Array.isArray(groups) || groups.length !== 22) throw new Error('需要完整 G01～G22 族群表');
    const result = new Map(), codes = new Set();
    for (const group of groups) {
      if (!/^G(0[1-9]|1\d|2[0-2])$/.test(group.code) || codes.has(group.code) || !group.name || !Array.isArray(group.ids)) throw new Error('族群設定錯誤');
      codes.add(group.code);
      for (const raw of group.ids) {
        const id = machineId(raw);
        if (!id || result.has(id)) throw new Error('族群設備編號重複');
        result.set(id, { ...group, enabled: !['G21', 'G22'].includes(group.code) });
      }
    }
    return result;
  }
  function percentile(values, p) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b), n = (sorted.length - 1) * p, lo = Math.floor(n);
    return sorted[lo] + (sorted[Math.ceil(n)] - sorted[lo]) * (n - lo);
  }
  function baseline(values) {
    const v = values.filter(n => Number.isFinite(n) && n >= 0), q1 = percentile(v, .25), q3 = percentile(v, .75);
    const iqr = q1 === null ? null : q3 - q1, enabled = v.length >= 20 && iqr > 0;
    return { n: v.length, q1, q3, iqr, enabled, yellow: enabled ? q3 + iqr : null, red: enabled ? q3 + 1.5 * iqr : null,
      status: v.length < 20 ? '樣本不足' : !iqr ? '統計基準不足：統計分布過度集中，待確認' : '可判定' };
  }
  function level(value, base) {
    return !base.enabled ? 'off' : value > base.red ? 'red' : value > base.yellow ? 'yellow' : 'normal';
  }
  function paired(station, order) {
    const records = new Map((order.rawRecords || []).map(r => [r.id, r]));
    const from = records.get(station.startRecordId), to = records.get(station.endRecordId);
    return !station.isOpen && +station.endAt > +station.startAt && Number.isFinite(station.processingMs) && station.processingMs >= 0
      && from && to && ['Start', 'Resume'].includes(from.actionStatus) && ['Pause', 'End'].includes(to.actionStatus)
      && from.machineId === to.machineId && from.machineId === station.machineId
      && +from.recordedAt === +station.startAt && +to.recordedAt === +station.endAt;
  }
  function transitions(orders) {
    const result = [], seen = new Set();
    for (const order of orders) {
      const stations = order.stations || [];
      for (const t of order.stationTransitions || []) {
        const a = +t.fromEndTime, b = +t.toStartTime;
        const from = stations.filter(s => s.machineKey === t.fromMachineKey && +s.endAt === a);
        const to = stations.filter(s => s.machineKey === t.toMachineKey && +s.startAt === b);
        const fromId = from[0]?.machineId || t.fromMachineKey.split('__')[0], toId = to[0]?.machineId || t.toMachineKey.split('__')[0];
        const id = JSON.stringify([order.workOrderNo, machineId(fromId), machineId(toId), a, b]);
        if (seen.has(id)) continue;
        seen.add(id);
        let reason = '';
        if (machineId(fromId) === machineId(toId)) reason = '同機台續工，不計站間等待';
        else if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) reason = '時間無效／倒置';
        else if (from.length !== 1 || to.length !== 1 || !paired(from[0], order) || !paired(to[0], order)) reason = '前後站配對不完整／待確認';
        else if (stations.filter(s => s.endAt && +s.endAt === a && paired(s, order)).length > 1) reason = '多台同時結束，無法確認前站';
        else if (stations.some(s => +s.startAt < b && (!s.endAt || +s.endAt > a))) reason = '平行或未封閉加工，無法確認等待';
        else if ((order.eventIssues || []).some(r => +r.recordedAt > a && +r.recordedAt < b)) reason = '等待期間有配對異常／待確認';
        else if ((order.unpairedSegments || []).some(s => {
          const later = (order.rawRecords || []).filter(r => r.machineId === s.machineId && +r.recordedAt > +s.startAt).sort((x, y) => x.recordedAt - y.recordedAt)[0];
          return +s.startAt < b && (!later || +later.recordedAt > a);
        })) reason = '等待期間有未配對加工段／待確認';
        result.push({ id, workOrderNo: order.workOrderNo, productSpec: order.productSpec, fromId, toId,
          fromLabel: t.fromStation, toLabel: t.toStation, startAt: t.fromEndTime, endAt: t.toStartTime,
          calendarMs: t.waitingMs, reliable: !reason, reason });
      }
    }
    return result;
  }
  function analyze(orders, groups = defaults) {
    const map = familyMap(groups), family = id => map.get(machineId(id)) || { code: `未分類:${machineId(id)}`, name: '未分類', enabled: false };
    const processing = [], seen = new Set();
    for (const order of orders) for (const s of order.stations || []) {
      if (!paired(s, order)) continue;
      const id = JSON.stringify(['processing', order.workOrderNo, machineId(s.machineId), +s.startAt, +s.endAt]);
      if (seen.has(id)) continue;
      seen.add(id);
      processing.push({ id, type: '加工', workOrderNo: order.workOrderNo, productSpec: order.productSpec, machine: s.machineId,
        value: s.processingMs, group: family(s.machineId).code, enabled: family(s.machineId).enabled });
    }
    const effectiveMode = orders.some(order => Array.isArray(order.effectiveWaitingRows));
    const waiting = orders.flatMap(order => order.effectiveWaitingRows || transitions([order])).map(t => {
      const a = family(t.fromId), b = family(t.toId);
      const valid = !effectiveMode || (typeof t.effectiveMs === 'number' && Number.isFinite(t.effectiveMs) && t.valid);
      return { ...t, type: effectiveMode ? '扣除後等待工時' : '日曆等待', value: effectiveMode ? t.effectiveMs : t.calendarMs,
        machine: `${t.fromId} → ${t.toId}`, group: `${a.code} → ${b.code}`, enabled: valid && t.reliable && a.enabled && b.enabled };
    });
    const makeGroups = (rows, codes) => {
      const result = new Map(codes.map(code => [code, []]));
      for (const row of rows) {
        if (!result.has(row.group)) result.set(row.group, []);
        if (row.enabled) result.get(row.group).push(row.value);
      }
      return [...result].map(([group, values]) => ({ group, ...baseline(values) }));
    };
    const processingGroups = makeGroups(processing, groups.map(g => g.code)), waitingGroups = makeGroups(waiting, []);
    for (const [rows, stats] of [[processing, processingGroups], [waiting, waitingGroups]]) {
      const bases = new Map(stats.map(g => [g.group, g]));
      for (const row of rows) {
        row.base = bases.get(row.group);
        row.level = row.enabled ? level(row.value, row.base) : 'off';
        row.excess = row.level === 'red' ? row.value - row.base.red : row.level === 'yellow' ? row.value - row.base.yellow : 0;
      }
    }
    return { processing, waiting, processingGroups, waitingGroups, alerts: [...processing, ...waiting].filter(r => ['yellow', 'red'].includes(r.level)) };
  }
  return { defaults, familyMap, machineId, percentile, baseline, level, transitions, analyze };
});
