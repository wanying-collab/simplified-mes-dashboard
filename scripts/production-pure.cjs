const integrate=require('./integrate-pure-processing.cjs');
const REVISION='pure-processing-analysis-v1';
function promote(root,previous){
  const result=integrate(previous,{ROOT:root,SNAPSHOT:root});
  for(const [name,bytes]of result){
    if(/google-sheets-sync|accounts\.google\.com\/gsi|sheets\.googleapis\.com|initializeGoogleSheetsSync|googleAuthorizeBtn/.test(bytes.toString()))throw Error('Unapproved sync code in production: '+name);
  }
  return result;
}
module.exports={REVISION,promote};
