import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {PDFDocument,encodeRGBA} from '../tools/pdfkit-browser-entry.mjs';
import {PDFKitAdapter} from '../src/pdfkit-adapter.js';
globalThis.KartenkundePDFKit={PDFDocument,encodeRGBA};
test('PDFKit output is parsed by Poppler with ISO paper, German text, vector calibration and forward destinations',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'kartenkunde-pdfkit-check-'));
 try{
 const pdf=new PDFKitAdapter({format:[594,841],orientation:'landscape',compress:false});pdf.setProperties({title:'ÄÖÜ ß – PDFKit Prüfung'});pdf.setFont('helvetica','bold');pdf.setFontSize(12);pdf.text('ÄÖÜ ß – Maßstab 1:50.000',16,20);pdf.line(16,30,116,30);pdf.link(16,35,30,10,{pageNumber:2});pdf.text('Weiter zu Blatt 2',16,42);pdf.addPage([594,841],'landscape');await pdf.addImage(encodeRGBA({width:2,height:2,data:new Uint8Array(16).fill(255)}),'PNG',16,16,100,100);pdf.text('32U KA 1234 5678',16,130);pdf.link(16,135,80,10,{url:'https://kartenkunde.app/'});
 const bytes=new Uint8Array(await pdf.output('arraybuffer')),file=join(dir,'test.pdf');await writeFile(file,bytes);
 const info=execFileSync('pdfinfo',['-box',file],{encoding:'utf8'}),text=execFileSync('pdftotext',['-layout',file,'-'],{encoding:'utf8'}),dests=execFileSync('pdfinfo',['-dests',file],{encoding:'utf8'}),raw=new TextDecoder('latin1').decode(bytes);
 assert.match(info,/Pages:\s+2/);assert.match(info,/Producer:\s+PDFKit/);assert.match(info,/Page size:\s+2383\.94 x 1683\.78 pts \(A1\)/);assert.match(text,/ÄÖÜ ß/);assert.match(text,/32U KA 1234 5678/);assert.match(dests,/sheet-2/);assert.match(raw,/45\.354331 85\.03937 m\n328\.818898 85\.03937 l/);assert.match(raw,/\/Subtype \/Image/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('PDFKit finalization is idempotent and cancellation rejects pending output',async()=>{
 const pdf=new PDFKitAdapter();pdf.text('Test',16,20);const first=await pdf.output('blob'),second=await pdf.output('blob');assert.strictEqual(first,second);assert.ok(first.size>500);
 const cancelled=new PDFKitAdapter();cancelled.dispose();await assert.rejects(cancelled.output('blob'),{name:'AbortError'});
});
