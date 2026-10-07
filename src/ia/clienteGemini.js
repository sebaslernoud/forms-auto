// Inicialización única del cliente de Gemini (@google/genai).
// - GEMINI_BACKEND=apikey (por defecto): API de Gemini de Google AI Studio, con GEMINI_API_KEY.
// - GEMINI_BACKEND=vertex: Vertex AI, con la cuenta de servicio de Cloud Run (ADC)
//   o con GOOGLE_SERVICE_ACCOUNT_JSON si la plataforma no asigna una.
import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

function crearCliente() {
  const httpOptions = { timeout: config.geminiTimeoutMs };
  if (config.geminiBackend === 'apikey') {
    return new GoogleGenAI({ apiKey: config.geminiApiKey, httpOptions });
  }
  const opciones = {
    vertexai: true,
    project: config.googleCloudProject,
    location: config.googleCloudLocation,
    httpOptions,
  };
  if (config.googleServiceAccountJson) {
    opciones.googleAuthOptions = {
      credentials: JSON.parse(config.googleServiceAccountJson),
      scopes: ['https://www.googleapis.com/auth/cloud-platform'],
    };
  }
  return new GoogleGenAI(opciones);
}

export const ai = crearCliente();
