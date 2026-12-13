// A0 PDF integration test with real jsPDF/canvas and synthetic map rasters.
// Requires npm run build and a local server; no map-service responses needed.
import {writeFile,mkdtemp,rm,readdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exerciseTestBase=new URL(process.env.KARTENKUNDE_URL||'http://127.0.0.1:8081/'),exerciseTestDist=process.env.KARTENKUNDE_URL?'':'dist/';
const profile=await mkdtemp(join(tmpdir(),'utmref-screenshot-'));
let browser,buffer='',nextId=1,diagnostics='';const waiting=new Map(),downloads=new Set();
function failAll(error){for(const pending of waiting.values()){clearTimeout(pending.timer);pending.reject(error);}waiting.clear();}
function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>{waiting.delete(id);reject(Error(`Browser-Zeitüberschreitung: ${method}`));},180000);waiting.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});}
try{
 browser=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-pipe',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 browser.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-4000);});browser.on('error',error=>failAll(error));browser.on('exit',code=>failAll(Error(`Browser beendet (${code}). ${diagnostics}`)));
 browser.stdio[4].on('data',chunk=>{buffer+=chunk.toString();let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const response=JSON.parse(raw);if(response.method==='Browser.downloadProgress'&&response.params.state==='completed'){downloads.add(response.params.guid);continue;}if(response.method==='Fetch.requestPaused'){const body=Buffer.from(JSON.stringify({version:8,sources:{},layers:[{id:'paper',type:'background',paint:{'background-color':'#eee9d9'}}]})).toString('base64');send('Fetch.fulfillRequest',{requestId:response.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],body},response.sessionId).catch(()=>{});continue;}const pending=waiting.get(response.id);if(!pending)continue;waiting.delete(response.id);clearTimeout(pending.timer);response.error?pending.reject(Error(response.error.message)):pending.resolve(response.result);}});
 const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
 await send('Page.enable',{},sessionId);if(process.env.KARTENKUNDE_FORCE_CDN){await send('Network.enable',{},sessionId);await send('Network.setBlockedURLs',{urls:['*/vendor/leaflet.js*']},sessionId);}await send('Runtime.enable',{},sessionId);await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},sessionId);


 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const navigate=async file=>{await send('Page.navigate',{url:new URL(exerciseTestDist+file,exerciseTestBase).href},sessionId);};



 await send('Fetch.enable',{patterns:[{urlPattern:'https://tiles.openfreemap.org/styles/*',requestStage:'Request'}]},sessionId);
 await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:profile,eventsEnabled:true});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('utmref-language','de');window.exportErrors=[];addEventListener('error',event=>exportErrors.push(event.message));localStorage.setItem('utmref-settings-v1',JSON.stringify({selection:{w:7.91,e:7.92,s:53.67,n:53.68},scale:50000,paper:'A0',landscape:false,style:'plain',overlap:10,dpi:300,title:'A0 layout regression',notes:''}));`},sessionId);
 await navigate('karten.html');for(let i=0;i<150;i++){if(await evaluate(`!!document.getElementById('export')?.onclick&&!document.getElementById('export').disabled`))break;await new Promise(r=>setTimeout(r,200));}
 const geometry=()=>evaluate(`(()=>{const main=document.querySelector('main').getBoundingClientRect();return {mainTop:main.top,mainHeight:main.height,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth};})()`);
 const before=await geometry();if(before.mainHeight<400)throw Error('Initial page not ready '+JSON.stringify(before));
 // Probe the same CSS cascade with MapLibre's actual late-loaded stylesheet.
 await evaluate(`(()=>{window.renderProbe=document.createElement('div');renderProbe.className='render-host';renderProbe.style.width='4000px';renderProbe.style.height='3000px';document.body.append(renderProbe);window.probeMap=new maplibregl.Map({container:renderProbe,style:{version:8,sources:{},layers:[]},center:[7.92,53.67],zoom:10,interactive:false,attributionControl:false});})()`);
 await new Promise(r=>setTimeout(r,300));
 if(!await evaluate(`getComputedStyle(renderProbe).position==='fixed'`))throw Error('MapLibre overrides offscreen positioning');
 const afterProbe=await geometry();if(JSON.stringify(before)!==JSON.stringify(afterProbe))throw Error('Offscreen map changes visible layout '+JSON.stringify({before,afterProbe}));
 console.log('Offscreen layout probe passed');
 await evaluate(`probeMap.remove();renderProbe.remove();window.exportRun=document.getElementById('export').onclick();void 0;`);
 let observed=false;
 for(let i=0;i<120;i++){if(await evaluate(`document.querySelectorAll('.render-host').length>0`)){observed=true;break;}await new Promise(r=>setTimeout(r,100));}
 if(!observed)throw Error('Real export did not create its render host');
 const modal=await evaluate(`(()=>{const d=document.querySelector('.export-overlay');return {modal:d?.matches(':modal'),text:d?.textContent,value:d?.querySelector('progress').value};})()`);if(!modal.modal||!modal.text.includes('A0')||!modal.text.includes('PDF-Seiten')||modal.value>=100)throw Error('Missing export overlay '+JSON.stringify(modal));
 const stability=await evaluate(`(async()=>{const dialog=document.querySelector('.export-overlay'),{openExportOverlay}=await import('./src/export-overlay.js'+location.search);const state=()=>{const r=dialog.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};const before=state();if(document.querySelector('.export-log')||dialog.querySelectorAll('.export-steps li').length!==4||!document.getElementById('status').hidden)throw Error('Legacy status or scrolling log visible');return before;})()`);
 const isolated=await evaluate(`(async()=>{const {openExportOverlay}=await import('./src/export-overlay.js');const probe=openExportOverlay({paperName:'A1',landscape:false,sheets:Array(24),dpi:300,scale:50000},25,()=>{});const d=[...document.querySelectorAll('.export-overlay')].at(-1);const rect=()=>{const r=d.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};const before=rect();for(let i=1;i<=200;i++)probe.update(i/3,100,'Druckbild komprimieren und in die PDF schreiben',{stage:'maps',page:24,section:i,sections:200});const after=rect();const count=d.querySelectorAll('li').length,text=d.querySelector('.active').textContent;probe.close();return {before,after,count,text};})()`);if(JSON.stringify(isolated.before)!==JSON.stringify(isolated.after)||isolated.count!==4||!isolated.text.includes('24/24')||!isolated.text.includes('200/200'))throw Error('Fixed steps move or fail to update '+JSON.stringify(isolated));console.log('Four fixed steps, counters, hidden legacy status and stable modal geometry passed',JSON.stringify(isolated));
 const shot=await send('Page.captureScreenshot',{format:'png'},sessionId);await writeFile('/tmp/kartenkunde-export-overlay.png',Buffer.from(shot.data,'base64'));
 await evaluate(`document.querySelector('.export-overlay').dispatchEvent(new Event('cancel',{cancelable:true}));void 0;`);
 await evaluate('exportRun');
 if(await evaluate(`!!document.querySelector('.export-overlay')`))throw Error('Overlay remained after Escape cancellation');
 console.log('Modal metadata, incomplete progress and Escape cancellation passed');
 await evaluate(`window.exportRun=document.getElementById('export').onclick();void 0;`);
 const during=await geometry();if(JSON.stringify(before)!==JSON.stringify(during))throw Error('Export collapses page '+JSON.stringify({before,during}));
 if(!await evaluate(`[...document.querySelectorAll('.render-host')].every(host=>getComputedStyle(host).position==='fixed')`))throw Error('Export host is in page flow');
 console.log('Real A0 export remains visible');
 await evaluate(`document.querySelector('.export-overlay button').click();exportRun`);
 console.log('Real A0 export cancelled');
 if(await evaluate('!!globalThis.KartenkundePDFKit&&!!navigator.storage?.getDirectory')){let remaining=1;for(let i=0;i<50&&remaining;i++){remaining=await evaluate(`(async()=>{try{const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle('kartenkunde-pdfkit-temp');let count=0;for await(const entry of dir.values())count++;return count;}catch{return 0;}})()`);if(remaining)await new Promise(r=>setTimeout(r,100));}if(remaining)throw Error('Cancelled export retained a private temporary file');console.log('Cancelled PDFKit export removed its private temporary file');}
 if(!await evaluate(`document.querySelectorAll('.render-host').length===0&&!document.getElementById('export').disabled&&document.getElementById('cancel').hidden`))throw Error('Abort fails to restore export controls');
 // Complete a genuine A4 export to check observers and visible layout through cleanup.
 await evaluate(`document.getElementById('paper').value='A4';document.getElementById('dpi').value='96';document.getElementById('paper').dispatchEvent(new Event('change'));window.exportRun=document.getElementById('export').onclick();void 0;`);
 await evaluate('exportRun');
 console.log('Real A4 PDF downloaded; starting full A0 export');
 await evaluate(`document.getElementById('paper').value='A0';document.getElementById('dpi').value='300';document.getElementById('paper').dispatchEvent(new Event('change'));window.exportRun=document.getElementById('export').onclick();void 0;`);
 await evaluate('exportRun');
 const after=await geometry();if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Export cleanup changes page layout '+JSON.stringify({before,after}));
 const result=await evaluate(`({status:document.getElementById('status').textContent,errors:exportErrors,hosts:document.querySelectorAll('.render-host').length,enabled:!document.getElementById('export').disabled})`);
 if(await evaluate(`!!document.querySelector('.export-overlay')`))throw Error('Overlay remained after download');
 if(result.errors.length||result.hosts||!result.enabled)throw Error('Export errors '+JSON.stringify(result));
 let files=[];for(let i=0;i<50;i++){files=(await readdir(profile)).filter(name=>name.endsWith('.pdf'));if(downloads.size>=2&&files.length)break;await new Promise(r=>setTimeout(r,100));}
 if(downloads.size<2||!files.length)throw Error('Both real PDF exports must download '+JSON.stringify({...result,downloads:[...downloads],files}));
 console.log('Live export layout, A0 cancellation, A4/A0 PDF downloads and observer checks passed',JSON.stringify({before,during,after,...result}));
}catch(error){console.error(diagnostics);throw error;}finally{browser?.kill('SIGTERM');failAll(Error('Browser test finished'));await rm(profile,{force:true,recursive:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
