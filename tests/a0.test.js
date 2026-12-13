import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {PAPER,MARGIN,makePlan} from '../src/geo.js';
import {drawMapRaster} from '../src/pdf.js';
import {rasterRegions} from '../src/render.js';
import {exerciseSnapshot,encodeExerciseSnapshot,decodeExerciseSnapshot} from '../src/exercise-share.js';
const ctx={};for(const name of ['proj4','mgrs'])vm.runInNewContext(readFileSync(new URL(`../vendor/${name}.js`,import.meta.url),'utf8'),ctx);Object.assign(globalThis,{proj4:ctx.proj4,mgrs:ctx.mgrs});
const options={paper:'A0',scale:50000,overlap:10,dpi:300,style:'liberty'};
const bounds={w:7.91,e:7.92,s:53.67,n:53.68};
test('A0 retains ISO dimensions, map scale and share-link settings in both orientations',async()=>{
 assert.deepEqual(PAPER.A0,[841,1189]);
 for(const landscape of [false,true]){const plan=makePlan(bounds,{...options,landscape});assert.deepEqual(plan.paper,landscape?[1189,841]:[841,1189]);assert.equal(plan.width,plan.paper[0]-2*MARGIN);assert.equal(plan.height,plan.paper[1]-2*MARGIN);assert.equal(plan.wm,plan.width*plan.scale/1000);assert.equal(plan.sheets.length,1);
 const settings={...options,landscape,title:'A0',notes:'',exercise:{fit:false,points:[{name:'Ziel',kind:'coordinate',lon:7.915,lat:53.675}]}};
 const restored=await decodeExerciseSnapshot(await encodeExerciseSnapshot(exerciseSnapshot(settings,bounds,'de')));assert.equal(restored.settings.paper,'A0');assert.equal(restored.settings.dpi,300);assert.equal(restored.settings.landscape,landscape);}
});
test('A0 at 300 dpi embeds bounded, cropped tiles with continuous metric coverage and releases canvases',async()=>{
 const previous=globalThis.document;try{
 for(const landscape of [false,true]){const plan=makePlan(bounds,{...options,landscape}),sheet=plan.sheets[0],width=Math.round(plan.width*300/25.4),height=Math.round(plan.height*300/25.4),images=[],canvases=[],placements=[],crops=[],progress=[];assert.ok(width*height>120000000);
 globalThis.document={createElement(type){assert.equal(type,'canvas');const canvas={width:0,height:0,getContext:()=>({drawImage:(...args)=>crops.push(args)})};canvases.push(canvas);return canvas;}};
 const regions=rasterRegions(sheet,width,height,2048,128);
 await drawMapRaster({addImage:(...args)=>placements.push(args)},plan,sheet,width,height,{onProgress:(value,message)=>progress.push({value,message}),render:async(p,s,w,h)=>{assert.ok(w<=2304&&h<=2304);const image={width:w,height:h};images.push(image);return image;}});
 assert.equal(placements.length,regions.length);assert.equal(progress[0].value,0);assert.ok(Math.abs(progress.at(-1).value-.97)<1e-10);assert.ok(progress.every((entry,index)=>!index||entry.value>=progress[index-1].value-1e-10));assert.ok(progress.every(entry=>entry.message));assert.equal(crops.length,regions.length);assert.ok(images.every(image=>image.width===1&&image.height===1));assert.ok(canvases.every(canvas=>canvas.width===1&&canvas.height===1));
 let area=0;placements.forEach((args,index)=>{const region=regions[index],x=args[2],y=args[3],w=args[4],h=args[5];assert.ok(Math.abs(x-MARGIN-region.x/width*plan.width)<1e-8);assert.ok(Math.abs(y-MARGIN-region.y/height*plan.height)<1e-8);assert.ok(x+w<=MARGIN+plan.width+1e-8);assert.ok(y+h<=MARGIN+plan.height+1e-8);area+=w*h;assert.deepEqual(crops[index].slice(1),[region.cropX,region.cropY,region.drawWidth,region.drawHeight,0,0,region.drawWidth,region.drawHeight]);});assert.ok(Math.abs(area-plan.width*plan.height)<1e-6);
 }
 }finally{globalThis.document=previous;}
});
test('Streaming A0 export aborts between tiles and frees its current rendered image',async()=>{
 const controller=new AbortController(),image={width:2304,height:2304};let calls=0;
 await assert.rejects(drawMapRaster({}, {width:809,height:1157,dpi:300},{x0:0,x1:40450,y0:0,y1:57850},9555,13665,{signal:controller.signal,render:async()=>{calls++;controller.abort();return image;}}),{name:'AbortError'});assert.equal(calls,1);assert.equal(image.width,1);assert.equal(image.height,1);
});
