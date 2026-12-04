const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pages=require('../scripts/build-pages-preview.cjs'),{functionText}=require('../scripts/production-classification.cjs');
test('pure promotion preserves core functions, original exports, settings and preview isolation',()=>{
  const before=pages.pairingRelease(),after=pages.productionRelease(),a=before.get('assets/simple-mes.js').toString(),b=after.get('assets/simple-mes.js').toString();
  for(const [,name]of a.matchAll(/^  function (\w+)\(/gm)){
    if(['renderShell','renderAll'].includes(name))continue;
    const line=a.split('\n').find(l=>l.startsWith('  function '+name+'('));
    if(line.endsWith('}'))assert.ok(b.includes(line),name);else {
      const updated=functionText(b,name).replace('    // Initialize navigation after the additive trial heading is rendered.','    setupSectionNavigation();');
      assert.equal(updated,functionText(a,name),name);
    }
  }
  for(const name of ['exportAllAnalysisReport','exportRangeReport','exportProductFlowReport','exportWorkOrderDetailReport','exportYearlyArchiveReport']){
    const get=s=>functionText(s.replace('async function '+name+'(','function '+name+'('),name);
    assert.equal(get(b).replace(/      appendPureProcessingSheets\([^\n]*\);\n/g,''),get(a),name);
  }
  for(const [name,bytes]of before)if(!['assets/simple-mes.js','portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html'].includes(name))assert.deepEqual(after.get(name),bytes,name);
  for(const key of pages.STORAGE_KEYS)assert.equal(b.split(JSON.stringify(key)).length,a.split(JSON.stringify(key)).length,key);
  for(const [name,bytes]of after){assert.doesNotMatch(bytes.toString(),/MESGoogleSheets|googleAuthorizeBtn|sheets\.googleapis\.com|localStorage\.clear\(/,name);assert.doesNotMatch(name,/xlsx|backup|credential|test-output/);}
  for(const name of ['assets/simple-mes.js','assets/google-sheets-sync.js'])assert.ok(fs.existsSync(path.join(pages.ROOT,name)));
});
test('pure analysis entry loads shared modules before main app in both entry pages',()=>{
  const release=pages.productionRelease();for(const name of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){
    const html=release.get(name).toString();assert.ok(html.indexOf('pure-processing.js')<html.indexOf('pure-processing-panel.js'));
    assert.ok(html.indexOf('pure-analysis-views.js')<html.indexOf('pure-processing-panel.js'));assert.ok(html.indexOf('pure-processing-panel.js')<html.indexOf('assets/simple-mes.js'));
    assert.match(html,/pure-analysis-views\.js\?v=[a-f0-9]{12}/);
  }
});
