// Unificación de cambios de turno repetidos entre páginas (instructivo original de RR.HH.).
// Si el mismo cambio de turno aparece en varias páginas (por ejemplo, el formulario escaneado
// dos veces), no se duplican las novedades: las filas con la misma pareja, legajo, concepto,
// fecha y FechaNov28 se cargan una sola vez.
import { compararFechas, formatear } from '../util/fechas.js';
import { observacionCambio } from './cambioTurno.js';
import { agregarMotivos, controlLargoObservaciones, normalizarObservaciones } from './comunes.js';
import { MOTIVOS } from './motivos.js';

function clave(fila) {
  return [fila.parejaCambio, fila.legajo, fila.concepto, formatear(fila.fechaDesde), fila.fechaNov28 ? formatear(fila.fechaNov28) : ''].join('|');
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
    const base = observacionCambio({ nombres: fila.nombresCambio, fechas: fila.fechasRelacionadas });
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
