const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');const crypto=require('node:crypto');
const {Document,Packer,Paragraph,TextRun,HeadingLevel,Table,TableRow,TableCell,ImageRun,ExternalHyperlink,WidthType,BorderStyle,ShadingType,AlignmentType}=require('docx');
async function makeWord(blocks){
 const wordCodeFont=process.platform==='win32'?'Consolas':'SF Mono';
 const wordBodyFont=process.platform==='win32'?'Microsoft YaHei':'PingFang SC';
 const runs=values=>(values||[]).flatMap(run=>{
  if(run.image){const match=/^data:image\/(png|jpeg|gif|bmp);base64,(.+)$/s.exec(run.image);if(!match)return [new TextRun('[图片：该格式请使用 HTML 或 PDF 导出]')];const scale=Math.min(1,580/Math.max(1,run.width),650/Math.max(1,run.height));return [new ImageRun({type:match[1]==='jpeg'?'jpg':match[1],data:Buffer.from(match[2],'base64'),transformation:{width:Math.max(1,Math.round(run.width*scale)),height:Math.max(1,Math.round(run.height*scale))}})]}
  const children=String(run.text||'').split(/\r?\n/).map((text,index)=>new TextRun({text,bold:!!run.bold,italics:!!run.italics,strike:!!run.strike,...(index?{break:1}:{}),...(run.code?{font:wordCodeFont,shading:{type:ShadingType.CLEAR,fill:'F5F6F7'}}:{})}));return run.link&&/^https?:/i.test(run.link)?[new ExternalHyperlink({link:run.link,children})]:children;
 });
 const cellAlignment=align=>align==='center'?AlignmentType.CENTER:align==='right'?AlignmentType.RIGHT:undefined;
 const children=(blocks||[]).map(block=>block.type==='table'?new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:(block.rows||[]).map(row=>new TableRow({children:row.map(cell=>{const cellRuns=Array.isArray(cell)?cell:cell.runs;const alignment=Array.isArray(cell)?undefined:cellAlignment(cell.align);return new TableCell({children:[new Paragraph({children:runs(cellRuns),...(alignment?{alignment}:{})})]})})}))}):new Paragraph({children:runs(block.runs),...(block.type==='heading'?{heading:HeadingLevel['HEADING_'+Math.min(6,block.level)]}:{}),...(block.code?{style:'Code',shading:{type:ShadingType.CLEAR,fill:'F5F6F7'},spacing:{before:120,after:160}}:{}),...(block.quote?{indent:{left:360*(Number(block.indent)||1)},border:{left:{style:BorderStyle.SINGLE,size:18,color:'296D64',space:8}},spacing:{before:100,after:160}}:{...(block.indent?{indent:{left:360*Number(block.indent)}}:{}),spacing:{after:160}})}));
 return Packer.toBuffer(new Document({creator:'ApolloMarkdown',styles:{default:{document:{run:{font:wordBodyFont,size:24},paragraph:{spacing:{line:360}}}},paragraphStyles:[{id:'Code',name:'Code',basedOn:'Normal',next:'Normal',run:{font:wordCodeFont,size:20}}]},sections:[{children}]}));
}
async function renderExport({BrowserWindow,html,format}){
 const tmpHtml=path.join(os.tmpdir(),`apollo-md-export-${crypto.randomUUID()}.html`);
 const win=new BrowserWindow({show:false,width:1000,height:800,enableLargerThanScreen:true,webPreferences:{partition:'export-'+crypto.randomUUID(),sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:true,offscreen:true,backgroundThrottling:false}});
 try{
  await fs.writeFile(tmpHtml,html,{encoding:'utf8',mode:0o600});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  await win.loadFile(tmpHtml);
  await win.webContents.executeJavaScript('Promise.all([document.fonts.ready,...Array.from(document.images).map(i=>i.decode().catch(()=>null))]).then(()=>true)');
  if(format==='pdf')return await win.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,pageSize:'A4'});
  const height=await win.webContents.executeJavaScript('Math.ceil(document.documentElement.scrollHeight)');
  if(height>30000)throw new Error('文档过长，PNG 高度超过 30000 像素，请使用 PDF 或分段导出。');
  const dpr=height*2<=16000?2:1;
  try{win.webContents.debugger.attach('1.3');await win.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width:1000,height:Math.max(100,height),deviceScaleFactor:dpr,mobile:false})}catch{}
  win.setContentSize(1000,Math.max(100,height));await win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  return (await win.webContents.capturePage({x:0,y:0,width:1000,height:Math.max(100,height)})).toPNG();
 }finally{try{if(win.webContents.debugger?.isAttached())win.webContents.debugger.detach()}catch{}win.destroy();await fs.unlink(tmpHtml).catch(()=>{})}
}
async function printHTML({BrowserWindow,parent,html}){
 const tmpHtml=path.join(os.tmpdir(),`apollo-md-print-${crypto.randomUUID()}.html`);
 const win=new BrowserWindow({show:false,parent,width:1000,height:800,webPreferences:{partition:'print-'+crypto.randomUUID(),sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:true,backgroundThrottling:false}});
 try{
  await fs.writeFile(tmpHtml,html,{encoding:'utf8',mode:0o600});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  await win.loadFile(tmpHtml);
  await win.webContents.executeJavaScript('Promise.all([document.fonts.ready,...Array.from(document.images).map(i=>i.decode().catch(()=>null))]).then(()=>true)');
  await new Promise((resolve,reject)=>win.webContents.print({silent:false,printBackground:true},(_,reason)=>{if(reason&&reason!=='cancelled'&&reason!=='Print job canceled')reject(new Error(reason));else resolve()}));
 }finally{win.destroy();await fs.unlink(tmpHtml).catch(()=>{})}
}
module.exports={makeWord,renderExport,printHTML};
