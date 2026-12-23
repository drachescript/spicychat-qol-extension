(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const files=$('files'),merge=$('merge'),cancel=$('cancel'),status=$('status'),progress=$('progress');
  let busy=false,cancelled=false,urls=[];
  const format=n=>Number(n).toLocaleString();
  const mb=n=>(n/1e6).toFixed(2)+' MB';
  function clearResults(){
    for(const url of urls)URL.revokeObjectURL(url);urls=[];
    $('downloads').replaceChildren();$('results').hidden=true;
  }
  function controls(){files.disabled=busy;merge.disabled=busy||files.files.length<2;cancel.disabled=!busy;}
  files.addEventListener('change',()=>{
    clearResults();$('work').hidden=true;
    $('selection').textContent=files.files.length?`${format(files.files.length)} ZIP files selected · ${mb([...files.files].reduce((n,f)=>n+f.size,0))}`:'Select at least two files. Parts can be selected in any order.';
    controls();
  });
  cancel.addEventListener('click',()=>{cancelled=true;cancel.disabled=true;status.textContent='Cancelling after the current local read…';});
  merge.addEventListener('click',async()=>{
    if(busy||files.files.length<2)return;
    clearResults();busy=true;cancelled=false;controls();$('work').hidden=false;
    const check=()=>{if(cancelled)throw Error('Cancelled. Original ZIPs are unchanged.');};
    try{
      const result=await globalThis.DSQSpeedZipMerge.mergeResearchZips([...files.files],{check,confirmUnidentified:({unidentified,total})=>window.confirm(`${format(unidentified)} of ${format(total)} selected ZIPs have no verifiable account ID. Only continue if you personally know ALL selected ZIPs belong to the same SpicyChat account. This confirmation does not verify ownership. Continue?`),progress:p=>{
        progress.max=Math.max(1,p.total);progress.value=p.done;
        status.textContent=`${p.phase} · ${format(p.done)} / ${format(p.total)}`;
      }});
      check();
      const research=result.normal?` ${format(result.memories)} memories · ${format(result.characters)} character records · ${format(result.observations)} local observations. ${format(result.speedHistories)} histories sourced from Speed; ${format(result.historicalCount)} historical research files retained separately. ${format(result.missingMemories)} conversations missing Memory files; ${format(result.missingCharacters)} missing character references. ${result.localPartial?'Local observation coverage is partial.':''}`:'';
      const coverage=result.combined?'Combined selected histories; not a verified full account snapshot.':result.complete?'All conversations from the original completed snapshot are covered.':`Partial snapshot: conversations ${format(result.from)}–${format(result.through)} of ${format(result.selected)} selected.`;
      $('summary').textContent=`${format(result.conversations)} conversations · ${format(result.messages)} messages · ${result.outputs.length} ZIP ${result.outputs.length===1?'part':'parts'}.${research} ${coverage} ${result.accountStatus==='user-confirmed-unverified'?'Account association manually confirmed, not independently verified. ':''}${format(result.duplicates)} duplicate copies resolved; ${format(result.retainedVerified)} comparisons favored verified history over weaker evidence. ${format(result.partial)} incomplete and ${format(result.legacy)} legacy unverified histories retained. ${result.ambiguous?format(result.ambiguous)+' timestamp ties resolved deterministically; recency could not be established.':''}`;
      for(const [i,output] of result.outputs.entries()){
        const row=document.createElement('div');row.className='result';
        const details=document.createElement('span');details.textContent=`Part ${i+1} · ${mb(output.blob.size)} · ${format(output.conversations)} conversations`;
        const link=document.createElement('a');link.className='download';const url=URL.createObjectURL(output.blob);urls.push(url);
        link.href=url;link.download=output.name;link.textContent=result.outputs.length===1?'Download merged ZIP':`Download part ${i+1}`;row.append(details,link);$('downloads').append(row);
      }
      $('results').hidden=false;status.textContent='Verification and merge complete. Download the result below.';
    }catch(error){clearResults();status.textContent=String(error?.message||error);}
    finally{busy=false;controls();}
  });
  window.addEventListener('pagehide',()=>{cancelled=true;clearResults();});
  controls();
})();
