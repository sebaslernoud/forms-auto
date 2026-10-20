// Unificación de cambios de turno repetidos entre páginas (instructivo original de RR.HH.).
// Si hay varios formularios de cambio de turno entre la misma pareja para el mismo día
// (por ejemplo, porque cambian distintos bloques horarios), no se duplican las novedades:
// las filas con la misma pareja, legajo, concepto y fecha se cargan una sola vez.
// Con devoluciones en días distintos quedan 6 filas en lugar de 8; si también coinciden, 4.
import { compararFechas, formatear } from '../util/fechas.js';
import { observacionCambio } from './cambioTurno.js';
import { agregarMotivos, controlLargoObservaciones, normalizarObservaciones } from './comunes.js';
import { MOTIVOS } from './motivos.js';

function clave(fila) {
  return [fila.parejaCambio, fila.legajo, fila.concepto, formatear(fila.fechaDesde)].join('|');
}

// filas: todas las filas del lote, ordenadas por página y orden.
// Devuelve { filas, filasUnificadas }.
export function unificarCambiosTurno(filas) {
  const primeraPorClave = new Map();
  const unificadas = new Map(); // fila conservada → páginas fusionadas en ella
  const descartadas = new Set();

  for (const fila of filas) {
    if (!fila.parejaCambio || !fila.fechaDesde) continue;
    const k = clave(fila);
    const primera = primeraPorClave.get(k);
    if (!primera) {
      primeraPorClave.set(k, fila);
      continue;
    }
    if (primera.pagina === fila.pagina) continue;
    agregarMotivos(primera, fila.motivos);
    for (const fecha of fila.fechasRelacionadas || []) {
      if (!primera.fechasRelacionadas.some((f) => compararFechas(f, fecha) === 0)) primera.fechasRelacionadas.push(fecha);
    }
    if (!unificadas.has(primera)) unificadas.set(primera, []);
    unificadas.get(primera).push(fila.pagina);
    descartadas.add(fila);
  }

  // Páginas involucradas en cada unificación. Si alguna fila del conjunto va a "Revisar",
  // van todas las filas de esos formularios, para no subir un cambio sin su contraparte.
  const paginasEnRevision = new Set();
  for (const [fila, paginas] of unificadas) {
    fila.fechasRelacionadas.sort(compararFechas);
    const base = observacionCambio({ concepto: fila.concepto, nombres: fila.nombresCambio, fechas: fila.fechasRelacionadas });
    fila.observaciones = normalizarObservaciones(`${base} (unificado con pág. ${paginas.join(', ')})`);
    controlLargoObservaciones(fila);
    if (fila.motivos.length > 0) {
      paginasEnRevision.add(fila.pagina);
      paginas.forEach((p) => paginasEnRevision.add(p));
    }
  }

  const resultado = filas.filter((f) => !descartadas.has(f));
  for (const fila of resultado) {
    if (fila.parejaCambio && paginasEnRevision.has(fila.pagina) && fila.motivos.length === 0) {
      agregarMotivos(fila, MOTIVOS.grupoCambioTurno);
    }
  }
  return { filas: resultado, filasUnificadas: descartadas.size };
}
