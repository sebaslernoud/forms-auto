// Comunicación con el servidor: configuración, procesamiento (stream NDJSON) y Excel corregido.

export class ErrorApi extends Error {
  constructor(mensaje, { errores = [], cancelado = false } = {}) {
    super(mensaje);
    this.errores = errores;
    this.cancelado = cancelado;
  }
}

const CONFIG_POR_DEFECTO = { requiereCodigo: false, maxUploadMb: 30, maxPaginas: 80, modoPrueba: false, codigos: [] };

export async function obtenerConfig() {
  try {
    const respuesta = await fetch('/api/config', { cache: 'no-store' });
    if (respuesta.ok) return { ...CONFIG_POR_DEFECTO, ...(await respuesta.json()) };
  } catch {
    // Se usan los valores por defecto; el servidor valida igual.
  }
  return CONFIG_POR_DEFECTO;
}

function encabezados(codigo) {
  return codigo ? { 'X-Codigo-Acceso': codigo } : {};
}

async function errorDeRespuesta(respuesta) {
  let mensaje = `El servidor respondió con un error (${respuesta.status}).`;
  let errores = [];
  if ((respuesta.headers.get('Content-Type') || '').includes('application/json')) {
    const datos = await respuesta.json().catch(() => null);
    if (datos?.mensaje) mensaje = datos.mensaje;
    if (Array.isArray(datos?.errores)) errores = datos.errores;
  }
  return new ErrorApi(mensaje, { errores });
}

// Sube el PDF y llama a alEvento por cada línea del stream. Devuelve el evento "resultado".
export async function procesarPdf({ archivo, codigo, alEvento, signal }) {
  const cuerpo = new FormData();
  cuerpo.append('archivo', archivo);

  let respuesta;
  try {
    respuesta = await fetch('/api/procesar', { method: 'POST', body: cuerpo, headers: encabezados(codigo), signal });
  } catch {
    if (signal?.aborted) throw new ErrorApi('Procesamiento cancelado.', { cancelado: true });
    throw new ErrorApi('No se pudo conectar con el servidor. Revisá la conexión y volvé a intentarlo.');
  }
  if (!respuesta.ok) throw await errorDeRespuesta(respuesta);

  let resultado = null;
  const manejar = (linea) => {
    const evento = JSON.parse(linea);
    if (evento.tipo === 'error') throw new ErrorApi(evento.mensaje || 'Ocurrió un error al procesar el PDF.');
    if (evento.tipo === 'resultado') resultado = evento;
    alEvento(evento);
  };

  try {
    const lector = respuesta.body.getReader();
    const decodificador = new TextDecoder();
    let pendiente = '';
    for (;;) {
      const { value, done } = await lector.read();
      if (value) pendiente += decodificador.decode(value, { stream: true });
      if (done) pendiente += decodificador.decode();
      let salto;
      while ((salto = pendiente.indexOf('\n')) >= 0) {
        const linea = pendiente.slice(0, salto).trim();
        pendiente = pendiente.slice(salto + 1);
        if (linea) manejar(linea);
      }
      if (done) break;
    }
    if (pendiente.trim()) manejar(pendiente.trim());
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    if (signal?.aborted) throw new ErrorApi('Procesamiento cancelado.', { cancelado: true });
    throw new ErrorApi('Se cortó la conexión antes de terminar. Volvé a intentarlo.');
  }
  if (!resultado) throw new ErrorApi('Se cortó la conexión antes de terminar. Volvé a intentarlo.');
  return resultado;
}

// Pide el Excel con las filas corregidas. Devuelve { blob, nombre }.
export async function pedirExcel({ nombrePdf, filas, codigo }) {
  let respuesta;
  try {
    respuesta = await fetch('/api/excel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...encabezados(codigo) },
      body: JSON.stringify({ nombrePdf, filas }),
    });
  } catch {
    throw new ErrorApi('No se pudo conectar con el servidor. Revisá la conexión y volvé a intentarlo.');
  }
  if (!respuesta.ok) throw await errorDeRespuesta(respuesta);
  const disposicion = respuesta.headers.get('Content-Disposition') || '';
  const nombre = /filename="([^"]+)"/.exec(disposicion)?.[1] || 'Novedades.xlsx';
  return { blob: await respuesta.blob(), nombre };
}
