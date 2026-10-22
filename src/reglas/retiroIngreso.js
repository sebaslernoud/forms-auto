// Retiro o ingreso fuera de horario → 26 o 42, más una fila 28 por cada renglón de devolución.
// El formulario nuevo trae el horario laboral y hasta 4 renglones con sus dos horas, así que
// el código verifica que el tiempo adeudado coincida con la suma de lo que se devuelve (C12).
// El horario laboral se usa solo para ese cálculo: no se escribe en el Excel.
import { MAX_RENGLONES_DEVOLUCION } from '../config.js';
import { formatear } from '../util/fechas.js';
import { formatearDuracion } from '../util/horas.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, filasPorTramos, finalizarFormulario, leerFecha, leerFechaPosterior, leerHora, listaDias, personaPorRol, separarInconsistencias, unirPartes } from './comunes.js';
import { controlDevolucionHoras, controlHorasDevolucion, controlesPeriodo, separarExcedente } from './coherencia.js';

function elegirCodigo(opcion, codigosDeducidos) {
  if (opcion === 'retirarme') return { codigo: 26, motivo: null };
  if (opcion === 'ingresar') return { codigo: 42, motivo: null };
  const candidatos = [...new Set(codigosDeducidos || [])].filter((c) => c === 26 || c === 42);
  const codigo = candidatos.length === 1 ? candidatos[0] : 26;
  return { codigo, motivo: MOTIVOS.retiroIngresoIndeterminado(opcion || 'sin dato') };
}

// Retiro: desde la hora hasta el fin del turno. Ingreso: desde el inicio del turno hasta la hora.
function textoAusencia({ codigo, fecha, hora, laboralDesde, laboralHasta }) {
  if (!fecha) return null;
  let rango = null;
  if (hora) {
    if (codigo === 42) rango = laboralDesde ? `${laboralDesde}-${hora} hs` : `hasta las ${hora} hs`;
    else rango = laboralHasta ? `${hora}-${laboralHasta} hs` : `desde las ${hora} hs`;
  }
  return unirPartes(['No trabajó el', formatear(fecha), rango]) + '.';
}

export function reglaRetiroIngreso({ datos, pagina, hoy }) {
  const r = datos.retiroIngreso || {};
  const persona = personaPorRol(datos, 'titular');
  const motivosFormulario = [];

  const { codigo, motivo: motivoCodigo } = elegirCodigo(r.opcionMarcada, datos.novedad?.codigosDeducidos);
  if (motivoCodigo) motivosFormulario.push(motivoCodigo);

  // Fila principal (26 o 42)
  const principal = crearFila({ pagina, orden: 0, hoy });
  principal.concepto = codigo;
  asignarPersona(principal, persona);

  let fechaLeida = leerFecha(r.fecha, hoy);
  if (!fechaLeida.fecha && (r.fecha === null || r.fecha === undefined || String(r.fecha).trim() === '')) {
    const formulario = leerFecha(datos.fechaFormulario, hoy);
    if (formulario.fecha) {
      fechaLeida = formulario;
      agregarMotivos(principal, MOTIVOS.fechaEncabezadoAusente);
    }
  }
  agregarMotivos(principal, fechaLeida.avisos);
  principal.fechaDesde = fechaLeida.fecha;
  principal.fechaHasta = fechaLeida.fecha;
  principal.cantidad = 1;

  const hora = leerHora(r.hora);
  agregarMotivos(principal, hora.avisos);
  const etiqueta = codigo === 42 ? 'Ingreso' : 'Retiro';
  const encabezado = hora.hora ? `${etiqueta} ${hora.hora} hs.` : `${etiqueta}.`;
  principal.observaciones = unirPartes([encabezado, r.motivo]);

  const filas = [principal];
  const esperados = [codigo];

  const laboral = { desde: leerHora(r.horarioLaboralDesde), hasta: leerHora(r.horarioLaboralHasta) };
  const ausencia = textoAusencia({ codigo, fecha: principal.fechaDesde, hora: hora.hora, laboralDesde: laboral.desde.hora, laboralHasta: laboral.hasta.hora });

  // Una fila 28 por cada renglón de devolución completado.
  const renglones = (r.devoluciones || []).filter((d) => d && (d.fecha || d.horaDesde || d.horaHasta));
  // Se cargan todos los renglones aunque pasen el máximo: nada de lo escrito se descarta.
  if (renglones.length > MAX_RENGLONES_DEVOLUCION) {
    motivosFormulario.push(MOTIVOS.masRenglones(renglones.length, MAX_RENGLONES_DEVOLUCION));
  }
  const filasDevolucion = [];
  const normalizadas = [];

  for (const [indice, renglon] of renglones.entries()) {
    const fila = crearFila({ pagina, orden: indice + 1, hoy });
    fila.concepto = 28;
    fila.cantidad = 1;
    asignarPersona(fila, persona);

    const fechaDevolucion = leerFechaPosterior(renglon.fecha, principal.fechaDesde, hoy);
    agregarMotivos(fila, fechaDevolucion.avisos);
    fila.fechaDesde = fechaDevolucion.fecha;
    fila.fechaHasta = fechaDevolucion.fecha;

    const desde = leerHora(renglon.horaDesde);
    const hasta = leerHora(renglon.horaHasta);
    agregarMotivos(fila, [...desde.avisos, ...hasta.avisos]);
    fila.horaDesde = desde.hora;
    fila.horaHasta = hasta.hora;
    // Formulario viejo: sin hora de fin, HORAHASTA se completa a mano.
    if (hasta.hora === null) agregarMotivos(fila, MOTIVOS.completarHoraHasta);

    fila.observaciones = unirPartes(['Devolución de horas.', ausencia]);
    agregarMotivos(fila, controlDevolucionHoras({ fecha: principal.fechaDesde, fechaDevolucion: fila.fechaDesde }));

    filasDevolucion.push(fila);
    normalizadas.push({ horaDesde: desde.hora, horaHasta: hasta.hora });
  }

  let datosFormulario = datos;
  let filas28 = filasDevolucion;
  if (filasDevolucion.length > 0) {
    esperados.push(28);

    // C12: el tiempo adeudado tiene que coincidir con lo que se devuelve.
    const control = controlHorasDevolucion({
      codigo,
      hora: hora.hora,
      laboralDesde: laboral.desde.hora,
      laboralHasta: laboral.hasta.hora,
      devoluciones: normalizadas,
    });
    agregarMotivos(principal, control.motivosPrincipal);
    let motivosDevoluciones = control.motivosDevoluciones;

    // Si devuelve de más, el excedente va a una 28 aparte, a Revisar; el resto cierra justo.
    if (control.adeudado !== undefined && control.devuelto > control.adeudado) {
      const separacion = separarExcedente({
        renglones: filasDevolucion.map((f, indice) => ({ indice, fecha: f.fechaDesde, horaDesde: f.horaDesde, horaHasta: f.horaHasta })),
        objetivoMin: control.adeudado,
      });
      if (separacion) {
        const aFavor = formatearDuracion(separacion.minutosAFavor);
        const origen = `${codigo === 42 ? 'del ingreso' : 'del retiro'}${principal.fechaDesde ? ` del ${formatear(principal.fechaDesde)}` : ''}`;
        filas28 = filasPorTramos(filasDevolucion, separacion.tramos, (fila) => {
          fila.aFavor = true;
          fila.observaciones = `Horas a favor el ${formatear(fila.fechaDesde)} de ${fila.horaDesde} a ${fila.horaHasta} hs, excedente de la devolución ${origen}.`;
          agregarMotivos(fila, MOTIVOS.horasAFavor(aFavor));
        });
        motivosDevoluciones = [];
      }
    }
    filas28.forEach((fila, i) => { fila.orden = i + 1; });
    filas.push(...filas28);

    // Las inconsistencias y dudas de la IA sobre la devolución van solo a las filas 28.
    const { datos: resto, separadas } = separarInconsistencias(datos, /devoluci/i, { incluirDudas: true });
    datosFormulario = resto;
    for (const fila of filas28) agregarMotivos(fila, [...motivosDevoluciones, ...separadas]);
  }

  // Los días de devolución van en la Observación del 26/42, antes del motivo (sin las horas a favor).
  const dias = listaDias(filas28.filter((f) => !f.aFavor).map((f) => f.fechaDesde));
  principal.observaciones = unirPartes([encabezado, dias ? `Devuelve ${dias}.` : null, r.motivo]);

  // C11 (fechas fuera de rango) llega por los avisos de parsearFecha; no hay período largo que controlar.
  motivosFormulario.push(...controlesPeriodo({ desde: principal.fechaDesde, hasta: principal.fechaHasta, hoy, largo: false }));

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados,
    tipoLegible: codigo === 42 ? 'ingreso fuera de horario' : 'retiro fuera de horario',
  });
}
