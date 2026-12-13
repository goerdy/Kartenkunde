import {getLanguage,t} from './i18n.js';
const words={
 de:{title:'PDF wird erzeugt',wait:'Bitte diese Seite geöffnet lassen. Die Dauer hängt von der Internetverbindung und der Leistung des verwendeten Computers ab. Große Karten können mehrere Minuten benötigen.',work:'Fortschritt nach abgeschlossenen Arbeitsschritten, keine Zeitprognose.',worksheets:'Übungsblätter vorbereiten',grid:'UTMREF-Gitter, Koordinaten und Beschriftung zeichnen',sheetReady:'Kartenblatt fertig',render:'Kartendaten laden und Druckbild berechnen',embed:'Druckbild komprimieren und in die PDF schreiben',embedded:'Druckbild eingebettet',section:'Kartenausschnitt {done} von {total}',finalize:'PDF-Datei fertigstellen und Download vorbereiten',prepare:'Export vorbereiten',cancelled:'Abbruch läuft …',meta:'{paper} · {orientation} · {pages} PDF-Seiten · {maps} Kartenblätter · {dpi} dpi · 1:{scale}',step1:'Export vorbereiten',step2:'Übersichtskarte laden',step3:'Karten erstellen',step4:'Fertigstellen',counter:'Kartenblatt {page}/{pages} · Kartenausschnitt {section}/{sections}',log:'Verarbeitungsschritte',elapsed:'Vergangene Zeit'},
 en:{title:'Creating PDF',wait:'Keep this page open. Duration depends on your internet connection and computer performance. Large maps may take several minutes.',work:'Progress reflects completed work, not estimated time.',worksheets:'Preparing exercise pages',grid:'Drawing UTMREF grid, coordinates and labels',sheetReady:'Map sheet complete',render:'Loading map data and rendering print image',embed:'Compressing image and writing it to the PDF',embedded:'Print image embedded',section:'Map section {done} of {total}',finalize:'Finalizing PDF and preparing download',prepare:'Preparing export',cancelled:'Cancelling …',meta:'{paper} · {orientation} · {pages} PDF pages · {maps} map sheets · {dpi} dpi · 1:{scale}',step1:'Prepare export',step2:'Load overview map',step3:'Create maps',step4:'Finalize',counter:'Map sheet {page}/{pages} · Map section {section}/{sections}',log:'Processing steps',elapsed:'Elapsed time'},
 fr:{title:'Création du PDF',wait:'Gardez cette page ouverte. La durée dépend de votre connexion Internet et des performances de votre ordinateur. Les grandes cartes peuvent prendre plusieurs minutes.',work:'Progression selon le travail terminé, sans estimation du temps restant.',worksheets:'Préparation des exercices',grid:'Dessin de la grille UTMREF, des coordonnées et des libellés',sheetReady:'Feuille terminée',render:'Chargement des données et calcul de la carte',embed:'Compression et écriture de l’image dans le PDF',embedded:'Image intégrée',section:'Section {done} sur {total}',finalize:'Finalisation du PDF et préparation du téléchargement',prepare:'Préparation de l’export',cancelled:'Annulation en cours …',meta:'{paper} · {orientation} · {pages} pages PDF · {maps} cartes · {dpi} dpi · 1:{scale}',step1:'Préparer l’export',step2:'Charger la carte générale',step3:'Créer les cartes',step4:'Finaliser',counter:'Carte {page}/{pages} · Section {section}/{sections}',log:'Étapes du traitement',elapsed:'Temps écoulé'}
};
export function exportText(key,values={}){return (words[getLanguage()]?.[key]||words.de[key]||key).replace(/\{(\w+)\}/g,(_,name)=>values[name]??'');}
export function openExportOverlay(plan,pages,onCancel){
 const previous=document.activeElement,dialog=document.createElement('dialog');dialog.className='export-overlay';
 // All dynamic content is assigned through textContent, including user-supplied atlas titles.
 dialog.innerHTML='<div class="export-panel"><p class="export-kicker">KARTENKUNDE.app</p><h2 id="exportOverlayTitle"></h2><p class="export-meta"></p><p class="export-wait"></p><div class="export-meter"><progress max="100" value="0"></progress><strong>0 %</strong></div><p class="export-work"></p><ol class="export-steps"></ol><p class="export-elapsed"></p><button type="button" class="quiet"></button></div>';
 dialog.setAttribute('aria-labelledby','exportOverlayTitle');dialog.querySelector('h2').textContent=exportText('title');
 dialog.querySelector('.export-meta').textContent=exportText('meta',{paper:plan.paperName||document.getElementById('paper').value,orientation:t(plan.landscape?'landscape':'portrait'),pages,maps:plan.sheets.length,dpi:plan.dpi,scale:plan.scale.toLocaleString(getLanguage())});
 for(const [selector,key]of [['.export-wait','wait'],['.export-work','work']])dialog.querySelector(selector).textContent=exportText(key);
 const steps=dialog.querySelector('ol');steps.setAttribute('aria-label',exportText('log'));
 for(let i=1;i<=4;i++){const item=document.createElement('li'),label=document.createElement('strong'),detail=document.createElement('span');label.textContent=exportText('step'+i);detail.className='export-step-detail';item.append(label,detail);steps.append(item);}
 steps.setAttribute('aria-live','polite');
 let stage=0;
 const button=dialog.querySelector('button');button.textContent=t('cancel');let cancelling=false;
 const cancel=()=>{if(cancelling)return;cancelling=true;button.disabled=true;button.textContent=exportText('cancelled');update(value,100,exportText('cancelled'));onCancel();};
 button.onclick=cancel;dialog.addEventListener('cancel',event=>{event.preventDefault();cancel();});
 const preventLeave=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',preventLeave);
 document.body.append(dialog);dialog.showModal();const started=performance.now();let value=0;
 const clock=()=>{const seconds=Math.floor((performance.now()-started)/1000);dialog.querySelector('.export-elapsed').textContent=`${exportText('elapsed')}: ${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;};clock();const timer=setInterval(clock,1000);
 function update(done,total,message,detail={}){
  value=Math.max(value,Math.min(100,total?done/total*100:0));dialog.querySelector('progress').value=value;dialog.querySelector('.export-meter strong').textContent=`${Math.floor(value)} %`;
  if(detail.stage)stage={prepare:0,overview:1,maps:2,finalize:3}[detail.stage]??stage;
  [...steps.children].forEach((item,index)=>{item.classList.toggle('active',index===stage);item.classList.toggle('complete',index<stage||value===100);if(index===stage)item.setAttribute('aria-current','step');else item.removeAttribute('aria-current');});
  const active=steps.children[stage].querySelector('span');
  const counter=detail.page?exportText('counter',{page:detail.page,pages:plan.sheets.length,section:detail.section||1,sections:detail.sections||1}):'';
  active.textContent=cancelling?exportText('cancelled'):[counter,message].filter(Boolean).join(' · ');
 }
 update(0,100,exportText('prepare'));
 return {update,close(){clearInterval(timer);window.removeEventListener('beforeunload',preventLeave);dialog.close();dialog.remove();previous?.focus();}};
}
