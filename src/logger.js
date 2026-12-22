// Log estructurado: una línea JSON por evento a stdout, que Cloud Logging interpreta automáticamente.
// NUNCA registrar datos personales: nombres, legajos, fechas de formularios, el texto de los
// motivos, dudas, Observaciones, respuestas de Gemini ni el nombre del archivo PDF.
// De los motivos de revisión solo se registra su tipo (reglas/motivos.js, tipoDeMotivo).

function escribir(severity, message, campos = {}) {
  const linea = { severity, message, time: new Date().toISOString(), ...campos };
  process.stdout.write(JSON.stringify(linea) + '\n');
}

export const logger = {
  info: (message, campos) => escribir('INFO', message, campos),
  warn: (message, campos) => escribir('WARNING', message, campos),
  error: (message, campos) => escribir('ERROR', message, campos),
};
