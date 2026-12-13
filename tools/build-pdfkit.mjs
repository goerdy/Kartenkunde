import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
await build({entryPoints:['tools/pdfkit-browser-entry.mjs'],bundle:true,format:'iife',globalName:'KartenkundePDFKit',platform:'browser',define:{'import.meta.url':'__kartenkundePDFKitURL'},banner:{js:'var __kartenkundePDFKitURL=document.currentScript.src;'},target:'es2022',minify:true,legalComments:'eof',outfile:'vendor/pdfkit.js'});
const integrity='sha384-'+createHash('sha384').update(await readFile('vendor/pdfkit.js')).digest('base64');
const file='src/libraries.js';let source=await readFile(file,'utf8');const start=source.indexOf(' {\n  "file": "jspdf.js"');
if(start>=0)source=source.slice(0,start)+JSON.stringify({file:'pdfkit.js',url:'https://kartenkunde.app/vendor/pdfkit.js',integrity},null,2)+'\n];\n';
else source=source.replace(/("file": "pdfkit.js",[\s\S]*?"integrity": ")[^"]+/,`$1${integrity}`);
await writeFile(file,source);
