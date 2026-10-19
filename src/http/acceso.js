// Código de acceso opcional (sección 15.2) y límite de peticiones por IP (sección 15.1).
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

export function errorJson(res, status, codigo, mensaje) {
  return res.status(status).json({ codigo, mensaje });
}

function codigoCorrecto(recibido) {
  const esperado = Buffer.from(config.accessCode, 'utf8');
  const dado = Buffer.from(String(recibido ?? ''), 'utf8');
  if (dado.length !== esperado.length) {
    // Se compara igual contra sí mismo para no revelar el largo por tiempo de respuesta.
    crypto.timingSafeEqual(esperado, esperado);
    return false;
  }
  return crypto.timingSafeEqual(dado, esperado);
}

export function verificarCodigoAcceso(req, res, next) {
  if (!config.accessCode) return next();
  if (!codigoCorrecto(req.get('X-Codigo-Acceso'))) {
    return errorJson(res, 401, 'ACCESO_DENEGADO', 'El código de acceso es incorrecto o falta.');
  }
  return next();
}

export const limitePorIp = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) =>
    errorJson(res, 429, 'DEMASIADAS_SOLICITUDES', 'Se superó el límite de 20 procesamientos por hora. Esperá un rato y volvé a intentarlo.'),
});

// Descargas del Excel corregido: más holgado, porque se puede descargar varias veces por PDF.
export const limiteExcelPorIp = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) =>
    errorJson(res, 429, 'DEMASIADAS_SOLICITUDES', 'Se superó el límite de descargas por hora. Esperá un rato y volvé a intentarlo.'),
});
