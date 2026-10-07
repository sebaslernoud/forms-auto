// Helper para escribir eventos NDJSON (un objeto JSON por línea) y latidos periódicos.
import { INTERVALO_LATIDO_MS } from '../config.js';

export function crearEmisorNdjson(res) {
  let latido = null;

  function enviar(evento) {
    if (res.writableEnded || res.destroyed) return;
    res.write(JSON.stringify(evento) + '\n');
  }

  return {
    iniciar() {
      res.status(200);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      latido = setInterval(() => enviar({ tipo: 'latido' }), INTERVALO_LATIDO_MS);
    },
    enviar,
    terminar() {
      if (latido) clearInterval(latido);
      latido = null;
      if (!res.writableEnded && !res.destroyed) res.end();
    },
    detenerLatido() {
      if (latido) clearInterval(latido);
      latido = null;
    },
  };
}
