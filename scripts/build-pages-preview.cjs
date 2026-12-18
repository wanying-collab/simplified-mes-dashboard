const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const promotion = require('./production-classification.cjs');
const pairing = require('./production-pairing.cjs');
const pure = require('./production-pure.cjs');
const waitPure = require('./production-wait-pure.cjs');
const effectiveWait = require('./production-effective-wait.cjs');
const continuousSetup = require('./integrate-continuous-setup.cjs');

const ROOT = path.resolve(__dirname, '..');
const PRODUCTION_REF = 'e462853041d13dc8a7b0338207228f1bb3be9cd9';
const SITE_URL = 'https://wanying-collab.github.io/simplified-mes-dashboard/';
const PREVIEW_PATH = 'testing/google-sync';
const PUBLIC_FILES = [
  'index.html', '404.html', 'index-fixed.html', 'portal-fixed.html',
  'portal-X7K9M4Q2.html', 'portal-x7k9m4q2/index.html', '.nojekyll',
  'assets/simple-mes.js', 'assets/simple-mes.css',
  'assets/index-BQzHMGEN.js', 'assets/index-fgnBnJna.css',
];
const PREVIEW_FILES = PUBLIC_FILES.filter((name) => !name.startsWith('assets/index-'))
  .concat('assets/google-sheets-sync.js', 'assets/product-spec-classification.js');
const STORAGE_KEYS = [
  'mes_machine_master_v1', 'mes_setup_calendar_v1', 'mes_setup_calendar_backup_v1',
  'mes_setup_reviews_v1', 'mes_setup_reviews_backup_v1',
  'mes_product_classification_v1',
];
// Permit rollback from the exact, backed-up f61e043 production assets only.
// These hashes affect deployment verification, not the published website.
const ROLLBACK_FROM_HASHES = {
  'assets/simple-mes.js': 'c8ed11be127a537ab60394779b1764df82f33e57a139d614dba76d277991c29d',
  'portal-X7K9M4Q2.html': '2976c689d1a8c6d1ae29ac31f289ddef26872b5f5029fd9cd6f26edc4fc8dcb0',
  'portal-x7k9m4q2/index.html': '9ba000af66ec8c054658a5bb7954e2d62e19478323af3d19f9c2e5a0a671492e',
};
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const baseline = (name) => execFileSync('git', ['show', `${PRODUCTION_REF}:${name}`], { cwd: ROOT, maxBuffer: 16 * 1024 * 1024 });
const classificationRelease = () => promotion.createProductionRelease(ROOT, baseline, PUBLIC_FILES);
const pairingRelease = () => pairing.promote(ROOT, classificationRelease());
const pureRelease = () => pure.promote(ROOT, pairingRelease());
const comparisonRelease = () => waitPure.promote(ROOT, pureRelease());
const primaryWaitRelease = () => effectiveWait.promote(ROOT, comparisonRelease());
const productionRelease = () => continuousSetup(primaryWaitRelease(), ROOT);
function previousComparisonRelease() {
  const files=comparisonRelease();
  for(const name of ['wait-pure-comparison.js','wait-pure-panel.js','wait-pure-support.js','wait-pure.css'])files.set('assets/'+name,execFileSync('git',['show','abf41629dfd53924f7c6a4687c9f5cfdf216d085:assets/'+name],{cwd:ROOT,maxBuffer:16*1024*1024}));
  return refreshAssetHashes(files);
}
function refreshAssetHashes(files) {
  for(const entry of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){
    let html=files.get(entry).toString();for(const [name,bytes]of files)if(name.startsWith('assets/')&&/\.(js|css)$/.test(name))html=html.replace(new RegExp(name.replaceAll('.','\\.')+'(?:\\?[^"\\s]*)?','g'),name+'?v='+sha256(bytes).slice(0,12));files.set(entry,Buffer.from(html));
  }
  return files;
}
const previousProductionRelease = () => promotion.createProductionRelease(ROOT, baseline, PUBLIC_FILES, false);

function previewJavaScript(source) {
  let result = source;
  for (const key of STORAGE_KEYS) {
    const literal = JSON.stringify(key);
    if (result.split(literal).length !== 2) throw new Error(`Unexpected storage key usage: ${key}`);
    result = result.replace(literal, JSON.stringify(`mes_test_google_sync__${key}`));
  }
  return result;
}

function previewHtml(source) {
  const banner = '<aside id="mes-test-environment" role="note" style="padding:12px 20px;background:#fff4d9;color:#543c0a;border-bottom:1px solid #ddc58c;font:14px/1.7 sans-serif">'
    + '<strong>MES Google Sheets 測試環境（非正式版）</strong><br>'
    + '測試版的機台、日曆及人工覆核設定獨立保存；需要既有設定時，請自行匯入 JSON 備份。'
    + ' Google Sheets 目前仍為「知道連結的任何人可以檢視」，OAuth 並未使原始資料成為私人資料。'
    + ` <a href="${SITE_URL}">回到正式 MES</a></aside>`;
  if (!source.includes('<head>') || !source.includes('<body>')) throw new Error('Unexpected HTML structure');
  return source.replace('<head>', '<head>\n    <meta name="robots" content="noindex, nofollow" />')
    .replace('<body>', `<body>\n    ${banner}`);
}

async function verifyLiveProduction(fetchImpl = fetch) {
  const approved = productionRelease(), previous = pureRelease(), classified = classificationRelease();
  const hashes = files => new Map([...files].map(([name, bytes]) => [name, sha256(bytes)]));
  // Published efa58cb: the generated script and both versioned entry points also changed.
  const prior = hashes(approved);
  prior.set('portal-X7K9M4Q2.html', 'e14e0bd4f5ca09fa504e41f98e187c1e30fcfdb3392ff42e18887d3877c68ced');
  prior.set('portal-x7k9m4q2/index.html', 'f8e3341cb91710b1630d676071402cf055d938e0c07e2e7050b6af0cf813c393');
  prior.set('assets/simple-mes.js', '5aa7dac8039baf96a7d5b2bb3e5869fce0b95c7e38d29aaba108ed6ef4d67c9c');
  prior.set('assets/wait-pure-panel.js', '1abfbe0560cad7addf2c6133e8dfad1b91ab1c45e4dbf0a34c920b304d9f99ba');
  let matching = [approved, primaryWaitRelease(), previousComparisonRelease(), previous, pairingRelease(), classified, previousProductionRelease()].map(hashes);
  matching.push(prior);
  // Verified production 87cc125 before flow medians; never mix release hashes.
  const beforeMedians = hashes(approved);
  beforeMedians.set('portal-X7K9M4Q2.html', '3487681b55012807d1816df5cf6dafc8647df4645844fe6e7b317c6517c8861b');
  beforeMedians.set('portal-x7k9m4q2/index.html', 'cc4fb16ef297e27effe6cee7b089df812951a69499374a1d0110abb31261d0c0');
  beforeMedians.set('assets/simple-mes.js', '38d5a1cc6dabfd9f109ff2e3e891aa30be8edb1939f70c3cf04f1a4d2561c0ed');
  beforeMedians.set('assets/wait-pure-panel.js', '1a4b1d211a3a92d2316dcd00efbbee760cbfc9d1f16004b4a0964844ac879629');
  matching.push(beforeMedians);
  for (const name of [...classified.keys()].filter((name) => name !== '.nojekyll')) {
    const response = await fetchImpl(`${SITE_URL}${name}?production-check=${Date.now()}`, { signal: AbortSignal.timeout(30000), cache: 'no-store' });
    if (!response.ok) throw new Error(`Cannot verify production ${name}: HTTP ${response.status}`);
    const live = Buffer.from(await response.arrayBuffer());
    matching = matching.filter(release => sha256(live) === release.get(name));
    if (!matching.length) throw new Error(`Production changed; refusing to overwrite: ${name}`);
  }
  for(const [name,hash]of matching[0]){
    if(classified.has(name))continue;
    const response=await fetchImpl(`${SITE_URL}${name}?production-check=${Date.now()}`,{signal:AbortSignal.timeout(30000),cache:'no-store'});
    if(!response.ok||sha256(Buffer.from(await response.arrayBuffer()))!==hash)throw Error('Production changed; refusing to overwrite: '+name);
  }
  // Both the application and module must belong to one complete approved release.
}

function build(output = path.join(ROOT, '_site')) {
  if (fs.existsSync(output)) throw new Error('Output already exists; use a fresh directory to prevent publishing stray files');
  const manifest = { productionRef: PRODUCTION_REF, productionClassificationRef: promotion.CLASSIFICATION_REF, classificationFormatRevision: promotion.FORMAT_REVISION, classificationModuleSha256: promotion.MODULE_SHA256, productionPromotion: 'classification-only', previewRef: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(), production: {}, preview: {} };
  const write = (name, bytes) => {
    const target = path.join(output, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes);
  };
  manifest.productionPromotion = pairing.REVISION+'+'+pure.REVISION+'+'+waitPure.REVISION+'+'+effectiveWait.REVISION+'+continuous-setup-trial-v1';
  // The preview bundle is never copied over production.
  for (const [name, bytes] of productionRelease()) {
    write(name, bytes);
    manifest.production[name] = sha256(bytes);
  }
  for (const name of PREVIEW_FILES) {
    let bytes = fs.readFileSync(path.join(ROOT, name));
    if (name === 'assets/simple-mes.js') bytes = Buffer.from(previewJavaScript(bytes.toString('utf8')));
    if (name.endsWith('.html')) bytes = Buffer.from(previewHtml(bytes.toString('utf8')));
    write(`${PREVIEW_PATH}/${name}`, bytes);
    manifest.preview[name] = sha256(bytes);
  }
  write(`${PREVIEW_PATH}/deployment-manifest.json`, JSON.stringify(manifest, null, 2));
  return manifest;
}

if (require.main === module) {
  (async () => {
    if (process.argv.includes('--verify-live')) await verifyLiveProduction();
    if (!process.argv.includes('--verify-only')) {
      const manifest = build();
      console.log(`Production base ${manifest.productionRef} + classification ${manifest.productionClassificationRef}; preview: ${SITE_URL}${PREVIEW_PATH}/`);
    }
  })().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { ROOT, PRODUCTION_REF, SITE_URL, PREVIEW_PATH, PUBLIC_FILES, PREVIEW_FILES, STORAGE_KEYS, sha256, baseline, classificationRelease, pairingRelease, pureRelease, comparisonRelease, previousComparisonRelease, productionRelease, previousProductionRelease, previewJavaScript, previewHtml, verifyLiveProduction, build };
