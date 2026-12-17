const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {functionText}=require('./production-classification.cjs');
const REVISION='working-wait-pure-comparison-v1';
function promote(ROOT,previous){
 const files=new Map(previous);
 files.set('assets/wait-pure-support.js',fs.readFileSync(path.join(ROOT,'assets/wait-pure-support.js')));
 let source=files.get('assets/simple-mes.js').toString();
 const once=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Local comparison anchor changed: '+a.slice(0,120));return s.replace(a,()=>b);};
 const edit=(name,fn)=>{const before=functionText(source,name);source=once(source,before,fn(before));};
 source=once(source,'  let pureProcessingCache = null;','  let waitPureCache = null, sectionNavigationState = null;\n  let pureProcessingCache = null;');
 source=once(source,'  function renderAll() {',`  function getWaitPureAnalysis(orders) {
    const calendar=window.MESWaitPure.load(window.localStorage),pure=getPureProcessingAnalysis();
    const signature=JSON.stringify(calendar);
    if(!waitPureCache||waitPureCache.pure!==pure||waitPureCache.signature!==signature){
      waitPureCache={pure,signature,result:window.MESWaitPure.build(buildWorkOrders(state.validRecords),pure,calendar.settings,calendar.error)};
    }
    if(!orders)return waitPureCache.result;
    const ids=new Set(orders.map(o=>o.workOrderNo));
    return {...waitPureCache.result,orders:waitPureCache.result.orders.filter(r=>ids.has(r.workOrderNo)),waits:waitPureCache.result.waits.filter(r=>ids.has(r.workOrderNo)),pureRows:waitPureCache.result.pureRows.filter(r=>ids.has(r.workOrderNo))};
  }
  function appendWaitPureSheets(workbook,orders) {
    const result=getWaitPureAnalysis(orders),sheets=window.MESWaitPure.sheets(result);
    window.MESWaitPurePanel.appendExcel(workbook,result);
    appendSheet(workbook,'工單新舊工時對照',sheets.orders);
    appendSheet(workbook,'有效上班等待明細',sheets.waits);
    for(const name of ['工單新舊工時對照','有效上班等待明細'])workbook.getWorksheet(name)?.getRow(1).eachCell((cell,index)=>{
      if(String(cell.value).includes('(小時)'))workbook.getWorksheet(name).getColumn(index).numFmt='0.000000';
      if(['開始時間','結束時間'].includes(cell.value))workbook.getWorksheet(name).getColumn(index).numFmt='yyyy/mm/dd hh:mm:ss';
    });
  }
  function renderAll() {`);
 edit('appendPureProcessingSheets',s=>once(s,'    if(sheets.orphanEvents.length)', '    appendWaitPureSheets(workbook,orders);\n    if(sheets.orphanEvents.length)'));
 source=once(source,'    renderPureProcessing(view);','    renderPureProcessing(view);\n    window.MESWaitPurePanel.refresh(getWaitPureAnalysis(),getPureProcessingAnalysis(view.filteredWorkOrders),view);\n    setupSectionNavigation();');
 source=once(source,'  renderAll();\n  setupSectionNavigation();','  renderAll();');
 // Extend each route before both sheets are styled; routes can have different widths.
 edit('buildProductFlowExportSheets',s=>{
   s=once(s,'    const detailRows = [];',`    const detailRows = [];
    const pureByOrder = new Map(getWaitPureAnalysis().orders.map(r => [r.workOrderNo, r]));
    const extra = window.MESWaitPure.COLUMNS.filter(([key]) =>
      ['deductionMs', 'netMs', 'originalUnitMs', 'pureUnitMs'].includes(key));`);
   const header='const headerRow = tableModel.headerColumns.map((column) => column.headerLabel);';
   return once(s,header,header+`
        headerRow.push(...extra.map(([, label]) => label));
        tableModel.bodyRows.forEach((row, index) => {
          const record = pureByOrder.get(routeGroup.orders[index].workOrderNo);
          row.push(...extra.map(([key]) => {
            const ms = record?.[key];
            return window.MESWaitPure.number(ms) ? ms / 86400000 : null;
          }));
        });`);
 });
 edit('applyProductFlowSheetStyle',s=>{
   s=once(s,'cell.value = text;',`const duration = role === "body" && typeof value === "number";
        cell.value = duration ? value : text;
        if (duration) cell.numFmt = "[h]:mm:ss";
        if (role === "header" && colIndex >= row.length - 4) widths[colIndex] = Math.max(widths[colIndex], 22);`);
   return once(s,'isDurationString(text) ||','(role === "body" && colIndex >= row.length - 4) || isDurationString(text) ||');
 });
 edit('renderFlowTable',s=>once(s,'<tr>\n            <td class="mono primary-text">${escapeHtml(order.workOrderNo)}','<tr data-wp-order="${escapeHtml(order.workOrderNo)}">\n            <td class="mono primary-text">${escapeHtml(order.workOrderNo)}'));
 edit('renderScheduleTable',s=>once(s,'<tr>\n            <td class="mono primary-text">${escapeHtml(row.workOrderNo)}','<tr data-wp-order="${escapeHtml(row.workOrderNo)}">\n            <td class="mono primary-text">${escapeHtml(row.workOrderNo)}'));
 edit('renderStandardTable',s=>once(s,'<tr>\n            <td class="primary-text">${escapeHtml(item.productSpec)}','<tr data-wp-product="${escapeHtml(item.productSpec)}">\n            <td class="primary-text">${escapeHtml(item.productSpec)}'));
 edit('renderProductOperatorSection',s=>once(s,'<details class="comparison-card panel-soft-card">','<details class="comparison-card panel-soft-card" data-wp-product-card="${escapeHtml(group.productSpec)}">'));
 edit('renderComparisonSection',s=>once(s,'<tr>\n                          <td>${operatorAnalysisBlock}', '<tr data-wp-order="${escapeHtml(order.workOrderNo)}">\n                          <td>${operatorAnalysisBlock}'));
 edit('renderProductFlowAnalysisSection',s=>{
   s=once(s,'.map((row) => {','.map((row, rowIndex) => {');
   return once(s,'<tr>\n                    <td class="mono primary-text">${escapeHtml(row[0])}', '<tr data-wp-order="${escapeHtml(routeGroup.orders[rowIndex].workOrderNo)}" data-wp-flow="${escapeHtml(routeGroup.orders[rowIndex].workOrderNo)}">\n                    <td class="mono primary-text">${escapeHtml(row[0])}');
 });
 edit('renderMachineUsageSection',s=>once(s,'<tr>\n            <td class="mono">${escapeHtml(item.machineId || "未填代號")}', '<tr data-wp-machine="${escapeHtml(item.machineId)}">\n            <td class="mono">${escapeHtml(item.machineId || "未填代號")}'));
 edit('renderWaitingAnalytics',s=>once(s,'<tr>\n            <td class="mono primary-text">${escapeHtml(item.workOrderNo)}', '<tr data-wp-wait="${escapeHtml((getWaitPureAnalysis().waits.find(r=>r.workOrderNo===item.workOrderNo&&r.fromLabel===item.machineLabel&&r.toLabel===item.nextMachineLabel&&+r.startAt===+item.startAt&&+r.endAt===+item.endAt)||{}).id||\'\')}">\n            <td class="mono primary-text">${escapeHtml(item.workOrderNo)}'));
 edit('renderFlowTable',s=>s.replace('<th>總加工工時</th>','<th>原始加工工時</th>').replace('<th>總等待工時</th>','<th>原始日曆等待</th>').replace('<th>Lead Time</th>','<th>原始 Lead Time</th>'));
 edit('renderWaitingAnalytics',s=>s.replace('<th>站間等待時間</th>','<th>原始日曆等待</th>'));
 edit('setupSectionNavigation',()=>`  function setupSectionNavigation() {
    if(!sectionNavigationState){
      const nav={sections:[],observer:null};sectionNavigationState=nav;
      nav.active=id=>nav.sections.forEach(({link})=>link.classList.toggle('is-active',link.dataset.navTarget===id));
      nav.scroll=()=>{let id=nav.sections[0]?.section.id;nav.sections.forEach(({section})=>{if(section.getBoundingClientRect().top<=180)id=section.id;});nav.active(id);};
      if('IntersectionObserver' in window)nav.observer=new IntersectionObserver(entries=>{const v=entries.filter(e=>e.isIntersecting&&e.target.isConnected).sort((a,b)=>b.intersectionRatio-a.intersectionRatio)[0];if(v)nav.active(v.target.id);},{rootMargin:'-20% 0px -55% 0px',threshold:[.1,.25,.4,.6]});
      else window.addEventListener('scroll',nav.scroll,{passive:true});
    }
    const nav=sectionNavigationState;nav.observer?.disconnect();nav.sections=buildAnalysisDirectory().filter(x=>x.link&&x.section);
    nav.sections.forEach(({section})=>nav.observer?.observe(section));nav.scroll();
  }
`);
 edit('buildAnalysisDirectory',s=>once(s,'        targetId = `analysis-heading-${index + 1}`;\n        heading.id = targetId;', '        const baseId = `analysis-heading-${index + 1}`;\n        targetId = baseId;\n        let suffix=1;\n        while(usedIds.has(targetId)||(document.getElementById(targetId)&&document.getElementById(targetId)!==heading))targetId=baseId+"-"+suffix++;\n        heading.id = targetId;'));
 source=once(source,'          const details = targetSection.closest("details");\n          if (details) {\n            details.open = true;\n          }','          let ancestor=targetSection;\n          while(ancestor){if(ancestor.tagName==="DETAILS")ancestor.open=true;ancestor=ancestor.parentElement;}');
 files.set('assets/simple-mes.js',Buffer.from(source));
 for(const name of ['wait-pure-comparison.js','wait-pure-panel.js','wait-pure.css'])files.set('assets/'+name,fs.readFileSync(path.join(ROOT,'assets',name)));
 for(const entry of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){
   const prefix=entry.includes('/')?'../':'./';let html=files.get(entry).toString();
   const scripts=['wait-pure-support.js','wait-pure-comparison.js','wait-pure-panel.js'].map(n=>`<script defer src="${prefix}assets/${n}"></script>`).join('\n');
   html=html.replace('    <script defer src="'+prefix+'assets/simple-mes.js',`<link rel="stylesheet" href="${prefix}assets/wait-pure.css">\n${scripts}\n    <script defer src="${prefix}assets/simple-mes.js`);
   for(const [name,bytes]of files)if(name.startsWith('assets/')&&/\.(js|css)$/.test(name))html=html.replace(new RegExp(name.replaceAll('.','\\.')+'(?:\\?[^"\\s]*)?','g'),name+'?v='+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12));
   files.set(entry,Buffer.from(html));
 }
 return files;
}
module.exports={promote,REVISION};
