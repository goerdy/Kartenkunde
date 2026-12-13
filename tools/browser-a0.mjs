// A0 PDF integration test with real jsPDF/canvas and synthetic map rasters.
// Requires npm run build and a local server; no map-service responses needed.
import {writeFile,mkdtemp,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const exerciseTestBase=new URL(process.env.KARTENKUNDE_URL||'http://127.0.0.1:8081/'),exerciseTestDist=process.env.KARTENKUNDE_URL?'':'dist/';
const profile=await mkdtemp(join(tmpdir(),'utmref-screenshot-'));
let browser,buffer='',nextId=1,diagnostics='';const waiting=new Map();
function failAll(error){for(const pending of waiting.values()){clearTimeout(pending.timer);pending.reject(error);}waiting.clear();}
function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>{waiting.delete(id);reject(Error(`Browser-Zeitüberschreitung: ${method}`));},180000);waiting.set(id,{resolve,reject,timer});browser.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');});}
try{
 browser=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--hide-scrollbars','--remote-debugging-pipe',`--user-data-dir=${profile}`,'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe']});
 browser.stderr.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-4000);});browser.on('error',error=>failAll(error));browser.on('exit',code=>failAll(Error(`Browser beendet (${code}). ${diagnostics}`)));
 browser.stdio[4].on('data',chunk=>{buffer+=chunk.toString();let end;while((end=buffer.indexOf('\0'))>=0){const raw=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!raw)continue;const response=JSON.parse(raw),pending=waiting.get(response.id);if(!pending)continue;waiting.delete(response.id);clearTimeout(pending.timer);response.error?pending.reject(Error(response.error.message)):pending.resolve(response.result);}});
 const {targetId}=await send('Target.createTarget',{url:'about:blank'}),{sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
 await send('Page.enable',{},sessionId);if(process.env.KARTENKUNDE_FORCE_CDN){await send('Network.enable',{},sessionId);await send('Network.setBlockedURLs',{urls:['*/vendor/leaflet.js*']},sessionId);}await send('Runtime.enable',{},sessionId);await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},sessionId);


 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 const navigate=async file=>{await send('Page.navigate',{url:new URL(exerciseTestDist+file,exerciseTestBase).href},sessionId);};


 await navigate('hilfe.html');
 for(let i=0;i<60;i++){if(await evaluate(`location.pathname.endsWith('hilfe.html')&&document.readyState==='complete'`))break;await new Promise(r=>setTimeout(r,100));}
 await evaluate(`(async()=>{for(const name of ['proj4','mgrs','pdfkit','qrcode'])await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('./vendor/'+name+'.js',location.href);script.onload=resolve;script.onerror=reject;document.head.append(script);});window.a0Geo=await import('./src/geo.js');window.a0PDF=await import('./src/pdf.js');})()`);
 for(const landscape of [false,true]){
 const result=await evaluate(`(async()=>{const plan=a0Geo.makePlan({w:7.91,e:7.92,s:53.67,n:53.68},{paper:'A0',landscape:${landscape},style:'liberty',scale:50000,dpi:300,overlap:10,title:'A0 300 dpi'});window.a0Tiles=[];const render=async(p,s,width,height)=>{a0Tiles.push({width,height,overview:!!p.overview});const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const c=canvas.getContext('2d');c.fillStyle='#eee9d9';c.fillRect(0,0,width,height);c.strokeStyle='#3568a2';c.lineWidth=1;for(let x=0;x<width;x+=200){c.beginPath();c.moveTo(x,0);c.lineTo(x,height);c.stroke();}for(let y=0;y<height;y+=200){c.beginPath();c.moveTo(0,y);c.lineTo(width,y);c.stroke();}return canvas;};const pdf=await a0PDF.createPDF(plan,{render});return {width:pdf.internal.pageSize.getWidth(),height:pdf.internal.pageSize.getHeight(),pages:pdf.getNumberOfPages(),tiles:a0Tiles,base64:(await pdf.output('datauristring')).split(',')[1]};})()`);
 if(result.pages!==2||Math.abs(result.width-(landscape?1189:841))>.01||Math.abs(result.height-(landscape?841:1189))>.01||result.tiles.filter(t=>!t.overview).length<30||result.tiles.filter(t=>!t.overview).some(t=>t.width>2304||t.height>2304))throw Error('A0 PDF failed '+JSON.stringify({...result,base64:undefined}));
 await writeFile('/tmp/kartenkunde-a0-300-'+(landscape?'landscape':'portrait')+'.pdf',Buffer.from(result.base64,'base64'));
 console.log('A0 PDF generated',JSON.stringify({width:result.width,height:result.height,pages:result.pages,mapTiles:result.tiles.filter(t=>!t.overview).length}));
 }
 await navigate('karten.html');for(let i=0;i<60;i++){if(await evaluate(`!!document.getElementById('paper')`))break;await new Promise(r=>setTimeout(r,100));}
 if(!await evaluate(`!!document.querySelector('#paper option[value="A0"]')||[...document.getElementById('paper').options].some(o=>o.value==='A0')`))throw Error('A0 option missing');
 console.log('A0 atlas UI and both 300 dpi PDF orientations passed (synthetic map raster; real PDF assembly).');
}catch(error){console.error(diagnostics);throw error;}finally{browser?.kill('SIGTERM');failAll(Error('Browser test finished'));await rm(profile,{force:true,recursive:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
