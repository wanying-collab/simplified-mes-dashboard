const statistics = require('./flow-statistics.cjs');

// Apply only to the production flow model, after effective waiting has been projected.
module.exports = function integrate(edit) {
  function replace(s, start, end, text) {
    const i=s.indexOf(start), j=s.indexOf(end,i+start.length);
    if(i<0 || j<0) throw Error('Unexpected flow layout: '+start);
    return s.slice(0,i)+text+s.slice(j);
  }
  edit('buildProductSpecFlowAnalysis', s=>{
    s=s.replace('const groups = new Map();',
      'const pureIndex = new Map(getWaitPureAnalysis().orders.map(r => [r.workOrderNo,r]));\n    const groups = new Map();');
    s=replace(s,'const machineAverages =','const routeGroupMap =','');
    s=replace(s,'const routeMachineAverages =','return {\n              ...routeGroup,','');
    s=replace(s,'machineAverages: routeMachineAverages,','\n            };',
      'stats: flowStats.summarize(routeEligibleOrders,pureIndex,routeGroup.machineColumns,routeGroup.waitingColumns),');
    s=replace(s,'machineAverages,','searchText,',
      'stats: flowStats.summarize(orderRows.filter(isEligibleAverageOrder),pureIndex,machineColumns,transitionColumns),\n          ');
    const percentile = require('../assets/iqr-alerts.js').percentile;
    return '  function getFlowStats() { return getFlowStats.api ||= ('+statistics.toString()+')('+percentile.toString()+'); }\n'+
      '  function flowValue(s) { return getFlowStats().describe(s,formatDuration); }\n'+
      '  function flowMachines(g) { return g.machineColumns.map(m=>m.stationName+" "+flowValue(g.stats.machines.get(m.machineKey))).join(" ｜ "); }\n'+
      s.replace('const pureIndex =','const flowStats = getFlowStats();\n    const pureIndex =');
  });
  edit('buildProductFlowRouteTableModel', s=>{
    s=replace(s,'const machineAverageMap =','const bodyRows =','');
    return replace(s,'const footerRows =','\n    return {\n      headerColumns,',
      'const footerRows = getFlowStats().footer(headerColumns,routeGroup.stats,formatDuration);\n');
  });
  function labels(s){
    const keys={TotalProcessing:'total',TotalWaiting:'waiting',LeadTime:'lead',Allowance:'allowance',UnitProcessing:'unit'};
    return s.replace(/format(?:Duration|EffectiveValue|OptionalDuration)\(group\.average(\w+)Ms\)/g,
      (_,key)=>'flowValue(group.stats.'+keys[key]+')').replaceAll('平均','中位數・');
  }
  edit('renderProductFlowAnalysisSection',s=>{
    s=labels(s);
    for(const [key,net,label] of [['total','net','純加工工時'],['unit','netUnit','單件純加工工時']]){
      const anchor='<span>${flowValue(group.stats.'+key+')}</span>';
      s=s.replace(anchor,anchor+'<small class="wp-flow-average">'+label+'中位數 ${flowValue(group.stats.'+net+')}</small>');
    }
    s=s.replace('<div class="product-flow-route-stack">','<div class="foot-note">機台中位數：${escapeHtml(flowMachines(group))}</div><div class="product-flow-route-stack">');
    return s.replace('\n                  </tr>\n                `;\n              })\n              .join("");\n\n            return `\n              <div class="product-flow-route-card">',
      '\n                    ${Array.from({length:4},(_,i)=>`<td class="mono">${escapeHtml(footerRow.extra[i] || "—")}</td>`).join("")}\n                  </tr>\n                `;\n              })\n              .join("");\n\n            return `\n              <div class="product-flow-route-card">');
  });
  edit('buildProductFlowExportSheets',s=>labels(s)
    .replaceAll('總時間(含寬放1.3)：${flowValue(group.stats.allowance)}`,',
      '總時間(含寬放1.3)：${flowValue(group.stats.allowance)}`,\n        `純加工工時中位數：${flowValue(group.stats.net)}`, `單件純加工工時中位數：${flowValue(group.stats.netUnit)}`,\n        `機台中位數：${flowMachines(group)}`,')
    .replaceAll('Rows.push(row.cells);','Rows.push([...row.cells,...row.excelExtra]);'));
  edit('applyProductFlowSheetStyle',s=>s.replace('role === "body" && typeof value',
    '(role === "body" || role === "footer") && typeof value'));
};
