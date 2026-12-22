import './preparar.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { MOTIVOS, tipoDeMotivo, resumenRevision } = await import('../src/reglas/motivos.js');
const { normalizarLegajo } = await import('../src/util/legajo.js');
const { parsearFecha } = await import('../src/util/fechas.js');
const { normalizarHora } = await import('../src/util/horas.js');

// Texto de ejemplo de cada motivo del catálogo, con argumentos inventados.
function ejemplo(valor) {
  if (typeof valor === 'string') return valor;
  return valor(...Array.from({ length: valor.length }, (_, i) => (i % 2 === 0 ? '18.34' : 'JUAN PEREZ 25/11/2026')));
}

test('todo motivo del catálogo tiene un tipo propio (si se agrega uno nuevo y no se clasifica, falla)', () => {
  const tipos = new Map();
  for (const [clave, valor] of Object.entries(MOTIVOS)) {
    const tipo = tipoDeMotivo(ejemplo(valor));
    assert.notEqual(tipo, 'otro', `El motivo "${clave}" no tiene tipo`);
    tipos.set(clave, tipo);
  }
  // Los tipos no se pisan entre motivos distintos (salvo "Falta …", que se agrupa por campo).
  const repetidos = [...tipos.values()].filter((t, i, todos) => todos.indexOf(t) !== i && !t.startsWith('falta_'));
  assert.deepEqual(repetidos, []);
});

test('los controles de coherencia tienen nombres legibles', () => {
  assert.equal(tipoDeMotivo(MOTIVOS.c12('2 h', '1 h')), 'horas_no_cierran');
  assert.equal(tipoDeMotivo(MOTIVOS.c13(12, 10, 'matrimonio', 'LCT art. 158')), 'tope_legal');
  assert.equal(tipoDeMotivo(MOTIVOS.falta('FechaNov28')), 'falta_fechanov28');
  assert.equal(tipoDeMotivo(MOTIVOS.faltaIdentificar('aceptante')), 'falta_identificar');
  assert.equal(tipoDeMotivo(MOTIVOS.inconsistenciaIa('cualquier texto')), 'inconsistencia_ia');
});

test('clasifica los avisos de legajo, fecha y hora de util/', () => {
  assert.equal(tipoDeMotivo(normalizarLegajo('18.34', false).motivos[0]), 'legajo_interpretado');
  assert.equal(tipoDeMotivo(normalizarLegajo('1834', true).motivos[0]), 'legajo_dudoso');
  assert.equal(tipoDeMotivo(normalizarLegajo('abc', false).motivos[0]), 'legajo_ilegible');
  const hoy = { a: 2026, m: 11, d: 24 };
  assert.equal(tipoDeMotivo(parsearFecha('25/11', { hoy }).avisos[0]), 'anio_no_indicado');
  assert.equal(tipoDeMotivo(parsearFecha('45/13/2026', { hoy }).avisos[0]), 'fecha_ilegible');
  assert.equal(tipoDeMotivo(parsearFecha('01/01/2020', { hoy }).avisos[0]), 'fecha_fuera_de_rango');
  assert.equal(tipoDeMotivo(normalizarHora('mediodía').avisos[0]), 'hora_ilegible');
  assert.equal(tipoDeMotivo('un texto que no es de ningún motivo'), 'otro');
});

test('resumenRevision cuenta tipos y conceptos, sin ningún texto de los motivos', () => {
  const filas = [
    { concepto: 28, motivos: [MOTIVOS.c12('2 h', '1 h'), 'Legajo escrito "18.34": se interpretó 1834, confirmar'] },
    { concepto: 28, motivos: [MOTIVOS.c12('3 h', '1 h')] },
    { concepto: null, motivos: [MOTIVOS.formularioNoReconocido] },
    { concepto: 26, motivos: [] },
  ];
  const resumen = resumenRevision(filas);
  assert.deepEqual(resumen, {
    motivosRevision: { horas_no_cierran: 2, legajo_interpretado: 1, formulario_no_reconocido: 1 },
    revisarPorConcepto: { 28: 2, sin_concepto: 1 },
  });
  // Nada del texto original (legajos, horas, nombres) llega al resumen.
  assert.doesNotMatch(JSON.stringify(resumen), /18\.34|1834|2 h|confirmar/);
});
