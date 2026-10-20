// Cambio de turno → códigos 37 y 83, 4 filas (sección 13.9).
import { formatear } from '../util/fechas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, personaPorRol, separarInconsistencias } from './comunes.js';
import { controlCambioTurno, controlMismaPersona } from './coherencia.js';

// Cada fila cita la fecha de la otra fila de la misma persona: el 37 dice cuándo devuelve
// y el 83 por qué día trabajado es. Con varias fechas (unificación entre páginas) va en plural.
export function observacionCambio({ concepto, nombres, fechas = [] }) {
  const textos = fechas.map(formatear);
  const lista = textos.length > 1 ? `${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}` : textos[0];
  const dias = textos.length > 1 ? `los días ${lista}` : `el día ${lista}`;
  if (concepto === 37) {
    return textos.length ? `Cambio de turno ${nombres} y devuelve ${dias}` : `Cambio de turno ${nombres}`;
  }
  return textos.length ? `Devolución cambio de turno ${nombres}, por lo trabajado ${dias}.` : `Devolución cambio de turno ${nombres}`;
}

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
    { persona: solicitante, rol: 'solicitante', concepto: 37, fecha: C, relacionada: D, avisos: cambio.avisos },
    { persona: aceptante, rol: 'aceptante', concepto: 37, fecha: D, relacionada: C, avisos: devolucion.avisos },
    { persona: solicitante, rol: 'solicitante', concepto: 83, fecha: D, relacionada: C, avisos: devolucion.avisos },
    { persona: aceptante, rol: 'aceptante', concepto: 83, fecha: C, relacionada: D, avisos: cambio.avisos },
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
    fila.nombresCambio = nombres;
    fila.fechasRelacionadas = d.relacionada ? [d.relacionada] : [];
    fila.observaciones = observacionCambio({ concepto: d.concepto, nombres, fechas: fila.fechasRelacionadas });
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
