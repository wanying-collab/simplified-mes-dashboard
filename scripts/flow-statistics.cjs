// Shared by the generated production UI and both flow worksheets.
function flowStatistics(percentile) {
  function median(values) {
    const valid = values.filter(v => Number.isFinite(v) && v >= 0);
    let kept = valid;
    if (valid.length >= 5) {
      const q1 = percentile(valid, .25), q3 = percentile(valid, .75);
      const fence = 1.5 * (q3 - q1);
      if (fence > 0) kept = valid.filter(v => v >= q1 - fence && v <= q3 + fence);
    }
    return { ms: percentile(kept, .5), count: kept.length, excluded: valid.length - kept.length };
  }

  function summarize(eligible, pureByOrder, machines, waits) {
    const by = select => median(eligible.map(select));
    const pure = eligible.map(o => pureByOrder.get(o.workOrderNo))
      .filter(p => p?.originalSampleEligible && p.sampleEligible && Number.isFinite(p.quantity) && p.quantity > 0);
    return {
      total: by(o => o.totalProcessingMs),
      unit: by(o => Number.isFinite(o.quantity) && o.quantity > 0 && Number.isFinite(o.totalProcessingMs)
        ? o.totalProcessingMs / o.quantity : null),
      waiting: by(o => o.totalWaitingMs),
      lead: by(o => o.flowLeadTimeMs),
      allowance: by(o => o.flowAllowanceMs),
      net: median(pure.map(p => p.netMs)),
      netUnit: median(pure.map(p => p.pureUnitMs)),
      machines: new Map(machines.map(m => [m.machineKey, by(o => {
        const t = o.machineCellMap.get(m.machineKey);
        return t > 0 ? t : null;
      })])),
      waits: new Map(waits.map(w => [w.transitionKey, by(o => o.transitionCellMap.get(w.transitionKey))]))
    };
  }

  const counts = s => s.count + ' 筆／離群排除 ' + s.excluded + ' 筆';
  const time = (s, format) => s?.count ? format(s.ms) : '—';
  const describe = (s, format) => time(s, format) + '（' + counts(s) + '）';
  function footer(columns, stats, format) {
    const fixed = {totalProcessingMs:stats.total, unitProcessingMs:stats.unit,
      totalWaitingMs:stats.waiting, flowAllowanceMs:stats.allowance};
    const stat = c => c.type === 'machine' ? stats.machines.get(c.machineKey)
      : c.type === 'waiting' ? stats.waits.get(c.transitionKey) : fixed[c.key];
    function line(label, include, extras = [], isCount = false) {
      const cells = columns.map((c,i) => {
        if (!i) return label;
        if (!include(c)) return '—';
        return isCount ? counts(stat(c)) : time(stat(c),format);
      });
      return {label,cells,extra:extras.map(s => !s ? '—' : isCount ? counts(s) : time(s,format)),
        excelExtra:extras.map(s => !s ? '' : isCount ? counts(s) : s.count ? s.ms / 86400000 : '—')};
    }
    return [
      line('統計樣本數／離群排除',()=>true,[null,stats.net,stats.unit,stats.netUnit],true),
      line('加工時間中位數',c=>c.type==='machine'||c.key==='totalProcessingMs',[null,stats.net]),
      line('單件工時中位數',c=>c.key==='unitProcessingMs',[null,null,stats.unit,stats.netUnit]),
      line('扣除後等待工時中位數',c=>c.type==='waiting'||c.key==='totalWaitingMs'),
      line('總工時／等待／含寬放中位數｜Lead Time 中位數 '+describe(stats.lead,format),
        c=>['totalProcessingMs','totalWaitingMs','flowAllowanceMs'].includes(c.key))
    ];
  }
  return {median,summarize,counts,time,describe,footer};
}
module.exports = flowStatistics;
