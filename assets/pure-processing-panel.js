(function(){
  'use strict';
  const P=window.MESPureProcessing;
  let loaded,context;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function duration(ms){if(ms==null)return '—';const s=Math.round(ms/1000);return `${Math.floor(s/3600)}:${String(Math.floor(s%3600/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;}
  function settings(){if(!loaded)loaded=P.load(window.localStorage);return loaded.settings;}
  function analysisTable(rows){
    if(!rows.length)return '<p>目前篩選沒有可顯示資料。</p>';
    const columns=Object.keys(rows[0]);
    return `<div class="table-shell"><table class="pure-analysis-table"><thead><tr>${columns.map(k=>`<th>${esc(k.replace('(小時)',''))}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${columns.map(k=>`<td>${k.includes('(小時)')?duration(r[k]==null?null:r[k]*3600000):k.endsWith('占比')?(r[k]==null?'—':(r[k]*100).toFixed(2)+'%'):esc(r[k]??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function attachAnalysis(id,kind,result,title,note){
    const container=document.getElementById(id);if(!container)return;
    container.querySelector('[data-pure-analysis-view]')?.remove();
    const view=window.MESPureViews.build(result),sheets=window.MESPureViews.sheets(view),section=document.createElement('div');
    section.dataset.pureAnalysisView=kind;section.className='pure-analysis-view';
    section.innerHTML=`<h3>${esc(title)}</h3><p>${esc(note)}</p>${analysisTable(sheets[kind])}`;
    container.appendChild(section);
  }
  function detailTable(rows){
    return `<div class="table-shell"><table class="pure-trial-table"><thead><tr>${['製令單號','品名規格','機台','操作員','數量','原始加工工時','實際換模工時','實際重疊時間','固定換模參考時間','本次採計扣除','扣除後加工工時','單件純加工工時','單件純加工標準試算','有效樣本數／分級','試算方式／資料異常／樣本資格'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.workOrderNo)}</td><td>${esc(r.productSpec)}</td><td>${esc(r.machineId)}</td><td>${esc(r.operators)}</td><td>${r.quantity??'—'}</td><td>${duration(r.originalMs)}</td><td>${duration(r.actualMs)}</td><td>${duration(r.overlapMs)}</td><td>${duration(r.fixedReferenceMs)}</td><td>${duration(r.deductionMs)}</td><td>${duration(r.netMs)}</td><td>${duration(r.unitMs)}</td><td>${duration(r.standardMs)}</td><td>${r.sampleCount}／${esc(r.standardStatus)}</td><td>${esc(r.trialMethod)}／${esc(P.sourceName(r.source))}<br>${r.valid?'可試算':'無法試算'}／${esc(r.confidence)}<br>本筆納入標準：${r.sampleEligible?'是':'否'}<br>${esc([...new Set([r.reason,r.warning,r.sampleReason].filter(Boolean).flatMap(s=>s.split('；')))].join('；'))}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function batchTable(groups){
    return `<div class="table-shell"><table><thead><tr>${['需求料件／品名規格','機台／流程','樣本／批量種類','歷史批量範圍','原始批量工時中位數','每批固定時間試算','單件加工時間試算','模型檢查','結果／原因'].map(s=>`<th>${s}</th>`).join('')}</tr></thead><tbody>${groups.map(g=>`<tr><td>${esc(g.requiredItem)}<br>${esc(g.productSpec)}</td><td>${esc(g.machineId)}<br>${esc(g.route)}</td><td>${g.sampleCount}／${g.quantityCount}</td><td>${g.minQuantity??'—'}～${g.maxQuantity??'—'}</td><td>${duration(g.historicalMedianMs)}</td><td>${duration(g.fixedBatchMs)}</td><td>${duration(g.unitProcessingMs)}</td><td>R² ${g.r2==null?'—':g.r2.toFixed(3)}<br>驗證誤差 ${g.cvRatio==null?'—':(g.cvRatio*100).toFixed(1)+'%'}</td><td>${esc(g.status)}<br>${esc(g.reason)}<details><summary>批量與原始工時明細</summary><table><thead><tr><th>製令單</th><th>數量</th><th>原始工時</th><th>模型試算</th><th>納入歷史／原因</th></tr></thead><tbody>${g.history.map(r=>`<tr><td>${esc(r.workOrderNo)}</td><td>${r.quantity??'—'}</td><td>${duration(r.originalMs)}</td><td>${duration(r.predictedMs)}</td><td>${r.eligible?'是':'否'} ${esc(r.reason)}</td></tr>`).join('')}</tbody></table></details></td></tr>`).join('')}</tbody></table></div>`;
  }
  function standardTable(rows){return `<div class="table-shell"><table><thead><tr>${['品名規格','機台','可比較流程','有效樣本數','單件純加工標準試算','分級'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.productSpec)}</td><td>${esc(r.machineId)}</td><td>${esc(r.route)}</td><td>${r.sampleCount}</td><td>${duration(r.standardMs)}</td><td>${esc(r.status)}</td></tr>`).join('')}</tbody></table></div>`;}
  function attach(container,result,label){
    if(!container)return;
    container.querySelector('[data-pure-comparison]')?.remove();
    const detail=document.createElement('details');detail.dataset.pureComparison='';detail.className='pure-comparison';
    detail.innerHTML=`<summary>${esc(label)}：純加工標準試算與原工時對照（${result.rows.length} 筆）</summary><p>僅供試算，不替換上方正式數值。標準來源：全部已匯入歷史資料，相同品名、機台、流程與單位；1筆低頻、2～4筆初步標準、5筆以上樣本較充足。換模不分攤為個人績效，排程不自動套用。</p><div data-pure-content></div>`;
    detail.addEventListener('toggle',()=>{if(detail.open&&!detail.dataset.loaded){detail.querySelector('[data-pure-content]').innerHTML=standardTable(result.standards)+detailTable(result.rows);detail.dataset.loaded='true';}});
    container.appendChild(detail);
  }
  function refresh(ctx){
    context=ctx;const s=settings(),r=ctx.result,t=r.totals,node=document.getElementById('pure-processing-analysis');if(!node)return;
    node.innerHTML=`<h2>純加工與單件標準工時試算</h2><p>原始加工永久保留。沒有完整實際換模紀錄時，每工單、機台依固定參考值簡易推估一次，並非實際換模時間。完整實際換模僅扣與加工區間重疊且已計入工時的部分。換模紀錄缺漏者保留異常提示，不納入可靠標準樣本。所有時間顯示為 時:分:秒，Excel 數值單位為小時。正式 KPI、Lead Time、IQR、利用率及年度工時不變。</p>
      <p>全部已匯入資料：可試算 ${t.valid} 筆（實際換模 ${t.actual}、固定推估 ${t.fixed}、免扣 ${t.exempt}、未設定保留 ${t.unset}）；無法試算 ${t.invalid} 筆；孤立換模事件 ${t.orphanEvents} 筆。</p>
      <p>同一可試算集合：原始 ${duration(t.comparableOriginalMs)} − 採計扣除 ${duration(t.deductionMs)} ＝ 純加工 ${duration(t.netMs)}。僅為估算，不代表已確認的實測純加工。</p>
      <p>簡易分段：T ≤ S 不扣，S &lt; T &lt; 2S 扣 S/2，T ≥ 2S 扣 S；S = 0 免扣，未設定只保留原始工時。工時不足 S 仍顯示數字，但不納入可靠標準樣本。舊全額扣除後不足20%的警示僅限制樣本資格，目前 ${t.shortEstimateExcluded} 筆，不阻止新試算數字顯示。</p>
      <details><summary>固定換模小時設定</summary><p>只保存在目前瀏覽器，不會自動同步其他電腦。請匯出設定備份。未設定設備不自行套用；舊 Lxx 不猜測為新設備。</p>
      <form id="pure-settings-form"><div class="pure-settings-grid">${Object.entries(s.hours).map(([id,h])=>`<label>${esc(id)}<input type="number" min="0" step="any" required data-pure-machine="${esc(id)}" value="${h}" aria-label="${esc(id)}固定換模小時"></label>`).join('')}</div>
      <label>新增設備編號 <input id="pure-new-machine" placeholder="未設定設備"></label><label>固定換模小時 <input id="pure-new-hours" type="number" min="0" step="any"></label>
      <button type="submit">儲存換模設定</button></form><button type="button" id="pure-export-settings">匯出設定 JSON</button><label>匯入設定 JSON <input id="pure-import-settings" type="file" accept="application/json,.json"></label></details>
      <p id="pure-settings-message" role="status">${esc(loaded.error)}</p><div id="pure-main-comparison"></div>
      <details id="pure-batch-analysis"><summary>獨立批量工時分析（不替換標準工時）</summary><p>使用原始加工工時，按需求料件、品名、機台、流程及單位嚴格分組；無需求料件時才依品名。至少5筆、3種批量、批量跨度至少2倍、R²至少0.70、留一驗證平均誤差不超過平均工時30%，且固定項非負、單件斜率為正才列模型。未達條件只列歷史參考，不自動剔除極端值。</p><p>每批固定時間可能包含換模、準備、首件檢查，不是實際換模。只在歷史批量範圍內參考，資料仍可能混入不同難度與作業條件，不應直接套用排程。</p><p>全部匯入：${(r.batches||[]).filter(g=>g.valid).length} 組可建模／${(r.batches||[]).length} 組。下表依目前篩選顯示，模型使用完整可比較歷史。</p><div data-pure-batch></div></details>
      ${r.orphans.length?`<details><summary>無法對應加工的換模原始事件 ${r.orphans.length} 筆</summary>${r.orphans.map(e=>`<p>${esc(e.recordId)} ${esc(e.workOrderNo)} ${esc(e.machineId)} ${esc(e.reason)}</p>`).join('')}</details>`:''}`;
    attach(document.getElementById('pure-main-comparison'),ctx.scoped,'目前篩選工單');
    const batchDetail=document.getElementById('pure-batch-analysis');
    batchDetail.addEventListener('toggle',()=>{if(batchDetail.open&&!batchDetail.dataset.loaded){batchDetail.querySelector('[data-pure-batch]').innerHTML=batchTable(ctx.scoped.batches||[]);batchDetail.dataset.loaded='true';}});
    for(const [id,label,result]of ctx.related)attach(document.getElementById(id),result,label);
    for(const args of ctx.analysisViews||[])attachAnalysis(...args);
    document.getElementById('pure-settings-form').addEventListener('submit',event=>{
      event.preventDefault();try{
        const hours=Object.fromEntries([...node.querySelectorAll('[data-pure-machine]')].map(input=>{if(input.value.trim()==='')throw Error('小時數不可空白');return [input.dataset.pureMachine,Number(input.value)];}));
        const id=document.getElementById('pure-new-machine').value.trim(),value=document.getElementById('pure-new-hours').value;
        if(id){if(value.trim()==='')throw Error('新增設備必須輸入小時數');if(Object.hasOwn(hours,P.machineId(id)))throw Error('機台已存在，請修改原設定');hours[id]=Number(value);}
        loaded={settings:P.save(window.localStorage,{version:1,hours}),error:''};context.rerender();document.getElementById('pure-settings-message').textContent='已保存；只更新純加工試算，正式統計未變。';
      }catch(e){document.getElementById('pure-settings-message').textContent='未儲存：'+e.message;}
    });
    document.getElementById('pure-export-settings').addEventListener('click',()=>{
      const url=URL.createObjectURL(new Blob([JSON.stringify(settings(),null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='MES純加工固定換模設定.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    });
    document.getElementById('pure-import-settings').addEventListener('change',async event=>{
      try{const file=event.target.files[0];if(!file)return;const checked=P.config(JSON.parse(await file.text()));
        if(!window.confirm('確認以此 JSON 的固定換模設定取代目前設定？只影響純加工試算。'))return;
        loaded={settings:P.save(window.localStorage,checked),error:''};context.rerender();document.getElementById('pure-settings-message').textContent='已還原設定，正式資料未改動。';
      }catch(e){document.getElementById('pure-settings-message').textContent='匯入失敗，保留原設定：'+e.message;}
    });
  }
  window.MESPurePanel={settings,refresh,detailTable,standardTable,batchTable,analysisTable};
})();
