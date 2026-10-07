// Normalización de horas escritas a mano a "HH:MM".

export function normalizarHora(texto) {
  const avisos = [];
  if (texto === null || texto === undefined || String(texto).trim() === '') {
    return { hora: null, avisos };
  }
  const original = String(texto).trim();
  const limpio = original
    .toLowerCase()
    .replace(/\s*(hs|h|horas|hrs)\.?\s*$/, '')
    .trim();

  const coincidencia = limpio.match(/^(\d{1,2})(?:\s*[.:,\s]\s*(\d{2}))?$/);
  if (!coincidencia) {
    return { hora: null, avisos: [`Hora ilegible ("${original}")`] };
  }
  const hh = Number(coincidencia[1]);
  const mm = coincidencia[2] === undefined ? 0 : Number(coincidencia[2]);
  if (hh > 23 || mm > 59) {
    return { hora: null, avisos: [`Hora ilegible ("${original}")`] };
  }
  return { hora: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`, avisos };
}

// "HH:MM" → fracción de día para Excel.
export function horaAFraccion(hora) {
  const [hh, mm] = hora.split(':').map(Number);
  return (hh * 60 + mm) / 1440;
}
