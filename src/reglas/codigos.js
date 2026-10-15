// Tabla única de códigos de novedad. Desde acá se generan la tabla del prompt (sección 11.4)
// y el enum de novedad.codigosDeducidos del esquema (sección 12).
// Para agregar un código nuevo, alcanza con sumar una entrada a esta lista.

export const CODIGOS_NOVEDAD = [
  { codigo: 2, nombre: 'Licencia por vacaciones' },
  { codigo: 26, nombre: 'Retiro antes de hora autorizado' },
  { codigo: 28, nombre: 'Devolución de horas' },
  { codigo: 37, nombre: 'Cambio de turno' },
  { codigo: 38, nombre: 'Franco compensatorio' },
  { codigo: 40, nombre: 'Franco autorizado' },
  { codigo: 41, nombre: 'Ausencia con aviso (se usa para TODAS las licencias especiales, sea cual sea el motivo)' },
  { codigo: 42, nombre: 'Ingreso después de hora autorizado' },
  { codigo: 83, nombre: 'Devolución cambio de turno' },
];

export const LISTA_CODIGOS = CODIGOS_NOVEDAD.map((c) => c.codigo);

export function esCodigoValido(codigo) {
  return LISTA_CODIGOS.includes(codigo);
}

// Tabla en el formato que usa el prompt de sistema.
export function tablaCodigosParaPrompt() {
  const filas = CODIGOS_NOVEDAD.map((c) => `| ${String(c.codigo).padEnd(2)} | ${c.nombre} |`);
  return ['| Código | Novedad |', ...filas].join('\n');
}
