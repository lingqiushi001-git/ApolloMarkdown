const fs=require('node:fs/promises');const path=require('node:path');const crypto=require('node:crypto');
function createStore(dir){let queue=Promise.resolve();const file=key=>path.join(dir,key.replace(/[^a-z-]/g,'')+'.json');return {
 async get(key,fallback){await queue;try{return JSON.parse(await fs.readFile(file(key),'utf8'))}catch(e){if(e.code==='ENOENT')return fallback;if(e instanceof SyntaxError){await fs.copyFile(file(key),file(key)+'.invalid-'+Date.now());return fallback}throw e}},
 set(key,value){const write=async()=>{await fs.mkdir(dir,{recursive:true});const target=file(key),tmp=target+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(value,null,2),{mode:0o600});await fs.rename(tmp,target)};const next=queue.then(write,write);queue=next.catch(()=>{});return next}
};}module.exports={createStore};
