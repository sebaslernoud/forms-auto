import './preparar.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '@google/genai';

const { clasificarError, motivoGoogle, ERRORES_DE_LOTE, MENSAJES_ERROR_IA, sumarUso, usoVacio } = await import('../src/ia/extraerPagina.js');

const error = (status, cuerpo) => new ApiError({ status, message: `got status: ${status}. ${JSON.stringify({ error: cuerpo })}` });

test('un 402 es un problema de facturación y corta todo el lote', () => {
  const resultado = clasificarError(error(402, { code: 402, status: 'FAILED_PRECONDITION', message: 'Payment required' }));
  assert.deepEqual(resultado, { transitorio: false, codigo: 'FACTURACION_IA' });
  assert.ok(ERRORES_DE_LOTE.has('FACTURACION_IA'));
  assert.match(MENSAJES_ERROR_IA.FACTURACION_IA, /facturación/);
});

test('un 400 o 403 que habla de facturación también es FACTURACION_IA', () => {
  const sinFacturacion = { code: 403, status: 'PERMISSION_DENIED', message: 'Billing has not been enabled for this project' };
  assert.equal(clasificarError(error(403, sinFacturacion)).codigo, 'FACTURACION_IA');
  const sinCredito = { code: 400, status: 'FAILED_PRECONDITION', message: 'Your prepayment credits are depleted' };
  assert.equal(clasificarError(error(400, sinCredito)).codigo, 'FACTURACION_IA');
});

test('los demás errores siguen clasificándose como antes', () => {
  assert.equal(clasificarError(error(403, { code: 403, status: 'PERMISSION_DENIED', message: 'denied' })).codigo, 'ACCESO_IA_DENEGADO');
  assert.equal(clasificarError(error(404, { code: 404, status: 'NOT_FOUND', message: 'model not found' })).codigo, 'MODELO_NO_DISPONIBLE');
  assert.equal(clasificarError(error(400, { code: 400, status: 'INVALID_ARGUMENT', message: 'bad schema' })).codigo, 'SOLICITUD_RECHAZADA');
  assert.equal(clasificarError(error(503, { code: 503, status: 'UNAVAILABLE', message: 'busy' })).transitorio, true);
});

test('motivoGoogle devuelve solo los códigos fijos de Google', () => {
  const cuerpo = {
    code: 403,
    status: 'PERMISSION_DENIED',
    message: 'Billing disabled for project 123',
    details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'BILLING_DISABLED' }],
  };
  assert.deepEqual(motivoGoogle(error(403, cuerpo)), { motivoGoogle: 'PERMISSION_DENIED', razonGoogle: 'BILLING_DISABLED' });
  assert.deepEqual(motivoGoogle(new Error('red')), { motivoGoogle: null, razonGoogle: null });
});

test('sumarUso acumula los tokens de varias respuestas e ignora las que no informan uso', () => {
  const uso = usoVacio();
  sumarUso(uso, { promptTokenCount: 6000, candidatesTokenCount: 900, thoughtsTokenCount: 300 });
  sumarUso(uso, { promptTokenCount: 6100, candidatesTokenCount: 1000 });
  sumarUso(uso, undefined);
  assert.deepEqual(uso, { tokensEntrada: 12100, tokensSalida: 1900, tokensRazonamiento: 300 });
});
