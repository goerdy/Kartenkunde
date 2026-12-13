// A0 PDF integration test with real jsPDF/canvas and synthetic map rasters.
// Requires npm run build and a local server; no map-service responses needed.
import {writeFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exerciseTestBase=new URL(process.env.KARTENKUNDE_URL||'http://127.0.0.1:8081/'),exerciseTestDist=process.env.KARTENKUNDE_URL?'':'dist/';
const profile=await mkdtemp(join(process.env.KARTENKUNDE_BROWSER_TMP||tmpdir(),'utmref-screenshot-'));
let browser,buffer='',nextId=1,diagnostics='';const waiting=new Map(),downloads=new Set();
function failAll(error){for(const pending of waiting.values()){clearTimeout(pending.timer);pending.reject(error);}waiting.clear();}
function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>{waiting.delete(id);reject(Error(`Browser-Zeitüberschreitung: ${method}`));},1200000);waiting.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});}
try{
 browser=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-pipe',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 browser.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-4000);});browser.on('error',error=>failAll(error));browser.on('exit',code=>failAll(Error(`Browser beendet (${code}). ${diagnostics}`)));
 browser.stdio[4].on('data',chunk=>{buffer+=chunk.toString();let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const response=JSON.parse(raw);if(response.method==='Browser.downloadProgress'&&response.params.state==='completed'){downloads.add(response.params.guid);continue;}const pending=waiting.get(response.id);if(!pending){if(response.method==='Runtime.consoleAPICalled')console.log('BROWSER',...response.params.args.map(a=>a.value||a.description));continue;}waiting.delete(response.id);clearTimeout(pending.timer);response.error?pending.reject(Error(response.error.message)):pending.resolve(response.result);}});
 const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
 await send('Page.enable',{},sessionId);if(process.env.KARTENKUNDE_FORCE_CDN){await send('Network.enable',{},sessionId);await send('Network.setBlockedURLs',{urls:['*/vendor/leaflet.js*']},sessionId);}await send('Runtime.enable',{},sessionId);await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},sessionId);


 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const navigate=async file=>{await send('Page.navigate',{url:new URL(exerciseTestDist+file,exerciseTestBase).href},sessionId);};



 const label=process.env.TEST_LABEL||'test',scenario=process.env.TEST_CASE||'a1-150',outDir=process.env.TEST_OUTPUT||'/tmp/kartenkunde-pdfkit-comparison';
 await (await import('node:fs/promises')).mkdir(outDir,{recursive:true});await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:outDir,eventsEnabled:true});
 await navigate('hilfe.html');for(let i=0;i<150;i++){if(await evaluate(`location.pathname.endsWith('hilfe.html')&&document.readyState==='complete'`))break;await new Promise(r=>setTimeout(r,100));}
 await evaluate(`(async()=>{const {libraries}=await import('./src/libraries.js');const files=libraries.filter(l=>['proj4.js','mgrs.js','jspdf.js','pdfkit.js','qrcode.js','maplibre-gl.js','maplibre-gl.css'].includes(l.file));for(const lib of files)await new Promise((resolve,reject)=>{const s=document.createElement(lib.css?'link':'script');if(lib.css){s.rel='stylesheet';s.href=new URL('./vendor/'+lib.file,location.href);}else s.src=new URL('./vendor/'+lib.file,location.href);s.onload=resolve;s.onerror=()=>reject(Error(lib.file));document.head.append(s);});window.geo=await import('./src/geo.js');window.pdfModule=await import('./src/pdf.js');window.exercisePDF=await import('./src/exercise-pdf.js');(await import('./src/i18n.js')).setLanguage('de');window.isKit=!!globalThis.KartenkundePDFKit;window.alert=()=>{};window.pdfErrors=[];const previousError=console.error;console.error=(...args)=>{pdfErrors.push(args.map(x=>x?.message||String(x)).join(' '));previousError(...args);};})()`);
 const result=await evaluate(`(async()=>{
 const scenario=${JSON.stringify(scenario)},label=${JSON.stringify(label)},start=performance.now();let number=0,peakHeap=0;
 const progress=(done,total,message)=>{peakHeap=Math.max(peakHeap,performance.memory?.usedJSHeapSize||0);console.log('PROGRESS',JSON.stringify({done,total,message,heap:performance.memory?.usedJSHeapSize,seconds:(performance.now()-start)/1000}));};
 const render=async(p,s,width,height)=>{number++;const c=document.createElement('canvas');c.width=width;c.height=height;const x=c.getContext('2d');x.fillStyle='#eee9d9';x.fillRect(0,0,width,height);let seed=number*3571;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;const count=scenario==='layout'?40:18000;for(let i=0;i<count;i++){x.fillStyle=['#aabb86','#c9cca8','#d3c8ae','#566d53','#728b68'][i%5];x.fillRect(rand()*width,rand()*height,3+rand()*width/100,3+rand()*height/100);}x.strokeStyle='#3568a2';for(let i=0;i<(scenario==='layout'?10:300);i++){x.beginPath();x.moveTo(rand()*width,rand()*height);x.lineTo(rand()*width,rand()*height);x.stroke();}return c;};
 const make=(paper,dpi,landscape=false,style='liberty')=>geo.makePlan({w:7.91,e:7.92,s:53.67,n:53.68},{paper,dpi,landscape,style,scale:50000,overlap:10,title:'PDF-Vergleich · ÄÖÜ ß · '+paper,notes:'Maßhaltigkeit, Gitter, Nordpfeile und Beschriftungen prüfen.',utmLabels:true,dmsLabels:true});
 const binary=async pdf=>{const blob=await pdf.output('blob');console.log('BLOB',JSON.stringify({size:blob?.size,parts:pdf.parts?.length,bytesWritten:pdf.bytesWritten,storageMode:pdf.storageMode}));if(!blob)throw Error(pdfErrors.at(-1)||'PDF output returned undefined');peakHeap=Math.max(peakHeap,performance.memory?.usedJSHeapSize||0);return {blob,meta:{pages:pdf.getNumberOfPages(),width:pdf.internal.pageSize.getWidth(),height:pdf.internal.pageSize.getHeight(),bytes:blob.size,header:await blob.slice(0,8).text(),eof:await blob.slice(-20).text()}};};
 if(scenario==='blob'){const chunk=new Uint8Array(23*1024*1024);const parts=[];for(let i=0;i<24;i++){parts.push(new Blob([chunk]));await new Promise(r=>setTimeout(r,25));}const b=window.bigBlob=new Blob(parts);try{return {status:'complete',size:b.size,read:(await b.slice(0,8).arrayBuffer()).byteLength};}catch(e){return {status:'failed',size:b.size,error:e.message};}}
 if(scenario==='stress'){
 const api=await import('./src/vendor.js'),pdf=new api.jsPDF({unit:'mm',format:'a1',compress:false}),pageCount=24,bytesPerPage=23*1024*1024;
 let payload;if(isKit)payload=new Uint8Array(bytesPerPage).fill(88);else payload='X'.repeat(bytesPerPage);
 if(!isKit)pdf.internal.events.subscribe('putAdditionalObjects',()=>{for(let i=0;i<pageCount;i++){const ref=pdf.internal.newAdditionalObject();ref.content='<< /Type /EmbeddedFile /Length '+bytesPerPage+' >>'+String.fromCharCode(10)+'stream'+String.fromCharCode(10)+payload+String.fromCharCode(10)+'endstream';}});
 for(let i=0;i<pageCount;i++){if(i)pdf.addPage('a1','portrait');pdf.text('PDF stress '+(i+1),16,20);if(isKit){const ref=pdf.doc.ref({Type:'EmbeddedFile'});ref.compress=false;ref.end(payload);await pdf.flushOutput();}progress(i+1,pageCount,'Stress payload');await new Promise(r=>setTimeout(r,25));}
 try{const {blob,meta}=await binary(pdf),filename=label+'-'+scenario+'.pdf';if(meta.bytes<pageCount*bytesPerPage)throw Error('Stress payload missing');await pdf.save(filename);return {engine:isKit?'pdfkit':'jspdf',scenario,status:'complete',filename,...meta,payloadBytes:pageCount*bytesPerPage,peakHeap,seconds:(performance.now()-start)/1000};}catch(e){return {engine:isKit?'pdfkit':'jspdf',scenario,status:'failed',error:e.message,payloadBytes:pageCount*bytesPerPage,peakHeap,seconds:(performance.now()-start)/1000};}
 }
 if(scenario==='map'){const plan=geo.makePlan({w:7.91,e:7.915,s:53.67,n:53.673},{paper:'A4',dpi:150,landscape:false,style:'pq5basemap',scale:5000,overlap:10,title:'Echte BKG-Karte 1:5.000',utmLabels:true,dmsLabels:true});const pdf=await pdfModule.createPDF(plan,{onProgress:progress}),{blob,meta}=await binary(pdf),filename=label+'-'+scenario+'.pdf';await pdf.save(filename);return {engine:isKit?'pdfkit':'jspdf',scenario,status:'complete',filename,...meta,peakHeap,seconds:(performance.now()-start)/1000};}
 if(scenario==='layout'){
 const results=[];
 for(const [paper,dpi,landscape,style]of [['A4',150,false,'liberty'],['A4',150,true,'pq5gray'],['A1',150,false,'pq5basemap'],['A0',300,false,'liberty'],['A0',300,true,'liberty']]){
 number=0;const plan=make(paper,dpi,landscape,style);if(paper==='A4'){const first=plan.sheets[0];plan.sheets.push({...first,id:2,col:1,x0:first.x0+plan.stepX,x1:first.x1+plan.stepX});plan.cols=2;}
 const pdf=await pdfModule.createPDF(plan,{render,onProgress:progress}),{blob,meta}=await binary(pdf);if(meta.pages!==plan.sheets.length+1)throw Error('Unexpected page count');if(Math.abs(meta.width-plan.paper[0])>.01||Math.abs(meta.height-plan.paper[1])>.01)throw Error('Physical paper dimensions differ');const filename=label+'-'+scenario+'-'+paper+'-'+(landscape?'landscape':'portrait')+'.pdf';await pdf.save(filename);results.push({...meta,paper,dpi,landscape,style,renders:number,filename});
 }
 return {engine:isKit?'pdfkit':'jspdf',scenario,status:'complete',results,peakHeap,seconds:(performance.now()-start)/1000};
 }
 if(scenario==='exercise'){
 const plan=make('A4',150);plan.exercise={points:[{id:'one',lon:7.915,lat:53.675,name:'FEUERWACHE TEST',kind:'coordinate'},{id:'two',lon:7.916,lat:53.676,name:'SECRET ANSWER',kind:'place'}]};const results=[];
 for(const [name,pdf]of [['student',await pdfModule.createPDF(plan,{render,onProgress:progress})],['solution',await exercisePDF.createExerciseSolutionPDF(plan)],['link',exercisePDF.createExerciseLinkPDF(plan,'https://kartenkunde.app/uebungen.html?test=PDFKit')]]){const {blob,meta}=await binary(pdf),filename=label+'-'+scenario+'-'+name+'.pdf';await pdf.save(filename);results.push({...meta,name,filename});}

 return {engine:isKit?'pdfkit':'jspdf',scenario,status:'complete',results,peakHeap,seconds:(performance.now()-start)/1000};
 }
 const dpi=scenario==='a1-300'?300:150,plan=make('A1',dpi),first=plan.sheets[0];plan.sheets=Array.from({length:24},(_,i)=>({...first,id:i+1,row:Math.floor(i/6),col:i%6,x0:first.x0+(i%6)*plan.stepX,x1:first.x1+(i%6)*plan.stepX,y0:first.y0-Math.floor(i/6)*plan.stepY,y1:first.y1-Math.floor(i/6)*plan.stepY}));plan.cols=6;plan.rows=4;
 const pdf=await pdfModule.createPDF(plan,{render,onProgress:progress}),{blob,meta}=await binary(pdf);
 if(meta.pages!==25||!meta.header.startsWith('%PDF-')||!meta.eof.includes('%%EOF'))throw Error('Invalid PDF result');
 const filename=label+'-'+scenario+'.pdf';await pdf.save(filename);return {engine:isKit?'pdfkit':'jspdf',scenario,status:'complete',filename,...meta,peakHeap,seconds:(performance.now()-start)/1000};
 })()`);
 for(const item of result.results||[])item.file=join(outDir,item.filename);
 const expectedDownloads=result.results?.length||(result.filename?1:0);if(expectedDownloads){for(let i=0;i<600&&downloads.size<expectedDownloads;i++)await new Promise(r=>setTimeout(r,100));if(downloads.size!==expectedDownloads)throw Error('Missing PDF downloads: '+downloads.size);}if(result.filename)result.file=join(outDir,result.filename);
 for(const entry of result.results|| (result.file?[result]:[])){
 const fs=await import('node:fs/promises'),info=await fs.stat(entry.file),handle=await fs.open(entry.file,'r');try{const head=Buffer.alloc(8),tail=Buffer.alloc(20);await handle.read(head,0,8,0);await handle.read(tail,0,20,Math.max(0,info.size-20));if(!head.toString().startsWith('%PDF-')||!tail.toString().includes('%%EOF'))throw Error('Downloaded file is invalid');}finally{await handle.close();}entry.downloadedBytes=info.size;
 const meta=(await import('node:child_process')).execFileSync('pdfinfo',['-box',entry.file],{encoding:'utf8',timeout:30000});if(Number(meta.match(/Pages:\s+(\d+)/)?.[1])!==entry.pages)throw Error('Downloaded page count differs');entry.popplerVerified=true;
 }
 await writeFile(join(outDir,label+'-'+scenario+'.json'),JSON.stringify(result,null,2)+'\n');
 console.log('RESULT',JSON.stringify(result));if(scenario==='blob'){await send('Page.navigate',{url:'chrome://blob-internals/'},sessionId);await new Promise(r=>setTimeout(r,500));console.log('BLOB_INTERNALS',await evaluate('document.body.innerText'));}if(scenario==='stress')console.log('DIAGNOSTICS',diagnostics);
}catch(error){console.error(diagnostics);throw error;}finally{browser?.kill('SIGTERM');failAll(Error('Browser test finished'));await rm(profile,{force:true,recursive:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
