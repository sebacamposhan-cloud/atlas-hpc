import {createSpatialSelector} from './lastplanner-spatial.mjs';
import {createMarking} from './marking.mjs';
import {createMarkingOverlay,datosExportacion,altoRotulo,dibujarRotulo,paginasProyecto} from './marking-overlay.mjs';
import {enlacePiso,filtroLevantamiento} from './levantamiento.mjs';
import {createProtocolPlan} from './protocolos-plano.mjs';
import {createPuertas} from './puertas.mjs';
import {markingItems} from './marking-model.mjs';
import {iniciarCapaAvance} from './avance.mjs';
import './cielos-lamina.mjs';
import {loadCeilingSheets,renderCeilingRoom} from './cielos-unificados.mjs';
// Malla del plano unificado de Cielos del piso (pisos.js, «cielosUnificado»); los pisos sin ella usan sus láminas.
let mapaCielos=null;if(nivel.cielosUnificado?.mapa)import('./'+nivel.cielosUnificado.mapa).then(m=>{mapaCielos=Object.values(m).find(v=>v&&v.tilePath)||null;}).catch(()=>{});
import {renderPlanLegend} from './plan-legend.mjs';
import {createObservaciones,iniciarCapaObservaciones,cargarObservaciones} from './observaciones.mjs';
import {createRombo,romboSVG} from './rombo.mjs';
import {createLastPlanner,iniciarCapaLastPlanner} from './lastplanner.mjs';
import {createProtocolosRecinto} from './protocolos-recinto.mjs';
import {createDiamondCatalog,diamondBox} from './diamonds.mjs';
import {createAssistant} from './assistant.mjs';
import {createDisciplines} from './disciplines.mjs';
import {createWorkspace} from './workspace.mjs';
import {createNavegacion} from './navegacion.mjs';
import {consultaPiso} from './navegacion-model.mjs';
import {createTareas} from './jerarquia-ui.mjs';
import {perfilActual} from './jerarquia-store.mjs';
import {iniciarCadenaMetas} from './cadena-metas.mjs';
import {matchesLayers,tonoOscuro,OPACIDAD_FILTRO} from './layers.mjs';
import {prepareViewer,setDrawingMap,footprint,footprintPath,hitRoomCandidates,updateFootprint,mapView,flushView,updateTiles,exportMapURL,mapa,overlays,showOverlay,capasDibujo,mostrarCapa} from './viewer.mjs';
import {roomAliases} from './geometry-authority.mjs';
import {nivel,archivo,pisos,datos,prefijo,MARCA,obra} from './level.mjs';
import {asignarSectores,conCapaSectores} from './sectores-model.mjs';
import {quitarObraComplementaria} from './obra-complementaria.mjs';
import {informeFiltro,nombreArchivo,areaRecinto,COLOR_RETORNO} from './filtro-exportar.mjs';
import {libroInforme,MIME_XLSX,nombreXlsx} from './excel-informe.mjs';
import {firmante} from './firma.mjs';
import {localAPI,ensureDocumentGeometry,renderRegion,diamondURL,backup,restore,excel,roomPDF,loadVendor,downloadBlob,downloadRecovery} from './web-store.mjs';
import {loadRuntime,decodeRuntime} from './runtime-loader.mjs';
import {combinarContornos} from './contornos-nube.mjs';
import {startPan,panView,startPinch,pinchView} from './gestures.mjs';
import './offline.mjs';
import {conectarAsa,restaurarAnchos} from './panel-ajustable.mjs';
import {hojaConAlturas} from './hoja-alturas.mjs';
import {alCambiarDispositivo} from './dispositivo.mjs';
'use strict';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let spatial,spatialSnapshot,spatialScale;
// Libreta de la jerarquía de obra. volverAlPlano: el selector de superficies vuelve al plano y no al panel de Last Planner.
let tareas,tareasEscucha=false,volverAlPlano=false;
let nav,navRetomada=false,marking,markingOverlay,protocolPlan,puertas,ui,disciplines,assistant,diamondCatalog,observaciones,romboAvance,lastplanner,protocolosRecinto,protocolosAbiertos=false,avanceCapa=false,obsCapa=false,lpCapa=false,showDiamonds=false;let undoGeometry=[],redoGeometry=[];
function rememberGeometry(){undoGeometry.push(structuredClone(edit));if(undoGeometry.length>100)undoGeometry.shift();redoGeometry=[];}

let atlas,aliases=new Map(),data,doc,selected=null,results=[],filtered=false,view=[0,0,3971,2384],previousView=null,isolation=false,edit=null,drag=null,searchTimer,querySerial=0;
const pointers=new Map();let pinch=null;let worldCache=new WeakMap();
let roomById=new Map(),canonicalRooms=null;
const ns='http://www.w3.org/2000/svg',palette=['#07848b','#bf8c38','#7d65b5','#cd6c67','#588e5a','#4e82b8','#aa7594'];
const toast=s=>{ $('toast').textContent=s;$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',5500);};
async function api(url,options){const result=await localAPI(url,options);if(options?.method==='PATCH'){roomById.set(result.id,result);canonicalRooms=null;worldCache=new WeakMap();}return result;}
function params(){return new URLSearchParams({q:$('search').value,asepsis:$('asepsis').value,material:$('material').value,pending:$('pending').checked,geometry:$('geometryOnly').checked});}
function modal(html,labelId){
  const dialog=$('modal');
  $('modalBody').innerHTML=html;
  if(labelId)dialog.setAttribute('aria-labelledby',labelId);
  else dialog.removeAttribute('aria-labelledby');
  if(!dialog.open)dialog.showModal();
}
function fullView(){return atlas.scope.view.slice();}
function world(r){if(worldCache.has(r))return worldCache.get(r);const t=atlas.tiles.find(t=>t.id===r.document_id),[x,y]=t.offset,shift=p=>[p[0]+x,p[1]+y],w={...r,position:shift(r.position),polygon:r.polygon?.map(shift),holes:r.holes?.map(h=>h.map(shift))};worldCache.set(r,w);return w;}
function inScope(r){const p=world(r).position,[x,y,w,h]=atlas.scope.bounds;return p[0]>=x&&p[0]<=x+w&&p[1]>=y&&p[1]<=y+h;}
function uniqueRooms(rooms){if(rooms===data.rooms&&canonicalRooms)return canonicalRooms;const all=rooms===data.rooms,seen=new Set();const unique=rooms.filter(inScope).map(r=>roomById.get(aliases.get(r.id)||r.id)).filter(r=>{if(!r||seen.has(r.id))return false;seen.add(r.id);return true;});if(all)canonicalRooms=unique;return unique;}
function mountAtlas(){const [sx,sy,sw,sh]=atlas.scope.view;let defs=$('svg').querySelector('defs');if(!defs){defs=document.createElementNS(ns,'defs');$('svg').prepend(defs);}defs.innerHTML=`<clipPath id="scopeClip"><rect x="${sx}" y="${sy}" width="${sw}" height="${sh}"/></clipPath><pattern id="source-cie214" patternUnits="userSpaceOnUse" width="22.677" height="11.338"><image href="assets/layer-colors/cie-214.png" width="22.677" height="11.338" preserveAspectRatio="none"/></pattern>`;['background','detailImage','polygons','labels','selectionHighlight','markingOverlay'].forEach(id=>$(id).setAttribute('clip-path','url(#scopeClip)'));}
function setView(v){view=v;mapView(v);}
function bounds(r,pad=35){const f=footprint(r.id);r=world(r);const pts=f?f.rings.flatMap(p=>p.polygon):r.polygon||[[r.position[0]-65,r.position[1]-65],[r.position[0]+65,r.position[1]+65]];let xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);return [Math.min(...xs)-pad,Math.min(...ys)-pad,Math.max(...xs)-Math.min(...xs)+2*pad,Math.max(...ys)-Math.min(...ys)+2*pad];}
function loadDetail(){updateTiles();}
function path(r){const ring=p=>'M'+p.map(v=>v.join(',')).join('L')+'Z';return ring(r.polygon)+(r.holes||[]).map(ring).join('');}
function group(r){const by=$('colorBy').value;if(by==='asepsis')return r.asepsis.join(' / ')||'Sin clasificación documentada';if(by==='status')return r.status;if(by==='walls')return [...new Set(r.finishes.filter(f=>f.field.startsWith('M')).map(f=>f.code))].join(' / ');if(by==='PAV'||by==='CIE')return r.finishes.find(f=>f.field===by)?.code||'Sin información';return 'Recintos';}
function color(){return '#49575d';}
function render(){if(!data||!doc)return;document.body.classList.toggle('conSimbologia',conSimbologia()||!!ui?.enabled?.());const rooms=uniqueRooms(data.rooms),ids=new Set(results.map(r=>r.id)),conRetorno=!!(ui?.verRetornos?.()&&retornosRecintos);let shapes=[],labels=[];for(const r of rooms){const active=selected?.id===r.id,match=ids.has(r.id),dim=(isolation&&!active)||(filtered&&!match);const appearance=(ceilingView&&!ui?.enabled?.())||marking?.active()?null:ui?.appearance(r),fill=appearance?.fill;
 // Con un filtro, lo que no cumple queda lavado en gris claro y lo filtrado se pinta fuerte con borde de su tono.
 const lavar=filtered&&!match&&!isolation&&!marking?.active()&&!(conRetorno&&retornosRecintos.has(r.id)),borde=!dim&&fill?appearance.borde:null;{const d=footprintPath(r.id);if(d)shapes.push(`<path class="roomshape${borde?' fuerte':''}" data-geometry-quality="${esc(footprint(r.id)?.quality)}" data-id="${esc(r.id)}" d="${d}" fill="${lavar?'#fff':fill||'#425158'}" fill-opacity="${lavar?.62:!dim&&fill?appearance.opacity:!marking?.active()&&!dim&&filtered?.16:0}" stroke="${borde||'#111'}" stroke-opacity="${borde?1:dim?.2:.6}" style="mix-blend-mode:${lavar?'normal':appearance?.blend||'normal'}" fill-rule="evenodd"><title>${esc(r.code+' · '+r.name)}</title></path>`);}if(!dim&&($('layerCodes').checked||$('layerNames').checked)){const w=world(r);labels.push(`<text class="roomLabel" x="${w.position[0]}" y="${w.position[1]-14}" text-anchor="middle">${esc(($('layerCodes').checked?r.code:'')+($('layerNames').checked?' '+r.name:''))}</text>`);}}
if(conRetorno)for(const r of rooms){if(!retornosRecintos.has(r.id))continue;const d=footprintPath(r.id);if(d)labels.unshift(`<path class="retornoContorno" d="${d}" fill="none" stroke="${COLOR_RETORNO}" stroke-width="5" vector-effect="non-scaling-stroke" pointer-events="none"><title>${esc(r.code)} · con retorno</title></path>`);}
if(showDiamonds&&!edit)for(const r of rooms){const box=diamondBox(r,atlas);if(box)labels.push(`<rect class="diamondHit" data-diamond-id="${esc(r.id)}" x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" tabindex="0" role="button" aria-label="Abrir rombo ${esc(r.code)}"><title>Rombo ${esc(r.code)} · selección documental, no contorno</title></rect>`);}
syncPaths(shapes);$('labels').innerHTML=labels.join('');const selectedPath=selected&&footprintPath(selected.id);$('selectionHighlight').innerHTML=selectedPath?`<path class="selectionHalo" d="${selectedPath}"/><path class="selectionOutline" d="${selectedPath}"/>`:'';$('selectedRoomBadge').hidden=!selected;$('selectedRoomBadge').textContent=selected?'Seleccionado · '+selected.code:'';$('background').style.opacity=isolation?'.35':'1';$('detailImage').style.opacity=$('background').style.opacity;$('background').style.display=$('layerOriginal').checked?'':'none';$('detailImage').style.display=$('layerOriginal').checked?'':'none';$('emptyState').hidden=!(filtered&&!results.length&&!retornosVisibles());$('isolate').disabled=!selected;$('back').hidden=!isolation;$('backResults').hidden=!(selected&&filtered);$('coverage').textContent=`${rooms.length} recintos · ${rooms.filter(r=>footprint(r.id)).length} superficies seleccionables`;$('colorLegend').textContent='Toca el interior de un recinto para abrir su ficha.';ui?.legend();renderEdit();markingOverlay?.render();spatial?.render();lastplanner?.renderOverlay?.();}
function changeDoc(id,fit=true){doc=data.documents.find(d=>d.id===id);$('document').value=id;$('planTitle').textContent=nivel.nombre;$('revision').textContent=atlas.scope.name;if(fit)setView(fullView(),false);render();}
function listResults(){ $('count').textContent=`${results.length} resultados`;$('scopeSummary').textContent=filtered?'Dentro de '+atlas.scope.name:'Toca cualquier punto del recinto';$('results').innerHTML=results.map(r=>`<button class="result ${selected?.id===r.id?'active':''}" data-id="${esc(r.id)}"><strong>${esc(r.code)}</strong><span>${esc(r.name)}</span><small>${esc(nivel.corto)} · Sector ${esc(r.sector)} · ${footprint(r.id)?'Selección por superficie':'Revisar superficie'}${r.status==='Validado'?' · Validado':''}</small></button>`).join('');}
async function runSearch(){const serial=++querySerial;try{const r=await api('/api/search?'+params());if(serial!==querySerial)return;results=uniqueRooms(r.rooms).filter(r=>matchesLayers(r,ui?.filters()||{}));filtered=!!(Object.values(ui?.filters()||{}).some(v=>v.length)||$('search').value||$('asepsis').value||$('material').value||$('pending').checked||$('geometryOnly').checked);if(filtered&&selected&&!results.some(room=>room.id===selected.id)){selected=null;document.body.classList.add('hideRight');}if(filtered&&results.length>1){selected=null;isolation=false;if(!ui?.conservarVista?.()&&!ui?.filtersOpen())setView(fullView());document.body.classList.add('hideRight');}listResults();render();ui?.refresh();// Con un solo resultado o su código exacto se va a ese recinto. En celular y tablet solo se ilumina: el menú ocuparía toda la pantalla.
const conEnter=pedidoEnter;pedidoEnter=false;if(filtered&&!ui?.filtersOpen()){const codigo=$('search').value.trim(),hallado=results.length===1?results[0]:results.find(r=>r.code===codigo);if(hallado){const abrir=!fichaCompleta();selectRoom(hallado.id,true,{abrir});if(!abrir&&selected?.id===hallado.id){recintoFicha=hallado.id;document.body.classList.add('fichaMinima');}}else if(conEnter&&fichaCompleta()&&$('search').value.trim()){if(results.length)nav?.listaRecintos(results,id=>selectRoom(id,true,{abrir:false}));else toast('Ningún recinto coincide con «'+$('search').value.trim()+'».');}} }catch(e){pedidoEnter=false;toast(e.message);}}
// Enter en la búsqueda de arriba: en terreno, varios resultados se listan en la hoja (sin el panel de oficina).
let pedidoEnter=false;addEventListener('atlas-buscar-enter',()=>{pedidoEnter=true;});
function markResultActive(){for(const el of $('results').querySelectorAll('.active'))el.classList.remove('active');if(selected)$('results').querySelector('[data-id="'+selected.id+'"]')?.classList.add('active');}
// abrir: false ilumina el recinto y lo centra sin abrir su menú; se abre al tocarlo.
async function selectRoom(id,center=true,{abrir=true}={}){if(tareas?.marcando()){tareas.tocar(roomById.get(aliases.get(id)||id));return;}if(spatial?.active()){const r=roomById.get(aliases.get(id)||id);if(r)spatial.choose(r.id,{x:world(r).position[0],y:world(r).position[1]});return;}if(marking?.active()){const r=roomById.get(aliases.get(id)||id);if(r&&center)setView(bounds(r,100));return;}if(edit){toast('Guarda o cancela la edición de geometría antes de cambiar de recinto.');return;}selected=data.rooms.find(r=>r.id===id);if(!selected)return;nav?.cerrarRueda();nav?.cerrarHoja();ui?.closeFilters();isolation=false;previousView=null;if(selected.document_id!==doc.id){doc=data.documents.find(d=>d.id===selected.document_id);$('document').value=doc.id;}document.body.classList.add('hideLeft');if(abrir){document.body.classList.remove('hideRight');if(fichaCompleta()){fichaAbiertaEn=performance.now();hojaFicha?.fijar('media');}document.body.classList.remove('fichaMinima');}if(center)setView(vistaEn(bounds(selected,100)));render();markResultActive();renderDetail();}
// Terreno (celular y tablet vertical): la ficha sube desde abajo, a media pantalla con el plano arriba, y se arrastra a
// pantalla completa. Escritorio y tablet horizontal: la ficha a media pantalla a la derecha (dispositivo.mjs).
const fichaCompleta=()=>document.body.classList.contains('terreno');
// Parte del plano que queda a la vista: sin la ficha (abajo en terreno, a la derecha en escritorio), su franja ni las hojas
// de abajo. Un panel que tapa todo el plano no cuenta.
function zonaVisible(){const svgR=$('svg').getBoundingClientRect();let l=svgR.left,t=svgR.top,r=svgR.right,b=svgR.bottom;
 for(const el of [document.querySelector('aside.right'),$('fichaBarra'),$('markingPanel'),$('hojaFuncion'),$('planFilters')]){if(!el||!el.offsetWidth||getComputedStyle(el).display==='none'||getComputedStyle(el).visibility==='hidden')continue;const p=el.getBoundingClientRect();
  const ancho=p.left<=l+24&&p.right>=r-24,alto=p.top<=t+24&&p.bottom>=b-24;if(ancho&&alto)continue;
  if(ancho&&p.top>t&&p.top<b)b=Math.min(b,p.top);else if(alto&&p.left>l&&p.left<r)r=Math.min(r,p.left);}
 return {svg:svgR,l,t,r,b};}
// Vista que deja el cuadro del recinto al centro de la parte visible del plano (el plano usa viewBox con «meet»).
function vistaEn(box){const z=zonaVisible(),W=z.svg.width,H=z.svg.height,w=z.r-z.l,h=z.b-z.t;if(!W||!H||w<80||h<80)return box;
 const s=Math.min(w/box[2],h/box[3]),cx=box[0]+box[2]/2,cy=box[1]+box[3]/2,ox=z.l-z.svg.left+w/2,oy=z.t-z.svg.top+h/2;return [cx-ox/s,cy-oy/s,W/s,H/s];}
// Si el recinto elegido quedó debajo de la ficha o de una hoja (al abrirla, arrastrarla o girar la tablet), se vuelve a centrar.
function asegurarVisible(forzar=false){if(!selected||document.body.classList.contains('floorHome'))return;const halo=$('selectionHighlight')?.getBoundingClientRect(),z=zonaVisible();
 const dentro=halo&&halo.width&&halo.left+halo.width/2>z.l+20&&halo.left+halo.width/2<z.r-20&&halo.top+halo.height/2>z.t+20&&halo.top+halo.height/2<z.b-20;if(forzar||!dentro)setView(vistaEn(bounds(selected,100)));}
let encuadreEspera=0;const reencuadrar=(forzar=false)=>{clearTimeout(encuadreEspera);encuadreEspera=setTimeout(()=>requestAnimationFrame(()=>asegurarVisible(forzar)),200);};
let hojaFicha=null;
function prepararHojaFicha(){const aside=document.querySelector('aside.right');if(!aside||hojaFicha)return;
 hojaFicha=hojaConAlturas(aside,{alturas:{media:a=>a*(innerWidth>=700?.5:.6),completa:a=>a},inicial:'media',activa:fichaCompleta,alBajar:()=>{minimizarFicha();reencuadrar();},etiqueta:'Ficha del recinto: arrastra hacia arriba para verla completa o hacia abajo para volver al plano'});
 addEventListener('atlas-hoja-altura',()=>reencuadrar());
 // Al girar la tablet cambia el modo (escritorio o terreno): la ficha toma su forma nueva y el recinto se vuelve a centrar.
 alCambiarDispositivo(()=>{if(fichaCompleta()&&!document.body.classList.contains('hideRight'))hojaFicha.fijar(hojaFicha.actual()||'media');else if(!fichaCompleta())hojaFicha.soltar();reencuadrar(true);});
 addEventListener('orientationchange',()=>reencuadrar(true));}
prepararHojaFicha();
// A pantalla completa, el mismo toque que eligió el recinto no debe pulsar lo que aparece bajo el dedo en la ficha.
let fichaAbiertaEn=0;
function minimizarFicha(){if(fichaCompleta()&&!document.body.classList.contains('hideRight'))document.body.classList.add('fichaMinima');}
// «Ver en el plano» desde la ficha a pantalla completa: muestra el plano y deja la barra para volver a ese recinto.
function verEnPlano(mostrar){const completa=fichaCompleta()&&!document.body.classList.contains('hideRight')&&selected;mostrar();if(completa)document.body.classList.add('fichaMinima');}
function abrirDesdeBarra(){const id=recintoFicha;document.body.classList.remove('fichaMinima');if(id&&selected?.id!==id)selectRoom(id,false);else{document.body.classList.remove('hideRight');hojaFicha?.fijar('media');}reencuadrar();}
let recintoFicha=null;
// Celular: el primer toque en el plano ilumina el recinto y deja abajo la franja con su nombre, código, avance y «Abrir
// rombo»; el segundo toque (en el mismo recinto o en la franja) abre la ficha. Tocar fuera del recinto lo suelta.
// En escritorio la ficha se abre al primer clic, a media pantalla, como antes.
function tocarRecinto(id){if(ceilingView){selectRoom(id,false);reencuadrar();return;}if(!fichaCompleta()){selectRoom(id,false);return;}if(selected?.id===id&&document.body.classList.contains('fichaMinima')){abrirDesdeBarra();return;}selectRoom(id,false);if(selected?.id===id){recintoFicha=id;document.body.classList.add('fichaMinima');}}
function soltarRecinto(){if(!fichaCompleta()||!document.body.classList.contains('fichaMinima')||!selected)return;document.body.classList.remove('fichaMinima');document.body.classList.add('hideRight');selected=null;recintoFicha=null;render();}
// Rombo de la ficha con su panel de avance (bajo el nombre) y el bloque de protocolos previos.
function fichaRombo(r){if($('romboEvidence'))romboAvance?.ficha($('romboEvidence'),r,{alGuardar:()=>render(),panel:$('avanceRecinto'),previos:$('protocolosPrevios')});}
function clearArchitectureSelection(code){
  selected=null;isolation=false;previousView=null;
  render();markResultActive();
  $('detail').innerHTML=`<div class="intro"><h2>Sin recinto seleccionado</h2><p>${code?'El código '+esc(code)+' requiere seleccionar una correspondencia en Arquitectura.':'Selecciona un recinto en el plano o busca su código.'}</p></div>`;
  document.body.classList.add('hideRight');
}
let ceilingView=false,ceilingCatalog,ceilingPending,ceilingError='';
function loadCeilings(){
 if(ceilingPending||ceilingCatalog)return;
 ceilingError='';
 ceilingPending=loadCeilingSheets(uniqueRooms(data.rooms)).then(catalog=>{ceilingCatalog=catalog;})
  .catch(error=>{ceilingError=error.message;})
  .finally(()=>{ceilingPending=null;if(ceilingView)renderDetail();});
}
let openCeilingOriginals;
function rotularEspecialidad(type, name){
 const tools=$('planViewTools');
 if(tools.dataset.type===type)return;
 tools.dataset.type=type;
 tools.hidden=type==='architecture';
 if(tools.hidden)return;
 $('planViewName').textContent=name;
 $('planViewLegend').onclick=()=>openPlanLegend(type,name);
}

// Simbología: en los planos con datos por recinto (Arquitectura, Cielos, Pavimentos, Muros) es la lista interactiva con
// casillas de «Filtros y capas» (decidido 2026-11-22: la captura de la tabla no sirve). El resto, su leyenda de estados.
function openPlanLegend(type,name){
 // Pavimentos del −1 son láminas propias (otras coordenadas): su leyenda de códigos sigue como ventana.
 if(['architecture','ceilings','walls'].includes(type)||(type==='floors'&&!nivel.especialidades)){ui?.openFilters?.({simbologia:true});return;}
 // Puertas por piso (puertas.mjs): estados con casillas y contratistas en una caja sobre el plano.
 if(type==='doors'&&puertas?.activo()){puertas.simbologia();return;}
 openPlanLegendModal(type,name);
}
function openPlanLegendModal(type,name){
 const title=`<h2 id="planLegendTitle">Simbología general · ${esc(name)}</h2>`;
 const content=renderPlanLegend({type,pilotDoors:nivel.puertasPiloto,imp:nivel.imp,pav:nivel.pav,piso:nivel.nombre,materials:data.materials,layerLegend:ui.resumenFiltro().leyenda,esc});
 modal(`<section class="planLegendContent">${title}${content}</section>`,'planLegendTitle');
}

$('planViewExit').onclick=()=>{
 if(edit||!disciplines.canLeave())return toast('Guarda o descarta los cambios antes de cambiar de plano.');
 puertas?.cerrar();
 document.querySelector('.planTypes [data-plan-type=architecture]').click();
};

// Planos unificados de una lámina por piso (pisos.js, «planos»): Compartimentación (fire) y Pavimentos con retornos
// vinílicos (floors en pisos sin láminas de Pavimentos). Se ven como Cielos: el dibujo de la lámina sobre el plano, los
// contornos invisibles pero tocables, y la ficha normal del recinto. La malla se pide al abrirlo (paquete «planos-…»).
let planoUnificado=null;const mallasPlano={};
// Recintos con retorno vinílico del piso (pisos.js «planos.retornos», sacados de la lámina de retornos con
// scripts/planos/retornos-recintos.py). La simbología de Pavimentos los marca con contorno magenta.
let retornosRecintos=null;
async function cargarRetornos(){const ruta=nivel.planos?.retornos;if(!ruta||retornosRecintos)return;try{const r=await fetch('./'+ruta);if(!r.ok)return;const j=await r.json();retornosRecintos=new Set(j.recintos||[]);ui?.legend();}catch{}}
async function setUnifiedPlan(tipo){
 const ruta=tipo==='fire'?nivel.planos?.comp:null;
 if(!ruta){if(planoUnificado){planoUnificado=null;document.body.classList.remove('cielosUnificados','planoUnificado');setDrawingMap(null);render();}return;}
 let malla=mallasPlano[ruta];
 if(!malla){try{malla=mallasPlano[ruta]=Object.values(await import('./'+ruta)).find(v=>v&&v.tilePath)||null;}catch{malla=null;}}
 if(!malla){toast('No se pudo abrir este plano. Intenta de nuevo con conexión.');return;}
 planoUnificado=tipo;isolation=false;previousView=null;
 document.body.classList.add('cielosUnificados','planoUnificado');setDrawingMap(malla);render();
}
// Con casillas marcadas en la simbología, los recintos se pintan sobre el plano unificado y el resto queda atenuado.
const conSimbologia=()=>!!(ui?.filters&&Object.values(ui.filters()||{}).some(v=>v?.length));
function setUnifiedCeilings(active,originals){
 ceilingView=active;
 openCeilingOriginals=originals;
 document.body.classList.toggle('cielosUnificados',active);
 if(active&&!mapaCielos){toast('El plano unificado de Cielos aún no carga. Intenta de nuevo en unos segundos.');active=false;ceilingView=false;document.body.classList.remove('cielosUnificados');}
 setDrawingMap(active?mapaCielos:null);
 $('svg').setAttribute('aria-label',active?'Plano interactivo de Cielos del '+nivel.nombre.toLowerCase():'Plano arquitectónico interactivo');
 $('fichaBarra').setAttribute('aria-label',active?'Abrir ficha de Cielos':'Abrir el rombo del recinto');
 $('fichaBarra').querySelector('.fichaBarraAbrir').textContent=active?'Ficha Cielos ▲':'Abrir rombo ▲';
 if(active){
  isolation=false;previousView=null;
  // Como Pavimentos: Cielos abre con todos los recintos pintados por tipo de cielo; se desmarca lo que no se quiere ver.
  ui?.setLayer(nivel.especialidades?'CIE':'cielosLamina');
  loadCeilings();
 }
 render();renderDetail();
}
function renderDetail(){const r=selected;if(!r)return;if(ceilingView){
 $('detail').innerHTML=renderCeilingRoom({room:r,catalog:ceilingCatalog,loading:!!ceilingPending,error:ceilingError,
  ambiguous:uniqueRooms(data.rooms).some(room=>room.id!==r.id&&room.code===r.code),
  material:code=>data.materials.find(item=>item.code===code),esc});
 $('detail').querySelector('[data-retry-ceilings]')?.addEventListener('click',()=>{loadCeilings();renderDetail();});
 $('fichaBarraTexto').textContent=r.code;$('fichaBarraNombre').textContent=r.name;recintoFicha=r.id;
 return;
}const source=data.documents.find(d=>d.id===r.document_id);$('detail').innerHTML=`<h2 class="detailName">${esc(r.name)}</h2><p class="detailCode">${esc(r.code)}</p><section class="romboAvance"><div id="romboEvidence"></div></section><section id="avanceRecinto" class="avanceRecinto" aria-label="Avance del recinto" hidden></section><section class="obsRoom" aria-label="Observaciones del recinto"><div id="obsRoomEvidence"></div></section><section id="protocolosPrevios" class="protocolosPrevios" hidden></section><details class="protRecinto" ${protocolosAbiertos?'open':''}><summary>Protocolos abiertos</summary><div id="protocolRoomEvidence"></div></details>`;$('fichaBarraTexto').textContent=r.code;$('fichaBarraNombre').textContent=r.name;recintoFicha=r.id;
fichaRombo(r);if($('obsRoomEvidence'))observaciones?.ficha($('obsRoomEvidence'),r);const protSection=$('detail').querySelector('.protRecinto'),verProtRecinto=()=>protocolosRecinto?.ficha($('protocolRoomEvidence'),r,protSection.querySelector('summary'));protSection?.addEventListener('toggle',()=>{if(!protSection.isConnected)return;protocolosAbiertos=protSection.open;if(protSection.open)verProtRecinto();});if(protSection?.open)verProtRecinto();

}
async function prepareExternalGeometry(){
 const r=selected;if(!r||edit)return;
 try{
  await ensureDocumentGeometry(r.document_id);if(selected?.id!==r.id)return;
  const {openContourEditor}=await import('./contour-editor.mjs'),source=data.documents.find(d=>d.id===r.document_id),tile=atlas.tiles.find(t=>t.id===r.document_id),local=p=>[p[0]-tile.offset[0],p[1]-tile.offset[1]];
  const active=footprint(r.id),parts=active?active.rings.map(part=>({polygon:part.polygon.map(local),holes:part.holes.map(h=>h.map(local))})):r.geometry_parts|| (r.polygon?[{polygon:r.polygon,holes:r.holes||[]}]:[]);
  await openContourEditor({room:r,source,parts,esc,renderSource:renderRegion,download:downloadBlob,save:async(geometry_parts,review)=>{
   const saved=await api('/api/rooms/'+r.id,{method:'PATCH',body:JSON.stringify({version:r.version,code:r.code,name:r.name,finishes:r.finishes,diamond_bbox:r.diamond_bbox,geometry_parts,...review})});
   data.rooms[data.rooms.findIndex(x=>x.id===r.id)]=saved;Object.assign(r,saved);selected=saved;const previousCanonical=aliases.get(r.id)||r.id;
   for(const [id,target] of aliases)if(target===previousCanonical)aliases.set(id,r.id);
   if(previousCanonical!==r.id)aliases.set(previousCanonical,r.id);aliases.delete(r.id);canonicalRooms=null;worldCache=new WeakMap();
   await prepareViewer(atlas,uniqueRooms(data.rooms),aliases,await loadRuntime());renderDetail();render();return saved;
  }});
 }catch(error){toast(error.message);}
}
async function prepareGeometry(){const id=selected?.id;if(!id)return;try{await ensureDocumentGeometry(selected.document_id);worldCache=new WeakMap();if(selected?.id===id)startGeometry();}catch(e){toast(e.message);}}
function reset(){if(edit){toast('Cancela o guarda el contorno antes de restablecer.');return;}disciplines?.clearSelection();querySerial++;ui?.clear();$('globalSearch').value='';$('search').value='';$('asepsis').value='';$('material').value='';$('pending').checked=false;$('geometryOnly').checked=false;$('colorBy').value='none';setMode();selected=null;filtered=false;isolation=false;previousView=null;results=uniqueRooms(data.rooms);document.body.classList.add('hideRight');document.body.classList.remove('fichaMinima');$('toast').style.display='none';nav?.alLimpiar();tareas?.limpiarPlano();protocolPlan?.cerrar();setView(fullView());$('detail').innerHTML='<div class="intro"><span class="largeIcon">⌖</span><h2>Listo para una<br>nueva consulta.</h2><p>Selecciona un recinto en el plano o busca su código.</p></div>';listResults();render();}
function point(e){const p=new DOMPoint(e.clientX,e.clientY);return p.matrixTransform($('svg').getScreenCTM().inverse());}
function elegirEnPlano(p,diamondId){
  if(!diamondId&&!spatial?.active()&&puertas?.tocar(p))return;
  if(spatial?.active()&&spatial.isDrawing()){
    spatial.choose(null,p);
    return;
  }
  const candidates=diamondId?[diamondId]:hitRoomCandidates(p);
  const elegir=id=>{
    if(spatial?.active())spatial.choose(id,p);
    else if(id&&marking?.active())marking.choose(roomById.get(aliases.get(id)||id));
    else if(id&&lastplanner?.tocarAvance?.(id))return;
    else if(id)tocarRecinto(id);
    else if(!marking?.active())soltarRecinto();
  };
  if(candidates.length<=1){elegir(candidates[0]);return;}
  const rooms=candidates.map(id=>roomById.get(id)).sort((a,b)=>a.code.localeCompare(b.code,'es',{numeric:true}));
  modal(`<h2 id="roomHitTitle">Elige un recinto</h2><p>El punto coincide con varios contornos.</p>
    <div class="roomHitChoices">${rooms.map((room,index)=>`<button type="button" data-room-hit="${index}"><strong>${esc(room.code)}</strong> · ${esc(room.name)}${rooms.some(other=>other!==room&&other.code===room.code)?` <small>· ${esc(data.documents.find(doc=>doc.id===room.document_id)?.code||room.document_id)}</small>`:''}</button>`).join('')}</div>`,'roomHitTitle');
  const dialog=$('modal');
  $('modalBody').querySelectorAll('[data-room-hit]').forEach(button=>button.onclick=()=>{
    dialog.close();
    elegir(rooms[Number(button.dataset.roomHit)].id);
  });
}
function zoom(f,c){const p=c||{x:view[0]+view[2]/2,y:view[1]+view[3]/2};const w=Math.min(atlas.width*2,Math.max(40,view[2]*f)),ratio=w/view[2];setView([p.x+(view[0]-p.x)*ratio,p.y+(view[1]-p.y)*ratio,w,view[3]*ratio]);}
$('svg').addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.15:.87,point(e));},{passive:false});
function beginPinch(){flushView();const pts=[...pointers.values()];pinch=startPinch(view,$('svg').getScreenCTM(),pts[0],pts[1]);drag=null;}
$('svg').addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});$('svg').setPointerCapture(e.pointerId);
  if(pointers.size===2){beginPinch();return;}if(pointers.size>2)return;
  flushView();const vertex=e.target.dataset.vertex;
  if(edit&&vertex!==undefined)rememberGeometry();
  drag={...startPan(view,$('svg').getScreenCTM(),{x:e.clientX,y:e.clientY}),vertex:vertex===undefined?null:Number(vertex),moved:false,diamondId:e.target.closest('[data-diamond-id]')?.dataset.diamondId};
});
$('svg').addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const current={x:e.clientX,y:e.clientY};pointers.set(e.pointerId,current);
  if(pinch&&pointers.size>=2){const pts=[...pointers.values()];setView(pinchView(pinch,pts[0],pts[1],atlas.width*2));return;}
  if(!drag)return;
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>3)drag.moved=true;
  if(edit&&drag.vertex!==null){const p=point(e);edit.points[drag.vertex]=[+p.x.toFixed(2),+p.y.toFixed(2)];renderEdit();return;}
  if(drag.moved){setView(panView(drag,current));$('svg').classList.add('dragging');}
});
$('svg').addEventListener('pointerup',e=>{
 pointers.delete(e.pointerId);
 if(pinch){if(pointers.size>=2){beginPinch();return;}pinch=null;flushView();drag=pointers.size?{...startPan(view,$('svg').getScreenCTM(),[...pointers.values()][0]),vertex:null,moved:true}:null;if(!drag)$('svg').classList.remove('dragging');loadDetail();return;}
 if(!drag)return;const d=drag;drag=null;$('svg').classList.remove('dragging');
 if(!d.moved){
  if(edit){if(d.vertex===null){const p=point(e);rememberGeometry();edit.points.push([+p.x.toFixed(2),+p.y.toFixed(2)]);renderEdit();}}
  else elegirEnPlano(point(e),d.diamondId);
 }else loadDetail();
});
$('svg').addEventListener('keydown',e=>{const id=e.target.dataset.diamondId;if(id&&(e.key==='Enter'||e.key===' ')){e.preventDefault();if(marking?.active())marking.choose(roomById.get(aliases.get(id)||id));else selectRoom(id,false);}});
$('svg').addEventListener('pointercancel',()=>{drag=null;pinch=null;pointers.clear();$('svg').classList.remove('dragging');loadDetail();});
function startGeometry(){undoGeometry=[];redoGeometry=[];const w=world(selected),f=footprint(selected.id);if(!w.polygon&&f?.rings.length>1){toast('Este recinto tiene varias superficies. El editor actual admite un contorno; no se sustituirá su geometría compuesta.');return;}edit={points:structuredClone(w.polygon||f?.rings[0]?.polygon||[]),holes:structuredClone(w.holes||f?.rings[0]?.holes||[])};setView(bounds(selected,50));$('canvasHelp').textContent='Clic: añadir vértice · Arrastrar vértice: mover · Arrastrar fondo: desplazar';$('detail').innerHTML=`<div class="section-label">EDITOR DE CONTORNO</div><h2>${esc(selected.code)}</h2><p>Dibuja el límite real sobre el plano. Los vértices se guardan en coordenadas originales.</p><div class="hint">La línea debe seguir el perímetro del recinto. Revisa los vanos y las columnas antes de guardar.</div><div class="actions"><button id="newPolygon">Redibujar desde cero</button><button id="undoPoint">Quitar último vértice</button><button id="undoGeometry">Deshacer</button><button id="redoGeometry">Rehacer</button><button id="savePolygon" class="primary">Guardar contorno</button><button id="cancelPolygon">Cancelar</button></div><div id="pointCount"></div>`;$('newPolygon').onclick=()=>{rememberGeometry();edit.points=[];edit.holes=[];renderEdit();};$('undoGeometry').onclick=()=>{if(undoGeometry.length){redoGeometry.push(structuredClone(edit));edit=undoGeometry.pop();renderEdit();}};$('redoGeometry').onclick=()=>{if(redoGeometry.length){undoGeometry.push(structuredClone(edit));edit=redoGeometry.pop();renderEdit();}};$('undoPoint').onclick=()=>{rememberGeometry();edit.points.pop();renderEdit();};$('cancelPolygon').onclick=()=>{edit=null;$('canvasHelp').textContent='Rueda: zoom · Arrastrar: desplazar · Clic: abrir ficha';render();renderDetail();};$('savePolygon').onclick=()=>{if(edit.points.length<3){toast('Define al menos tres vértices.');return;}editInfo(true);};renderEdit();}
function renderEdit(){if(!edit){$('editLayer').innerHTML='';return;}if($('undoGeometry')){$('undoGeometry').disabled=!undoGeometry.length;$('redoGeometry').disabled=!redoGeometry.length;}const rad=Math.max(1.5,view[2]/180);$('editLayer').innerHTML=`<polygon points="${edit.points.map(p=>p.join(',')).join(' ')}" fill="#ffa500" fill-opacity=".18" stroke="#b37413" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"/>`+edit.points.map((p,i)=>`<circle data-vertex="${i}" cx="${p[0]}" cy="${p[1]}" r="${rad}" fill="white" stroke="#b37413" stroke-width="1" vector-effect="non-scaling-stroke" style="cursor:move"/>`).join('');if($('pointCount'))$('pointCount').textContent=edit.points.length+' vértices · '+edit.holes.length+' islas interiores';}
function editInfo(geometry=false){const r=selected;modal(`<h2>${geometry?'Guardar geometría':'Revisión documental'}</h2><p>${esc(r.code)} · ${esc(r.name)}</p><form id="editForm"><div class="editorGrid"><div><label>Código técnico</label><input name="code" required value="${esc(r.code)}"></div><div><label>Nombre oficial</label><input name="name" required value="${esc(r.name)}"></div><div><label>Estado</label><select name="status">${['Pendiente de revisión','Validado','Con observaciones','Sin información'].map(s=>`<option ${r.status===s?'selected':''}>${s}</option>`).join('')}</select></div><div><label>Responsable</label><input name="responsible" required placeholder="Nombre de quien revisa"></div>${r.finishes.map(f=>`<div><label>${f.field} · código del rombo</label><input name="finish_${f.field}" value="${esc(f.code)}" required></div>`).join('')}${r.diamond_bbox&&data.documents.find(d=>d.id===r.document_id)?.kind!=='dwg'?`<div><label>Región del rombo [x0, y0, x1, y1]</label><input name="diamond_bbox" required value="${esc(JSON.stringify(r.diamond_bbox))}"></div>`:''}<div><label>Motivo / evidencia de la corrección</label><textarea name="reason" required placeholder="Indica la verificación realizada"></textarea></div></div><label class="check"><input name="review_confirmed" type="checkbox"> He cotejado código, nombre, contorno, rombo y leyenda con el PDF.</label><p class="muted">Validar exige un contorno y descripciones documentadas. Se conserva el valor anterior en el historial.</p><button class="primary" type="submit">Guardar cambios</button></form>`);$('editForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);let b={version:r.version,code:f.get('code'),name:f.get('name'),status:f.get('status'),responsible:f.get('responsible'),reason:f.get('reason'),review_confirmed:f.has('review_confirmed'),finishes:r.finishes.map(v=>({...v,code:f.get('finish_'+v.field)}))};try{b.diamond_bbox=f.has('diamond_bbox')?JSON.parse(f.get('diamond_bbox')):r.diamond_bbox;if(geometry){const [ox,oy]=atlas.tiles.find(t=>t.id===r.document_id).offset;const local=p=>[p[0]-ox,p[1]-oy];b.polygon=edit.points.map(local);b.holes=edit.holes.map(h=>h.map(local));}const saved=await api('/api/rooms/'+r.id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});data.rooms[data.rooms.findIndex(x=>x.id===r.id)]=saved;selected=saved;updateFootprint(saved);edit=null;$('modal').close();renderDetail();await runSearch();render();toast('Cambios guardados en este navegador con historial.');}catch(err){toast(err.message);}};}
async function showHistory(){try{const r=await api('/api/rooms/'+selected.id);modal(`<h2>Historial · ${esc(r.code)}</h2>${r.history.length?'<button id="revertLast">Revertir última corrección</button>':''}${r.history.length?r.history.map(h=>`<article><h3>${esc(h.responsible)} · ${esc(new Date(h.at).toLocaleString())}</h3><p>${esc(h.reason)}</p><details><summary>Valores anteriores y nuevos</summary><pre style="white-space:pre-wrap;font-size:10px">${esc(JSON.stringify({anterior:JSON.parse(h.before_json),nuevo:JSON.parse(h.after_json)},null,2))}</pre></details></article>`).join(''):'<p>No hay correcciones registradas.</p>'}`);if($('revertLast'))$('revertLast').onclick=()=>revertLast(r);}catch(e){toast(e.message);}}
const appDialog=$('modal');
let pressedInAppDialog=false;
$('closeModal').onclick=()=>appDialog.close();
document.addEventListener('pointerdown',e=>{pressedInAppDialog=appDialog.contains(e.target);},true);
appDialog.addEventListener('click',e=>{
  // A compatibility click from the original map tap can land on a newly opened option.
  if(appDialog.getAttribute('aria-labelledby')==='roomHitTitle'&&e.detail>0&&!pressedInAppDialog){
    e.preventDefault();
    e.stopImmediatePropagation();
  }
},true);
appDialog.addEventListener('click',e=>{if(e.target===appDialog)appDialog.close();});
$('navToggle').onclick=()=>{ui?.show('map');document.body.classList.remove('hideLeft');};$('detailToggle').onclick=()=>document.body.classList.toggle('hideRight');$('dashboard').onclick=()=>ui?.show('dashboard');
$('document').onchange=()=>{if(edit){$('document').value=doc.id;toast('Guarda o cancela el contorno antes de cambiar de lámina.');return;}selected=null;isolation=false;changeDoc($('document').value);$('detail').innerHTML='<div class="intro"><h2>Selecciona un recinto.</h2></div>';listResults();};
$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(runSearch,160);};$('search').onkeydown=e=>{if(e.key==='Enter'){clearTimeout(searchTimer);runSearch();}};$('clearSearch').onclick=()=>{$('search').value='';runSearch();};['material','pending','geometryOnly'].forEach(id=>$(id).onchange=runSearch);$('asepsis').onchange=()=>{if($('asepsis').value)ui?.apply('asepsis',$('asepsis').value);else{ui?.clear();runSearch();}};['layerOriginal','layerPolygons','layerMarkers','layerCodes','layerNames','colorBy'].forEach(id=>$(id).onchange=()=>{setMode();render();});
$('results').onclick=e=>{const b=e.target.closest('[data-id]');if(b)selectRoom(b.dataset.id);};if($('editorContornos'))$('editorContornos').href='editor-contornos/editor.html?nivel='+encodeURIComponent(nivel.id);$('fit').onclick=()=>setView(fullView());$('zoomIn').onclick=()=>zoom(.7);$('zoomOut').onclick=()=>zoom(1.4);$('reset').onclick=reset;$('isolate').onclick=()=>{if(!selected)return;if(!isolation)previousView=view.slice();isolation=true;setView(bounds(selected,20));render();};$('back').onclick=()=>{isolation=false;if(previousView)setView(previousView);render();};$('backResults').onclick=()=>{selected=null;isolation=false;setView(fullView());$('detail').innerHTML='<div class="intro"><h2>Resultados de la consulta.</h2><p>Selecciona otro recinto para ver su ficha.</p></div>';render();listResults();};$('fullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else $('viewport').requestFullscreen().catch(()=>toast('Pantalla completa no disponible.'));};$('excel').onclick=()=>excel(results);$('exportPlan').onclick=()=>modal('<h2>Exportar vista del plano</h2><p>Incluye los filtros y colores actuales sobre el plano completo.</p><div class="actions"><button id="exportPDF">PDF con leyenda</button><button id="exportPNG">Imagen PNG</button></div>')||bindExport();$('original').onclick=()=>modal(`<h2>Documentos originales</h2><p>${data.documents.length} láminas componen este plano.</p>`+data.documents.map(d=>d.kind==='dwg'?`<p>Lámina ${esc(d.code.split('-').at(-1))} · ${esc(d.metadata.source_original_name)}<br><small>DWG original · SHA256 ${esc(d.sha256||'pendiente')}</small></p>`:`<p><a href="/source/${d.filename}" target="_blank" rel="noopener">Lámina ${esc(d.code.split('-').at(-1))} · ${esc(d.metadata.source_original_name)}</a></p>`).join('')+[...new Set(data.documents.filter(d=>d.kind==='dwg').map(d=>d.filename).filter(Boolean))].map(f=>`<p><a href="/source/${encodeURIComponent(f)}" target="_blank" rel="noopener">Planta de arquitectura en PDF ↗</a></p>`).join(''));$('legend').onclick=()=>modal(doc.legend===null?`<h2>Simbología · ${esc(nivel.nombre)}</h2><p>Códigos de la monografía usados en este piso.</p><table class="finishes"><tbody>${data.materials.filter(m=>data.rooms.some(r=>r.finishes.some(f=>f.code===m.code))).map(m=>`<tr><td>${esc(m.code)}</td><td>${esc(m.description)}</td><td>${esc(m.category)}</td></tr>`).join('')}</tbody></table>`:`<h2>Leyenda original · Lámina ${esc(doc.code)}</h2><img style="width:100%;max-width:750px" src="/assets/${doc.id}/legend.png" alt="Leyenda original de terminaciones">`);
$('import').onclick=()=>{modal('<h2>Respaldo de tus correcciones</h2><p>Las correcciones y su historial se guardan en este navegador. No se sincronizan automáticamente entre dispositivos.</p><div class="actions"><button id="downloadBackup" class="primary">Descargar respaldo</button><button id="restoreBackup">Restaurar respaldo</button><button id="recoveryBackup">Descargar copia anterior</button></div><p class="muted">Descarga un respaldo antes de borrar los datos del navegador o cambiar de dispositivo. La restauración incorpora las correcciones del archivo y reemplaza las de esos mismos recintos.</p>');$('downloadBackup').onclick=backup;$('recoveryBackup').onclick=()=>downloadRecovery().catch(e=>toast(e.message));$('restoreBackup').onclick=()=>$('file').click();};$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;try{const count=await restore(f);await initialize();$('modal').close();toast(count+' correcciones restauradas.');}catch(e){toast(e.message);}finally{$('file').value='';}};

// Tres sectores de obra por piso (sectores-model.mjs), medidos con los ejes del piso: se calculan al cargar, y la capa
// «Bordes de sectores» se arma con las mismas líneas en todos los pisos.
async function sectorizar(url,runtime){let ejes=null;try{const r=await fetch(url);ejes=r.ok?await r.json():null;}catch{ejes=null;}asignarSectores(data.rooms,world,ejes);worldCache=new WeakMap();if(runtime?.map)conCapaSectores(runtime.map,atlas.scope,ejes);}
async function initialize(){
  const [state,runtime]=await Promise.all([api('/api/bootstrap'),loadRuntime()]);
  // Los edificios complementarios (anexo del −1 y lámina A-510 del piso 1, obra-complementaria.mjs) no entran en Atlas.
  data=quitarObraComplementaria(state,nivel.id,runtime.atlas);atlas=runtime.atlas;roomById=new Map(data.rooms.map(r=>[r.id,r]));canonicalRooms=null;worldCache=new WeakMap();aliases=new Map();
  await sectorizar(datos('ejes.json'),runtime);
  aliases=roomAliases(data.rooms,r=>world(r).position);
  mountAtlas();setMode();if(!data.documents.length)throw Error('No se pudieron cargar los planos.');
  $('document').innerHTML=data.documents.map(d=>`<option value="${d.id}">Lámina ${esc(d.code.split('-').at(-1))} · ${esc(d.revision)}</option>`).join('');
  $('material').innerHTML='<option value="">Todos los materiales</option>'+data.materials.map(m=>`<option value="${esc(m.code)}">${esc(m.code+' · '+m.description)}</option>`).join('');
  await prepareViewer(atlas,uniqueRooms(data.rooms),aliases,runtime);
  const layerList=$('layerOriginal').closest('label');layerList.parentElement.querySelectorAll('[data-overlay-toggle]').forEach(e=>e.closest('label').remove());
  for(const o of [...overlays()].reverse())layerList.insertAdjacentHTML('afterend',`<label class="check"><input type="checkbox" data-overlay-toggle="${esc(o.id)}" ${o.visible===false?'':'checked'}> ${esc(o.nombre)}</label>`);
  layerList.parentElement.querySelectorAll('[data-overlay-toggle]').forEach(e=>e.onchange=()=>showOverlay(e.dataset.overlayToggle,e.checked));
  if(!avanceCapa){avanceCapa=true;iniciarCapaAvance(()=>render());}
  romboAvance ||= createRombo({esc,toast,verCodigo:(campo,codigo)=>verEnPlano(()=>ui?.apply(/^M/.test(campo)?'walls':campo,codigo)),observaciones:()=>cargarObservaciones(),nuevaObservacion:(room,campo,listo)=>observaciones?.editor(room,null,listo,{terminacion:campo}),abrirObservacion:(id,listo)=>observaciones?.abrir(id,listo)});
  observaciones ||= createObservaciones({esc,toast,levelName:nivel.nombre,rombo:{svg:romboSVG,partes:code=>romboAvance?.partesDe(code)},rooms:()=>uniqueRooms(data.rooms),source:r=>data.documents.find(d=>d.id===r.document_id),download:downloadBlob,locate:async id=>{await disciplines?.switchMode('architecture');ui?.show('map');selectRoom(id);}});
  if(!obsCapa){obsCapa=true;iniciarCapaObservaciones(()=>render());}
  spatial ||= createSpatialSelector({esc,toast,zoom,fit:()=>setView(fullView()),enter:enterSpatial,loadFloor:loadSpatialFloor,restore:restoreSpatial,room:id=>roomById.get(aliases.get(id)||id),source:r=>data.documents.find(d=>d.id===r.document_id),footprint,path:footprintPath,focus:r=>setView(bounds(r,60)),scale:()=>spatialScale,floorRoomLevel:()=>data.rooms[0]?.level});
  tareas ||= createTareas({esc,toast,nivelId:nivel.id,pisos,path:footprintPath,footprint,svg:$('svg'),abrir:id=>nav?.abrirTareas(id),
   spatial:async options=>{volverAlPlano=true;try{return await spatial.select(options);}finally{volverAlPlano=false;}},
   verPuntos:points=>{const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);ui?.show('map');setView([Math.min(...xs)-70,Math.min(...ys)-70,Math.max(...xs)-Math.min(...xs)+140,Math.max(...ys)-Math.min(...ys)+140]);},
   irAPiso:(piso,hash)=>{if(window.dispatchEvent(new Event('atlas-before-floor-change',{cancelable:true})))location.assign((globalThis.ATLAS_RAIZ||'/')+consultaPiso({nivel:piso,modulo:window.ATLAS_MODULO,pisos:window.ATLAS_PISOS_ELEGIDOS})+'#'+hash);}});
  lastplanner ||= createLastPlanner({esc,toast,abrirFicha:id=>tocarRecinto(id),redraw:()=>render(),extraDetalle:a=>tareas?.resumenActividad(a)||'',spatial:options=>spatial.select(options),onPlan:(activity,referencePoints=[])=>{if(activity&&activity.level!==nivel.id){if(window.dispatchEvent(new Event('atlas-before-floor-change',{cancelable:true})))location.assign((globalThis.ATLAS_RAIZ||'/')+consultaPiso({nivel:activity.level,modulo:window.ATLAS_MODULO,pisos:window.ATLAS_PISOS_ELEGIDOS})+'#lastplanner='+encodeURIComponent(activity.id));return;}ui.closeFilters();ui.setLayer('lastplanner');const points=[...(activity?.alcances.flatMap(s=>s.geometry?.points||[])||[]),...referencePoints];if(points.length){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);setView([Math.min(...xs)-70,Math.min(...ys)-70,Math.max(...xs)-Math.min(...xs)+140,Math.max(...ys)-Math.min(...ys)+140]);}},plannerVisible:()=>ui?.enabled()&&ui?.layer?.()==='lastplanner',footprint,source:r=>data.documents.find(d=>d.id===r.document_id),rooms:()=>uniqueRooms(data.rooms),download:downloadBlob,fondo:()=>{const m=mapa();return {url:m.overview,export:m.export,origin:m.origin,width:m.width,height:m.height};},position:r=>world(r).position,path:footprintPath});
  if(!lpCapa){lpCapa=true;iniciarCapaLastPlanner(()=>render());}
  protocolosRecinto ||= createProtocolosRecinto({esc,footprint,verProtocolos:datos=>verEnPlano(()=>protocolPlan?.mostrar(datos))});
  ui ||= createWorkspace({esc,exportarFiltro,cuantosExportar:()=>recintosExportar().length,retornos:()=>retornosRecintos,originalesCielos:()=>ceilingView?openCeilingOriginals:null,observaciones,lastplanner,rooms:()=>uniqueRooms(data.rooms),results:()=>results,data:()=>data,selected:()=>selected,editing:()=>!!edit,architecture:()=>disciplines?.salirDeLamina?.(),resize:()=>requestAnimationFrame(updateTiles),toast,modal,hasGeometry:id=>!!footprint(id),footprint,abrirRueda:()=>nav?.abrirRueda(),tituloModulo:()=>nav?.tituloModulo(),nombrePiso:()=>nav?.nombrePiso(),conPlano:()=>!nav||nav.modulo()==='plano',capas:capasDibujo,mostrarCapa,redraw:render,refresh:runSearch,search:()=>{clearTimeout(searchTimer);searchTimer=setTimeout(runSearch,160);},reset,select:selectRoom,excel,download:downloadBlob,scope:()=>atlas.scope,verProtocolos:datos=>protocolPlan?.mostrar(datos)});
  cargarRetornos();
  if(!assistant){createAssistant({selected:()=>selected});assistant=true;}
  // Catálogo de rombos original del nivel −1 (recortes de las láminas PDF). En pisos importados desde DWG el rombo va dibujado en el plano y en la ficha.
  if(!diamondCatalog&&data.documents.some(d=>d.kind!=='dwg')&&data.rooms.some(r=>r.diamond_bbox)){createDiamondCatalog({esc,loadImage:r=>diamondURL(r,data.documents),data:()=>data,inScope,editing:()=>!!edit,toast,showing:()=>showDiamonds,toggle:()=>{disciplines.switchMode('architecture');ui.show('map');showDiamonds=!showDiamonds;render();},openRoom:id=>{disciplines.switchMode('architecture');ui.show('map');selectRoom(id);}});diamondCatalog=true;}
  disciplines ||= createDisciplines({esc,specialties:nivel.especialidades,level:nivel.nombre,setUnifiedCeilings,setUnifiedPlan,abrirPuertas:()=>{disciplines.switchMode('architecture');ui.show('map');puertas?.abrir();},showLayer:type=>ui?.setLayer(type),editing:()=>!!edit,selected:()=>selected,enterSpecialty:()=>{marking?.close();querySerial++;clearTimeout(searchTimer);document.body.classList.add('hideRight','hideLeft');},toast,download:downloadBlob,rooms:()=>uniqueRooms(data.rooms),material:code=>data.materials.find(m=>m.code===code),returnArchitecture:(code,id)=>{const matches=uniqueRooms(data.rooms).filter(r=>r.code===code),target=id?matches.find(r=>r.id===id):matches.length===1?matches[0]:null;if(target){selectRoom(target.id);}else{clearArchitectureSelection(code);if(code)toast(matches.length?'Varias coincidencias en Arquitectura: selecciona el recinto.':'Sin correspondencia en Arquitectura para '+code);}},syncCode:code=>{const matches=uniqueRooms(data.rooms).filter(r=>r.code===code);selected=matches.length===1?matches[0]:null;if(selected)selectRoom(selected.id,false);else{clearArchitectureSelection(code);}document.body.classList.add('hideRight');}});
  marking ||= createMarking({esc,abrirIMP:()=>{ui.show('map');disciplines?.switchMode('waterproofing');},level:nivel.id,levelName:nivel.nombre,rooms:()=>uniqueRooms(data.rooms),source:r=>data.documents.find(d=>d.id===r.document_id),editing:()=>!!edit,toast,download:downloadBlob,redraw:render,resize:updateTiles,enter:()=>{ui.closeFilters();ui.show('map');selected=null;isolation=false;},focus:r=>{if(r)setView(bounds(r,70));},export:(snapshot,comparacion)=>exportAtlas('pdf',snapshot,comparacion),fondo:()=>{const m=mapa();return {url:m.overview,export:m.export,origin:m.origin,width:m.width,height:m.height};},position:r=>world(r).position,path:footprintPath});
  markingOverlay ||= createMarkingOverlay({esc,active:()=>marking.active(),focused:()=>marking.focused(),items:()=>marking.items(),room:id=>uniqueRooms(data.rooms).find(r=>r.id===id),path:footprintPath,position:r=>world(r).position});
  // Protocolos de la matriz encuadrados por sus ejes en el plano, con su número; los anulados quedan en el panel derecho.
  protocolPlan ||= createProtocolPlan({esc,toast,setView,resize:updateTiles,enter:()=>{marking?.close();ui.closeFilters();ui.show('map');selected=null;isolation=false;render();},volver:()=>nav?.volverProtocolos()});
  // Plano de puertas (tarjeta Puertas de Plano y Proyecto tipo Puertas): vanos con su estado sobre el plano.
  puertas ||= createPuertas({esc,toast,setView,resize:updateTiles,level:nivel.id,levelName:nivel.nombre,download:downloadBlob,exportarPlano:exportarPlanoPuertas,enter:()=>{marking?.close();protocolPlan?.cerrar();ui.closeFilters();ui.setLayer(null);ui.show('map');selected=null;isolation=false;document.body.classList.add('hideRight');render();}});
  nav ||= createNavegacion({esc,toast,ui,rotularEspecialidad,rooms:()=>uniqueRooms(data.rooms),verProtocolos:datos=>protocolPlan.mostrar(datos),prepararCambioPlano:()=>{puertas?.cerrar();protocolPlan?.cerrar();marking?.close();},cerrarModos:()=>{disciplines?.switchMode('architecture');marking?.close();protocolPlan?.cerrar();puertas?.cerrar();ui?.closeFilters();},// Puertas: el plano de puertas del piso (puertas.json) o, en el −1, el catálogo piloto como tipo de plano.
abrirPuertas:()=>nivel.puertas?puertas?.abrir():(ui.show('map'),disciplines?.switchMode('doors')),abrirImpermeabilizacion:()=>{ui.show('map');disciplines?.switchMode('waterproofing');},escritorio:()=>matchMedia('(min-width:1024px) and (pointer:fine)').matches,ocupado:()=>{if(disciplines?.canLeave()===false){toast('Guarda o descarta los cambios del plano antes de continuar.');return true;}if(!edit&&!spatial?.active())return false;toast('Termina la edición en el plano antes de abrir las tarjetas.');return true;},perfil:()=>tareas?.perfil()||perfilActual(),tareas,lastplanner});
  // El avance marcado en terreno llega a las metas de Last Planner de quien las recibió (cadena-metas.mjs).
  if(!tareasEscucha)iniciarCadenaMetas({toast});
  if(!tareasEscucha){tareasEscucha=true;const actualizar=()=>tareas.recargar().then(()=>nav.alCambiarTareas()).catch(()=>{});window.addEventListener('atlas-jerarquia-changed',actualizar);window.addEventListener('atlas-session-changed',actualizar);actualizar();
   // «Asignar a mi equipo» en la ficha de una actividad de Last Planner abre la asignación con esa actividad y su frente.
   document.addEventListener('click',e=>{const b=e.target.closest?.('[data-jer-asignar-actividad]');if(!b)return;e.preventDefault();tareas.prepararAsignacion(b.dataset.jerAsignarActividad).then(()=>{ui.show('map');if(!nav.abrirTareas('asignar'))toast('Tu cargo no asigna tareas.');}).catch(error=>toast(error.message));});}
  $('asepsis').innerHTML='<option value="">Todas / sin filtro</option>'+[...new Set(data.rooms.flatMap(r=>r.asepsis))].sort().map(a=>`<option value="${esc(a)}">${esc(a)}</option>`).join('');
  results=uniqueRooms(data.rooms);changeDoc(data.documents[0].id);listResults();$('loading').hidden=true;document.body.classList.remove('booting');window.dispatchEvent(new Event('atlas-ready'));
  const conEnlace=!!location.hash;openFromLink();
  // Se retoma la última función del equipo, salvo que se haya llegado por un enlace directo.
  if(!navRetomada){navRetomada=true;if(conEnlace)nav.dibujarBarra();else nav.retomar();}
}
// Enlaces directos: #modulo=dashboard conserva el módulo al cambiar de piso; #<código> o #r=<código> abre un recinto (QR).
function openFromLink(){const h=decodeURIComponent(location.hash.slice(1));if(!h)return;if(h.startsWith('tarea=')){const [id,modo]=h.slice(6).split(':');history.replaceState(null,'',location.pathname+location.search);tareas?.recargar().then(()=>modo==='marcar'?tareas.marcarEnPlano(id):tareas.verEnPlano(id)).catch(e=>toast(e.message));return;}if(h.startsWith('lastplanner=')){lastplanner?.showActivityOnPlan(h.slice(12)).catch(e=>toast(e.message));history.replaceState(null,'',location.pathname+location.search);return;}const m=h.match(/^modulo=(\w+)$/);if(m){ui?.show(m[1]);history.replaceState(null,'',location.pathname+location.search);return;}const abrir=h.match(/^abrir=(\w+)(?::(\w+))?$/);if(abrir){history.replaceState(null,'',location.pathname+location.search);nav?.abrirTarjeta(abrir[1],abrir[2]);return;}const code=h.replace(/^r=/,''),r=uniqueRooms(data.rooms).find(r=>r.code===code);if(r)selectRoom(r.id);else toast('El recinto '+code+' no está en '+nivel.nombre+'.');}
window.addEventListener('hashchange',()=>{if(data)openFromLink();});
function loadFailed(e){$('loading').innerHTML=`<span>${esc(e.message||'No se pudieron abrir las fichas.')}</span><button id="retryLoad">Reintentar</button>`;$('retryLoad').onclick=()=>location.reload();}
document.body.classList.add('hideRight','hideLeft');initialize().catch(loadFailed);

$('modeOriginal').onclick=()=>{$('colorBy').value='none';setMode();render();};
$('modeAsepsis').onclick=()=>ui?.show('layers');
function setMode(){$('colorBy').value='none';$('asepsisKey').hidden=true;}
$('closeDetail').onclick=()=>{document.body.classList.add('hideRight');document.body.classList.remove('fichaMinima');};
// Plano de fondo recortado al ámbito del piso, con una franja blanca abajo para el rótulo (info). Deja el contexto en
// coordenadas del plano. El plano de exportación cubre todo el mapa; el ámbito puede ser menor (piso 1 sin la A-510).
async function lienzoPlano(info){const scope=atlas.scope.view,m=mapa(),im=new Image();
 // onload y no decode(): decode() puede quedar esperando si la pestaña no se está dibujando.
 await new Promise((listo,falla)=>{im.onload=listo;im.onerror=()=>falla(Error('No se pudo cargar el plano para exportar.'));im.src=exportMapURL();});
 const kx=im.width/m.width,ky=im.height/m.height,sx=Math.max(0,(scope[0]-m.origin[0])*kx),sy=Math.max(0,(scope[1]-m.origin[1])*ky),recorte={sx,sy,w:Math.min(im.width-sx,scope[2]*kx),h:Math.min(im.height-sy,scope[3]*ky)};
 const u=Math.min(recorte.w,recorte.h)/100,franja=info?Math.ceil(altoRotulo(info.leyenda,u)):0,canvas=document.createElement('canvas');canvas.width=Math.round(recorte.w);canvas.height=Math.round(recorte.h)+franja;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,sx,sy,recorte.w,recorte.h,0,0,recorte.w,recorte.h);ctx.scale(kx,ky);ctx.translate(-scope[0],-scope[1]);
 return {canvas,ctx,im,u,kx,recorte};}
// Lo que se ve en el plano: los recintos del filtro (o todos, sin filtro) y, con «Recintos con retorno» marcado, también
// los recintos con retorno que no cumplen el filtro.
function retornosVisibles(){return ui?.verRetornos?.()&&retornosRecintos?retornosRecintos:null;}
function recintosExportar(){const todos=uniqueRooms(data?.rooms||[]),base=filtered?results:todos,ret=retornosVisibles();if(!ret)return base;const ids=new Set(base.map(r=>r.id));return [...base,...todos.filter(r=>!ids.has(r.id)&&ret.has(r.id))];}
// Botones «PDF con plano» y «Excel» de la simbología (filtro-exportar.mjs), en cualquier capa de recintos. PDF: los
// recintos del filtro conservan el plano y llevan su color con borde, los con retorno su contorno magenta, el resto queda
// atenuado bajo un velo blanco; rótulo con piso y simbología, y hojas con el resumen por categoría y la tabla.
async function exportarFiltro(formato='pdf'){try{
  const resumen=ui?.resumenFiltro(),todos=uniqueRooms(data.rooms),recintos=recintosExportar(),ret=retornosVisibles();
  if(!resumen)return;if(!recintos.length){toast('Ningún recinto cumple el filtro.');return;}
  const base=new Set((filtered?results:todos).map(r=>r.id));
  const datos=informeFiltro({level:nivel.id,nivelNombre:nivel.nombre,capa:resumen.capa,filtros:resumen.filtros,leyenda:resumen.leyenda,total:todos.length,retornos:!!ret,autor:firmante()||'',
   recintos:recintos.map(r=>{const enFiltro=base.has(r.id),marcadas=enFiltro?resumen.categoriasDe(r):[];return {code:r.code,name:r.name,sector:r.sector,area:areaRecinto(r),enFiltro,categorias:marcadas.length?marcadas:resumen.todasDe(r),retorno:!!ret?.has(r.id)};})});
  const cuantos=recintos.length+(recintos.length===1?' recinto':' recintos');
  if(formato==='excel'){downloadBlob(new Blob([libroInforme(datos.excel,{hoja:resumen.capa,alcance:nivel.nombre,nota:'Superficies declaradas en las láminas. Recintos y categorías del plano filtrado en '+MARCA+'.'})],{type:MIME_XLSX}),nombreXlsx(nombreArchivo(datos.archivo)+' - '+datos.pdf.piso));toast('Excel exportado: '+cuantos+'.');return;}
  toast('Preparando el plano filtrado…');await loadVendor('pdf');
  const info=datos.pdf,{canvas,ctx:g,im,u,kx,recorte}=await lienzoPlano(info),zona=new Path2D(),trazos=[],contornos=[];
  for(const r of recintos){const d=footprintPath(r.id);if(!d)continue;const p=new Path2D(d);zona.addPath(p);if(base.has(r.id))trazos.push([p,resumen.categoriasDe(r)[0]?.color||ui?.paint(r)||'#0057ff']);if(ret?.has(r.id))contornos.push(p);}
  g.save();g.setTransform(1,0,0,1,0,0);g.fillStyle='rgba(255,255,255,.62)';g.fillRect(0,0,recorte.w,recorte.h);g.restore();
  g.save();g.clip(zona);g.setTransform(1,0,0,1,0,0);g.drawImage(im,recorte.sx,recorte.sy,recorte.w,recorte.h,0,0,recorte.w,recorte.h);g.restore();
  for(const [p,color] of trazos){g.globalAlpha=OPACIDAD_FILTRO;g.fillStyle=color;g.fill(p,'evenodd');g.globalAlpha=1;g.strokeStyle=tonoOscuro(color);g.lineWidth=Math.max(2.5,u*.2)/kx;g.stroke(p);}
  g.strokeStyle=COLOR_RETORNO;g.lineWidth=Math.max(4,u*.45)/kx;g.lineJoin='round';for(const p of contornos)g.stroke(p);
  dibujarRotulo(g,canvas.width,canvas.height,info.piso,info.leyenda,u);
  const scope=atlas.scope.view,pdf=await PDFLib.PDFDocument.create(),alto=scope[3]*.15*canvas.height/recorte.h,page=pdf.addPage([scope[2]*.15,alto]),png=await pdf.embedPng(canvas.toDataURL('image/png'));
  page.drawImage(png,{x:0,y:0,width:scope[2]*.15,height:alto});await addExportLegend(pdf,info);
  downloadBlob(new Blob([await pdf.save()],{type:'application/pdf'}),archivo(nombreArchivo(datos.archivo)+'.pdf'));toast('Plano filtrado exportado: '+cuantos+'.');
 }catch(e){toast('No se pudo exportar el plano filtrado. '+e.message);}}
// Plano de puertas («PDF con plano» en la Simbología de Puertas, puertas.mjs): el piso completo con solo las puertas del
// filtro, cada una con el color de su estado y su número de vano; rótulo con la simbología y hojas con el listado.
async function exportarPlanoPuertas(info,puntos,nombre,cuantas){try{
 toast('Preparando el plano de puertas…');await loadVendor('pdf');
 const {canvas,ctx:g,u,kx,recorte}=await lienzoPlano(info),r=.6*u/kx;
 g.textAlign='center';g.textBaseline='middle';
 for(const p of puntos){const conVano=!!p.vano,radio=conVano?r*1.25:r*.8;g.beginPath();g.arc(p.x,p.y,radio,0,2*Math.PI);g.fillStyle=p.color;g.fill();g.lineWidth=r*.2;g.strokeStyle='#ffffff';g.stroke();
  if(conVano){g.fillStyle='#ffffff';g.font=`bold ${(String(p.vano).length>3?.95:1.25)*r}px Arial, Helvetica, sans-serif`;g.fillText(String(p.vano),p.x,p.y+r*.05);}
  // Sin número de vano: la llave al lado del punto, para ubicarla en el listado.
  else if(p.llave){g.save();g.textAlign='left';g.font=`bold ${.85*r}px Arial, Helvetica, sans-serif`;g.lineJoin='round';g.lineWidth=r*.3;g.strokeStyle='#ffffff';g.strokeText(p.llave,p.x+radio*1.4,p.y);g.fillStyle='#000000';g.fillText(p.llave,p.x+radio*1.4,p.y);g.restore();}}
 dibujarRotulo(g,canvas.width,canvas.height,info.piso,info.leyenda,u);
 const scope=atlas.scope.view,pdf=await PDFLib.PDFDocument.create(),alto=scope[3]*.15*canvas.height/recorte.h,page=pdf.addPage([scope[2]*.15,alto]),png=await pdf.embedPng(canvas.toDataURL('image/png'));
 page.drawImage(png,{x:0,y:0,width:scope[2]*.15,height:alto});await addExportLegend(pdf,info);
 downloadBlob(new Blob([await pdf.save()],{type:'application/pdf'}),nombreArchivo({archivo:nombre})+'.pdf');toast('Plano de puertas exportado: '+cuantas+'.');
}catch(e){toast('No se pudo exportar el plano de puertas. '+e.message);}}
async function exportAtlas(format='pdf',markingDocument=marking?.active()?structuredClone(marking.active()):null,comparacion=markingDocument?marking?.comparacion():null){try{toast('Preparando el plano…');await loadVendor('pdf');const scope=atlas.scope.view,info=await datosProyecto(markingDocument,comparacion),{canvas,ctx,u,kx,recorte}=await lienzoPlano(info);for(const r of markingDocument?[]:results){const d=footprintPath(r.id);const fill=ui?.paint(r);if(!d||(!filtered&&!fill))continue;const appearance=ui?.appearance(r);if(appearance?.pattern){const sample=new Image();sample.src=appearance.pattern;await sample.decode();const pattern=ctx.createPattern(sample,'repeat');pattern.setTransform(new DOMMatrix().scale(22.677/sample.width,11.338/sample.height));ctx.fillStyle=pattern;}else ctx.fillStyle=fill||'#425158';ctx.globalAlpha=appearance?.opacity||.32;ctx.globalCompositeOperation=appearance?.blend==='multiply'?'multiply':'source-over';ctx.fill(new Path2D(d),'evenodd');}ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';{const ret=markingDocument?null:retornosVisibles();if(ret){ctx.strokeStyle=COLOR_RETORNO;ctx.lineWidth=Math.max(4,u*.45)/kx;ctx.lineJoin='round';for(const r of uniqueRooms(data.rooms)){if(!ret.has(r.id))continue;const d=footprintPath(r.id);if(d)ctx.stroke(new Path2D(d));}}}markingOverlay?.draw(ctx,markingDocument,scope,markingDocument?(marking?.active()?.id===markingDocument.id?marking.items():markingItems(markingDocument,comparacion?.resultado)):[]);if(info)dibujarRotulo(ctx,canvas.width,canvas.height,info.piso,info.leyenda,u);if(format==='png'){canvas.toBlob(blob=>{if(blob)downloadBlob(blob,archivo(prefijo+'plano.png'));},'image/png');return;}const pdf=await PDFLib.PDFDocument.create(),alto=scope[3]*.15*canvas.height/recorte.h,page=pdf.addPage([scope[2]*.15,alto]),png=await pdf.embedPng(canvas.toDataURL('image/png'));page.drawImage(png,{x:0,y:0,width:scope[2]*.15,height:alto});await addExportLegend(pdf,info);const url=URL.createObjectURL(new Blob([await pdf.save()],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download=archivo((markingDocument?.name.replace(/[^\p{L}\p{N} _-]/gu,'_')||prefijo+'plano')+'.pdf');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('Plano exportado.');}catch(e){toast(e.message);}}

$('bottomMap').onclick=()=>{ui?.show('map');document.body.classList.add('hideLeft','hideRight');setView(fullView());};
// En celulares y tablets la ficha ocupa la pantalla completa; «← Plano» la baja a una barra con el código y el nombre.
$('fichaPlano').onclick=minimizarFicha;$('fichaBarra').onclick=abrirDesdeBarra;
// Avance del recinto en la franja: el mismo porcentaje que la ficha muestra bajo el nombre, cuando el rombo ya lo calculó.
new MutationObserver(()=>{const b=$('detail').querySelector('.arCabecera b');$('fichaBarraAvance').textContent=b?' · avance '+b.textContent.trim():'';}).observe($('detail'),{childList:true,subtree:true});
document.querySelector('.right').addEventListener('click',e=>{if(performance.now()-fichaAbiertaEn<500){e.preventDefault();e.stopPropagation();}},true);
$('closeSearch').onclick=()=>document.body.classList.add('hideLeft');

window.addEventListener('resize',()=>{setView(view);});

const pathNodes=new Map();
function syncPaths(markup){
 const desired=new Set();const template=document.createElement('template');
 for(const html of markup){const id=html.match(/data-id="([^"]+)"/)[1];desired.add(id);const previous=pathNodes.get(id);if(previous?.html===html)continue;
 template.innerHTML='<svg xmlns="http://www.w3.org/2000/svg">'+html+'</svg>';const fresh=template.content.firstElementChild.firstElementChild;
 if(previous){for(const name of fresh.getAttributeNames())if(previous.node.getAttribute(name)!==fresh.getAttribute(name))previous.node.setAttribute(name,fresh.getAttribute(name));previous.html=html;}else{const node=fresh.cloneNode(true);$('polygons').append(node);pathNodes.set(id,{node,html});}}
 for(const [id,value] of pathNodes)if(!desired.has(id)){value.node.remove();pathNodes.delete(id);}
}

// Paneles de la derecha (ficha, hojas, protocolos, resumen): se agrandan arrastrando el asa de su borde; el ancho queda guardado.
restaurarAnchos();conectarAsa($('asaPanel'),()=>updateTiles());conectarAsa($('asaBarra'),()=>updateTiles(),'izquierda');

function bindExport(){$('exportPDF').onclick=()=>{ $('modal').close();exportAtlas();};$('exportPNG').onclick=()=>{$('modal').close();exportAtlas('png');};}

// Proyecto exportable con rótulo y tabla: marcado, comparación de cortes o levantamiento (con el estado del rombo de su piso).
async function datosProyecto(doc,comparacion){if(!doc||!(doc.tipo==='levantamiento'||Array.isArray(doc.rooms)))return null;const nombres=new Map(uniqueRooms(data.rooms).map(r=>[r.code,r.name]));return datosExportacion(doc,comparacion,doc.tipo==='levantamiento'?await enlacePiso(doc.level):null,code=>nombres.get(code)||'',doc.tipo==='levantamiento'?filtroLevantamiento(doc.id):null);}
async function addExportLegend(pdf,info=null){
 const nota='Superficies auxiliares de consulta. No certifican límites técnicos.',fuentes=data.documents.map(d=>d.code+' ('+d.revision+')').join('; ');
 if(info){await paginasProyecto(pdf,PDFLib,info,{alcance:nivel.nombre+' / '+atlas.scope.name,nota,fuentes});return;}
 const font=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);let p=pdf.addPage([595,842]),y=800;
 const lines=[MARCA+' · '+obra.nombre+' - '+nivel.nombre+' / '+atlas.scope.name,...($('activeLegend').hidden?['Plano monocromatico / consulta actual']:[$('activeLegend').innerText]),nota,'Fuentes: '+fuentes];
 for(const raw of lines){const words=raw.replace(/[^\x20-\xFF\n]/g,'-').split(/\s+/);let line='';for(const word of words){if(font.widthOfTextAtSize(line+' '+word,10)>510){p.drawText(line,{x:40,y,size:10,font});y-=16;line=word;if(y<40){p=pdf.addPage([595,842]);y=800;}}else line+=(line?' ':'')+word;}if(line){p.drawText(line,{x:40,y,size:10,font});y-=22;if(y<40){p=pdf.addPage([595,842]);y=800;}}}
}

function revertLast(r){const old=JSON.parse(r.history[0].before_json);modal(`<h2>Revertir última corrección</h2><p>${esc(r.code)} · Se conservará todo el historial.</p><form id="revertForm"><label>Responsable<input name="responsible" required></label><label>Motivo<textarea name="reason" required></textarea></label><button class="primary">Guardar reversión</button></form>`);$('revertForm').onsubmit=async e=>{e.preventDefault();try{const f=new FormData(e.target);const b={version:r.version,responsible:f.get('responsible'),reason:'Reversión: '+f.get('reason'),code:old.code,name:old.name,finishes:old.finishes,diamond_bbox:old.diamond_bbox,polygon:old.polygon,holes:old.holes,geometry_parts:old.geometry_parts||null,geometry_status:'Pendiente de revisión',status:'Pendiente de revisión'};const saved=await api('/api/rooms/'+r.id,{method:'PATCH',body:JSON.stringify(b)});data.rooms[data.rooms.findIndex(x=>x.id===r.id)]=saved;selected=saved;await prepareViewer(atlas,uniqueRooms(data.rooms),aliases,await loadRuntime());$('modal').close();await runSearch();selected=saved;renderDetail();render();toast('Reversión guardada como nueva corrección, pendiente de revisión.');}catch(err){toast(err.message);}};}

for(const eventName of ['atlas-before-update','atlas-before-floor-change'])window.addEventListener(eventName,event=>{if(edit||document.querySelector('#contourEditor[open],#modal[open] form')){event.preventDefault();toast('Guarda o cierra la edición antes de continuar.');}});
window.addEventListener('atlas-floor-resume',()=>{ui?.show('map');requestAnimationFrame(()=>{setView(view);updateTiles();});});

for(const evento of ['atlas-room-progress-changed','atlas-observaciones-changed','atlas-avance-changed'])window.addEventListener(evento,()=>{if(selected)fichaRombo(selected);});
// Contornos corregidos en la nube con el editor: el visor ya recalculó la geometría; se redibuja el plano.
window.addEventListener('atlas-geometry-changed',()=>render());

async function enterSpatial(){
 marking?.close?.();
 if(edit)throw Error('Guarda el contorno antes de seleccionar superficies.');
 await disciplines?.switchMode('architecture');
 spatialSnapshot={data,atlas,doc,roomById,aliases,canonicalRooms,results,selected,filtered,view:[...view],runtime:await loadRuntime()};
 ui.closeFilters();ui.show('map');selected=null;filtered=false;isolation=false;
}
async function loadSpatialFloor(levelId){
 const floor=(globalThis.ATLAS_PISOS||[]).find(p=>p.id===levelId);if(!floor)throw Error('Piso no disponible.');const prefix=floor.datos||'';
 const response=await fetch(prefix+'runtime.json');if(!response.ok)throw Error('Guarda el plano de este piso para seleccionarlo sin conexión.');const runtime=decodeRuntime(await response.json());
 const next=structuredClone(runtime.data),index=new Map(next.rooms.map(r=>[r.id,r]));
 const resultsGeometry=await Promise.allSettled(next.documents.map(async d=>{const response=await fetch(prefix+'geometry/'+encodeURIComponent(d.id)+'.json');if(!response.ok)return;const geometry=await response.json();for(const r of geometry.rooms||[])if(index.has(r.id))Object.assign(index.get(r.id),r);}));
 if(resultsGeometry.some(r=>r.status==='rejected'))toast('No se pudieron cargar algunos contornos del piso. Revisa la conexión o descarga sus planos para trabajar sin red.');
 let saved={};try{saved=JSON.parse(localStorage.getItem('atlas-hpc-web-v1'+(levelId==='N-1'?'':'-'+levelId))||'{}');}catch{throw Error('No se pueden leer las correcciones locales del piso.');}
 next.rooms=next.rooms.map(r=>structuredClone(saved[r.id]||r));
 try{const contours=await fetch(prefix+'contornos.json');const value=contours.ok?await contours.json():[];runtime.contornos=combinarContornos(Array.isArray(value)?value:value.recintos||value.rooms||value.contornos||[],levelId);}catch{runtime.contornos=combinarContornos([],levelId);}
 try{const grid=await fetch(prefix+'ejes.json');spatialScale=grid.ok?await grid.json():null;}catch{spatialScale=null;}
 data=quitarObraComplementaria(next,levelId,runtime.atlas);atlas=runtime.atlas;roomById=new Map(data.rooms.map(r=>[r.id,r]));aliases=new Map();canonicalRooms=null;worldCache=new WeakMap();
 asignarSectores(data.rooms,world,spatialScale);worldCache=new WeakMap();conCapaSectores(runtime.map,atlas.scope,spatialScale);
 aliases=roomAliases(data.rooms,r=>world(r).position);
 doc=data.documents[0];results=uniqueRooms(data.rooms);selected=null;mountAtlas();await prepareViewer(atlas,results,aliases,runtime);setView(fullView());render();
}
async function restoreSpatial(){
 const previous=spatialSnapshot;if(!previous)return;
 ({data,atlas,doc,roomById,aliases,canonicalRooms,results,selected,filtered}=previous);worldCache=new WeakMap();mountAtlas();await prepareViewer(atlas,uniqueRooms(data.rooms),aliases,previous.runtime);setView(previous.view);spatialSnapshot=null;ui.show(volverAlPlano?'map':'work');render();
}
window.addEventListener('atlas-before-floor-change',event=>{if(spatial?.active()){event.preventDefault();toast('Aplica o cancela la selección en el plano antes de salir.');}});
