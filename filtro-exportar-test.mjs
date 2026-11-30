import assert from 'node:assert/strict';
import fs from 'node:fs';
import {informeFiltro, nombreArchivo, areaRecinto, COLOR_RETORNO} from './dist/filtro-exportar.mjs';
import {libroInforme} from './dist/excel-informe.mjs';
import {colorIlegible, colorLegible, PALETA} from './dist/layers.mjs';

// Superficie declarada con coma decimal y punto de miles.
assert.equal(areaRecinto({declared_area: '43,84 m²'}), 43.84);
assert.equal(areaRecinto({declared_area: '1.234,5 m2'}), 1234.5);
assert.equal(areaRecinto({declared_area: ''}), 0);
assert.equal(areaRecinto({}), 0);

// Pinturas con filtro de sector: título, filtro aplicado, resumen por categoría con m² y tabla por código con sector y m².
const epoxica = {nombre: '13 · Pintura epóxica', color: '#00b8d9'}, esmalte = {nombre: '12 · Esmalte', color: '#ffb000'};
const {pdf, excel, archivo} = informeFiltro({level: 'N02', nivelNombre: 'Nivel 2', capa: 'Pinturas', total: 355, autor: 'Usuario de prueba', at: '2026-11-11T22:00:00.000Z',
  filtros: [{capa: 'Sectores', valores: ['Sector 3']}, {capa: 'Pinturas', valores: []}],
  leyenda: [{...epoxica, n: 38}, {nombre: '11 · Esmalte al agua', color: '#2ecc40', n: 0}, {...esmalte, n: 1}],
  recintos: [{code: '4.4.2.1.10-1', name: 'Box', sector: '3', area: 14.08, enFiltro: true, categorias: [epoxica]},
    {code: '4.4.2.1.2-1', name: 'Pasillo', sector: '3', area: 30.42, enFiltro: true, categorias: [epoxica, esmalte]},
    {code: '4.4.2.1.3-1', name: '', sector: '', area: 0, enFiltro: true, categorias: []}]});
assert.equal(pdf.piso, 'N02');
assert.equal(pdf.titulo, 'Pinturas · Nivel 2');
assert.equal(pdf.tipo, 'Plano filtrado');
assert.equal(pdf.proposito, 'Plano filtrado: Sectores: Sector 3');
assert.equal(pdf.detalle, '3 de 355 recintos del piso');
assert.equal(pdf.autor, 'Usuario de prueba');
assert.deepEqual(pdf.leyenda, [{...epoxica, n: 2}, {...esmalte, n: 1}], 'rótulo: solo las categorías con recintos exportados');
assert.deepEqual(pdf.columnas, ['Código', 'Recinto', 'Sector', 'Pinturas', 'm²'], 'sin retornos no hay columna Retorno');
assert.equal(pdf.anchos.length, pdf.columnas.length);
assert.deepEqual(pdf.filas.map(f => f[0]), ['4.4.2.1.2-1', '4.4.2.1.3-1', '4.4.2.1.10-1'], 'orden numérico de códigos');
assert.deepEqual(pdf.filas[0], ['4.4.2.1.2-1', 'Pasillo', '3', {texto: '13 · Pintura epóxica / 12 · Esmalte', color: '#00b8d9'}, '30,42']);
assert.deepEqual(pdf.filas[1], ['4.4.2.1.3-1', '', '—', {texto: 'Sin dato', color: '#ffffff'}, '—']);
// Resumen: un recinto con dos categorías cuenta en las dos; el total es de recintos distintos.
assert.deepEqual(pdf.resumen.columnas, ['Categoría', 'Recintos', 'm²']);
assert.deepEqual(pdf.resumen.filas, [[{texto: epoxica.nombre, color: epoxica.color}, '2', '44,50'], [{texto: esmalte.nombre, color: esmalte.color}, '1', '30,42'], ['Total: 3 recintos', '3', '44,50']]);
// En el Excel los números van como números.
assert.deepEqual(excel.resumen.filas.at(-1), ['Total: 3 recintos', 3, 44.5]);
assert.equal(excel.filas[0][4], 30.42);
assert.equal(excel.filas[1][4], '');
assert.equal(nombreArchivo(archivo), 'Plano filtrado - Pinturas - Sector 3');

// Pavimentos con todas las categorías desmarcadas y solo «Recintos con retorno»: el plano de retornos.
const vinilico = {nombre: '105 · Pav. Vinílico', color: '#7b61ff'};
const soloRet = informeFiltro({level: 'N02', nivelNombre: 'Nivel 2', capa: 'Pavimentos', total: 355, retornos: true, at: '2026-11-29T12:00:00.000Z',
  filtros: [{capa: 'Pavimentos', valores: ['∅']}], leyenda: [],
  recintos: [{code: '2.1.5', name: 'Baño', sector: '2', area: 4.8, enFiltro: false, categorias: [vinilico], retorno: true},
    {code: '2.1.4', name: 'Box', sector: '2', area: 14.2, enFiltro: false, categorias: [vinilico], retorno: true}]});
assert.equal(soloRet.pdf.titulo, 'Recintos con retorno · Nivel 2');
assert.equal(soloRet.pdf.proposito, 'Recintos con retorno marcados con contorno magenta', 'el ∅ de «ninguna categoría» no se nombra como filtro');
assert.deepEqual(soloRet.pdf.leyenda, [{nombre: 'Recintos con retorno', color: COLOR_RETORNO, n: 2, contorno: true}]);
assert.deepEqual(soloRet.pdf.columnas, ['Código', 'Recinto', 'Sector', 'Pavimentos', 'm²', 'Retorno']);
assert.deepEqual(soloRet.pdf.filas[0], ['2.1.4', 'Box', '2', {texto: '105 · Pav. Vinílico', color: '#7b61ff'}, '14,20', {texto: 'Sí', color: COLOR_RETORNO, contorno: true}]);
// Solo retornos: el resumen desglosa los pavimentos de esos recintos (el rótulo del plano, solo el contorno).
assert.deepEqual(soloRet.pdf.resumen.filas, [[{texto: '105 · Pav. Vinílico', color: '#7b61ff'}, '2', '19,00'], [{texto: 'Recintos con retorno', color: COLOR_RETORNO, contorno: true}, '2', '19,00'], ['Total: 2 recintos', '2', '19,00']]);
assert.equal(nombreArchivo(soloRet.archivo), 'Recintos con retorno');

// Categorías marcadas y retornos juntos: los dos, sumados, como en el plano; el recinto con retorno que no está en el filtro
// no cuenta en su categoría pero sí en «Recintos con retorno» y en el total.
const mixto = informeFiltro({level: 'N01', nivelNombre: 'Nivel 1', capa: 'Pavimentos', total: 300, retornos: true,
  filtros: [{capa: 'Pavimentos', valores: ['105 · Pav. Vinílico']}], leyenda: [{...vinilico, n: 1}],
  recintos: [{code: 'A', name: 'Sala', area: 10, enFiltro: true, categorias: [vinilico], retorno: false},
    {code: 'B', name: 'Baño', area: 5, enFiltro: false, categorias: [{nombre: '106 · Antideslizante', color: '#ff6a00'}], retorno: true}]});
assert.deepEqual(mixto.excel.resumen.filas, [[{texto: '105 · Pav. Vinílico', color: '#7b61ff'}, 1, 10], [{texto: 'Recintos con retorno', color: COLOR_RETORNO, contorno: true}, 1, 5], ['Total: 2 recintos', 2, 15]]);
assert.deepEqual(mixto.excel.filas.map(f => f.at(-1)), ['No', {texto: 'Sí', color: COLOR_RETORNO, contorno: true}]);
assert.equal(mixto.pdf.proposito, 'Plano filtrado: Pavimentos: 105 · Pav. Vinílico · Recintos con retorno marcados con contorno magenta');
assert.equal(nombreArchivo(mixto.archivo), 'Plano filtrado - Pavimentos - 105 Pav. Vinílico - con retorno');

// Sin filtro: todo el piso coloreado por la capa.
const sinFiltro = informeFiltro({level: 'N-1', nivelNombre: 'Nivel −1', capa: 'Sectores', recintos: [{code: 'A', enFiltro: true, categorias: []}]});
assert.equal(sinFiltro.pdf.piso, 'S01');
assert.equal(sinFiltro.pdf.proposito, 'Plano coloreado por sectores, sin filtro de categorías');
assert.equal(sinFiltro.pdf.autor, 'ATLAS');

// El Excel se arma con el resumen (celda de categoría unida hasta antes de las cantidades) y la tabla.
const xlsx = new TextDecoder('utf-8').decode(libroInforme(soloRet.excel, {hoja: 'Pavimentos'}));
assert.ok(xlsx.includes('Recintos con retorno') && xlsx.includes('Total: 2 recintos') && xlsx.includes('<mergeCell ref="A') && xlsx.includes('Retorno'));

// Paleta con filtro: los grises y los casi negros se reemplazan por un color libre de la paleta.
assert.ok(colorIlegible('#8b959e') && colorIlegible('#ffffff') && colorIlegible('#101010') && colorIlegible('') && !colorIlegible('#00b8d9') && !colorIlegible('#ffd60a') && !colorIlegible('#0057ff'));
assert.equal(colorLegible('x', new Set(['#00b8d9'])), PALETA[1]);
assert.ok(PALETA.includes(colorLegible('x', new Set(PALETA))));
assert.ok(PALETA.every(c => !colorIlegible(c)), 'ningún color de la paleta es gris');

// La leyenda del plano tiene el botón y la app arma el PDF recortado al ámbito del piso (el piso 1 ya no muestra la A-510).
const workspace = fs.readFileSync('dist/workspace.mjs', 'utf8'), app = fs.readFileSync('dist/app.js', 'utf8');
assert.ok(workspace.includes('data-filtro-exportar="pdf"') && workspace.includes('data-filtro-exportar="excel"') && workspace.includes('ctx.exportarFiltro?.(b.dataset.filtroExportar)') && workspace.includes('resumenFiltro,'));
assert.ok(workspace.includes('a=aspecto(active,key)') && workspace.includes('swatch=(type,key)=>{const a=aspecto(type,key)'), 'plano y simbología usan el mismo color legible');
assert.ok(!fs.readFileSync('dist/navegacion.css', 'utf8').includes('.legendExportar'), 'los botones de exportar no se esconden con las funciones del piso');
assert.ok(app.includes("async function exportarFiltro(formato='pdf')") && app.includes('createWorkspace({esc,exportarFiltro,cuantosExportar:') && app.includes('async function lienzoPlano(info)'));
assert.ok(app.includes('{canvas,ctx,u,kx,recorte}=await lienzoPlano(info)'), 'la exportación de proyectos usa el mismo recorte');
assert.ok(!/Sector \$\{(esc\()?d\.sector/.test(app), 'Documentos originales nombra láminas, no sectores');
assert.ok(fs.readFileSync('scripts/prepare-offline.mjs', 'utf8').includes("'filtro-exportar.mjs'"));
console.log('filtro-exportar-test: ok');
