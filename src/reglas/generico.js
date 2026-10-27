// Formularios "otro" (procesamiento genérico), páginas fallidas y formularios sin completar (sección 13.10).
import { compararFechas, diasInclusivos } from '../util/fechas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerHora, leerPeriodo, personaPrincipal, unirPartes } from './comunes.js';
import { controlesPeriodo } from './coherencia.js';

function observacionesGenericas(datos) {
  const contenido = unirPartes([datos.tituloFormulario, datos.resumenContenido], ': ');
  return contenido || null;
}

// Arma la fila de un formulario genérico para un código dado.
function filaGenerica({ datos, pagina, hoy, codigo, orden }) {
  const g = datos.datosGenerales || {};
  const fila = crearFila({ pagina, orden, hoy });
  fila.concepto = codigo;
  asignarPersona(fila, personaPrincipal(datos));

  // Si solo hay una fecha, se usa para ambas.
  const textoDesde = g.fechaDesde ?? g.fechaHasta;
  const textoHasta = g.fechaHasta ?? g.fechaDesde;
  const { desde, hasta, avisos } = leerPeriodo(textoDesde, textoHasta, hoy);
  agregarMotivos(fila, avisos);
  fila.fechaDesde = desde;
  fila.fechaHasta = hasta;

  if (typeof g.cantidadNumero === 'number' && Number.isFinite(g.cantidadNumero)) {
    fila.cantidad = g.cantidadNumero;
  } else if (desde && hasta && compararFechas(hasta, desde) >= 0) {
    fila.cantidad = diasInclusivos(desde, hasta);
  } else if (!desde && !hasta) {
    fila.cantidad = 1;
  }

  const validar = leerFecha(g.fechaValidarFichadas, hoy);
  agregarMotivos(fila, validar.avisos);
  fila.fechaValidarFichadas = validar.fecha;
  // El 38 exige FechaValidarFichadas (verificarObligatorios ya no lo hace de forma global).
  if (codigo === 38 && fila.fechaValidarFichadas === null) agregarMotivos(fila, MOTIVOS.falta('FechaValidarFichadas'));

  if (codigo === 28) {
    const horaDesde = leerHora(g.horaDesde);
    agregarMotivos(fila, horaDesde.avisos);
    fila.horaDesde = horaDesde.hora;
    agregarMotivos(fila, MOTIVOS.completarHoraHasta);
  }

  if (codigo === 41) agregarMotivos(fila, MOTIVOS.completarCodigoFuturo);

  fila.observaciones = observacionesGenericas(datos);
  return fila;
}

export function reglaGenerica({ datos, pagina, hoy }) {
  const codigos = [...new Set(datos.novedad?.codigosDeducidos || [])];
  const nombreEscrito = datos.novedad?.nombreEscrito ?? null;

  if (codigos.length === 0) {
    const fila = crearFila({ pagina, hoy });
    const persona = (datos.personas || []).find((p) => normalizarLegajo(p.legajoTexto, p.legajoDudoso).legajo !== null);
    if (persona) fila.legajo = normalizarLegajo(persona.legajoTexto, persona.legajoDudoso).legajo;
    fila.observaciones = observacionesGenericas(datos);
    fila.omitirObligatorios = true;
    agregarMotivos(fila, nombreEscrito ? MOTIVOS.novedadSinCodigo(nombreEscrito) : MOTIVOS.formularioNoReconocido);
    return finalizarFormulario([fila], datos);
  }

  const filas = codigos.map((codigo, orden) => filaGenerica({ datos, pagina, hoy, codigo, orden }));
  const g = datos.datosGenerales || {};
  const cantidadEscrita = typeof g.cantidadNumero === 'number' ? g.cantidadNumero : null;
  const motivosFormulario = controlesPeriodo({ desde: filas[0].fechaDesde, hasta: filas[0].fechaHasta, cantidadEscrita, hoy });
  if (!nombreEscrito) motivosFormulario.push(MOTIVOS.sinNombreNovedad);
  if (codigos.length > 1) motivosFormulario.push(MOTIVOS.variosCodigos(codigos.join(', '), nombreEscrito));

  return finalizarFormulario(filas, datos, { motivosFormulario });
}

// Página cuya extracción con IA falló: una fila en "Revisar" con todo vacío.
export function filaPaginaConError({ pagina, codigoError }) {
  const fila = crearFila({ pagina });
  fila.omitirObligatorios = true;
  const motivo = codigoError === 'MODELO_NO_DISPONIBLE' ? MOTIVOS.modeloNoDisponible : MOTIVOS.paginaConError(codigoError);
  agregarMotivos(fila, motivo);
  return [fila];
}

// Formulario impreso sin completar (tipo conocido sin personas ni datos).
export function filaSinCompletar({ datos, pagina, hoy }) {
  const fila = crearFila({ pagina, hoy });
  fila.omitirObligatorios = true;
  fila.observaciones = datos.tituloFormulario || null;
  agregarMotivos(fila, MOTIVOS.formularioSinCompletar);
  return [fila];
}
