const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm');
const pages = require('../scripts/build-pages-preview.cjs');
const navigation = require('../scripts/production-navigation.cjs');
const { functionText } = require('../scripts/production-classification.cjs');
const titles = ['純加工排程參考', '原始加工與純加工占比比較', '相同品名純加工平均比較', '各機台純加工流程明細'];

test('navigation release changes no calculation, data, settings, export or pure-module bytes', () => {
  const before = pages.pureRelease(), after = pages.productionRelease();
  const a = before.get('assets/simple-mes.js').toString(), b = after.get('assets/simple-mes.js').toString();
  for (const [, name] of a.matchAll(/^  (?:async )?function (\w+)\(/gm)) {
    if (['buildAnalysisDirectory', 'setupSectionNavigation'].includes(name)) continue;
    const get = s => functionText(s.replace(`async function ${name}(`, `function ${name}(`), name);
    const single = a.split('\n').find(l => l.includes(`function ${name}(`));
    if (single.endsWith('}')) { assert.ok(b.includes(single), name); continue; }
    let updated = get(b);
    if (name === 'renderAll') updated = updated.replace('    setupSectionNavigation();\n', '');
    if (name === 'renderPureProcessing') for (const title of titles) updated = updated.replace('"' + title + '"', '"' + title + '（新增）"');
    if (name === 'bindEvents') updated = updated.replace(
      '          let ancestor = targetSection;\n          while (ancestor) {\n            if (ancestor.tagName === "DETAILS") ancestor.open = true;\n            ancestor = ancestor.parentElement;\n          }',
      '          const details = targetSection.closest("details");\n          if (details) {\n            details.open = true;\n          }');
    assert.equal(updated, get(a), name);
  }
  for (const [name, bytes] of before) if (!['assets/simple-mes.js','portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html'].includes(name)) assert.deepEqual(after.get(name), bytes, name);
  assert.equal(after.size, before.size);
  assert.doesNotMatch(b, /googleAuthorizeBtn|MESGoogleSheets|localStorage\.clear\(/);
});

test('four additive tables remain in original sections but are excluded from the directory', () => {
  const source = pages.productionRelease().get('assets/simple-mes.js').toString();
  assert.match(functionText(source, 'buildAnalysisDirectory'), /!heading\.closest\("\[data-pure-analysis-view\]"\)/);
  assert.match(source, /id="pure-processing-analysis"/);
  for (const title of titles) { assert.ok(source.includes(title)); assert.ok(!source.includes(title + '（新增）')); }
  for (const id of ['scheduleTable','machineUsageSection','comparisonSection','productFlowAnalysisSection']) assert.ok(functionText(source, 'renderPureProcessing').includes(id));
  const render = functionText(source, 'renderAll');
  assert.ok(render.indexOf('setupSectionNavigation();') > render.indexOf('renderPureProcessing(view);'));
});

for (const supportsObserver of [true, false]) test('re-render reuses navigation listeners and latest nodes: observer=' + supportsObserver, () => {
  const source = pages.productionRelease().get('assets/simple-mes.js').toString();
  let observers = 0, disconnects = 0, scrollListeners = 0, observed = [], version = 0;
  const rows = () => [{section:{id:'heading-' + version,isConnected:true,getBoundingClientRect:()=>({top:100})},link:{getAttribute:()=> 'heading-' + version,classList:{toggle(){}},setAttribute(){},removeAttribute(){}}}];
  class Observer { constructor(callback){observers++;this.callback=callback;} disconnect(){disconnects++;observed=[];} observe(node){observed.push(node);} }
  const context={sectionNavigationState:null,buildAnalysisDirectory:rows,window:{addEventListener:()=>scrollListeners++},IntersectionObserver:Observer};
  if(supportsObserver) context.window.IntersectionObserver=Observer;
  vm.createContext(context);vm.runInContext(functionText(source,'setupSectionNavigation'),context);
  for(let i=0;i<30;i++){version=i;context.setupSectionNavigation();assert.equal(context.sectionNavigationState.sections[0].section.id,'heading-'+i);}
  assert.equal(observers,supportsObserver?1:0);assert.equal(scrollListeners,supportsObserver?0:1);
  if(supportsObserver){assert.equal(disconnects,30);assert.equal(observed.length,1);assert.equal(observed[0].id,'heading-29');}
});

test('navigation opens every collapsed ancestor and retains one delegated click binding', () => {
  const source = pages.productionRelease().get('assets/simple-mes.js').toString();
  assert.equal(source.split('analysisDirectoryNav.addEventListener("click"').length,2);
  assert.match(source,/while \(ancestor\) \{\s*if \(ancestor.tagName === "DETAILS"\) ancestor.open = true;/);
  assert.match(source,/document.getElementById\(targetId\)/);
});

test('deployment accepts complete previous pure release but rejects a mismatched dependency', async () => {
  const previous=pages.pureRelease();
  const fetchPrevious=async url=>{const name=new URL(url).pathname.replace('/simplified-mes-dashboard/','');return {ok:true,arrayBuffer:async()=>previous.get(name)};};
  await pages.verifyLiveProduction(fetchPrevious);
  await assert.rejects(pages.verifyLiveProduction(async url=>url.includes('pure-processing.js')?{ok:true,arrayBuffer:async()=>Buffer.from('changed')}:fetchPrevious(url)),/refusing to overwrite/);
});

test('navigation promotion refuses changed anchors instead of overwriting an unreviewed version', () => {
  const files=pages.pureRelease();files.set('assets/simple-mes.js',Buffer.from(files.get('assets/simple-mes.js').toString().replace('    renderPureProcessing(view);','    differentRender(view);')));
  assert.throws(()=>navigation.promote(pages.ROOT,files),/Navigation anchor changed/);
});
