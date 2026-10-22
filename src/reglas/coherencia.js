// Controles de coherencia determinísticos (regla 13.4.13 b). Cada función devuelve una lista de motivos.
// Las inconsistencias reportadas por la IA (13.4.13 a) se agregan en comunes.motivosDelFormulario.
import { DIAS_MAX_PERIODO, DIAS_MAX_ANTIGUEDAD } from '../config.js';
import { compararFechas, diasInclusivos, diferenciaDias, formatear, sumarDias } from '../util/fechas.js';
import { duracionMinutos, formatearDuracion, minutosDeHora, sumarMinutos } from '../util/horas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';

// C1, C2, C9 y C10 sobre un período desde/hasta.
// cantidadEscrita: cantidad de días indicada en el formulario (o null para omitir C1).
export function controlesPeriodo({ desde, hasta, cantidadEscrita = null, hoy, largo = true, omitirC9 = false }) {
  const motivos = [];
  if (desde && hasta) {
    if (compararFechas(hasta, desde) < 0) {
      motivos.push(MOTIVOS.c2);
    } else {
      const dias = diasInclusivos(desde, hasta);
      if (cantidadEscrita !== null && cantidadEscrita !== undefined && cantidadEscrita !== dias) {
        motivos.push(MOTIVOS.c1(cantidadEscrita, dias));
      }
      if (largo && !omitirC9 && dias > DIAS_MAX_PERIODO) motivos.push(MOTIVOS.c9(dias));
    }
  }
  if (largo && desde && hoy && diferenciaDias(desde, hoy) > DIAS_MAX_ANTIGUEDAD) {
    motivos.push(MOTIVOS.c10(DIAS_MAX_ANTIGUEDAD));
  }
  return motivos;
}

// C13: licencia que supera el tope legal. Se compara el mayor entre los días del período y la cantidad escrita.
export function controlTopeLegal({ tope, tipoLegible, dias, cantidadEscrita = null }) {
  if (!tope) return [];
  const pedidos = Math.max(dias ?? 0, cantidadEscrita ?? 0);
  return pedidos > tope.dias ? [MOTIVOS.c13(pedidos, tope.dias, tipoLegible, tope.norma)] : [];
}

// C5: devolución de horas anterior al retiro o ingreso.
export function controlDevolucionHoras({ fecha, fechaDevolucion }) {
  if (!fecha || !fechaDevolucion) return [];
  return compararFechas(fechaDevolucion, fecha) < 0 ? [MOTIVOS.c5(formatear(fechaDevolucion), formatear(fecha))] : [];
}

// C12: el tiempo adeudado por el retiro o ingreso tiene que coincidir con la suma de las
// devoluciones declaradas. El horario laboral solo se usa acá: no se escribe en el Excel.
// Devuelve { motivosPrincipal, motivosDevoluciones }.
export function controlHorasDevolucion({ codigo, hora, laboralDesde, laboralHasta, devoluciones }) {
  const vacio = { motivosPrincipal: [], motivosDevoluciones: [] };
  if (devoluciones.length === 0) return vacio;

  // Si algún renglón no trae la hora de fin (formulario viejo), esa fila ya va a Revisar
  // por "Completar HORAHASTA a mano"; no se agrega además el aviso de no verificable.
  if (devoluciones.some((d) => d.horaDesde === null || d.horaHasta === null)) return vacio;

  if (!hora || !laboralDesde || !laboralHasta) {
    return { motivosPrincipal: [], motivosDevoluciones: [MOTIVOS.noSePudoVerificarHoras] };
  }

  const adeudado = codigo === 42 ? duracionMinutos(laboralDesde, hora) : duracionMinutos(hora, laboralHasta);
  // Si lo adeudado supera el turno completo, la hora cae fuera del horario declarado.
  if (adeudado > duracionMinutos(laboralDesde, laboralHasta)) {
    return { motivosPrincipal: [MOTIVOS.horaFueraDeHorario], motivosDevoluciones: [MOTIVOS.noSePudoVerificarHoras] };
  }

  const devuelto = devoluciones.reduce((total, d) => total + duracionMinutos(d.horaDesde, d.horaHasta), 0);
  if (adeudado === devuelto) return { ...vacio, adeudado, devuelto };
  return {
    motivosPrincipal: [],
    motivosDevoluciones: [MOTIVOS.c12(formatearDuracion(adeudado), formatearDuracion(devuelto))],
    adeudado,
    devuelto,
  };
}

// Cuando sobran horas, separa los renglones en tramos que cubren exactamente el objetivo
// y tramos "a favor" con el excedente. Los renglones se recorren en orden cronológico y el
// renglón donde se completa el objetivo se parte en dos. Devuelve null si falta alguna fecha
// u hora (no se puede ordenar ni cortar).
// renglones: [{ indice, fecha, horaDesde, horaHasta }]. Devuelve { tramos, minutosAFavor }.
export function separarExcedente({ renglones, objetivoMin }) {
  if (renglones.some((r) => !r.fecha || !r.horaDesde || !r.horaHasta)) return null;
  const ordenados = [...renglones].sort(
    (a, b) => compararFechas(a.fecha, b.fecha) || minutosDeHora(a.horaDesde) - minutosDeHora(b.horaDesde)
  );
  const tramos = [];
  let restante = objetivoMin;
  let total = 0;
  for (const r of ordenados) {
    const duracion = duracionMinutos(r.horaDesde, r.horaHasta);
    total += duracion;
    if (restante >= duracion) {
      tramos.push({ ...r, aFavor: false });
      restante -= duracion;
    } else if (restante > 0) {
      const corte = sumarMinutos(r.horaDesde, restante);
      tramos.push({ ...r, horaHasta: corte.hora, aFavor: false });
      tramos.push({ ...r, fecha: corte.diasExtra ? sumarDias(r.fecha, corte.diasExtra) : r.fecha, horaDesde: corte.hora, aFavor: true });
      restante = 0;
    } else {
      tramos.push({ ...r, aFavor: true });
    }
  }
  return { tramos, minutosAFavor: total - objetivoMin };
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
