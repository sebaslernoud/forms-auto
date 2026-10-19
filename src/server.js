// Servidor Express: archivos estáticos, /api/config, /api/procesar, /api/excel y /healthz.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { logger } from './logger.js';
import { limiteExcelPorIp, limitePorIp, verificarCodigoAcceso, errorJson } from './http/acceso.js';
import { descargarExcel } from './http/excelRoute.js';
import { CODIGOS_NOVEDAD } from './reglas/codigos.js';
import { procesarPdf, recibirArchivo, reservarCupo } from './http/procesarRoute.js';

const directorioPublico = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
      },
    },
  })
);

app.get('/healthz', (req, res) => res.type('text/plain').send('ok'));

app.get('/api/config', (req, res) => {
  res.json({
    requiereCodigo: Boolean(config.accessCode),
    maxUploadMb: config.maxUploadMb,
    maxPaginas: config.maxPaginas,
    modoPrueba: config.modoPrueba,
    codigos: CODIGOS_NOVEDAD,
  });
});

// Sin compresión en esta ruta: bufferiza y rompe el progreso en vivo.
app.post('/api/procesar', limitePorIp, verificarCodigoAcceso, reservarCupo, recibirArchivo, procesarPdf);
app.post('/api/excel', limiteExcelPorIp, verificarCodigoAcceso, express.json({ limit: '1mb' }), descargarExcel);

app.use(express.static(directorioPublico, { index: 'index.html', maxAge: 0 }));

app.use((req, res) => errorJson(res, 404, 'NO_ENCONTRADO', 'Recurso no encontrado.'));

// Errores no controlados: mensaje genérico, sin detalles internos.
app.use((error, req, res, next) => {
  logger.error('Error no controlado', { error: error?.name || 'Error', ruta: req.path });
  if (res.headersSent) return res.end();
  if (error?.type === 'entity.too.large') return errorJson(res, 413, 'DATOS_DEMASIADO_GRANDES', 'Demasiadas filas para generar el Excel.');
  if (error?.type === 'entity.parse.failed') return errorJson(res, 400, 'DATOS_INVALIDOS', 'Los datos enviados no son válidos.');
  return errorJson(res, 500, 'ERROR_INTERNO', 'Ocurrió un error inesperado. Volvé a intentarlo.');
});

const servidor = app.listen(config.port, () => {
  logger.info('Servidor iniciado', {
    puerto: config.port,
    modelo: config.geminiModel,
    backend: config.geminiBackend,
    concurrencia: config.geminiConcurrencia,
    rpm: config.geminiRpm,
    codigoAcceso: Boolean(config.accessCode),
    modoPrueba: config.modoPrueba,
  });
});
// Cloud Run admite respuestas de hasta 60 minutos; Node no debe cortar antes.
servidor.requestTimeout = 0;
servidor.headersTimeout = 65000;

function apagar(senal) {
  logger.info('Apagando servidor', { senal });
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 10000).unref();
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
