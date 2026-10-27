// Licencia especial → siempre código 41 (sección 13.7).
import { compararFechas, diasInclusivos, formatear, restarUnDia } from '../util/fechas.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFechaPosterior, leerPeriodo, personaPorRol, separarInconsistencias } from './comunes.js';
import { controlesPeriodo, controlTopeLegal } from './coherencia.js';
import { CODIGO_FUTURO_LICENCIA, TOPES_LEGALES_LICENCIA } from '../config.js';

export const TIPOS_LICENCIA_LEGIBLES = {
  matrimonio: 'matrimonio',
  pre_matrimoniales: 'pre-matrimoniales',
  nacimiento_adopcion: 'nacimiento de hijos/adopción',
  casamiento_hijos: 'casamiento de hijos',
  dador_sangre: 'dador de sangre',
  mudanza: 'mudanza',
  comparecencia_reparticiones_oficiales: 'comparecencia ante reparticiones oficiales',
  examen: 'examen',
  estudio: 'estudio',
  extraordinaria_sin_goce: 'extraordinaria sin goce de haberes',
  congreso: 'congreso',
  jornada_capacitacion: 'jornada de capacitación',
  festividad: 'festividad',
  maternidad: 'maternidad',
  estado_excedencia: 'estado de excedencia',
};

export function reglaLicenciaEspecial({ datos, pagina, hoy }) {
  const l = datos.licenciaEspecial || {};
  const fila = crearFila({ pagina, hoy });
  fila.concepto = 41;
  asignarPersona(fila, personaPorRol(datos, 'titular'));

  const { desde, hasta, avisos } = leerPeriodo(l.fechaDesde, l.fechaHasta, hoy);
  agregarMotivos(fila, avisos);
  const reintegroLeido = leerFechaPosterior(l.fechaReintegro, hasta || desde, hoy);
  agregarMotivos(fila, reintegroLeido.avisos);
  const reintegro = reintegroLeido.fecha;

  fila.fechaDesde = desde;
  if (hasta) {
    fila.fechaHasta = hasta;
  } else if (reintegro) {
    fila.fechaHasta = restarUnDia(reintegro);
    agregarMotivos(fila, MOTIVOS.hastaDeducidaDeReintegro(formatear(reintegro)));
  }

  if (fila.fechaDesde && fila.fechaHasta && compararFechas(fila.fechaHasta, fila.fechaDesde) >= 0) {
    fila.cantidad = diasInclusivos(fila.fechaDesde, fila.fechaHasta);
  }

  const tipoLegible = TIPOS_LICENCIA_LEGIBLES[l.tipoLicencia];
  if (tipoLegible) {
    fila.observaciones = `Licencia especial: ${tipoLegible}`;
  } else {
    fila.observaciones = l.motivoTexto ? `Licencia especial: ${l.motivoTexto}` : 'Licencia especial';
    agregarMotivos(fila, MOTIVOS.licenciaNoIdentificada);
  }

  // CODIGOFUTURO: código en que se transforma el 41 al entregar la documentación.
  fila.codigoFuturo = CODIGO_FUTURO_LICENCIA[l.tipoLicencia] ?? null;
  if (fila.codigoFuturo === null) agregarMotivos(fila, MOTIVOS.completarCodigoFuturo);

  const cantidadEscrita = Number.isInteger(l.cantidadDiasNumero) ? l.cantidadDiasNumero : null;
  // En maternidad y excedencia el tope legal reemplaza al aviso de período largo (C9).
  const tope = TOPES_LEGALES_LICENCIA[l.tipoLicencia];
  const omitirC9 = l.tipoLicencia === 'maternidad' || l.tipoLicencia === 'estado_excedencia';
  const motivosFormulario = [
    ...controlesPeriodo({ desde: fila.fechaDesde, hasta: fila.fechaHasta, cantidadEscrita, hoy, omitirC9 }),
    ...controlTopeLegal({ tope, tipoLegible, dias: fila.cantidad, cantidadEscrita }),
  ];

  // Sin control de reintegro (pedido de RR.HH.): se descartan los avisos de la IA sobre el reintegro.
  const { datos: datosFormulario } = separarInconsistencias(datos, /reintegr/i);

  return finalizarFormulario([fila], datosFormulario, {
    motivosFormulario,
    esperados: [41],
    tipoLegible: 'licencia especial',
  });
}
