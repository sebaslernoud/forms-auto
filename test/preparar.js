// config.js valida las variables al importarse: los tests usan una clave ficticia (no llaman a Gemini).
process.env.GEMINI_API_KEY ??= 'clave-de-prueba';
