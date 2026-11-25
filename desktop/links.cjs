const path=require('node:path');
const {pathToFileURL,fileURLToPath}=require('node:url');
const {problem}=require('./files.cjs');

// Convert URL semantics into a native path once. Authorization belongs to the
// caller; parsing a link must never grant access to a directory or share.
function resolveDocumentLink(source,href,{windows=process.platform==='win32'}={}){
 if(typeof source!=='string'||!(windows?path.win32:path.posix).isAbsolute(source)||typeof href!=='string'||!href.trim())throw problem('LINK','文档链接无效');
 let target;
 try{
  const url=new URL(href,pathToFileURL(source,{windows}));
  if(url.protocol!=='file:')throw problem('LINK','请使用相对路径或 file: 链接打开本地文档');
  target=fileURLToPath(url,{windows});
 }catch(error){if(error.code==='LINK')throw error;throw problem('LINK','文档链接路径或编码无效')}
 if(!/\.(md|markdown)$/i.test(target))throw problem('TYPE','链接目标不是 Markdown 文档');
 return target;
}
module.exports={resolveDocumentLink};
