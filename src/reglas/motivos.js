// Catálogo de textos de los motivos de revisión. Centralizarlos evita diferencias de redacción
// entre reglas (la deduplicación de la regla 13.4.10 compara textos idénticos).

export const MOTIVOS = {
  confianzaBaja: 'Tipo de formulario dudoso, confirmar el código de novedad',
  confianzaMedia: 'Tipo de formulario con dudas leves, confirmar',
  lecturaDudosa: (texto) => `Lectura dudosa: ${texto}`,
  inconsistenciaIa: (texto) => `Inconsistencia en el formulario: ${texto}`,

  falta: (campo) => `Falta ${campo}`,
  faltaLegajo: 'Falta el legajo',
  faltaIdentificar: (rol) => `Falta identificar a ${rol}`,
  cambioHorarioFechasDistintas: (c, d) =>
    `Cambio de horario con fecha de devolución (${d}) distinta del día del cambio (${c}): confirmar si es un cambio de horario o un cambio de turno sin el compañero`,

  discrepanciaCodigo: (codigosIa, nombreEscrito, tipo, codigosReglas) =>
    `La IA dedujo el código ${codigosIa} ("${nombreEscrito ?? ''}") pero el formulario se leyó como ${tipo} (código ${codigosReglas}); confirmar`,

  hastaDeducidaDeReintegro: (reintegro) => `FechaHasta deducida de la fecha de reintegro (${reintegro}), confirmar`,
  cantidadCalculada: (n) => `El formulario no indica la cantidad de días; se calcularon ${n} días corridos`,

  retiroIngresoIndeterminado: (opcion) =>
    `No se puede determinar con certeza si es retiro (26) o ingreso (42): casillero ${opcion}`,
  fechaEncabezadoAusente: 'Fecha del encabezado ausente; se usó la fecha del formulario',
  completarHoraHasta: 'Completar HORAHASTA a mano (depende del horario de la persona)',

  licenciaNoIdentificada: 'Tipo de licencia especial no identificado, confirmar',
  completarCodigoFuturo: 'Sin código futuro para este tipo de licencia; completar CODIGOFUTURO a mano',

  // Controles de coherencia (regla 13.4.13)
  c1: (x, y) => `El formulario dice ${x} días pero el período son ${y} días corridos`,
  c2: 'FechaHasta anterior a FechaDesde',
  c5: (f28, f) => `La devolución (${f28}) es anterior al retiro/ingreso (${f}), confirmar`,
  c6: (x) => `El franco y el día trabajado son el mismo día (${x}), confirmar`,
  c8: 'Solicitante y aceptante tienen el mismo legajo o nombre',
  c9: (n) => `Período de ${n} días, inusualmente largo, confirmar`,
  c13: (n, tope, tipo, norma) => `Se piden ${n} días de ${tipo} y el máximo legal es ${tope} (${norma}), confirmar`,
  c10: (n) => `El período comenzó hace más de ${n} días, confirmar`,
  c12: (adeudado, devuelto) => `Las horas no cierran: adeuda ${adeudado} y devuelve ${devuelto}, confirmar`,
  noSePudoVerificarHoras: 'No se pudo verificar que las horas de devolución cierren (falta el horario laboral o alguna hora), confirmar',
  horasAFavor: (x) => `Horas a favor: devuelve ${x} más de lo que adeuda, confirmar si se registran`,
  horasAFavorFranco: (x) => `Horas a favor: trabajó ${x} más de lo que dura el franco, confirmar si se registran`,
  c12Franco: (franco, trabajado) => `Las horas no cierran: el franco es de ${franco} y lo trabajado suma ${trabajado}, confirmar`,
  noSePudoVerificarHorasFranco: 'No se pudo verificar que las horas cierren (falta alguna hora del franco o de los días trabajados), confirmar',
  masRenglones: (n, max) => `El formulario tiene ${n} renglones de devolución y el máximo es ${max}, confirmar`,
  horaFueraDeHorario: 'La hora del retiro/ingreso queda fuera del horario laboral declarado, confirmar',

  // Procesamiento genérico y páginas fallidas (13.10)
  sinNombreNovedad: 'Código deducido sin un nombre de novedad escrito en el formulario, confirmar',
  variosCodigos: (lista, nombreEscrito) =>
    `La IA dedujo varios códigos (${lista}) para "${nombreEscrito ?? ''}"; confirmar cómo se cargan`,
  novedadSinCodigo: (nombreEscrito) =>
    `Novedad "${nombreEscrito}" sin código en la tabla; determinar el código y completar a mano`,
  formularioNoReconocido: 'Formulario no reconocido; determinar el código de novedad y completar a mano',
  paginaConError: (codigo) => `No se pudo procesar la página con IA (${codigo}); cargar a mano`,
  modeloNoDisponible: 'El modelo de IA configurado no está disponible; revisar GEMINI_MODEL',
  formularioSinCompletar: 'Formulario sin completar',
  observacionesLargas: (n) => `Observaciones de ${n} caracteres: el máximo de GMS es 250, acortarlas a mano sin perder lo importante`,
  grupoCambioTurno: 'Otra fila del mismo cambio de turno requiere revisión; se revisan las 2 juntas',

  // Franco compensatorio (13.8)
  completarFichadaFranco: 'El día trabajado es futuro; completar a mano una fecha ya trabajada para validar las fichadas',
  francoSinFechas: 'Formulario de franco sin fecha del franco ni día trabajado; completar a mano',
  faltaHoraHasta: 'Falta HORAHASTA',
};

// ---------------------------------------------------------------------------------------------
// Tipo de cada motivo, para registrar en los logs QUÉ manda filas a Revisar sin registrar el texto
// (que puede traer legajos, fechas o lo leído por la IA). El tipo es un nombre fijo en snake_case.

// Nombres legibles para los controles de coherencia; el resto usa su clave en snake_case.
const NOMBRES_CONTROLES = {
  c1: 'cantidad_no_coincide',
  c2: 'hasta_anterior_a_desde',
  c5: 'devolucion_anterior',
  c6: 'franco_mismo_dia_trabajado',
  c8: 'misma_persona',
  c9: 'periodo_largo',
  c10: 'periodo_antiguo',
  c12: 'horas_no_cierran',
  c12Franco: 'horas_franco_no_cierran',
  c13: 'tope_legal',
};

const aSnake = (clave) => clave.replace(/([A-Z])/g, '_$1').toLowerCase();
const escaparRegex = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Avisos que no salen del catálogo sino de util/legajo.js, util/fechas.js y util/horas.js.
const PATRONES_UTIL = [
  [/^Legajo de lectura dudosa /, 'legajo_dudoso'],
  [/^Legajo escrito /, 'legajo_interpretado'],
  [/^Legajo ilegible /, 'legajo_ilegible'],
  [/^Año no indicado en el formulario/, 'anio_no_indicado'],
  [/^Fecha ilegible o inválida /, 'fecha_ilegible'],
  [/^Fecha fuera del rango esperable /, 'fecha_fuera_de_rango'],
  [/^Hora ilegible /, 'hora_ilegible'],
];

// Una plantilla por motivo del catálogo: los textos fijos se comparan tal cual y las funciones
// se convierten en una expresión regular reemplazando cada argumento por un comodín.
// Si un texto encaja en varias plantillas ("Falta …" y "Falta identificar a …"), gana la que tiene
// más texto fijo, o sea la más específica.
const MARCA = '\u0000ARG\u0000';
const PLANTILLAS = Object.entries(MOTIVOS)
  .map(([clave, valor]) => {
    const tipo = NOMBRES_CONTROLES[clave] ?? aSnake(clave);
    if (typeof valor === 'string') return { tipo, exacto: valor, textoFijo: valor.length };
    const ejemplo = valor(...Array.from({ length: valor.length }, () => MARCA));
    const partes = ejemplo.split(MARCA);
    const patron = partes.map(escaparRegex).join('[\\s\\S]*?');
    return { tipo, patron: new RegExp(`^${patron}$`), textoFijo: partes.join('').length };
  })
  .sort((a, b) => b.textoFijo - a.textoFijo);

export function tipoDeMotivo(texto) {
  const exacto = PLANTILLAS.find((p) => p.exacto === texto);
  if (exacto) return exacto.tipo;
  // "Falta <campo>": el nombre del campo es fijo (Concepto, FechaNov28…), no es un dato personal.
  const falta = /^Falta (\w+)$/.exec(texto);
  if (falta) return `falta_${falta[1].toLowerCase()}`;
  const util = PATRONES_UTIL.find(([patron]) => patron.test(texto));
  if (util) return util[1];
  const plantilla = PLANTILLAS.find((p) => p.patron?.test(texto));
  return plantilla ? plantilla.tipo : 'otro';
}

// Resumen de las filas que van a Revisar, apto para los logs: cuántas veces aparece cada tipo de
// motivo y cuántas filas a revisar hay por código de novedad. Nunca incluye textos.
export function resumenRevision(filas) {
  const motivosRevision = {};
  const revisarPorConcepto = {};
  for (const fila of filas) {
    if (fila.motivos.length === 0) continue;
    const concepto = fila.concepto === null || fila.concepto === undefined ? 'sin_concepto' : String(fila.concepto);
    revisarPorConcepto[concepto] = (revisarPorConcepto[concepto] ?? 0) + 1;
    for (const motivo of fila.motivos) {
      const tipo = tipoDeMotivo(motivo);
      motivosRevision[tipo] = (motivosRevision[tipo] ?? 0) + 1;
    }
  }
  return { motivosRevision, revisarPorConcepto };
}
