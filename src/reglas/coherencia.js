// Controles de coherencia determinísticos (regla 13.4.13 b). Cada función devuelve una lista de motivos.
// Las inconsistencias reportadas por la IA (13.4.13 a) se agregan en comunes.motivosDelFormulario.
import { DIAS_MAX_PERIODO, DIAS_MAX_ANTIGUEDAD } from '../config.js';
import { compararFechas, diasInclusivos, diferenciaDias, formatear } from '../util/fechas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';

// C1, C2, C9 y C10 sobre un período desde/hasta.
// cantidadEscrita: cantidad de días indicada en el formulario (o null para omitir C1).
export function controlesPeriodo({ desde, hasta, cantidadEscrita = null, hoy, largo = true }) {
  const motivos = [];
  if (desde && hasta) {
    if (compararFechas(hasta, desde) < 0) {
      motivos.push(MOTIVOS.c2);
    } else {
      const dias = diasInclusivos(desde, hasta);
      if (cantidadEscrita !== null && cantidadEscrita !== undefined && cantidadEscrita !== dias) {
        motivos.push(MOTIVOS.c1(cantidadEscrita, dias));
      }
      if (largo && dias > DIAS_MAX_PERIODO) motivos.push(MOTIVOS.c9(dias));
    }
  }
  if (largo && desde && hoy && diferenciaDias(desde, hoy) > DIAS_MAX_ANTIGUEDAD) {
    motivos.push(MOTIVOS.c10(DIAS_MAX_ANTIGUEDAD));
  }
  return motivos;
}

// C5: devolución de horas anterior al retiro o ingreso.
export function controlDevolucionHoras({ fecha, fechaDevolucion }) {
  if (!fecha || !fechaDevolucion) return [];
  return compararFechas(fechaDevolucion, fecha) < 0 ? [MOTIVOS.c5(formatear(fechaDevolucion), formatear(fecha))] : [];
}

// C6: franco el mismo día que el día trabajado.
// Un franco anterior al día trabajado está permitido (se puede tomar antes y trabajar de más después).
export function controlFranco({ fechaTrabajada, fechaFranco }) {
  if (!fechaTrabajada || !fechaFranco) return [];
  return compararFechas(fechaFranco, fechaTrabajada) === 0 ? [MOTIVOS.c6(formatear(fechaFranco))] : [];
}

// C7: devolución del cambio de turno el mismo día que el cambio.
// Una devolución anterior al cambio está permitida (se puede devolver por adelantado).
export function controlCambioTurno({ fechaCambio, fechaDevolucion }) {
  if (!fechaCambio || !fechaDevolucion) return [];
  return compararFechas(fechaDevolucion, fechaCambio) === 0
    ? [MOTIVOS.c7(formatear(fechaDevolucion))]
    : [];
}

function normalizarNombre(nombre) {
  if (!nombre) return '';
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

// C8: solicitante y aceptante con el mismo legajo o el mismo nombre.
export function controlMismaPersona(solicitante, aceptante) {
  if (!solicitante || !aceptante) return [];
  const legajoSol = normalizarLegajo(solicitante.legajoTexto, false).legajo;
  const legajoAcep = normalizarLegajo(aceptante.legajoTexto, false).legajo;
  const mismoLegajo = legajoSol !== null && legajoSol === legajoAcep;
  const nombreSol = normalizarNombre(solicitante.nombre);
  const mismoNombre = nombreSol !== '' && nombreSol === normalizarNombre(aceptante.nombre);
  return mismoLegajo || mismoNombre ? [MOTIVOS.c8] : [];
}
