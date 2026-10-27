// Lectura y validación de variables de entorno, más constantes de la aplicación.
// Si falta una variable obligatoria o un valor es inválido, el proceso termina con un mensaje claro.

const errores = [];

function texto(nombre, porDefecto = '') {
  const valor = process.env[nombre];
  return valor === undefined || valor.trim() === '' ? porDefecto : valor.trim();
}

function entero(nombre, porDefecto, min, max) {
  const crudo = texto(nombre, String(porDefecto));
  const valor = Number(crudo);
  if (!Number.isInteger(valor) || valor < min || valor > max) {
    errores.push(`${nombre} debe ser un entero entre ${min} y ${max} (valor recibido: "${crudo}")`);
    return porDefecto;
  }
  return valor;
}

function booleano(nombre, porDefecto) {
  const crudo = texto(nombre, porDefecto ? 'true' : 'false').toLowerCase();
  if (['true', '1', 'si', 'sí'].includes(crudo)) return true;
  if (['false', '0', 'no'].includes(crudo)) return false;
  errores.push(`${nombre} debe ser "true" o "false" (valor recibido: "${crudo}")`);
  return porDefecto;
}

function opcion(nombre, porDefecto, opciones) {
  const valor = texto(nombre, porDefecto).toLowerCase();
  if (!opciones.includes(valor)) {
    errores.push(`${nombre} debe ser uno de: ${opciones.join(', ')} (valor recibido: "${valor}")`);
    return porDefecto;
  }
  return valor;
}

const geminiBackend = opcion('GEMINI_BACKEND', 'apikey', ['apikey', 'vertex']);

export const config = {
  // Proveedor de Gemini: "apikey" = API de Gemini (Google AI Studio); "vertex" = Vertex AI.
  geminiBackend,
  geminiApiKey: texto('GEMINI_API_KEY'),
  googleCloudProject: texto('GOOGLE_CLOUD_PROJECT'),
  googleCloudLocation: texto('GOOGLE_CLOUD_LOCATION', 'global'),
  googleServiceAccountJson: texto('GOOGLE_SERVICE_ACCOUNT_JSON'),

  geminiModel: texto('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
  geminiThinkingLevel: opcion('GEMINI_THINKING_LEVEL', 'low', ['low', 'medium', 'high']),
  geminiConcurrencia: entero('GEMINI_CONCURRENCIA', 4, 1, 8),
  geminiRpm: entero('GEMINI_RPM', 60, 0, 10000),
  geminiTimeoutMs: entero('GEMINI_TIMEOUT_MS', 120000, 5000, 600000),
  geminiMaxReintentos: entero('GEMINI_MAX_REINTENTOS', 4, 1, 10),

  maxUploadMb: entero('MAX_UPLOAD_MB', 30, 1, 31),
  maxPaginas: entero('MAX_PAGINAS', 80, 1, 500),
  maxProcesosSimultaneos: entero('MAX_PROCESOS_SIMULTANEOS', 2, 1, 20),
  accessCode: texto('ACCESS_CODE'),
  prefiltroBlanco: booleano('PREFILTRO_BLANCO', true),
  modoPrueba: booleano('MODO_PRUEBA', true),

  port: entero('PORT', 8080, 1, 65535),
  tzNegocio: texto('TZ_NEGOCIO', 'America/Argentina/Buenos_Aires'),
};

if (geminiBackend === 'apikey' && !config.geminiApiKey) {
  errores.push('Falta GEMINI_API_KEY (obligatoria con GEMINI_BACKEND=apikey). Obtenela en https://aistudio.google.com');
}
if (geminiBackend === 'vertex' && !config.googleCloudProject) {
  errores.push('Falta GOOGLE_CLOUD_PROJECT (obligatoria con GEMINI_BACKEND=vertex)');
}
if (config.googleServiceAccountJson) {
  try {
    JSON.parse(config.googleServiceAccountJson);
  } catch {
    errores.push('GOOGLE_SERVICE_ACCOUNT_JSON no es un JSON válido');
  }
}
try {
  new Intl.DateTimeFormat('en-CA', { timeZone: config.tzNegocio });
} catch {
  errores.push(`TZ_NEGOCIO no es una zona horaria válida ("${config.tzNegocio}")`);
}

if (errores.length > 0) {
  console.error('Error de configuración. Revisá las variables de entorno:\n- ' + errores.join('\n- '));
  process.exit(1);
}

// Constantes (no son variables de entorno)
export const NOMBRE_HOJA_CARGA = 'Novedades a cargar';
export const NOMBRE_HOJA_REVISAR = 'Revisar - no subir';
export const OBSERVACIONES_MAX_CARACTERES = 250;
export const INTERVALO_LATIDO_MS = 15000;

// Umbrales de los controles de coherencia (regla 13.4.13)
export const DIAS_MAX_PERIODO = 60;
export const DIAS_MAX_ANTIGUEDAD = 120;
// Renglones de devolución que traen los formularios de franco compensatorio y de retiro/ingreso.
export const MAX_RENGLONES_DEVOLUCION = 4;

// Topes legales de licencias especiales (ley nacional, sin convenios). Días corridos.
// Los tipos que no figuran no tienen tope legal y no se controlan.
// Código en que se transforma el 41 (ausencia con aviso) cuando se entrega la documentación.
// Los tipos que no figuran (maternidad, excedencia) se completan a mano.
export const CODIGO_FUTURO_LICENCIA = {
  matrimonio: 4,
  pre_matrimoniales: 39,
  nacimiento_adopcion: 8,
  casamiento_hijos: 5,
  dador_sangre: 1,
  mudanza: 13,
  comparecencia_reparticiones_oficiales: 12,
  examen: 7,
  estudio: 18,
  extraordinaria_sin_goce: 16,
  congreso: 30,
  jornada_capacitacion: 43,
  festividad: 53,
};

export const TOPES_LEGALES_LICENCIA = {
  matrimonio: { dias: 10, norma: 'LCT art. 158' },
  nacimiento_adopcion: { dias: 3, norma: 'criterio de RR.HH.' },
  examen: { dias: 10, norma: 'LCT art. 158' },
  dador_sangre: { dias: 1, norma: 'Ley 22.990 art. 47' },
  maternidad: { dias: 90, norma: 'LCT art. 177' },
  // 6 meses: 184 días es lo máximo que suman 6 meses calendario.
  estado_excedencia: { dias: 184, norma: 'LCT art. 183' },
};
