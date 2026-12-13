// PDFKit backend. Coordinates remain millimetres and font sizes points.
// Output consists of binary chunks/Blobs; never concatenate the full PDF as a string.
const PDFKIT_PT=72/25.4,PDFKIT_SIZES={a4:[210,297],a3:[297,420],a2:[420,594],a1:[594,841],a0:[841,1189]};
function pdfkitSize(format,orientation){let size=Array.isArray(format)?[...format]:[...(PDFKIT_SIZES[String(format||'a4').toLowerCase()]||PDFKIT_SIZES.a4)];size.sort((a,b)=>a-b);if(orientation==='landscape'||orientation==='l')size.reverse();return size;}
function pdfkitColor(values){if(typeof values[0]==='string')return values[0];const a=values.length===1?[values[0],values[0],values[0]]:values;return '#'+a.map(v=>Math.max(0,Math.min(255,Math.round(Number(v)))).toString(16).padStart(2,'0')).join('');}
export class PDFKitAdapter{
 constructor({format='a4',orientation='portrait',compress=true}={}){
  const Constructor=globalThis.KartenkundePDFKit?.PDFDocument;if(!Constructor)throw Error('PDFKit wurde nicht geladen.');
  this.doc=new Constructor({autoFirstPage:false,bufferPages:false,compress,pdfVersion:'1.4'});this.pages=0;this.bytesWritten=0;this.parts=[];this.pendingChunks=[];this.pendingBytes=0;this.fontSize=16;this.fontStyle='normal';this.drawColor='#000000';this.fillColor='#000000';this.textColor='#000000';this.lineWidth=.2;this.dashes=[];this.phase=0;this.ended=false;this.failure=null;this.writeChain=Promise.resolve();this.spool=this.openSpool();
  this.finished=new Promise((resolve,reject)=>{this.rejectOutput=reject;this.doc.on('data',data=>{this.bytesWritten+=data.byteLength;this.pendingBytes+=data.byteLength;this.pendingChunks.push(data);if(this.pendingBytes>=4*1024*1024)this.flushOutput();});this.doc.on('end',async()=>{try{await this.flushOutput();if(this.failure)throw this.failure;if(this.writer){await this.writer.close();this.writer=null;resolve(await this.spoolFile.getFile());}else{const blob=new Blob(this.parts,{type:'application/pdf'});this.parts=[];resolve(blob);}}catch(error){this.failure=error;reject(error);await this.cleanup();}});this.doc.on('error',error=>{this.failure=error;this.parts=[];this.pendingChunks=[];reject(error);void this.cleanup();});});
  // Mark the error handled until the caller awaits final output.
  this.finished.catch(()=>{});
  this.internal={pageSize:{getWidth:()=>this.size[0],getHeight:()=>this.size[1]},getCurrentPageInfo:()=>({pageNumber:this.pages})};this.addPage(format,orientation);
 }
 async openSpool(){
  if(!globalThis.navigator?.storage?.getDirectory)return;
  try{const root=await navigator.storage.getDirectory();this.spoolDirectory=await root.getDirectoryHandle('kartenkunde-pdfkit-temp',{create:true});
   // Only remove our abandoned temporary PDFs, never unrelated browser storage.
   for await(const [name,handle]of this.spoolDirectory.entries()){if(handle.kind==='file'&&/^atlas-[a-z0-9-]+\.pdf$/.test(name)){const file=await handle.getFile();if(Date.now()-file.lastModified>86400000)await this.spoolDirectory.removeEntry(name);}}
   this.spoolName='atlas-'+crypto.randomUUID()+'.pdf';this.spoolFile=await this.spoolDirectory.getFileHandle(this.spoolName,{create:true});this.writer=await this.spoolFile.createWritable();this.storageMode='browser-file';
  }catch(error){this.storageMode='memory';this.spoolFile=null;this.writer=null;}
 }
 flushOutput(){
  if(this.pendingChunks.length){const chunks=this.pendingChunks;this.pendingChunks=[];this.pendingBytes=0;
   this.writeChain=this.writeChain.then(async()=>{await this.spool;if(this.failure)throw this.failure;if(this.writer){for(const chunk of chunks)await this.writer.write(chunk);}else this.parts.push(new Blob(chunks));});
   this.writeChain.catch(error=>{this.failure=error;this.rejectOutput?.(error);void this.cleanup();});
  }return this.writeChain;
 }
 async cleanup(){try{await this.spool;if(this.writer){await this.writer.abort();this.writer=null;}if(this.spoolDirectory&&this.spoolName)await this.spoolDirectory.removeEntry(this.spoolName);}catch{} }

 addPage(format=this.size,orientation){if(this.ended)throw Error('PDF already finalized');this.size=pdfkitSize(format,orientation||((this.size?.[0]>this.size?.[1])?'landscape':'portrait'));this.doc.addPage({size:this.size.map(v=>v*PDFKIT_PT),margin:0});this.pages++;this.doc.addNamedDestination('sheet-'+this.pages,'Fit');this.setFont('helvetica',this.fontStyle);this.setFontSize(this.fontSize);return this;}
 getNumberOfPages(){return this.pages;}
 setProperties(properties){for(const [key,value]of Object.entries(properties)){const name={title:'Title',subject:'Subject',creator:'Creator',author:'Author',keywords:'Keywords',creationDate:'CreationDate'}[key];if(name)this.doc.info[name]=value;}return this;}
 setFont(_family,style='normal'){this.fontStyle=style;this.doc.font(({normal:'Helvetica',bold:'Helvetica-Bold',italic:'Helvetica-Oblique',bolditalic:'Helvetica-BoldOblique'})[style]||'Helvetica');return this;}
 getFont(){return {fontStyle:this.fontStyle};}
 setFontSize(size){this.fontSize=size;this.doc.fontSize(size);return this;}
 setDrawColor(...args){this.drawColor=pdfkitColor(args);return this;}
 setFillColor(...args){this.fillColor=pdfkitColor(args);return this;}
 setTextColor(...args){this.textColor=pdfkitColor(args);return this;}
 setLineWidth(width){this.lineWidth=width;return this;}
 setLineDashPattern(pattern=[],phase=0){this.dashes=pattern;this.phase=phase;return this;}
 getTextWidth(text){return this.doc.widthOfString(String(text))/PDFKIT_PT;}
 splitTextToSize(value,width){const lines=[];for(const paragraph of String(value).split('\n')){let line='';for(const word of paragraph.split(/\s+/)){const trial=line?line+' '+word:word;if(line&&this.getTextWidth(trial)>width){lines.push(line);line='';}let rest=word;if(this.getTextWidth(rest)>width){if(line){lines.push(line);line='';}let segment='';for(const char of rest){if(segment&&this.getTextWidth(segment+char)>width){lines.push(segment);segment='';}segment+=char;}line=segment;}else line=line?line+' '+word:word;}lines.push(line);}return lines;}
 text(value,x,y,options={}){const values=Array.isArray(value)?value:[String(value)],d=this.doc;d.save();d.fillColor(this.textColor);d.translate(x*PDFKIT_PT,y*PDFKIT_PT);if(options.angle)d.rotate(-options.angle);for(let i=0;i<values.length;i++){const text=String(values[i]),width=d.widthOfString(text),xx=options.align==='center'?-width/2:options.align==='right'?-width:0;d.text(text,xx,i*this.fontSize*(options.lineHeightFactor||1.15),{lineBreak:false,baseline:'alphabetic'});}d.restore();return this;}
 paint(style='S'){const d=this.doc;d.lineWidth(this.lineWidth*PDFKIT_PT).strokeColor(this.drawColor).fillColor(this.fillColor);if(this.dashes.length)d.dash(this.dashes[0]*PDFKIT_PT,{space:(this.dashes[1]??this.dashes[0])*PDFKIT_PT,phase:this.phase*PDFKIT_PT});else d.undash();if(style==='F')d.fill();else if(style==='FD'||style==='DF')d.fillAndStroke();else d.stroke();return this;}
 line(x1,y1,x2,y2){this.doc.moveTo(x1*PDFKIT_PT,y1*PDFKIT_PT).lineTo(x2*PDFKIT_PT,y2*PDFKIT_PT);return this.paint();}
 rect(x,y,w,h,style){this.doc.rect(x*PDFKIT_PT,y*PDFKIT_PT,w*PDFKIT_PT,h*PDFKIT_PT);return this.paint(style);}
 roundedRect(x,y,w,h,rx,_ry,style){this.doc.roundedRect(x*PDFKIT_PT,y*PDFKIT_PT,w*PDFKIT_PT,h*PDFKIT_PT,rx*PDFKIT_PT);return this.paint(style);}
 circle(x,y,r,style){this.doc.circle(x*PDFKIT_PT,y*PDFKIT_PT,r*PDFKIT_PT);return this.paint(style);}
 triangle(x1,y1,x2,y2,x3,y3,style){this.doc.moveTo(x1*PDFKIT_PT,y1*PDFKIT_PT).lineTo(x2*PDFKIT_PT,y2*PDFKIT_PT).lineTo(x3*PDFKIT_PT,y3*PDFKIT_PT).closePath();return this.paint(style);}
 link(x,y,w,h,options){const bounds=[x,y,w,h].map(v=>v*PDFKIT_PT);if(options.url)this.doc.link(...bounds,options.url);else if(options.pageNumber)this.doc.goTo(...bounds,'sheet-'+options.pageNumber);return this;}
 async addImage(image,_format,x,y,width,height){
  if(this.failure)throw this.failure;let data;
  if(image.toBlob){const blob=await new Promise((resolve,reject)=>image.toBlob(value=>value?resolve(value):reject(Error('PNG encoding failed')),'image/png'));data=new Uint8Array(await blob.arrayBuffer());}
  else if(image instanceof Uint8Array)data=image;
  else if(image.data)data=globalThis.KartenkundePDFKit.encodeRGBA(image);
  else throw Error('PDFKit expects a canvas or encoded PNG bytes');
  // Binary input avoids PDFKit's path/data-URL image cache retaining all source images.
  this.doc.image(data,x*PDFKIT_PT,y*PDFKIT_PT,{width:width*PDFKIT_PT,height:height*PDFKIT_PT});await this.flushOutput();return this;
 }
 async output(type='blob'){if(!this.ended){this.ended=true;this.doc.end();}const blob=await this.finished;if(type==='blob')return blob;if(type==='arraybuffer')return blob.arrayBuffer();if(type==='datauristring'){if(blob.size>32*1024*1024)throw Error('Large PDFs must use binary output');return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});}throw Error('Unsupported PDF output: '+type);}
 async save(name,{signal}={}){const blob=await this.output('blob');if(signal?.aborted)throw new DOMException('PDF export cancelled','AbortError');const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>{URL.revokeObjectURL(url);void this.cleanup();},60000);return this;}
 dispose(reason=new DOMException('PDF export cancelled','AbortError')){this.failure=reason;this.parts=[];this.pendingChunks=[];this.ended=true;this.rejectOutput?.(reason);void this.cleanup();}
}
