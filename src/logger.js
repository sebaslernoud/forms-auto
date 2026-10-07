// Log estructurado: una línea JSON por evento a stdout, que Cloud Logging interpreta automáticamente.
// NUNCA registrar datos personales: nombres, legajos, fechas de formularios, motivos,
// dudas, Observaciones, respuestas de Gemini ni el nombre del archivo PDF.

function escribir(severity, message, campos = {}) {
  const linea = { severity, message, time: new Date().toISOString(), ...campos };
  process.stdout.write(JSON.stringify(linea) + '\n');
}

export const logger = {
  info: (message, campos) => escribir('INFO', message, campos),
  warn: (message, campos) => escribir('WARNING', message, campos),
  error: (message, campos) => escribir('ERROR', message, campos),
};
