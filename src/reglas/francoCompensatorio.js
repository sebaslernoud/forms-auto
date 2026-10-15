// Franco compensatorio → código 38 (día del franco) y/o 28 (día trabajado / devolución de horas).
// El formulario nuevo trae dos fechas con sus horas. Según cuál esté completa, genera 1 o 2 filas:
//   - fechaFranco + fechaTrabajada  → 38 + 28
//   - solo fechaFranco              → solo 38
//   - solo fechaTrabajada           → solo 28
// La casilla "a determinarse" (francoADeterminar) se transcribe pero no cambia el ruteo.
import { compararFechas, formatear } from '../util/fechas.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerHora, personaPorRol, unirPartes } from './comunes.js';
import { controlFranco, controlesPeriodo } from './coherencia.js';

export function reglaFrancoCompensatorio({ datos, pagina, hoy }) {
  const f = datos.francoCompensatorio || {};
  const persona = personaPorRol(datos, 'titular');
  const motivosFormulario = [];

  const franco = leerFecha(f.fechaFranco, hoy);
  const trabajada = leerFecha(f.fechaTrabajada, hoy);

  // Sin ninguna de las dos fechas: una fila a Revisar.
  if (!franco.fecha && !trabajada.fecha) {
    const fila = crearFila({ pagina, hoy });
    fila.concepto = 38;
    fila.cantidad = 1;
    asignarPersona(fila, persona);
    agregarMotivos(fila, [...franco.avisos, ...trabajada.avisos, MOTIVOS.francoSinFechas]);
    fila.observaciones = unirPartes(['Franco compensatorio.', f.motivo]);
    return finalizarFormulario([fila], datos, { esperados: [38], tipoLegible: 'franco compensatorio' });
  }

  const filas = [];
  const esperados = [];
  let orden = 0;

  const hdFranco = leerHora(f.horaDesdeFranco);
  const hhFranco = leerHora(f.horaHastaFranco);
  const rangoFranco = hdFranco.hora || hhFranco.hora ? `${hdFranco.hora ?? '?'}-${hhFranco.hora ?? '?'} hs` : null;

  // Fila 38: día del franco.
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
    fila.observaciones = unirPartes([unirPartes(['Franco compensatorio', rangoFranco]) + '.', f.motivo]);
    filas.push(fila);
  }

  // Fila 28: día trabajado / devolución de horas.
  if (trabajada.fecha) {
    esperados.push(28);
    const fila = crearFila({ pagina, orden: orden++, hoy });
    fila.concepto = 28;
    fila.cantidad = 1;
    asignarPersona(fila, persona);
    agregarMotivos(fila, trabajada.avisos);
    fila.fechaDesde = trabajada.fecha;
    fila.fechaHasta = trabajada.fecha;

    const hd = leerHora(f.horaDesdeTrabajo);
    const hh = leerHora(f.horaHastaTrabajo);
    agregarMotivos(fila, [...hd.avisos, ...hh.avisos]);
    fila.horaDesde = hd.hora;
    fila.horaHasta = hh.hora;
    if (hh.hora === null) agregarMotivos(fila, MOTIVOS.faltaHoraHasta);

    // FechaValidarFichadas solo si el día trabajado ya pasó (hoy o antes).
    if (compararFechas(trabajada.fecha, hoy) <= 0) {
      fila.fechaValidarFichadas = trabajada.fecha;
    } else {
      agregarMotivos(fila, MOTIVOS.completarFichadaFranco);
    }

    const ausencia = franco.fecha ? unirPartes(['No trabajó el', formatear(franco.fecha), rangoFranco]) + '.' : null;
    fila.observaciones = unirPartes([`Devolución de horas por tareas adicionales el ${formatear(trabajada.fecha)}.`, ausencia, f.motivo]);
    filas.push(fila);
  }

  // C6 (mismo día) y período fuera de rango sobre cada fila.
  motivosFormulario.push(...controlFranco({ fechaTrabajada: trabajada.fecha, fechaFranco: franco.fecha }));
  for (const fila of filas) {
    motivosFormulario.push(...controlesPeriodo({ desde: fila.fechaDesde, hasta: fila.fechaHasta, hoy, largo: false }));
  }

  return finalizarFormulario(filas, datos, {
    motivosFormulario,
    esperados,
    tipoLegible: 'franco compensatorio',
  });
}
