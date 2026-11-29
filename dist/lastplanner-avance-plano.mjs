// Hoja de avance de Last Planner sobre el plano: al tocar un recinto con actividades publicadas de la semana se marca su
// avance con un toque (0 · 25 · 50 · 75 · 100 %), sin formulario ni asistencia obligatoria (decisión de Mauro, 2026-11-23).
// El recinto cambia de color en el plano con la paleta única de ATLAS: gris sin avance, amarillo en ejecución, azul al
// 100 % (terminado, por revisar) y verde cuando se verifica.
// Desde la misma hoja se cierra la actividad completa (decisión de Mauro, 2026-11-29): «Cumplida» cuando todos sus recintos
// están al 100 % (verifica los avances marcados; la foto es opcional) y «No cumplida» pasado el término, con su causa. El
// cierre actualiza el PPC del resumen ejecutivo.
import {isoToday} from './lastplanner-cycle-model.mjs';

const PASOS = [0, 25, 50, 75, 100];
let hoja = null;
const fechaCorta = f => f ? f.split('-').reverse().join('-') : '';

export function abrirHojaAvance({room, esc, actividades, avance, guardar, abrirFicha, resumen, cerrar, causas = [], hoy = isoToday()}) {
  hoja?.remove();
  hoja = document.createElement('dialog');
  hoja.className = 'lpAvanceHoja';
  hoja.dataset.sinFlujo = '';
  hoja.setAttribute('aria-labelledby', 'lpAvanceTitulo');
  let noCumplida = null; // id de la actividad con el formulario de causa abierto
  const pintar = (mensaje = '', alerta = false) => {
    const lista = actividades();
    hoja.innerHTML = `<header><div><h2 id="lpAvanceTitulo">${esc(room.code)}</h2><p>${esc(room.name || '')}</p></div>
      <button type="button" data-cerrar aria-label="Cerrar">×</button></header>
      <label class="lpAvanceFecha">Fecha del avance<input type="date" data-fecha value="${hoja.dataset.fecha || hoy}" max="${hoy}"></label>
      ${lista.map(a => {
        const actual = Math.round(avance(a) * 100), r = resumen ? resumen(a) : null, termino = a.compromisoOriginal?.finPlan || a.finPlan;
        const listo = r && r.completos === r.total, vencida = termino && hoy > termino;
        return `<section class="lpAvanceActividad" data-actividad="${esc(a.id)}"><h3>${esc(a.actividad)}</h3>
          <p>${esc(a.responsable || '')}${a.especialidad ? ' · ' + esc(a.especialidad) : ''} · avance del recinto: <b>${actual} %</b></p>
          <div class="lpAvancePasos" role="group" aria-label="Avance de ${esc(a.actividad)} en ${esc(room.code)}">${PASOS.map(p =>
            `<button type="button" data-paso="${p}" aria-pressed="${p === actual}" class="${p === 100 ? 'lpPasoListo' : ''}">${p} %${p === 100 ? ' ✓' : ''}</button>`).join('')}</div>
          ${cerrar ? `<p class="lpAvanceResumen">Actividad: ${r ? `${r.completos} de ${r.total} recintos al 100 %` : ''} · término ${esc(fechaCorta(termino))}</p>
          <div class="lpAvanceCierre"><button type="button" data-cumplida ${listo ? '' : 'disabled'} title="${listo ? 'Cierra la actividad como cumplida' : 'Se activa con todos los recintos al 100 %'}">Cumplida ✓</button>
            <button type="button" data-no-cumplida ${vencida ? '' : 'disabled'} title="${vencida ? 'Registrar el incumplimiento con su causa' : 'Se puede marcar pasado el término planificado'}">No cumplida…</button></div>
          ${noCumplida === a.id ? `<div class="lpAvanceCausa"><label>Causa principal<select data-causa>${causas.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
            <label>Qué pasó<textarea data-nota rows="2" maxlength="2000" placeholder="Ej.: faltó material de cielo"></textarea></label>
            <button type="button" data-confirmar-no class="primary">Confirmar no cumplida</button></div>` : ''}` : ''}</section>`;
      }).join('') || '<p>Este recinto ya no tiene actividades abiertas esta semana.</p>'}
      <p class="lpAvanceMensaje" role="${alerta ? 'alert' : 'status'}">${esc(mensaje)}</p>
      <footer><button type="button" data-ficha>Ver ficha del recinto</button><button type="button" data-cerrar class="primary">Listo</button></footer>`;
    hoja.querySelectorAll('[data-cerrar]').forEach(b => b.onclick = () => hoja.close());
    hoja.querySelector('[data-ficha]').onclick = () => { hoja.close(); abrirFicha(); };
    hoja.querySelector('[data-fecha]').onchange = e => { hoja.dataset.fecha = e.target.value; };
    const actividadDe = b => actividades().find(x => x.id === b.closest('[data-actividad]').dataset.actividad);
    const ejecutar = async (b, accion, ok) => {
      const a = actividadDe(b);
      if (!a) return;
      b.closest('[data-actividad]').querySelectorAll('button').forEach(x => x.disabled = true);
      hoja.querySelector('.lpAvanceMensaje').textContent = 'Guardando…';
      try { await accion(a); noCumplida = null; pintar(ok(a)); }
      catch (error) { pintar(error.message || 'No se pudo guardar.', true); }
    };
    hoja.querySelectorAll('[data-paso]').forEach(b => b.onclick = () => ejecutar(b,
      a => guardar(a, Number(b.dataset.paso), hoja.querySelector('[data-fecha]').value || hoy),
      a => `${a.actividad}: ${b.dataset.paso} % guardado en este equipo.`));
    hoja.querySelectorAll('[data-cumplida]').forEach(b => b.onclick = () => ejecutar(b,
      a => cerrar(a, 'Cumplida', {nota: 'Cumplida marcada en el plano'}),
      a => `${a.actividad}: cerrada como Cumplida. El PPC ya la cuenta.`));
    hoja.querySelectorAll('[data-no-cumplida]').forEach(b => b.onclick = () => { noCumplida = actividadDe(b)?.id || null; pintar(); });
    hoja.querySelectorAll('[data-confirmar-no]').forEach(b => b.onclick = () => {
      const caja = b.closest('.lpAvanceCausa'), nota = caja.querySelector('[data-nota]').value.trim();
      if (!nota) { caja.querySelector('[data-nota]').focus(); hoja.querySelector('.lpAvanceMensaje').textContent = 'Escribe qué pasó para registrar la causa.'; return; }
      ejecutar(b, a => cerrar(a, 'Incumplida', {causa: caja.querySelector('[data-causa]').value, nota}),
        a => `${a.actividad}: registrada como No cumplida. El PPC ya la cuenta.`);
    });
  };
  pintar();
  hoja.addEventListener('close', () => { hoja?.remove(); hoja = null; });
  document.body.append(hoja);
  hoja.showModal();
  return hoja;
}
