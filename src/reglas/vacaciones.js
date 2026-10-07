// Comunicación vacacional → código 2 (sección 13.5).
import { diasInclusivos, compararFechas, formatear, restarUnDia } from '../util/fechas.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFechaPosterior, leerPeriodo, personaPorRol, separarInconsistencias } from './comunes.js';
import { controlesPeriodo } from './coherencia.js';

export function reglaVacaciones({ datos, pagina, hoy }) {
  const v = datos.vacaciones || {};
  const fila = crearFila({ pagina, hoy });
  fila.concepto = 2;
  asignarPersona(fila, personaPorRol(datos, 'titular'));

  const { desde, hasta, avisos } = leerPeriodo(v.fechaDesde, v.fechaHasta, hoy);
  agregarMotivos(fila, avisos);
  const reintegroLeido = leerFechaPosterior(v.fechaReintegro, hasta || desde, hoy);
  agregarMotivos(fila, reintegroLeido.avisos);
  const reintegro = reintegroLeido.fecha;

  fila.fechaDesde = desde;
  if (hasta) {
    fila.fechaHasta = hasta;
  } else if (reintegro) {
    fila.fechaHasta = restarUnDia(reintegro);
    agregarMotivos(fila, MOTIVOS.hastaDeducidaDeReintegro(formatear(reintegro)));
  }

  const cantidadEscrita = Number.isInteger(v.cantidadDiasNumero) ? v.cantidadDiasNumero : null;
  if (cantidadEscrita !== null) {
    fila.cantidad = cantidadEscrita;
  } else if (fila.fechaDesde && fila.fechaHasta && compararFechas(fila.fechaHasta, fila.fechaDesde) >= 0) {
    fila.cantidad = diasInclusivos(fila.fechaDesde, fila.fechaHasta);
    agregarMotivos(fila, MOTIVOS.cantidadCalculada(fila.cantidad));
  }

  const motivosFormulario = [
    ...controlesPeriodo({ desde: fila.fechaDesde, hasta: fila.fechaHasta, cantidadEscrita, hoy }),
  ];

  // Sin control de reintegro (pedido de RR.HH.): se descartan los avisos de la IA sobre el reintegro.
  const { datos: datosFormulario } = separarInconsistencias(datos, /reintegr/i);

  return finalizarFormulario([fila], datosFormulario, {
    motivosFormulario,
    esperados: [2],
    tipoLegible: 'comunicación vacacional',
  });
}
