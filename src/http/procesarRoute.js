// POST /api/procesar: valida el PDF, lo procesa página por página con Gemini,
// aplica las reglas y devuelve el Excel por streaming NDJSON (sección 10.2).
import crypto from 'node:crypto';
import multer from 'multer';
import pLimit from 'p-limit';
import { config } from '../config.js';
import { logger } from '../logger.js';
import { abrirPdf, PdfIlegibleError, separarPaginas } from '../pdf/separarPaginas.js';
import { CanceladoError, extraerPagina, MENSAJES_ERROR_IA, sumarUso, usoVacio } from '../ia/extraerPagina.js';
import { aplicarReglas } from '../reglas/index.js';
import { resumenRevision } from '../reglas/motivos.js';
import { generarExcel, nombreArchivoExcel } from '../excel/generarExcel.js';
import { errorJson } from './acceso.js';
import { crearEmisorNdjson } from './ndjson.js';

let procesosEnCurso = 0;

const subida = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1, fields: 5 },
  defParamCharset: 'utf8',
}).single('archivo');

// Ocupa un cupo de procesos simultáneos. Se libera una sola vez al terminar la respuesta.
export function reservarCupo(req, res, next) {
  if (procesosEnCurso >= config.maxProcesosSimultaneos) {
    return errorJson(res, 429, 'SERVIDOR_OCUPADO', 'Ya hay otros PDFs procesándose. Esperá unos minutos y volvé a intentarlo.');
  }
  procesosEnCurso++;
  let liberado = false;
  const liberar = () => {
    if (!liberado) {
      liberado = true;
      procesosEnCurso--;
    }
  };
  res.on('close', liberar);
  res.on('finish', liberar);
  return next();
}

export function recibirArchivo(req, res, next) {
  subida(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return errorJson(res, 413, 'ARCHIVO_DEMASIADO_GRANDE', `El archivo supera el máximo de ${config.maxUploadMb} MB.`);
    }
    if (error instanceof multer.MulterError) {
      return errorJson(res, 400, 'ARCHIVO_FALTANTE', 'Enviá un único archivo PDF en el campo "archivo".');
    }
    return next(error);
  });
}

// Datos equivalentes a los que devolvería Gemini para un dorso en blanco detectado localmente.
const DATOS_PAGINA_EN_BLANCO = { paginaEnBlanco: true };

export async function procesarPdf(req, res) {
  const requestId = crypto.randomUUID();
  const inicio = Date.now();

  if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
    return errorJson(res, 400, 'ARCHIVO_FALTANTE', 'No se recibió ningún archivo.');
  }
  const buffer = req.file.buffer;
  if (buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return errorJson(res, 415, 'TIPO_INVALIDO', 'El archivo no es un PDF.');
  }

  let documento;
  try {
    documento = await abrirPdf(buffer);
  } catch (error) {
    if (error instanceof PdfIlegibleError) {
      return errorJson(res, 422, 'PDF_ILEGIBLE', 'No se pudo abrir el PDF. Puede estar dañado o protegido con contraseña.');
    }
    throw error;
  }
  const totalPaginas = documento.getPageCount();
  if (totalPaginas > config.maxPaginas) {
    return errorJson(res, 422, 'DEMASIADAS_PAGINAS', `El PDF tiene ${totalPaginas} páginas y el máximo es ${config.maxPaginas}. Dividilo en partes.`);
  }

  const nombrePdf = req.file.originalname || 'archivo.pdf';
  const emisor = crearEmisorNdjson(res);
  const controlador = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controlador.abort();
    emisor.detenerLatido();
  });

  logger.info('Inicio de procesamiento', { requestId, paginas: totalPaginas, bytes: buffer.length, modelo: config.geminiModel });
  emisor.iniciar();
  emisor.enviar({ tipo: 'inicio', archivo: nombrePdf, paginas: totalPaginas });

  try {
    const paginas = await separarPaginas(documento, { prefiltroBlanco: config.prefiltroBlanco });
    const limite = pLimit(config.geminiConcurrencia);
    const estadoLote = {};
    let procesadas = 0;
    let enviadasAIa = 0;

    const resultados = await Promise.all(
      paginas.map((pagina) =>
        limite(async () => {
          let resultado;
          if (pagina.probablementeEnBlanco) {
            resultado = { ok: true, datos: DATOS_PAGINA_EN_BLANCO };
          } else {
            enviadasAIa++;
            resultado = await extraerPagina({
              bufferPagina: pagina.buffer,
              numeroPagina: pagina.numero,
              nombreArchivo: nombrePdf,
              signal: controlador.signal,
              requestId,
              estadoLote,
            });
          }
          procesadas++;
          emisor.enviar({ tipo: 'progreso', procesadas, totales: totalPaginas });
          return { numero: pagina.numero, resultado };
        })
      )
    );

    // Tokens de todo el PDF, en el mismo formato que usageMetadata (para medir el gasto real).
    const uso = usoVacio();
    for (const { resultado } of resultados) {
      if (!resultado.uso) continue;
      sumarUso(uso, {
        promptTokenCount: resultado.uso.tokensEntrada,
        candidatesTokenCount: resultado.uso.tokensSalida,
        thoughtsTokenCount: resultado.uso.tokensRazonamiento,
      });
    }

    // Si todas las páginas enviadas a la IA fallaron con el mismo error no transitorio, es un error fatal.
    const enviadas = resultados.filter((r, i) => !paginas[i].probablementeEnBlanco);
    const errores = new Set(enviadas.map((r) => (r.resultado.ok ? null : r.resultado.error)));
    if (enviadas.length > 0 && errores.size === 1) {
      const [codigo] = errores;
      if (codigo && MENSAJES_ERROR_IA[codigo]) {
        logger.error('Todas las páginas fallaron', { requestId, codigo, modelo: config.geminiModel, ...uso });
        emisor.enviar({ tipo: 'error', codigo, mensaje: MENSAJES_ERROR_IA[codigo] });
        return emisor.terminar();
      }
    }

    const { carga, revisar, resumen } = aplicarReglas(resultados);
    const excel = await generarExcel({ carga, revisar, nombrePdf });

    emisor.enviar({
      tipo: 'resultado',
      nombreArchivo: nombreArchivoExcel(nombrePdf),
      excelBase64: excel.toString('base64'),
      resumen,
    });
    logger.info('Fin de procesamiento', {
      requestId,
      paginas: totalPaginas,
      paginasEnviadasAIa: enviadasAIa,
      paginasEnBlanco: resumen.paginasEnBlanco,
      paginasConError: resumen.paginasConError,
      filasCarga: resumen.filasCarga,
      filasRevisar: resumen.filasRevisar,
      // Solo tipos de motivo y cantidades: nunca el texto de los motivos (ver reglas/motivos.js).
      ...resumenRevision(revisar),
      ...uso,
      duracionMs: Date.now() - inicio,
      modelo: config.geminiModel,
    });
    return emisor.terminar();
  } catch (error) {
    if (error instanceof CanceladoError || controlador.signal.aborted) {
      logger.warn('Procesamiento cancelado por desconexión del cliente', { requestId, duracionMs: Date.now() - inicio });
      return emisor.terminar();
    }
    logger.error('Error interno durante el procesamiento', { requestId, error: error?.name || 'Error' });
    emisor.enviar({ tipo: 'error', codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado al generar el Excel. Volvé a intentarlo.' });
    return emisor.terminar();
  }
}
