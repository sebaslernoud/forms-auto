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
