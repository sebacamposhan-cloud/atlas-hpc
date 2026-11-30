// Exportar el plano filtrado (botones «PDF con plano» y «Excel» de la simbología del plano), en cualquier capa de recintos
// (Arquitectura, Pavimentos, Cielos, Muros, Pinturas): lo que se ve en el plano. El PDF lleva el piso completo con los
// recintos del filtro iluminados y el resto atenuado, el piso y la simbología en el rótulo, y después hojas A4 con el
// resumen por categoría (recintos y m²) y la tabla de recintos. El Excel lleva el mismo resumen y la misma tabla, con el
// formato de informe (excel-informe.mjs). En Pavimentos, los «Recintos con retorno» marcados entran con su contorno
// magenta y la columna Retorno. El dibujo lo hace app.js (exportarFiltro); aquí se arman los datos con el mismo formato de
// la exportación de proyectos (marking-overlay.mjs, paginasProyecto). Sin DOM: lo prueba filtro-exportar-test.mjs.
import {codigoPiso} from './marking-overlay.mjs';
import {MARCA} from './level.mjs';

// El mismo magenta del contorno en el plano (app.js) y en la simbología (workspace.css).
export const COLOR_RETORNO = '#e6007e';
// Superficie declarada del recinto («43,84 m²», «1.234,5 m²») en m²; 0 si no tiene.
export function areaRecinto(r) {
  const v = parseFloat(String(r?.declared_area ?? '').replace(/m(²|2)/, '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : 0;
}
const redondear = v => Math.round(v * 100) / 100;
const m2Texto = v => v ? v.toLocaleString('es-CL', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '—';
const porCodigo = (a, b) => String(a.code).localeCompare(String(b.code), 'es', {numeric: true});

// capa: nombre de la capa activa («Pavimentos»). filtros: [{capa, valores: [nombres]}]. leyenda: [{nombre, color}] en el
// orden de la simbología. recintos: [{code, name, sector, area, enFiltro, categorias: [{nombre, color}], retorno}], lo que se
// ve en el plano: enFiltro = cumple el filtro de categorías (se pinta y cuenta en el resumen); los demás entran solo por
// tener retorno. retornos: true si «Recintos con retorno» está marcado. total: recintos del piso. autor: sesión o vacío.
// Devuelve {pdf, excel, archivo}: los dos con piso, título, rótulo (leyenda), resumen y tabla.
export function informeFiltro({level, nivelNombre, capa, filtros = [], leyenda = [], recintos = [], total = 0, retornos = false, autor = '', at = new Date().toISOString()}) {
  const activos = filtros.filter(f => f.valores?.length && !f.valores.every(v => v === '∅'));
  const texto = activos.map(f => `${f.capa}: ${f.valores.join(', ')}`).join(' · ');
  const lista = [...recintos].sort(porCodigo), enFiltro = lista.filter(r => r.enFiltro), conRetorno = lista.filter(r => r.retorno);
  const soloRetornos = retornos && !enFiltro.length;

  // Resumen por categoría: recintos del filtro con esa categoría y su superficie (solo retornos: los pavimentos de los
  // recintos con retorno). Un recinto con dos categorías cuenta en las dos; el total es de recintos distintos.
  const cuenta = new Map(leyenda.map(e => [e.nombre, {nombre: e.nombre, color: e.color, n: 0, m2: 0}]));
  for (const r of soloRetornos ? conRetorno : enFiltro) for (const c of r.categorias || []) {
    if (!cuenta.has(c.nombre)) cuenta.set(c.nombre, {nombre: c.nombre, color: c.color, n: 0, m2: 0});
    const e = cuenta.get(c.nombre); e.n++; e.m2 += r.area || 0;
  }
  const categorias = [...cuenta.values()].filter(e => e.n);
  const sumar = rs => redondear(rs.reduce((s, r) => s + (r.area || 0), 0));
  const filaRetorno = retornos ? [{nombre: 'Recintos con retorno', color: COLOR_RETORNO, contorno: true, n: conRetorno.length, m2: sumar(conRetorno)}] : [];
  const resumenDe = numero => ({
    columnas: ['Categoría', 'Recintos', 'm²'], anchos: [7, 1.5, 1.5],
    filas: [...categorias.map(e => ({...e, m2: redondear(e.m2)})), ...filaRetorno].map(e => [{texto: e.nombre, color: e.color, ...(e.contorno ? {contorno: true} : {})}, numero ? e.n : String(e.n), numero ? e.m2 : m2Texto(e.m2)])
      .concat([[`Total: ${lista.length === 1 ? '1 recinto' : lista.length + ' recintos'}`, numero ? lista.length : String(lista.length), numero ? sumar(lista) : m2Texto(sumar(lista))]])
  });

  const titulo = soloRetornos ? `Recintos con retorno · ${nivelNombre}` : `${capa} · ${nivelNombre}`;
  const proposito = [texto ? 'Plano filtrado: ' + texto : soloRetornos ? '' : 'Plano coloreado por ' + capa.toLowerCase() + ', sin filtro de categorías',
    retornos ? 'Recintos con retorno marcados con contorno magenta' : ''].filter(Boolean).join(' · ');
  const base = {
    piso: codigoPiso(level), titulo, autor: autor || MARCA, proposito, actualizado: at, tipo: 'Plano filtrado',
    detalle: `${lista.length} de ${total || lista.length} recintos del piso`,
    // Rótulo del plano: las categorías pintadas y el contorno de los retornos.
    leyenda: [...(soloRetornos ? [] : categorias.map(e => ({nombre: e.nombre, color: e.color, n: e.n}))), ...filaRetorno.map(e => ({nombre: e.nombre, color: e.color, n: e.n, contorno: true}))]
  };
  const columnas = ['Código', 'Recinto', 'Sector', capa, 'm²', ...(retornos ? ['Retorno'] : [])];
  const fila = (r, numero) => {
    const c = r.categorias || [];
    return [r.code, r.name || '', r.sector ? String(r.sector) : '—',
      c.length ? {texto: c.map(x => x.nombre).join(' / '), color: c[0].color || '#ffffff'} : {texto: 'Sin dato', color: '#ffffff'},
      numero ? (r.area ? redondear(r.area) : '') : m2Texto(r.area),
      ...(retornos ? [r.retorno ? {texto: 'Sí', color: COLOR_RETORNO, contorno: true} : 'No'] : [])];
  };
  const pdf = {...base, resumen: resumenDe(false), columnas, anchos: [1.9, 3.1, 1.1, 3.6, 1, ...(retornos ? [1.1] : [])], filas: lista.map(r => fila(r, false))};
  const excel = {...base, resumen: resumenDe(true), columnas, filas: lista.map(r => fila(r, true))};
  const archivo = [soloRetornos ? 'Recintos con retorno' : 'Plano filtrado', ...(soloRetornos ? [] : [capa]), ...activos.flatMap(f => f.valores), ...(retornos && !soloRetornos ? ['con retorno'] : [])].join(' - ');
  return {pdf, excel, archivo};
}
// Nombre del archivo: capa y valores filtrados, «Plano filtrado - Pavimentos - 105 · Pav. Vinílico» (archivo() suma el piso).
export function nombreArchivo(info) {
  return String(info.archivo || info || 'Plano filtrado').replace(/[^\p{L}\p{N} _.,-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}
