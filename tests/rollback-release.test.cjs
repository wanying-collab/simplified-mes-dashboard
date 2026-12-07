const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const pages=require('../scripts/build-pages-preview.cjs');
function previousRelease(){
  const source=cp.execFileSync('git',['show','f61e0438153f2df49a33be6ec70984cae6848f45:scripts/production-navigation.cjs'],{cwd:pages.ROOT,encoding:'utf8'});
  const module={exports:{}};
  new Function('require','module',source)(name=>name==='./production-classification.cjs'?require('../scripts/production-classification.cjs'):require(name),module);
  return module.exports.promote(pages.ROOT,pages.pureRelease());
}
function response(files){return async url=>({ok:true,arrayBuffer:async()=>files.get(new URL(url).pathname.replace('/simplified-mes-dashboard/',''))});}
test('deployment accepts the complete restored 313710be content and rejects obsolete merged navigation',async()=>{
  await pages.verifyLiveProduction(response(pages.pureRelease()));
  await assert.rejects(pages.verifyLiveProduction(response(previousRelease())),/refusing to overwrite/);
});
test('rollback deployment rejects altered navigation and altered pure processing dependencies',async()=>{
  for(const name of ['assets/simple-mes.js','assets/pure-processing.js']){
    const files=previousRelease();files.set(name,Buffer.from('unapproved'));
    await assert.rejects(pages.verifyLiveProduction(response(files)),/refusing to overwrite/);
  }
});
