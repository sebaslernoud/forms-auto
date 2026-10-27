// Cambio de turno → 2 filas 37, una por persona (sección 13.9).
// Cada persona tiene un 37 en el día que trabaja por la otra y, en FechaNov28, el día en que se
// devuelve el cambio. Ej.: Juan trabaja el 28/10 y Cata el 29/10 → Juan: 37 el 28/10 con
// FechaNov28 29/10; Cata: 37 el 29/10 con FechaNov28 28/10.
import { formatear } from '../util/fechas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, personaPorRol, separarInconsistencias, unirPartes } from './comunes.js';
import { controlCambioTurno, controlMismaPersona } from './coherencia.js';

// Observación del 37: primero la persona de la fila y después la otra, con sus dos fechas.
// Ej.: "FRANCO PAEZ x FRANCO RODRIGUEZ - Día del Franco: 19/10/2026 - Día de devolución: 23/10/2026".
// Si falta una fecha, se omite ese tramo.
export function observacionCambio({ propio, otro, diaFranco, diaDevolucion }) {
  return unirPartes([
    `${propio ?? '(sin nombre)'} x ${otro ?? '(sin nombre)'}`,
    diaFranco ? `Día del Franco: ${formatear(diaFranco)}` : null,
    diaDevolucion ? `Día de devolución: ${formatear(diaDevolucion)}` : null,
  ], ' - ');
}

export function reglaCambioTurno({ datos, pagina, hoy }) {
  const ct = datos.cambioTurno || {};
  const solicitante = personaPorRol(datos, 'solicitante');
  const aceptante = personaPorRol(datos, 'aceptante');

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
    fila.observacionBase = observacionCambio({ propio: d.persona?.nombre, otro: d.otra?.nombre, diaFranco: d.fecha, diaDevolucion: d.devuelve });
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

  const motivosFormulario = [
    ...controlCambioTurno({ fechaCambio: C, fechaDevolucion: D }),
    ...controlMismaPersona(solicitante, aceptante),
  ];

  // Devolver el cambio por adelantado está permitido: se descartan los avisos de la IA que lo marquen.
  const { datos: datosFormulario } = separarInconsistencias(datos, /devoluci[\s\S]*(anterior|antes)|(anterior|antes)[\s\S]*devoluci/i);

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados: [37],
    tipoLegible: 'cambio de turno',
    agrupar: true,
  });
}
