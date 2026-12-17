(function(root){
  'use strict';
  const W=root.MESWaitPure,P=root.MESPureProcessing,V=root.MESPureViews;
  const duration=n=>{if(!W.number(n))return '無法計算';const s=Math.round(n/1000);return `${Math.floor(s/3600)}:${String(Math.floor(s%3600/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;};
  const display=(key,value)=>key.endsWith('Ms')?duration(value):key==='sampleEligible'?(value?'是':'否（數字僅試算）'):String(value??'—');
  function add(row,columns,data){
    const table=row.closest('table');if(!table||row.dataset.wpDone)return;row.dataset.wpDone='1';
    if(!table.dataset.wpHead){
      const head=table.tHead?.rows[table.tHead.rows.length-1];if(!head)return;
      for(const [,label]of columns){const cell=document.createElement('th');cell.dataset.wpAdded='1';cell.textContent=label;head.append(cell);}
      table.dataset.wpHead='1';
      for(const footer of table.tFoot?.rows||[])for(const _ of columns){const cell=document.createElement('td');cell.dataset.wpAdded='1';cell.textContent='—';footer.append(cell);}
    }
    for(const [key]of columns){const cell=document.createElement('td');cell.dataset.wpAdded='1';cell.dataset.wpField=key;cell.className='wp-value';cell.textContent=display(key,data?.[key]);if(data?.status?.includes('待確認')||data?.status?.includes('不完整'))cell.classList.add('wp-pending');row.append(cell);}
  }
  function showFlowAverages(map){
    for(const summary of document.querySelectorAll('#productFlowAnalysisSection .product-flow-group-summary')){
      const ids=new Set([...summary.parentElement.querySelectorAll('tr[data-wp-flow]')].map(row=>row.dataset.wpFlow));
      let total=0,count=0,quantity=0;
      for(const id of ids){
        const r=map.get(id);
        if(!r?.originalSampleEligible||!r.sampleEligible||!W.number(r.netMs)||!Number.isFinite(r.quantity)||r.quantity<=0)continue;
        total+=r.netMs;
        quantity+=r.quantity;
        count++;
      }
      for(const [card,label,divisor] of [[summary.firstElementChild,'平均純加工工時',count],[summary.lastElementChild,'平均單件純加工工時',quantity]]){
        const note=document.createElement('small');
        note.className='wp-flow-average';
        note.textContent=label+' '+(divisor?duration(total/divisor):'—');
        card.append(note);
      }
    }
  }
  function refresh(result,scopedPure,view){
    const map=new Map(result.orders.map(r=>[r.workOrderNo,r]));
    showFlowAverages(map);
    for(const row of document.querySelectorAll('[data-wp-order]')){
      const r=map.get(row.dataset.wpOrder);if(!r)continue;
      const columns=W.COLUMNS.filter(([k])=>['deductionMs','netMs','originalUnitMs','pureUnitMs'].includes(k));
      add(row,columns,r);
    }
    for(const row of document.querySelectorAll('[data-wp-flow]')){
      const parts=result.pureRows.filter(r=>r.workOrderNo===row.dataset.wpFlow),cell=document.createElement('td');cell.dataset.wpAdded='1';cell.className='wp-machine-detail';
      for(const p of parts){const line=document.createElement('div');line.textContent=`${p.machineId}｜原始 ${duration(p.originalMs)}｜扣除 ${duration(p.deductionMs)}｜純加工 ${duration(p.netMs)}｜${p.trialMethod}｜${p.sampleEligible?'標準樣本':'僅試算／'+(p.reason||p.warning||p.sampleReason)}`;cell.append(line);}
      const table=row.closest('table');if(!table.dataset.wpMachine){table.dataset.wpMachine='1';const h=document.createElement('th');h.dataset.wpAdded='1';h.textContent='各機台原始／扣除／純加工';table.tHead.rows[0].append(h);for(const foot of table.tFoot?.rows||[]){const c=document.createElement('td');c.dataset.wpAdded='1';c.textContent='每張製令單＋機台只扣一次';foot.append(c);}}
      row.append(cell);
    }
    const machines=new Map(V.build(scopedPure).machines.map(r=>[P.machineId(r.machineId),r]));
    for(const row of document.querySelectorAll('tr[data-wp-machine]')){
      const m=machines.get(P.machineId(row.dataset.wpMachine));
      add(row,[['deductionMs','可試算換模扣除'],['netMs','可試算純加工'],['sampleCount','可試算工序數'],['excludedCount','未納入工序數'],['shareText','同集合原始／純加工占比']],m?{...m,shareText:`${((m.originalShare||0)*100).toFixed(2)}% / ${((m.netShare||0)*100).toFixed(2)}%`}:{shareText:'無可試算資料'});
    }
    const historicalIds=new Set((view.filteredAnalysisWorkOrders||[]).map(o=>o.workOrderNo));
    const historical=V.build({rows:result.pureRows.filter(r=>historicalIds.has(r.workOrderNo))});
    const productLines=products=>products.map(p=>`${p.route}｜原始平均 ${duration(p.averageOriginalMs)}｜換模扣除平均 ${duration(p.averageDeductionMs)}｜純加工平均 ${duration(p.averageNetMs)}｜有效樣本 ${p.sampleCount} / ${p.orderCount} 張`).join('\n')||'無可靠純加工樣本';
    for(const row of document.querySelectorAll('[data-wp-product]'))add(row,[['comparison','批次純加工對照（按可比較流程分組）']],{comparison:productLines(historical.products.filter(p=>p.productSpec===row.dataset.wpProduct))});
    const activeProducts=V.build(scopedPure).products;
    for(const card of document.querySelectorAll('[data-wp-product-card]')){
      const note=document.createElement('div');note.className='wp-note wp-lines';note.dataset.wpAdded='1';
      note.textContent=productLines(activeProducts.filter(p=>p.productSpec===card.dataset.wpProductCard))+'\n以上為整張製令單／機台的批次對照，不將換模任意分攤至人員，也不重複扣除。';card.querySelector('summary').after(note);
    }
    for(const card of document.querySelectorAll('#comparisonSection .comparison-card')){
      const ids=new Set([...card.querySelectorAll('[data-wp-order]')].map(r=>r.dataset.wpOrder));
      const products=V.build({rows:result.pureRows.filter(r=>ids.has(r.workOrderNo))}).products;
      const note=document.createElement('div');note.className='wp-note';note.dataset.wpAdded='1';
      note.classList.add('wp-lines');note.textContent=productLines(products)+'\n單件數字來自該工單總量 ÷ 數量，不能視為可靠標準樣本；不同流程不混合平均。';
      card.querySelector('summary').after(note);
    }
  }
  function appendExcel(book,result){
    const columns=W.COLUMNS.filter(([k])=>['deductionMs','netMs','originalUnitMs','pureUnitMs'].includes(k));
    const maps=new Map(result.orders.map(r=>[r.workOrderNo,r])),labels=columns.map(([k,l])=>l+(k.endsWith('Ms')?'(小時)':''));
    // Append only: every pre-existing cell and all raw/annual sheets remain untouched.
    const names=new Set(['製令單彙總','品名規格流程分析','品名規格流程統計']);
    for(const sheet of book.worksheets){
      if(!names.has(sheet.name))continue;
      const offset=sheet.columnCount;
      labels.forEach((name,i)=>{sheet.getCell(1,offset+i+1).value=name;if(columns[i][0].endsWith('Ms'))sheet.getColumn(offset+i+1).numFmt='0.000000';});
      sheet.eachRow((row,index)=>{
        if(index===1)return;let match=null;
        for(let i=1;i<=offset;i++){const v=String(row.getCell(i).value??'');const number=v.split('（')[0];if(maps.has(number)){match=maps.get(number);break;}}
        if(match)columns.forEach(([key],i)=>{row.getCell(offset+i+1).value=W.number(match[key])?match[key]/3600000:null;});
      });
    }
  }
  root.MESWaitPurePanel={refresh,appendExcel,duration};
})(typeof globalThis==='object'?globalThis:this);
