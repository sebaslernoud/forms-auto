// Franco compensatorio → código 38 (día del franco) y una fila 28 por cada día trabajado.
// El formulario trae el día del franco con su horario y hasta 4 renglones de tareas adicionales,
// cada uno con día y horario. Según qué esté completo:
//   - franco + días trabajados  → 38 + una 28 por renglón
//   - solo franco               → solo 38
//   - solo días trabajados      → solo las 28
// Si hay franco y días, se verifica que las horas del franco coincidan con la suma de lo trabajado.
// La casilla "a determinarse" (francoADeterminar) se transcribe pero no cambia el ruteo.
import { MAX_RENGLONES_DEVOLUCION } from '../config.js';
import { compararFechas, formatear } from '../util/fechas.js';
import { duracionMinutos, formatearDuracion } from '../util/horas.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, filasPorTramos, finalizarFormulario, leerFecha, leerHora, listaDias, personaPorRol, separarInconsistencias, unirPartes } from './comunes.js';
import { controlFranco, controlesPeriodo, separarExcedente } from './coherencia.js';

// Horas del franco contra la suma de los días trabajados. Los avisos van solo a las filas 28.
// Devuelve { motivos, franco, trabajado } (minutos; undefined si no se pudo calcular).
function controlHorasFranco({ desdeFranco, hastaFranco, renglones }) {
  // Un renglón sin alguna hora ya va a Revisar por su cuenta; no se suma otro aviso.
  if (renglones.some((r) => r.horaDesde === null || r.horaHasta === null)) return { motivos: [] };
  if (!desdeFranco || !hastaFranco) return { motivos: [MOTIVOS.noSePudoVerificarHorasFranco] };
  const franco = duracionMinutos(desdeFranco, hastaFranco);
  const trabajado = renglones.reduce((total, r) => total + duracionMinutos(r.horaDesde, r.horaHasta), 0);
  const motivos = franco === trabajado ? [] : [MOTIVOS.c12Franco(formatearDuracion(franco), formatearDuracion(trabajado))];
  return { motivos, franco, trabajado };
}

// Horario trabajado de un renglón, para la Observación de su fila 28.
function horarioTrabajado(desde, hasta) {
  if (desde && hasta) return `de ${desde} a ${hasta} hs`;
  if (desde) return `desde las ${desde} hs`;
  if (hasta) return `hasta las ${hasta} hs`;
  return null;
}

export function reglaFrancoCompensatorio({ datos, pagina, hoy }) {
  const f = datos.francoCompensatorio || {};
  const persona = personaPorRol(datos, 'titular');
  const motivosFormulario = [];

  const franco = leerFecha(f.fechaFranco, hoy);
  const renglones = (f.diasTrabajados || []).filter((d) => d && (d.fecha || d.horaDesde || d.horaHasta));

  // Sin día del franco ni días trabajados: una fila a Revisar.
  if (!franco.fecha && renglones.length === 0) {
    const fila = crearFila({ pagina, hoy });
    fila.concepto = 38;
    fila.cantidad = 1;
    asignarPersona(fila, persona);
    agregarMotivos(fila, [...franco.avisos, MOTIVOS.francoSinFechas]);
    fila.observaciones = unirPartes(['Franco compensatorio.', f.motivo]);
    return finalizarFormulario([fila], datos, { esperados: [38], tipoLegible: 'franco compensatorio' });
  }

  // Se cargan todos los renglones aunque pasen el máximo: nada de lo escrito se descarta.
  if (renglones.length > MAX_RENGLONES_DEVOLUCION) {
    motivosFormulario.push(MOTIVOS.masRenglones(renglones.length, MAX_RENGLONES_DEVOLUCION));
  }
  // Fecha del franco escrita pero ilegible: el aviso va a todas las filas.
  if (!franco.fecha) motivosFormulario.push(...franco.avisos);

  const filas = [];
  const esperados = [];
  let orden = 0;

  const hdFranco = leerHora(f.horaDesdeFranco);
  const hhFranco = leerHora(f.horaHastaFranco);
  const rangoFranco = hdFranco.hora || hhFranco.hora ? `${hdFranco.hora ?? '?'}-${hhFranco.hora ?? '?'} hs` : null;

  // Filas 28: una por cada día trabajado.
  const observacionTrabajo = (fila) => unirPartes([
    unirPartes([
      'Devolución de horas por tareas adicionales',
      fila.fechaDesde ? `el ${formatear(fila.fechaDesde)}` : null,
      horarioTrabajado(fila.horaDesde, fila.horaHasta),
    ]) + '.',
    ausencia,
    f.motivo,
  ]);
  let filasTrabajo = [];
  const horasRenglones = [];
  const ausencia = franco.fecha ? unirPartes(['No trabajó el', formatear(franco.fecha), rangoFranco]) + '.' : null;
  for (const renglon of renglones) {
    const trabajada = leerFecha(renglon.fecha, hoy);
    const fila = crearFila({ pagina, hoy });
    fila.concepto = 28;
    fila.cantidad = 1;
    asignarPersona(fila, persona);
    agregarMotivos(fila, trabajada.avisos);
    fila.fechaDesde = trabajada.fecha;
    fila.fechaHasta = trabajada.fecha;

    const hd = leerHora(renglon.horaDesde);
    const hh = leerHora(renglon.horaHasta);
    agregarMotivos(fila, [...hd.avisos, ...hh.avisos]);
    fila.horaDesde = hd.hora;
    fila.horaHasta = hh.hora;
    if (hh.hora === null) agregarMotivos(fila, MOTIVOS.faltaHoraHasta);

    // FechaValidarFichadas solo si el día trabajado ya pasó (hoy o antes).
    if (trabajada.fecha) {
      if (compararFechas(trabajada.fecha, hoy) <= 0) fila.fechaValidarFichadas = trabajada.fecha;
      else agregarMotivos(fila, MOTIVOS.completarFichadaFranco);
    }

    fila.observaciones = observacionTrabajo(fila);
    filasTrabajo.push(fila);
    horasRenglones.push({ horaDesde: hd.hora, horaHasta: hh.hora });
  }

  // Horas del franco contra lo trabajado. Solo se comparan si se sabe cuándo es el franco.
  let motivosHoras = [];
  if (franco.fecha && filasTrabajo.length > 0) {
    const control = controlHorasFranco({ desdeFranco: hdFranco.hora, hastaFranco: hhFranco.hora, renglones: horasRenglones });
    motivosHoras = control.motivos;
    // Si trabajó de más, el excedente va a una 28 aparte, a Revisar; el resto cierra justo.
    if (control.franco !== undefined && control.trabajado > control.franco) {
      const separacion = separarExcedente({
        renglones: filasTrabajo.map((t, indice) => ({ indice, fecha: t.fechaDesde, horaDesde: t.horaDesde, horaHasta: t.horaHasta })),
        objetivoMin: control.franco,
      });
      if (separacion) {
        const aFavor = formatearDuracion(separacion.minutosAFavor);
        filasTrabajo = filasPorTramos(filasTrabajo, separacion.tramos, (fila) => {
          fila.aFavor = true;
          agregarMotivos(fila, MOTIVOS.horasAFavorFranco(aFavor));
        });
        for (const fila of filasTrabajo) {
          fila.observaciones = fila.aFavor
            ? `Horas a favor el ${formatear(fila.fechaDesde)} de ${fila.horaDesde} a ${fila.horaHasta} hs, excedente de lo trabajado para el franco del ${formatear(franco.fecha)}.`
            : observacionTrabajo(fila);
        }
        motivosHoras = [];
      }
    }
  }

  // Fila 38: día del franco, con la lista de días trabajados (sin las horas a favor).
  if (franco.fecha) {
    esperados.push(38);
    const fila = crearFila({ pagina, orden: orden++, hoy });
    fila.concepto = 38;
    fila.cantidad = 1;
    asignarPersona(fila, persona);
    agregarMotivos(fila, franco.avisos);
    fila.fechaDesde = franco.fecha;
    fila.fechaHasta = franco.fecha;
    agregarMotivos(fila, [...hdFranco.avisos, ...hhFranco.avisos]);
    const dias = listaDias(filasTrabajo.filter((t) => !t.aFavor).map((t) => t.fechaDesde));
    fila.observaciones = unirPartes([
      unirPartes(['Franco compensatorio', rangoFranco]) + '.',
      dias ? `Compensa lo trabajado ${dias}.` : null,
      f.motivo,
    ]);
    filas.push(fila);
  }

  let datosFormulario = datos;
  if (filasTrabajo.length > 0) {
    esperados.push(28);
    for (const fila of filasTrabajo) {
      fila.orden = orden++;
      filas.push(fila);
    }
    // Las inconsistencias de la IA sobre las horas que no cierran van solo a las filas 28.
    const { datos: resto, separadas } = separarInconsistencias(datos, /horas?[\s\S]*(cierr|suma|coincid)|(cierr|suma|coincid)[\s\S]*horas?/i);
    datosFormulario = resto;
    for (const fila of filasTrabajo) agregarMotivos(fila, [...motivosHoras, ...separadas]);
  }

  // C6 (franco el mismo día que algún día trabajado) y fechas fuera de rango sobre cada fila.
  for (const fila of filasTrabajo) {
    motivosFormulario.push(...controlFranco({ fechaTrabajada: fila.fechaDesde, fechaFranco: franco.fecha }));
  }
  for (const fila of filas) {
    motivosFormulario.push(...controlesPeriodo({ desde: fila.fechaDesde, hasta: fila.fechaHasta, hoy, largo: false }));
  }

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados,
    tipoLegible: 'franco compensatorio',
  });
}
