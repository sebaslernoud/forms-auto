// Normalización y diagnóstico de legajos.

export function normalizarLegajo(legajoTexto, legajoDudoso) {
  if (legajoTexto === null || legajoTexto === undefined || String(legajoTexto).trim() === '') {
    return { legajo: null, motivos: ['Falta el legajo'] };
  }
  const original = String(legajoTexto).trim();
  const sinEspacios = original.replace(/\s+/g, '');

  if (/^\d{1,7}$/.test(sinEspacios)) {
    const motivos = legajoDudoso ? [`Legajo de lectura dudosa ("${original}"), confirmar`] : [];
    return { legajo: Number(sinEspacios), motivos };
  }

  const digitos = sinEspacios.replace(/\D/g, '');
  if (digitos.length > 0 && digitos.length <= 9) {
    const legajo = Number(digitos);
    return { legajo, motivos: [`Legajo escrito "${original}": se interpretó ${legajo}, confirmar`] };
  }
  return { legajo: null, motivos: [`Legajo ilegible ("${original}")`] };
}
