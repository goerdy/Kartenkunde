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



 await navigate('hilfe.html');for(let i=0;i<60;i++){if(await evaluate(`location.pathname.endsWith('hilfe.html')&&document.readyState==='complete'`))break;await new Promise(r=>setTimeout(r,100));}
 const result=await evaluate(`(async()=>{
 await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('./vendor/maplibre-gl.js',location.href);script.onload=resolve;script.onerror=reject;document.head.append(script);});
 const loading=await import('./src/map-loading.js');
 let calls=0;const actualFetch=window.fetch;window.fetch=(...args)=>{if(String(args[0]).includes('/bm_web_hl_de_3857/'))calls++;return actualFetch(...args);};loading.installPrintTileLoader(maplibregl);
 let contextFailure;const errors=[],rendered=[];const n=2**14,lon=(8553.5)/n*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*5268.5/n)))*180/Math.PI;
 for(let pass=0;pass<2;pass++){
 const host=document.createElement('div');Object.assign(host.style,{position:'fixed',left:'-20000px',width:'256px',height:'256px'});document.body.append(host);
 const map=new maplibregl.Map({container:host,center:[lon,lat],zoom:14,pixelRatio:1,fadeDuration:0,interactive:false,attributionControl:false,transformRequest:loading.printTileRequest,style:{version:8,sources:{contours:{type:'vector',tiles:['https://sgx.geodatenzentrum.de/gdz_basemapde_vektor/tiles/v2/bm_web_hl_de_3857/{z}/{x}/{y}.pbf'],minzoom:8,maxzoom:15}},layers:[{id:'paper',type:'background',paint:{'background-color':'#eee9d9'}},{id:'contours',type:'line',source:'contours','source-layer':'Hoehenlinie',paint:{'line-color':'#986b43'}}]}});
 map.on('error',event=>errors.push(event.error?.message));
 try{await loading.waitForPrintableMap(map,()=>{},undefined,{loadTimeout:30000,paintTimeout:10000});for(let i=0;i<50&&!map.loaded();i++)await new Promise(resolve=>setTimeout(resolve,20));rendered.push({calls,loaded:map.loaded(),sourceLoaded:map.isSourceLoaded('contours')});if(pass===1){const failure=loading.waitForPrintableMap(map,()=>new Promise(()=>{})).then(()=>'',error=>error.message);await new Promise(resolve=>setTimeout(resolve,20));map.getCanvas().getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();contextFailure=await failure;}}finally{map.remove();host.remove();}
 }
 return {rendered,errors,contextFailure};})()`);
 if(!/Grafikkontext|graphics context|contexte graphique/i.test(result.contextFailure)||result.errors.length||result.rendered.length!==2||!result.rendered.every(r=>r.loaded)||result.rendered[0].calls<1||result.rendered[1].calls!==result.rendered[0].calls)throw Error('Sparse archive handling failed '+JSON.stringify(result));
 console.log('Real BKG contour 404s load as empty MapLibre tiles; repeated map reuses the negative cache',JSON.stringify(result));
}catch(error){console.error(diagnostics);throw error;}finally{browser?.kill('SIGTERM');failAll(Error('Browser test finished'));await rm(profile,{force:true,recursive:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
