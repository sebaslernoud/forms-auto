// Llamada a Gemini por página: limitador de ritmo, reintentos, timeout y validación con ajv (sección 11).
import { ApiError, MediaResolution, ThinkingLevel } from '@google/genai';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { ai } from './clienteGemini.js';
import { ESQUEMA_EXTRACCION, validarExtraccion } from './esquemaExtraccion.js';
import { PROMPT_SISTEMA } from './promptSistema.js';

const NIVELES_RAZONAMIENTO = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
const ESTADOS_TRANSITORIOS = new Set([429, 500, 502, 503, 504]);
const ESPERA_MAXIMA_429_MS = 90000;

// Mensajes de error no transitorio que se muestran al usuario si fallan todas las páginas.
export const MENSAJES_ERROR_IA = {
  MODELO_NO_DISPONIBLE: 'El modelo de IA configurado no está disponible; revisar GEMINI_MODEL.',
  CUOTA_DIARIA_AGOTADA: 'Se agotó la cuota diaria de Gemini; probá mañana o revisá los límites del proyecto.',
  CLAVE_API_INVALIDA: 'La clave de la API de Gemini no es válida; revisar GEMINI_API_KEY.',
  ACCESO_IA_DENEGADO: 'El servicio no tiene permiso para usar Gemini; revisar la clave o la cuenta de servicio.',
  SOLICITUD_RECHAZADA: 'Gemini rechazó la solicitud; revisar la configuración del modelo.',
};

// Errores que afectan a todo el lote: las páginas pendientes no vuelven a llamar a Gemini.
const ERRORES_DE_LOTE = new Set(['MODELO_NO_DISPONIBLE', 'CUOTA_DIARIA_AGOTADA', 'CLAVE_API_INVALIDA', 'ACCESO_IA_DENEGADO']);

export class CanceladoError extends Error {
  constructor() {
    super('Procesamiento cancelado');
    this.name = 'CanceladoError';
  }
}

function esperar(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CanceladoError());
    const temporizador = setTimeout(() => {
      signal?.removeEventListener('abort', alAbortar);
      resolve();
    }, ms);
    function alAbortar() {
      clearTimeout(temporizador);
      reject(new CanceladoError());
    }
    signal?.addEventListener('abort', alAbortar, { once: true });
  });
}

// Limitador de peticiones por minuto, compartido por todo el proceso (ventana deslizante de 60 s).
const llamadasRecientes = [];
let colaLimitador = Promise.resolve();

function esperarTurno(signal) {
  if (config.geminiRpm === 0) return Promise.resolve();
  const turno = colaLimitador.then(async () => {
    for (;;) {
      if (signal?.aborted) throw new CanceladoError();
      const ahora = Date.now();
      while (llamadasRecientes.length > 0 && ahora - llamadasRecientes[0] >= 60000) llamadasRecientes.shift();
      if (llamadasRecientes.length < config.geminiRpm) {
        llamadasRecientes.push(ahora);
        return;
      }
      await esperar(60000 - (ahora - llamadasRecientes[0]) + 50, signal);
    }
  });
  // La cola sigue aunque un turno se cancele.
  colaLimitador = turno.catch(() => {});
  return turno;
}

// Extrae status, mensaje y detalles del cuerpo de error de la API.
function detalleError(error) {
  let cuerpo = null;
  const texto = String(error?.message || '');
  const inicio = texto.indexOf('{');
  if (inicio >= 0) {
    try {
      cuerpo = JSON.parse(texto.slice(inicio));
    } catch {
      cuerpo = null;
    }
  }
  return { texto, cuerpo: cuerpo?.error || null };
}

function segundosDeRetryDelay(detalles) {
  const info = (detalles || []).find((d) => String(d['@type'] || '').includes('RetryInfo'));
  const coincidencia = String(info?.retryDelay || '').match(/^([\d.]+)s$/);
  return coincidencia ? Number(coincidencia[1]) : null;
}

// Clasifica un error de la llamada. Devuelve { transitorio, codigo, esperaMs? }.
export function clasificarError(error) {
  if (error instanceof ApiError) {
    const { texto, cuerpo } = detalleError(error);
    const status = error.status;
    if (status === 429) {
      const cuotaDiaria = /PerDay|per day|daily/i.test(texto);
      if (cuotaDiaria) return { transitorio: false, codigo: 'CUOTA_DIARIA_AGOTADA' };
      const segundos = segundosDeRetryDelay(cuerpo?.details);
      return { transitorio: true, codigo: 'LIMITE_POR_MINUTO', esperaMs: segundos ? Math.min(segundos * 1000, ESPERA_MAXIMA_429_MS) : null };
    }
    if (ESTADOS_TRANSITORIOS.has(status)) return { transitorio: true, codigo: `ERROR_IA_${status}` };
    if (status === 404 || /model.*(not found|is not supported)/i.test(texto)) {
      return { transitorio: false, codigo: 'MODELO_NO_DISPONIBLE' };
    }
    if (/API key not valid|API_KEY_INVALID/i.test(texto)) return { transitorio: false, codigo: 'CLAVE_API_INVALIDA' };
    if (status === 401 || status === 403) return { transitorio: false, codigo: 'ACCESO_IA_DENEGADO' };
    return { transitorio: false, codigo: 'SOLICITUD_RECHAZADA' };
  }
  // Errores de red o timeout del SDK.
  return { transitorio: true, codigo: error?.name === 'AbortError' || /timeout|timed out/i.test(String(error?.message)) ? 'TIMEOUT_IA' : 'ERROR_RED' };
}

function construirSolicitud({ bufferPagina, numeroPagina, nombreArchivo, signal }) {
  return {
    model: config.geminiModel,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'application/pdf', data: bufferPagina.toString('base64') } },
          {
            text: `Página ${numeroPagina} del archivo "${nombreArchivo}". Transcribí este formulario siguiendo las instrucciones y devolvé solo el JSON.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction: PROMPT_SISTEMA,
      responseMimeType: 'application/json',
      responseJsonSchema: ESQUEMA_EXTRACCION,
      thinkingConfig: { thinkingLevel: NIVELES_RAZONAMIENTO[config.geminiThinkingLevel] },
      mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH,
      maxOutputTokens: 8192,
      abortSignal: signal,
    },
  };
}

// Interpreta y valida la respuesta. Devuelve los datos o null si es inválida.
function interpretarRespuesta(respuesta) {
  const candidato = respuesta?.candidates?.[0];
  if (!candidato || (candidato.finishReason && candidato.finishReason !== 'STOP')) return null;
  const texto = respuesta.text;
  if (!texto) return null;
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  return validarExtraccion(datos) ? datos : null;
}

// estadoLote: objeto compartido por todas las páginas de un PDF. Si aparece un error que afecta
// a todo el lote (cuota diaria agotada, modelo inexistente, clave inválida), las páginas
// pendientes fallan de inmediato sin volver a llamar a Gemini.
export async function extraerPagina({ bufferPagina, numeroPagina, nombreArchivo, signal, requestId, estadoLote = {} }) {
  const inicio = Date.now();
  let reintentos = 0;
  let respuestasInvalidas = 0;
  let intentosTransitorios = 0;

  for (;;) {
    if (signal?.aborted) throw new CanceladoError();
    if (estadoLote.errorFatal) return { ok: false, error: estadoLote.errorFatal };

    await esperarTurno(signal);
    try {
      const respuesta = await ai.models.generateContent(construirSolicitud({ bufferPagina, numeroPagina, nombreArchivo, signal }));
      const datos = interpretarRespuesta(respuesta);
      if (datos) {
        logger.info('Página procesada', { requestId, pagina: numeroPagina, duracionMs: Date.now() - inicio, reintentos });
        return { ok: true, datos };
      }
      respuestasInvalidas++;
      if (respuestasInvalidas >= 2) {
        logger.warn('Respuesta inválida de Gemini', { requestId, pagina: numeroPagina, codigo: 'RESPUESTA_INVALIDA' });
        return { ok: false, error: 'RESPUESTA_INVALIDA' };
      }
      reintentos++;
    } catch (error) {
      if (signal?.aborted || error instanceof CanceladoError) throw new CanceladoError();
      const { transitorio, codigo, esperaMs } = clasificarError(error);
      intentosTransitorios++;
      if (!transitorio || intentosTransitorios >= config.geminiMaxReintentos) {
        logger.warn('Error al procesar página con Gemini', {
          requestId,
          pagina: numeroPagina,
          codigo,
          status: error?.status ?? null,
          modelo: config.geminiModel,
        });
        if (ERRORES_DE_LOTE.has(codigo)) estadoLote.errorFatal = codigo;
        return { ok: false, error: codigo };
      }
      reintentos++;
      const espera = esperaMs ?? 2000 * 2 ** (intentosTransitorios - 1) + Math.floor(Math.random() * 1000);
      logger.info('Reintentando página', { requestId, pagina: numeroPagina, codigo, esperaMs: espera, intento: intentosTransitorios + 1 });
      await esperar(espera, signal);
    }
  }
}
