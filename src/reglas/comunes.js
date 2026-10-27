// Reglas comunes (sección 13.4): construcción de filas, legajos, motivos de formulario,
// doble control del código, campos obligatorios y agrupación.
import { OBSERVACIONES_MAX_CARACTERES } from '../config.js';
import { compararFechas, formatear, parsearFecha, parsearPeriodo, diferenciaDias, esFechaValida } from '../util/fechas.js';
import { normalizarHora } from '../util/horas.js';
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';

export function crearFila({ pagina, orden = 0, hoy }) {
  return {
    pagina,
    orden,
    legajo: null,
    concepto: null,
    cantidad: null,
    fechaDesde: null,
    fechaHasta: null,
    observaciones: null,
    anioNovedad: hoy ? hoy.a : null,
    mesNovedad: hoy ? hoy.m : null,
    fechaValidarFichadas: null,
    fechaNov28: null,
    horaDesde: null,
    horaHasta: null,
    codigoFuturo: null,
    motivos: [],
  };
}

// Agrega motivos sin repetir textos idénticos (regla 13.4.10).
export function agregarMotivos(fila, motivos) {
  for (const motivo of [motivos].flat()) {
    if (motivo && !fila.motivos.includes(motivo)) fila.motivos.push(motivo);
  }
}

export function personaPorRol(datos, rol) {
  return (datos.personas || []).find((p) => p.rol === rol) || null;
}

// Persona titular, o la primera persona con legajo normalizable.
export function personaPrincipal(datos) {
  const titular = personaPorRol(datos, 'titular');
  if (titular) return titular;
  const personas = datos.personas || [];
  return personas.find((p) => normalizarLegajo(p.legajoTexto, p.legajoDudoso).legajo !== null) || personas[0] || null;
}

// Asigna el legajo de la persona a la fila, con sus motivos (regla 13.4.4).
export function asignarPersona(fila, persona) {
  if (!persona) {
    agregarMotivos(fila, MOTIVOS.faltaLegajo);
    return;
  }
  const { legajo, motivos } = normalizarLegajo(persona.legajoTexto, persona.legajoDudoso);
  fila.legajo = legajo;
  agregarMotivos(fila, motivos);
}

// Fecha individual: { fecha, avisos }.
export function leerFecha(texto, hoy) {
  const { fecha, avisos } = parsearFecha(texto, { hoy });
  return { fecha, avisos };
}

// Fecha que se espera posterior a una referencia (reintegro, devolución, franco).
// Si no trae año y queda muy antes de la referencia (cruce de año), pasa al año siguiente.
export function leerFechaPosterior(texto, referencia, hoy) {
  const resultado = parsearFecha(texto, { hoy });
  if (resultado.fecha && resultado.sinAnio && referencia && diferenciaDias(resultado.fecha, referencia) > 180) {
    const anio = resultado.fecha.a + 1;
    if (esFechaValida(anio, resultado.fecha.m, resultado.fecha.d)) {
      resultado.fecha = { ...resultado.fecha, a: anio };
      resultado.avisos = resultado.avisos.map((aviso) =>
        aviso.startsWith('Año no indicado') ? `Año no indicado en el formulario; se asumió ${anio}` : aviso
      );
    }
  }
  return { fecha: resultado.fecha, avisos: resultado.avisos };
}

export function leerPeriodo(textoDesde, textoHasta, hoy) {
  const { desde, hasta } = parsearPeriodo(textoDesde, textoHasta, { hoy });
  return { desde: desde.fecha, hasta: hasta.fecha, avisos: [...desde.avisos, ...hasta.avisos] };
}

export function leerHora(texto) {
  return normalizarHora(texto);
}

// Limpia espacios de las Observaciones. Nunca recorta: lo escrito en el formulario no se descarta.
export function normalizarObservaciones(texto) {
  if (texto === null || texto === undefined) return null;
  const limpio = String(texto).replace(/\s+/g, ' ').trim();
  return limpio === '' ? null : limpio;
}

// GMS acepta hasta 250 caracteres: si se pasa, la fila va a Revisar para acortarla a mano.
export function controlLargoObservaciones(fila) {
  const largo = fila.observaciones ? fila.observaciones.length : 0;
  if (largo > OBSERVACIONES_MAX_CARACTERES) agregarMotivos(fila, MOTIVOS.observacionesLargas(largo));
}

// Lista de días sin repetir y ordenados: "el día X" o "los días X, Y y Z". null si no hay ninguno.
export function listaDias(fechas) {
  const unicas = [];
  for (const fecha of fechas) {
    if (fecha && !unicas.some((f) => compararFechas(f, fecha) === 0)) unicas.push(fecha);
  }
  if (unicas.length === 0) return null;
  const textos = unicas.sort(compararFechas).map(formatear);
  if (textos.length === 1) return `el día ${textos[0]}`;
  return `los días ${textos.slice(0, -1).join(', ')} y ${textos.at(-1)}`;
}

// Arma una fila 28 por tramo a partir de la fila de su renglón (ver separarExcedente).
// Las filas a favor se terminan de completar con armarAFavor.
export function filasPorTramos(filasBase, tramos, armarAFavor) {
  return tramos.map((tramo) => {
    const base = filasBase[tramo.indice];
    const fila = {
      ...base,
      motivos: [...base.motivos],
      fechaDesde: tramo.fecha,
      fechaHasta: tramo.fecha,
      horaDesde: tramo.horaDesde,
      horaHasta: tramo.horaHasta,
      fechaValidarFichadas: base.fechaValidarFichadas ? tramo.fecha : null,
    };
    if (tramo.aFavor) armarAFavor(fila);
    return fila;
  });
}

// Une partes no vacías con un separador.
export function unirPartes(partes, separador = ' ') {
  return partes.filter((p) => p !== null && p !== undefined && String(p).trim() !== '').join(separador);
}

// Motivos que aplican a todas las filas del formulario: confianza, dudas e inconsistencias de la IA.
export function motivosDelFormulario(datos) {
  const motivos = [];
  if (datos.confianzaTipo === 'baja') motivos.push(MOTIVOS.confianzaBaja);
  if (datos.confianzaTipo === 'media') motivos.push(MOTIVOS.confianzaMedia);
  for (const duda of datos.dudas || []) {
    if (duda && duda.trim()) motivos.push(MOTIVOS.lecturaDudosa(duda.trim()));
  }
  for (const inconsistencia of datos.inconsistencias || []) {
    if (inconsistencia && inconsistencia.trim()) motivos.push(MOTIVOS.inconsistenciaIa(inconsistencia.trim()));
  }
  return motivos;
}

// Separa las inconsistencias (y opcionalmente las dudas) de la IA cuyo texto coincide con un patrón.
// Devuelve { datos (sin esos avisos), separadas: [motivos ya con su prefijo] }.
// Se usa para mandar a una sola fila (o descartar) avisos que no aplican a todo el formulario.
export function separarInconsistencias(datos, patron, { incluirDudas = false } = {}) {
  const separadas = [];
  const inconsistencias = [];
  for (const texto of datos.inconsistencias || []) {
    if (patron.test(texto)) separadas.push(MOTIVOS.inconsistenciaIa(texto.trim()));
    else inconsistencias.push(texto);
  }
  const dudas = [];
  for (const texto of datos.dudas || []) {
    if (incluirDudas && patron.test(texto)) separadas.push(MOTIVOS.lecturaDudosa(texto.trim()));
    else dudas.push(texto);
  }
  return { datos: { ...datos, inconsistencias, dudas }, separadas };
}

// Doble control del código de novedad (regla 13.4.11). Devuelve un motivo o null.
export function controlDobleCodigo(datos, esperados, tipoLegible) {
  const deducidos = [...new Set(datos.novedad?.codigosDeducidos || [])].sort((a, b) => a - b);
  const reglas = [...new Set(esperados)].sort((a, b) => a - b);
  const coinciden = deducidos.length === reglas.length && deducidos.every((c, i) => c === reglas[i]);
  if (coinciden) return null;
  const codigosIa = deducidos.length === 0 ? 'ninguno' : deducidos.join(', ');
  return MOTIVOS.discrepanciaCodigo(codigosIa, datos.novedad?.nombreEscrito ?? null, tipoLegible, reglas.join(', '));
}

// Campos obligatorios por código (regla 13.4.6).
export function verificarObligatorios(fila) {
  if (fila.legajo === null) agregarMotivos(fila, MOTIVOS.faltaLegajo);
  if (fila.concepto === null) agregarMotivos(fila, MOTIVOS.falta('Concepto'));
  if (fila.cantidad === null) agregarMotivos(fila, MOTIVOS.falta('Cantidad'));
  if (fila.fechaDesde === null) agregarMotivos(fila, MOTIVOS.falta('FechaDesde'));
  if (fila.fechaHasta === null) agregarMotivos(fila, MOTIVOS.falta('FechaHasta'));
  // El 38 del franco ya no exige FechaValidarFichadas (la lleva su fila 28). El 38 genérico
  // la verifica en reglas/generico.js.
  if (fila.concepto === 28 && fila.horaDesde === null) agregarMotivos(fila, MOTIVOS.falta('HORADESDE'));
  // El cambio de turno lleva en FechaNov28 el día en que se devuelve.
  if (fila.concepto === 37 && !fila.fechaNov28) agregarMotivos(fila, MOTIVOS.falta('FechaNov28'));
}

// Cierra un formulario: obligatorios por fila, motivos del formulario, doble control,
// Observaciones normalizadas y agrupación (cambio de turno).
export function finalizarFormulario(filas, datos, { motivosFormulario = [], esperados = null, tipoLegible = '', agrupar = false } = {}) {
  const comunes = [...motivosFormulario, ...motivosDelFormulario(datos)];
  if (esperados) {
    const discrepancia = controlDobleCodigo(datos, esperados, tipoLegible);
    if (discrepancia) comunes.push(discrepancia);
  }
  for (const fila of filas) {
    if (!fila.omitirObligatorios) verificarObligatorios(fila);
    agregarMotivos(fila, comunes);
    fila.observaciones = normalizarObservaciones(fila.observaciones);
    controlLargoObservaciones(fila);
  }
  if (agrupar && filas.some((f) => f.motivos.length > 0)) {
    // Si una fila del grupo va a "Revisar", van todas. Las filas sin motivo propio
    // reciben uno que explica por qué no se suben solas.
    for (const fila of filas) {
      if (fila.motivos.length === 0) agregarMotivos(fila, MOTIVOS.grupoCambioTurno);
    }
  }
  return filas;
}

// true si un valor no tiene ningún dato transcripto (null, vacío, false o valores "sin dato").
export function sinDatos(valor) {
  if (valor === null || valor === undefined || valor === false) return true;
  if (typeof valor === 'string') return valor.trim() === '' || ['ninguna', 'no_identificado'].includes(valor);
  if (Array.isArray(valor)) return valor.every(sinDatos);
  if (typeof valor === 'object') return Object.values(valor).every(sinDatos);
  return false;
}
