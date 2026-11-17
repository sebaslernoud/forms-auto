// Cambio de turno → 2 filas 37, una por persona (sección 13.9).
// Cada persona tiene un 37 en el día que trabaja por la otra y, en FechaNov28, el día en que se
// devuelve el cambio. Ej.: Juan trabaja el 28/10 y Cata el 29/10 → Juan: 37 el 28/10 con
// FechaNov28 29/10; Cata: 37 el 29/10 con FechaNov28 28/10.
// Si el formulario tiene una sola persona (la otra sin nombre ni legajo), es un cambio de
// horario → una fila 22 el día del cambio.
import { compararFechas, formatear } from '../util/fechas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, personaPorRol, separarInconsistencias, unirPartes } from './comunes.js';
import { controlMismaPersona } from './coherencia.js';

// Observación del 37: primero la persona de la fila y después la otra, con sus dos fechas.
// Ej.: "FRANCO PAEZ x FRANCO RODRIGUEZ - Día del Cambio: 19/10/2026 - Día de devolución: 23/10/2026".
// Si falta una fecha, se omite ese tramo.
export function observacionCambio({ propio, otro, diaCambio, diaDevolucion }) {
  return unirPartes([
    `${propio ?? '(sin nombre)'} x ${otro ?? '(sin nombre)'}`,
    diaCambio ? `Día del Cambio: ${formatear(diaCambio)}` : null,
    diaDevolucion ? `Día de devolución: ${formatear(diaDevolucion)}` : null,
  ], ' - ');
}

// Una persona cuenta si tiene nombre o legajo escrito.
function tieneDatos(persona) {
  if (!persona) return false;
  return [persona.nombre, persona.legajoTexto].some((v) => v !== null && v !== undefined && String(v).trim() !== '');
}

// Cambio de horario (22): una fila para la única persona del formulario, el día del cambio.
// Casi siempre es en el mismo día; una fecha de devolución distinta va a Revisar.
function reglaCambioHorario({ datos, pagina, hoy, persona }) {
  const ct = datos.cambioTurno || {};
  const fila = crearFila({ pagina, hoy });
  fila.concepto = 22;
  fila.cantidad = 1;
  asignarPersona(fila, persona);

  const cambio = leerFecha(ct.fechaCambio, hoy);
  const devolucion = leerFecha(ct.fechaDevolucion, hoy);
  agregarMotivos(fila, cambio.avisos);
  fila.fechaDesde = cambio.fecha;
  fila.fechaHasta = cambio.fecha;
  fila.observaciones = cambio.fecha ? `Cambio de horario el ${formatear(cambio.fecha)}.` : 'Cambio de horario.';
  if (cambio.fecha && devolucion.fecha && compararFechas(devolucion.fecha, cambio.fecha) !== 0) {
    agregarMotivos(fila, MOTIVOS.cambioHorarioFechasDistintas(formatear(cambio.fecha), formatear(devolucion.fecha)));
  }

  // Que falte el compañero es lo esperado en un cambio de horario: se descartan esos avisos de la IA.
  const { datos: resto } = separarInconsistencias(datos, /acept|compa[ñn]er|segunda persona|otra persona|una sola persona/i, { incluirDudas: true });
  // La IA puede deducir 37 porque el formulario es de cambio de turno; la regla decide el 22.
  const deducidos = (resto.novedad?.codigosDeducidos || []).map((c) => (c === 37 ? 22 : c));
  const datosFormulario = { ...resto, novedad: resto.novedad ? { ...resto.novedad, codigosDeducidos: deducidos } : resto.novedad };

  return finalizarFormulario([fila], datosFormulario, { esperados: [22], tipoLegible: 'cambio de horario' });
}

export function reglaCambioTurno({ datos, pagina, hoy }) {
  const ct = datos.cambioTurno || {};
  const solicitante = personaPorRol(datos, 'solicitante');
  const aceptante = personaPorRol(datos, 'aceptante');

  // Una sola persona con datos: cambio de horario.
  if (tieneDatos(solicitante) !== tieneDatos(aceptante)) {
    return reglaCambioHorario({ datos, pagina, hoy, persona: tieneDatos(solicitante) ? solicitante : aceptante });
  }

  const cambio = leerFecha(ct.fechaCambio, hoy);
  const devolucion = leerFechaPosterior(ct.fechaDevolucion, cambio.fecha, hoy);
  const C = cambio.fecha;
  const D = devolucion.fecha;
  // Cada fila usa las dos fechas, así que lleva los avisos de ambas.
  const avisos = [...cambio.avisos, ...devolucion.avisos];

  const definicion = [
    { persona: solicitante, otra: aceptante, rol: 'solicitante', fecha: C, devuelve: D },
    { persona: aceptante, otra: solicitante, rol: 'aceptante', fecha: D, devuelve: C },
  ];

  const filas = definicion.map((d, orden) => {
    const fila = crearFila({ pagina, orden, hoy });
    fila.concepto = 37;
    fila.cantidad = 1;
    if (d.persona) {
      asignarPersona(fila, d.persona);
    } else {
      agregarMotivos(fila, MOTIVOS.faltaIdentificar(d.rol));
    }
    agregarMotivos(fila, avisos);
    fila.fechaDesde = d.fecha;
    fila.fechaHasta = d.fecha;
    fila.fechaNov28 = d.devuelve;
    fila.observacionBase = observacionCambio({ propio: d.persona?.nombre, otro: d.otra?.nombre, diaCambio: d.fecha, diaDevolucion: d.devuelve });
    fila.observaciones = fila.observacionBase;
    return fila;
  });

  // Pareja del cambio, para unificar formularios repetidos entre páginas (unificarCambiosTurno.js).
  // Solo se marca si ambos legajos se pudieron interpretar.
  const legajoSol = solicitante ? normalizarLegajo(solicitante.legajoTexto, false).legajo : null;
  const legajoAcep = aceptante ? normalizarLegajo(aceptante.legajoTexto, false).legajo : null;
  if (legajoSol !== null && legajoAcep !== null) {
    for (const fila of filas) fila.parejaCambio = `${legajoSol}/${legajoAcep}`;
  }

  const motivosFormulario = controlMismaPersona(solicitante, aceptante);

  // Devolver el cambio por adelantado o el mismo día está permitido: se descartan los avisos de la IA que lo marquen.
  const { datos: datosFormulario } = separarInconsistencias(datos, /devoluci[\s\S]*(anterior|antes|mismo d[ií]a)|(anterior|antes|mismo d[ií]a)[\s\S]*devoluci/i);

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados: [37],
    tipoLegible: 'cambio de turno',
    agrupar: true,
  });
}
