// Optional browser acceptance: node navigation-browser.cjs <modules> <fixture> <xlsx-reader> <output> <before|candidate|live>
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require(path.join(process.argv[2],'playwright')),X=require(process.argv[4]);
const out=path.resolve(process.argv[5]),mode=process.argv[6]||'candidate',folder=path.join(out,'browser-'+mode);
const resume=process.argv.includes('--resume');
const url=mode==='live'?'https://wanying-collab.github.io/simplified-mes-dashboard/':`http://127.0.0.1:${mode==='before'?18767:18768}/portal-x7k9m4q2/index.html`;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const parents=['排程預估表','加工工時占比分析','相同品名規格工時比較','品名規格流程分析表'];
const childTitles=['純加工排程參考','原始加工與純加工占比比較','相同品名純加工平均比較','各機台純加工流程明細'];
async function main(){
  fs.mkdirSync(folder,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  const report=resume?JSON.parse(fs.readFileSync(path.join(folder,'progress.json'),'utf8')):{mode,url,stages:[],errors:[],nonReadRequests:[]};
  assert.equal(report.mode,mode);
  try{
    const context=await browser.newContext({acceptDownloads:true,viewport:{width:1600,height:1000}});
    await context.addInitScript(()=>{
      window.__navTest={observers:0,navClicks:0,scrollListeners:0,scrolls:[]};
      const Original=window.IntersectionObserver;
      if(Original)window.IntersectionObserver=class extends Original{constructor(...args){super(...args);window.__navTest.observers++;}};
      const add=EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener=function(type,...args){if(type==='click'&&this.id==='analysisDirectoryNav')window.__navTest.navClicks++;if(type==='scroll'&&this===window)window.__navTest.scrollListeners++;return add.call(this,type,...args);};
      const scroll=Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView=function(options){window.__navTest.scrolls.push(this.id);return scroll.call(this,options);};
    });
    const page=await context.newPage();page.setDefaultTimeout(120000);
    page.on('pageerror',e=>report.errors.push(e.message));page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method()))report.nonReadRequests.push(r.method()+' '+new URL(r.url()).origin);});
    await page.goto(url);await page.locator('#analysisDirectoryNav button').first().waitFor();
    const clickAll=async(stage)=>{
      if(resume&&report.stages.some(s=>s.stage===stage&&s.passed))return;
      const buttons=page.locator('#analysisDirectoryNav [data-nav-target]'),n=await buttons.count();
      const labels=(await buttons.allTextContents()).map(s=>s.trim());
      assert.equal(new Set(labels).size,labels.length,'duplicate directory labels');
      for(const label of parents)assert.equal(labels.filter(s=>s===label).length,1,label);
      assert.equal(labels.filter(s=>s==='純加工與單件標準工時試算').length,1);
      for(const title of childTitles)assert.equal(labels.filter(s=>s.startsWith(title)).length,0,title);
      for(let i=0;i<n;i++){
        await page.evaluate(()=>window.__navTest.scrolls=[]);
        const target=await buttons.nth(i).getAttribute('data-nav-target');
        await buttons.nth(i).click();
        // A reload can restore the previous scroll position on the next paint.
        await page.waitForFunction(id=>{const r=document.getElementById(id)?.getBoundingClientRect();return r&&r.bottom>0&&r.top<innerHeight;},target,{timeout:5000});
        const result=await page.evaluate(id=>{
          const node=document.getElementById(id),rect=node?.getBoundingClientRect();let closed=false;
          for(let p=node;p;p=p.parentElement)if(p.tagName==='DETAILS'&&!p.open)closed=true;
          return {exists:!!node,closed,top:rect?.top,bottom:rect?.bottom,viewport:innerHeight,calls:window.__navTest.scrolls};
        },target);
        assert.ok(result.exists&&!result.closed,stage+' '+labels[i]+' target');
        assert.deepEqual(result.calls,[target],stage+' '+labels[i]+' one click/one jump');
        assert.ok(result.bottom>0&&result.top<result.viewport,stage+' '+labels[i]+' visible '+JSON.stringify(result));
      }
      const metrics=await page.evaluate(()=>window.__navTest);assert.equal(metrics.observers,1);assert.equal(metrics.navClicks,1);
      report.stages.push({stage,buttons:n,passed:true});fs.writeFileSync(path.join(folder,'progress.json'),JSON.stringify(report,null,2));console.log(mode+' '+stage+': '+n+' buttons passed');
    };
    if(mode!=='before')await clickAll('initial');
    const importFixture=async()=>{await page.locator('#excelInput').setInputFiles(process.argv[3]);await page.locator('#pure-processing-analysis').filter({hasText:'可試算 874 筆'}).waitFor();await page.locator('#includeArchiveToggle').check();};
    await importFixture();
    if(mode==='before'){
      report.brokenTargets=await page.locator('#analysisDirectoryNav [data-nav-target]').evaluateAll(nodes=>nodes.filter(n=>!document.getElementById(n.dataset.navTarget)).map(n=>n.textContent.trim()));
      report.duplicateChildren=await page.locator('#analysisDirectoryNav').innerText();
    }else await clickAll('imported-with-history');
    const capture=async()=>page.evaluate(()=>{
      const selectors=['summaryGrid','archiveSection','flowTable','standardTable','scheduleTable','waitingAnalytics','machineUsageSection','comparisonSection','productFlowAnalysisSection','operatorSummarySection'];
      return Object.fromEntries(selectors.map(id=>[id,id==='summaryGrid'?document.getElementById(id).innerText:[...document.querySelectorAll('#'+id+' table')].map(t=>[...t.rows].map(r=>[...r.cells].map(c=>c.textContent)))]));
    });
    report.tableHashes=Object.fromEntries(Object.entries(await capture()).map(([k,v])=>[k,hash(v)]));
    report.pureRows=await page.locator('[data-pure-analysis-view]').evaluateAll(nodes=>Object.fromEntries(nodes.map(n=>[n.dataset.pureAnalysisView,n.querySelectorAll('tbody tr').length])));
    assert.deepEqual(report.pureRows,{schedule:615,shares:35,comparison:552,flow:899});
    const download=async(selector,name)=>{const dest=path.join(folder,name);if(resume&&fs.existsSync(dest))return X.read(fs.readFileSync(dest),{type:'buffer',cellNF:true});const waiting=page.waitForEvent('download',{timeout:240000});await page.locator(selector).click();const file=await waiting;assert.equal(await file.failure(),null);await file.saveAs(dest);return X.read(fs.readFileSync(dest),{type:'buffer',cellNF:true});};
    const workbook=await download('#exportAllAnalysisBtn','MES全部分析驗收.xlsx');
    const sheetHashes=book=>Object.fromEntries(book.SheetNames.map(name=>[name,hash(X.utils.sheet_to_json(book.Sheets[name],{header:1,defval:'',raw:true}))]));
    report.excelHashes=sheetHashes(workbook);
    assert.equal(X.utils.sheet_to_json(workbook.Sheets['原始報工紀錄']).length,4781);
    for(const name of ['純加工排程參考','原始與純加工占比','同品名純加工比較','品名流程純加工明細'])assert.ok(workbook.SheetNames.includes(name));
    report.annualHashes=sheetHashes(await download('#exportArchiveYearBtn','MES年度歸檔驗收.xlsx'));
    if(mode!=='before'){
      const baseline=JSON.parse(fs.readFileSync(path.join(out,'browser-before','verification.json'),'utf8'));
      assert.deepEqual(report.tableHashes,baseline.tableHashes,'all rendered original and pure values unchanged');
      assert.deepEqual(report.excelHashes,baseline.excelHashes,'all Excel worksheets unchanged');
      assert.deepEqual(report.annualHashes,baseline.annualHashes,'annual archive unchanged');
      for(const [stage,action]of [
        ['search',()=>page.locator('#searchInput').fill('MPO20260318010')],
        ['status-filter',async()=>{await page.locator('#clearSearchBtn').click();await page.locator('[data-status-filter="completed"]').click();}],
        ['product-filter',()=>page.locator('#productFlowSearchInput').fill('MPO20260424001')],
        ['date-filter',()=>page.locator('[data-range-preset="firstHalf"]').click()],
        ['no-results',()=>page.locator('#searchInput').fill('NO-RESULTS-NAV-TEST')],
        ['reset',async()=>{await page.locator('#clearSearchBtn').click();await page.locator('#clearProductFlowSearchBtn').click();await page.locator('[data-status-filter="all"]').click();await page.locator('#clearRangeBtn').click();}]
      ]){if(resume&&report.stages.some(s=>s.stage===stage&&s.passed))continue;await action();await clickAll(stage);}
      if(resume)await page.locator('#analysisDirectoryNav button').filter({hasText:'人員詳細頁'}).click();
      const stored=await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
      await page.reload();await page.locator('#analysisDirectoryNav button').first().waitFor();await clickAll('refresh');
      assert.deepEqual(await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage))),stored,'saved settings survive refresh');
      await importFixture();await clickAll('reimport-after-refresh');
      await page.locator('#analysisDirectoryNav button').filter({hasText:'排程預估表'}).click();
      await page.screenshot({path:path.join(folder,'目錄與合併排程.png')});
      await page.locator('#scheduleTable [data-pure-analysis-view]').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(folder,'原區塊保留純加工表格.png')});
      await page.setViewportSize({width:390,height:844});await page.locator('#navToggleBtn').click();
      await page.locator('#analysisDirectoryNav button').filter({hasText:'純加工與單件標準工時試算'}).click();
      assert.equal(await page.locator('#mesSidebar').evaluate(n=>n.classList.contains('is-open')),false);
      report.mobileNavigation=true;
    }
    assert.equal(await page.locator('#googleAuthorizeBtn').count(),0);
    assert.deepEqual(report.errors,[]);assert.deepEqual(report.nonReadRequests,[]);
    fs.writeFileSync(path.join(folder,'verification.json'),JSON.stringify(report,null,2));
    console.log(mode+': completed; '+Object.keys(report.excelHashes).length+' Excel sheets, all numeric values preserved.');
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
