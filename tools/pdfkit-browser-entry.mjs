import {PDFDocument,registerStdFonts} from 'pdfkit';
import Helvetica from 'pdfkit/standard-fonts/Helvetica';
import HelveticaBold from 'pdfkit/standard-fonts/HelveticaBold';
import HelveticaOblique from 'pdfkit/standard-fonts/HelveticaOblique';
import HelveticaBoldOblique from 'pdfkit/standard-fonts/HelveticaBoldOblique';
registerStdFonts(Helvetica,HelveticaBold,HelveticaOblique,HelveticaBoldOblique);
export {PDFDocument};
import {zlibSync} from 'fflate';
// Small raw-RGBA encoder used by deterministic tests and callers without a canvas.
export function encodeRGBA({width,height,data}){
 const raw=new Uint8Array(height*(width*4+1));for(let y=0;y<height;y++)raw.set(data.subarray(y*width*4,(y+1)*width*4),y*(width*4+1)+1);
 const block=(name,bytes)=>{const a=new Uint8Array(bytes.length+12),v=new DataView(a.buffer);v.setUint32(0,bytes.length);a.set(new TextEncoder().encode(name),4);a.set(bytes,8);let crc=-1;for(let i=4;i<a.length-4;i++){crc^=a[i];for(let b=0;b<8;b++)crc=crc>>>1^((crc&1)?0xedb88320:0);}v.setUint32(a.length-4,(crc^-1)>>>0);return a;};
 const header=new Uint8Array(13),view=new DataView(header.buffer);view.setUint32(0,width);view.setUint32(4,height);header[8]=8;header[9]=6;
 const chunks=[new Uint8Array([137,80,78,71,13,10,26,10]),block('IHDR',header),block('IDAT',zlibSync(raw,{level:1})),block('IEND',new Uint8Array())],out=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}
