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

// "HH:MM" → minutos desde medianoche.
export function minutosDeHora(hora) {
  const [hh, mm] = hora.split(':').map(Number);
  return hh * 60 + mm;
}

// Minutos entre dos horas "HH:MM". Si el fin es menor o igual que el inicio, se asume
// que el rango cruza la medianoche (turno noche) y se suman 24 horas. Horas iguales → 0.
export function duracionMinutos(desde, hasta) {
  const inicio = minutosDeHora(desde);
  const fin = minutosDeHora(hasta);
  return fin === inicio ? 0 : fin > inicio ? fin - inicio : fin + 1440 - inicio;
}

// Suma minutos a una hora "HH:MM". diasExtra indica cuántas veces se pasó la medianoche.
export function sumarMinutos(hora, minutos) {
  const total = minutosDeHora(hora) + minutos;
  const enElDia = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(enElDia / 60)).padStart(2, '0');
  const mm = String(enElDia % 60).padStart(2, '0');
  return { hora: `${hh}:${mm}`, diasExtra: Math.floor(total / 1440) };
}

// Minutos → texto legible para los motivos ("2 h 30 min", "45 min", "3 h").
export function formatearDuracion(minutos) {
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  if (horas === 0) return `${resto} min`;
  if (resto === 0) return `${horas} h`;
  return `${horas} h ${resto} min`;
}
