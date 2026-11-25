const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const fs=require('node:fs/promises');
const path=require('node:path');
const execute=promisify(execFile),nativePlatform=process.platform;
async function needsDarwinLookup(p){
 const base=path.basename(p);
 if(!base||p==='/')return true;
 if(/\.(localized|app|bundle|framework)$/i.test(base)||['Applications','Library','System','Users','Volumes'].includes(base))return true;
 try{await fs.access(path.join(p,'.localized'));return true}catch{return false}
}
async function readNativeDisplayNames(paths,{platform=nativePlatform,run=execute}={}){
 if(!paths.length)return [];
 if(platform==='darwin'){
  const checks=await Promise.all(paths.map(needsDarwinLookup));
  const indices=[],query=[];
  paths.forEach((p,i)=>{if(checks[i]){indices.push(i);query.push(p)}});
  const result=paths.map(p=>path.basename(p)||p);
  if(!query.length)return result;
  const script='function run(argv) { ObjC.import("Foundation"); var fm=$.NSFileManager.defaultManager; return JSON.stringify(JSON.parse(argv[0]).map(function(p){ return ObjC.unwrap(fm.displayNameAtPath(p)); })); }';
  const {stdout}=await run('/usr/bin/osascript',['-l','JavaScript','-e',script,JSON.stringify(query)],{encoding:'utf8',timeout:5000,maxBuffer:4*1024*1024});
  const resolved=JSON.parse(stdout.trim());
  indices.forEach((index,j)=>{if(typeof resolved[j]==='string'&&resolved[j].trim())result[index]=resolved[j]});
  return result;
 }
 if(platform==='win32'){
  // Paths are environment data, never interpolated into executable code.
  const script=`$ErrorActionPreference='Stop'
$paths = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($env:APOLLO_DISPLAY_PATHS)))
$shell = New-Object -ComObject Shell.Application
try {
 $labels = @($paths | ForEach-Object {
  try { $folder = $shell.Namespace([string]$_); if ($null -ne $folder) { [string]$folder.Self.Name } else { '' } } catch { '' }
 })
 $json = ConvertTo-Json -InputObject $labels -Compress
 [Console]::Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
} finally { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell) }`;
  const {stdout}=await run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-STA','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8',timeout:5000,maxBuffer:4*1024*1024,env:{...process.env,APOLLO_DISPLAY_PATHS:Buffer.from(JSON.stringify(paths)).toString('base64')}});
  return JSON.parse(Buffer.from(stdout.trim(),'base64').toString('utf8'));
 }
 return paths.map(p=>path.basename(p)||p);
}
function createDisplayNameService({read=readNativeDisplayNames,now=Date.now,ttl=60000}={}){
 const cache=new Map();
 return {async get(paths){
  const unique=[...new Set(paths)],result=Object.create(null),missing=[];
  for(const p of unique){const stored=cache.get(p);if(stored&&now()-stored.time<ttl)result[p]=stored.name;else missing.push(p)}
  for(let offset=0;offset<missing.length;offset+=100){const batch=missing.slice(offset,offset+100);let values=[];try{values=await read(batch);if(!Array.isArray(values))values=[]}catch{}
   batch.forEach((p,i)=>{const name=typeof values[i]==='string'&&values[i].trim()?values[i]:null;result[p]=name||p.split(/[\\/]/).filter(Boolean).at(-1)||p;if(name)cache.set(p,{name,time:now()})});
  }
  while(cache.size>5000)cache.delete(cache.keys().next().value);
  return {...result};
 }};
}
module.exports={createDisplayNameService,readNativeDisplayNames};
