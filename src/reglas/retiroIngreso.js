// Retiro o ingreso fuera de horario → 26 o 42, y 28 si hay compromiso de devolución (sección 13.6).
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, leerHora, personaPorRol, separarInconsistencias, unirPartes } from './comunes.js';
import { controlDevolucionHoras, controlesPeriodo } from './coherencia.js';

function elegirCodigo(opcion, codigosDeducidos) {
  if (opcion === 'retirarme') return { codigo: 26, motivo: null };
  if (opcion === 'ingresar') return { codigo: 42, motivo: null };
  const candidatos = [...new Set(codigosDeducidos || [])].filter((c) => c === 26 || c === 42);
  const codigo = candidatos.length === 1 ? candidatos[0] : 26;
  return { codigo, motivo: MOTIVOS.retiroIngresoIndeterminado(opcion || 'sin dato') };
}

export function reglaRetiroIngreso({ datos, pagina, hoy }) {
  const r = datos.retiroIngreso || {};
  const compromiso = r.compromisoDevolucion || { existe: false };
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

  // Inconsistencias y dudas de la IA sobre la devolución: van solo a la fila 28 (si existe), no a la 26/42.
  let datosFormulario = datos;

  // Fila 28 (Devolución de horas)
  if (compromiso.existe) {
    esperados.push(28);
    const devolucion = crearFila({ pagina, orden: 1, hoy });
    devolucion.concepto = 28;
    asignarPersona(devolucion, persona);
    const fechaDevolucion = leerFechaPosterior(compromiso.fecha, principal.fechaDesde, hoy);
    agregarMotivos(devolucion, fechaDevolucion.avisos);
    devolucion.fechaDesde = fechaDevolucion.fecha;
    devolucion.fechaHasta = fechaDevolucion.fecha;
    devolucion.cantidad = 1;
    const horaDevolucion = leerHora(compromiso.hora);
    agregarMotivos(devolucion, horaDevolucion.avisos);
    devolucion.horaDesde = horaDevolucion.hora;
    devolucion.observaciones = 'Devolución de horas';
    agregarMotivos(devolucion, MOTIVOS.completarHoraHasta);
    // C5 solo en la fila 28, como en el instructivo original de RR.HH.
    agregarMotivos(devolucion, controlDevolucionHoras({ fecha: principal.fechaDesde, fechaDevolucion: devolucion.fechaDesde }));
    filas.push(devolucion);

    const { datos: resto, separadas } = separarInconsistencias(datos, /devoluci/i, { incluirDudas: true });
    datosFormulario = resto;
    agregarMotivos(devolucion, separadas);
  }

  // C11 (fechas fuera de rango) llega por los avisos de parsearFecha; no hay período largo que controlar.
  motivosFormulario.push(...controlesPeriodo({ desde: principal.fechaDesde, hasta: principal.fechaHasta, hoy, largo: false }));

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados,
    tipoLegible: codigo === 42 ? 'ingreso fuera de horario' : 'retiro fuera de horario',
  });
}
