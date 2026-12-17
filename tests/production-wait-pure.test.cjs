const {test}=require('node:test'),assert=require('node:assert/strict');
const pages=require('../scripts/build-pages-preview.cjs'),{functionText}=require('../scripts/production-classification.cjs');
test('comparison promotion preserves core calculations and pins the approved product flow Excel layout',()=>{
 const flowExcel = new Map([
   ['buildProductFlowExportSheets','62567df511ce7e576fb6930d9019937631db6fae58867565a54484637f6a784b'],
   ['applyProductFlowSheetStyle','c5d98f8900b2f72039ff5812c0e60fa658cd5a0ec96aa81c97b87a9d9c180528'],
 ]);
 const before=pages.pureRelease(),after=pages.comparisonRelease(),a=before.get('assets/simple-mes.js').toString(),b=after.get('assets/simple-mes.js').toString();
 const changed=new Set(['renderAll','renderFlowTable','renderScheduleTable','renderStandardTable','renderComparisonSection','renderProductFlowAnalysisSection','renderMachineUsageSection','renderProductOperatorSection','renderWaitingAnalytics','appendPureProcessingSheets','buildAnalysisDirectory','setupSectionNavigation','bindEvents']);
 for(const [,name]of a.matchAll(/^\s{2,4}function (\w+)\(/gm)){
  if(changed.has(name))continue;
  if(flowExcel.has(name)){
   assert.equal(pages.sha256(functionText(b,name)),flowExcel.get(name),name);
   flowExcel.delete(name);
   continue;
  }
  const line=a.split('\n').find(l=>l.trimStart().startsWith('function '+name+'('));
  if(line.endsWith('}'))assert.ok(b.includes(line),name);else assert.equal(functionText(b,name),functionText(a,name),name);
 }
 assert.equal(flowExcel.size,0);
 for(const name of ['exportAllAnalysisReport','exportRangeReport','exportProductFlowReport','exportWorkOrderDetailReport','exportYearlyArchiveReport']){
  const fn=s=>functionText(s.replace('async function '+name+'(','function '+name+'('),name);assert.equal(fn(b),fn(a),name);
 }
 for(const [name,bytes]of before)if(!['assets/simple-mes.js','portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html'].includes(name))assert.deepEqual(after.get(name),bytes,name);
 assert.ok(b.includes('data-wp-order'));assert.ok(b.includes('data-wp-wait'));assert.ok(b.includes('data-wp-product'));
 for(const [name,bytes]of after){assert.doesNotMatch(bytes.toString(),/googleAuthorizeBtn|MESGoogleSheets|sheets\.googleapis\.com|localStorage\.clear\(/,name);assert.doesNotMatch(name,/xlsx|backup|credential|test-output/);}
});
test('all local comparison modules load before main application; independent menu retained',()=>{
 const files=pages.productionRelease();for(const name of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){const h=files.get(name).toString();for(const module of ['wait-pure-support.js','wait-pure-comparison.js','wait-pure-panel.js'])assert.ok(h.indexOf(module)<h.indexOf('assets/simple-mes.js'));}
 const js=files.get('assets/simple-mes.js').toString();assert.match(files.get('assets/pure-processing-panel.js').toString(),/純加工與單件標準工時試算/);assert.match(js,/nav\.observer\?\.disconnect/);assert.doesNotMatch(functionText(js,'buildAnalysisDirectory'),/!heading.closest/);
});
test('calendar storage is read-only and pure formula module is byte-identical',()=>{
 const files=pages.productionRelease();assert.doesNotMatch(files.get('assets/wait-pure-comparison.js').toString(),/\.setItem\(|\.removeItem\(/);
 assert.deepEqual(files.get('assets/pure-processing.js'),pages.pureRelease().get('assets/pure-processing.js'));
});
