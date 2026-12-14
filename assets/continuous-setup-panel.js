(function(){
  'use strict';
  const C=window.MESContinuousSetup;
  let loaded,context,search='',opened=false;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const duration=ms=>{if(ms==null)return '無法試算';const s=Math.round(ms/1000);return `${Math.floor(s/3600)}:${String(Math.floor(s%3600/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
  function settings(){if(!loaded)loaded=C.load(localStorage);return loaded.settings;}
  function refresh(ctx){
    context=ctx;settings();
    const parent=document.getElementById('pure-processing-analysis');if(!parent)return;
    parent.querySelector('#continuous-setup-trial')?.remove();
    const node=document.createElement('details');node.id='continuous-setup-trial';node.className='continuous-setup-trial';node.open=opened;
    const t=ctx.result.totals;
    node.innerHTML=`<summary>連續加工免重複扣換模（獨立試算）</summary><p>依全部匯入紀錄判斷同機台先後順序，再套用篩選。扣除休息及非上班時間後，報工空檔超過 ${C.MAX_AUTO_GAP_MINUTES} 分鐘即待確認，保留原扣除。穿插其他工單、重疊或配對不完整不自動免扣。沒有換模紀錄不代表未換模。</p>
      <p id="continuous-totals">全部 ${t.rows} 筆：自動連續免扣（系統推估）${t.automatic}、人工同批免扣 ${t.manual}、待確認 ${t.pending}；試算減少扣除 ${t.changed} 筆、${duration(t.originalDeductionMs-t.correctedDeductionMs)}。正式 KPI、等待、Lead Time、IQR、原純加工與標準工時均不變。</p>
      <p>原換模指原公式採計扣除，並非實測換模。所有數字仍為試算；待確認保留原扣除，不強制為 0。</p>
      <button type="button" id="continuous-export">匯出連續加工試算 Excel</button>
      <label>搜尋工單／機台／料件 <input id="continuous-search" value="${esc(search)}"></label>
      <div id="continuous-table"></div>
      <details><summary>人工指定同批或保留原扣除</summary><p>不同料件共用模具可在此確認。長空檔、重疊、穿插或資料異常時保留指定紀錄，不套用免扣。設定只存在本瀏覽器，請用 JSON 備份轉移。</p>
        <form id="continuous-form"><label>後續製令單＋機台 <select id="continuous-target">${ctx.result.rows.filter(r=>r.previousKey).map(r=>`<option value="${esc(r.key)}">${esc(r.workOrderNo+'／'+r.machineId)}</option>`).join('')}</select></label>
        <p id="continuous-previous"></p><label>人工指定同批前序 <select id="continuous-manual-previous"></select></label><label>人工決定 <select id="continuous-decision"><option value="">依自動規則</option><option value="same_batch">確認共用模具同批免扣</option><option value="separate">確認分批／重新換模，保留原扣除</option></select></label>
        <label>備註 <input id="continuous-note" maxlength="2000"></label><button type="submit">儲存人工指定</button></form>
        <button type="button" id="continuous-json-export">匯出人工設定 JSON</button><label>匯入人工設定 JSON <input id="continuous-json-import" type="file" accept=".json,application/json"></label>
      </details><p id="continuous-message" role="status">${esc(loaded.error)}${ctx.result.orphanSettings.length?' 有 '+ctx.result.orphanSettings.length+' 筆設定未出現在目前資料，已保留未套用。':''}</p>`;
    parent.appendChild(node);
    const renderTable=()=>{
      const q=search.trim().toLowerCase(),rows=ctx.scoped.rows.filter(r=>[r.workOrderNo,r.previousWorkOrder,r.machineId,r.requiredItem,r.productSpec].join(' ').toLowerCase().includes(q));
      document.getElementById('continuous-table').innerHTML=`<p>目前顯示 ${rows.length} 筆</p><div class="table-shell"><table><thead><tr>${['製令單／機台','料件／品名','前序製令單','原始加工','原換模扣除','修正後換模扣除','原純加工','修正後純加工','單件純加工試算','狀態／原因／人工備註'].map(s=>`<th>${s}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr data-continuous-key="${esc(r.key)}"><td>${esc(r.workOrderNo)}<br>${esc(r.machineId)}</td><td>${esc(r.requiredItem)}<br>${esc(r.productSpec)}</td><td>${esc(r.previousWorkOrder||'首筆')}</td><td>${duration(r.originalMs)}</td><td data-original-deduction>${duration(r.originalDeductionMs)}</td><td data-revised-deduction>${duration(r.correctedDeductionMs)}</td><td>${duration(r.originalNetMs)}</td><td data-revised-net>${duration(r.netMs)}</td><td>${duration(r.unitMs)}</td><td>${esc(r.status)}<br>${esc(r.reason)}<br>${esc(r.note)}<br>原標準樣本資格：${r.originalSampleEligible?'是':'否'}（未變更）${r.originalSampleReason?'／'+esc(r.originalSampleReason):''}</td></tr>`).join('')}</tbody></table></div>`;
    };
    node.addEventListener('toggle',()=>{opened=node.open;if(node.open)renderTable();});if(opened)renderTable();
    document.getElementById('continuous-search').addEventListener('input',e=>{search=e.target.value;renderTable();});
    const message=s=>{document.getElementById('continuous-message').textContent=s;};
    const target=document.getElementById('continuous-target'),decision=document.getElementById('continuous-decision'),note=document.getElementById('continuous-note'),manualPrevious=document.getElementById('continuous-manual-previous');
    const chosen=()=>ctx.result.rows.find(r=>r.key===target.value);
    const show=()=>{const r=chosen();document.getElementById('continuous-previous').textContent=r?`目前紀錄前序：${r.previousWorkOrder}；${r.status}；${r.reason}`:'沒有可指定的前序工單';decision.value=r?.manualDecision||'';note.value=r?.note||'';
      manualPrevious.innerHTML=ctx.result.rows.filter(p=>r&&p.machineId===r.machineId&&p.key!==r.key&&p.startAt!=null&&p.startAt<=r.startAt).map(p=>`<option value="${esc(p.key)}">${esc(p.workOrderNo+'／'+p.requiredItem)}</option>`).join('');manualPrevious.value=r?.manualPreviousKey||r?.previousKey||'';
    };show();target.addEventListener('change',show);
    document.getElementById('continuous-form').addEventListener('submit',e=>{
      e.preventDefault();try{const r=chosen();if(!r)throw Error('請先匯入資料');if(decision.value&&!note.value.trim())throw Error('請填寫確認依據或備註');
        const p=ctx.result.rows.find(p=>p.key===manualPrevious.value);if(decision.value&&!p)throw Error('請選擇同機台前序工單');
        const entries=settings().entries.filter(e=>e.key!==r.key);if(decision.value)entries.push({key:r.key,previousKey:p.key,signature:C.signature(p,r),decision:decision.value,note:note.value.trim()});
        loaded={settings:C.save(localStorage,{version:1,entries}),error:''};context.rerender();message('已保存。重疊、交錯或配對異常仍維持待確認；正式分析未變更。');
      }catch(error){message('未儲存：'+error.message);}
    });
    document.getElementById('continuous-export').addEventListener('click',async()=>{try{await context.exportExcel();message('已匯出目前篩選的獨立試算。');}catch(e){message('匯出失敗：'+e.message);}});
    document.getElementById('continuous-json-export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(settings(),null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='MES連續加工人工設定.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
    document.getElementById('continuous-json-import').addEventListener('change',async e=>{try{const f=e.target.files[0];if(!f)return;const checked=C.config(JSON.parse(await f.text()));if(!window.confirm('以此備份取代連續加工人工設定？不修改其他 MES 設定。'))return;loaded={settings:C.save(localStorage,checked),error:''};context.rerender();message('已還原並依目前全部資料重新檢查；不適用的設定仍保留。');}catch(error){message('匯入失敗，原設定保留：'+error.message);}});
  }
  window.MESContinuousPanel={settings,refresh};
})();
