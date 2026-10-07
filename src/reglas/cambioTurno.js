// Cambio de turno → códigos 37 y 83, 4 filas (sección 13.9).
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, personaPorRol, separarInconsistencias } from './comunes.js';
import { controlCambioTurno, controlMismaPersona } from './coherencia.js';

export function reglaCambioTurno({ datos, pagina, hoy }) {
  const ct = datos.cambioTurno || {};
  const solicitante = personaPorRol(datos, 'solicitante');
  const aceptante = personaPorRol(datos, 'aceptante');

  const cambio = leerFecha(ct.fechaCambio, hoy);
  const devolucion = leerFechaPosterior(ct.fechaDevolucion, cambio.fecha, hoy);
  const C = cambio.fecha;
  const D = devolucion.fecha;

  const nombres = `${solicitante?.nombre ?? '(sin nombre)'} / ${aceptante?.nombre ?? '(sin nombre)'}`;
  const definicion = [
    { persona: solicitante, rol: 'solicitante', concepto: 37, fecha: C, avisos: cambio.avisos, obs: `Cambio de turno ${nombres}` },
    { persona: aceptante, rol: 'aceptante', concepto: 37, fecha: D, avisos: devolucion.avisos, obs: `Cambio de turno ${nombres}` },
    { persona: solicitante, rol: 'solicitante', concepto: 83, fecha: D, avisos: devolucion.avisos, obs: `Devolución cambio de turno ${nombres}` },
    { persona: aceptante, rol: 'aceptante', concepto: 83, fecha: C, avisos: cambio.avisos, obs: `Devolución cambio de turno ${nombres}` },
  ];

  const filas = definicion.map((d, orden) => {
    const fila = crearFila({ pagina, orden, hoy });
    fila.concepto = d.concepto;
    fila.cantidad = 1;
    if (d.persona) {
      asignarPersona(fila, d.persona);
    } else {
      agregarMotivos(fila, MOTIVOS.faltaIdentificar(d.rol));
    }
    agregarMotivos(fila, d.avisos);
    fila.fechaDesde = d.fecha;
    fila.fechaHasta = d.fecha;
    fila.observaciones = d.obs;
    return fila;
  });

  // Pareja del cambio, para unificar formularios repetidos entre páginas (unificarCambiosTurno.js).
  // Solo se marca si ambos legajos se pudieron interpretar.
  const legajoSol = solicitante ? normalizarLegajo(solicitante.legajoTexto, false).legajo : null;
  const legajoAcep = aceptante ? normalizarLegajo(aceptante.legajoTexto, false).legajo : null;
  if (legajoSol !== null && legajoAcep !== null) {
    for (const fila of filas) fila.parejaCambio = `${legajoSol}/${legajoAcep}`;
  }

  const motivosFormulario = [
    ...controlCambioTurno({ fechaCambio: C, fechaDevolucion: D }),
    ...controlMismaPersona(solicitante, aceptante),
  ];

  // Devolver el cambio por adelantado está permitido: se descartan los avisos de la IA que lo marquen.
  const { datos: datosFormulario } = separarInconsistencias(datos, /devoluci[\s\S]*(anterior|antes)|(anterior|antes)[\s\S]*devoluci/i);

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados: [37, 83],
    tipoLegible: 'cambio de turno',
    agrupar: true,
  });
}
