// Lógica del frontend: validación, subida, lectura del stream NDJSON y descarga del Excel.
// Todo texto que viene del servidor se inserta con textContent, nunca con innerHTML.
'use strict';

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const estado = {
  config: { requiereCodigo: false, maxUploadMb: 30, maxPaginas: 80, modoPrueba: false },
  archivo: null,
  procesando: false,
  ultimoBlob: null,
  ultimoNombre: null,
  ultimaUrl: null,
};

const $ = (id) => document.getElementById(id);
const el = {
  formulario: $('formulario'),
  grupoCodigo: $('grupoCodigo'),
  codigoAcceso: $('codigoAcceso'),
  zonaArchivo: $('zonaArchivo'),
  archivo: $('archivo'),
  detalleArchivo: $('detalleArchivo'),
  botonProcesar: $('botonProcesar'),
  errores: $('errores'),
  zonaProgreso: $('zonaProgreso'),
  barraProgreso: $('barraProgreso'),
  textoProgreso: $('textoProgreso'),
  zonaResultado: $('zonaResultado'),
  botonDescargar: $('botonDescargar'),
  tablaCuerpo: document.querySelector('#tablaRevisar tbody'),
  sinRevisar: $('sinRevisar'),
  avisoPrueba: $('avisoPrueba'),
};

function formatearMb(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
}

function mostrarError(mensaje) {
  el.errores.textContent = mensaje;
  el.errores.hidden = false;
}

function limpiarError() {
  el.errores.textContent = '';
  el.errores.hidden = true;
}

function actualizarBoton() {
  el.botonProcesar.disabled = estado.procesando || !estado.archivo;
}

function esPdf(archivo) {
  return archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
}

function elegirArchivo(archivo) {
  limpiarError();
  estado.archivo = null;
  if (!archivo) {
    el.detalleArchivo.textContent = 'Ningún archivo seleccionado';
  } else if (!esPdf(archivo)) {
    el.detalleArchivo.textContent = 'Ningún archivo seleccionado';
    mostrarError('El archivo elegido no es un PDF.');
  } else if (archivo.size > estado.config.maxUploadMb * 1024 * 1024) {
    el.detalleArchivo.textContent = 'Ningún archivo seleccionado';
    mostrarError(
      `El archivo pesa ${formatearMb(archivo.size)} MB y el máximo es ${estado.config.maxUploadMb} MB. Escaneá en blanco y negro o escala de grises a 200–300 ppp.`
    );
  } else {
    estado.archivo = archivo;
    el.detalleArchivo.textContent = `${archivo.name} — ${formatearMb(archivo.size)} MB`;
  }
  actualizarBoton();
}

async function cargarConfig() {
  try {
    const respuesta = await fetch('/api/config', { cache: 'no-store' });
    if (respuesta.ok) estado.config = { ...estado.config, ...(await respuesta.json()) };
  } catch {
    // Se usan los valores por defecto; el servidor valida igual.
  }
  el.grupoCodigo.hidden = !estado.config.requiereCodigo;
  el.avisoPrueba.hidden = !estado.config.modoPrueba;
}

function base64AUint8Array(base64) {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

function descargar() {
  if (!estado.ultimoBlob) return;
  if (estado.ultimaUrl) URL.revokeObjectURL(estado.ultimaUrl);
  estado.ultimaUrl = URL.createObjectURL(estado.ultimoBlob);
  const enlace = document.createElement('a');
  enlace.href = estado.ultimaUrl;
  enlace.download = estado.ultimoNombre;
  enlace.hidden = true;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
}

function celda(texto) {
  const td = document.createElement('td');
  td.textContent = texto === null || texto === undefined ? '' : String(texto);
  return td;
}

function mostrarResultado(resumen) {
  $('resPaginas').textContent = resumen.paginasTotales;
  $('resBlanco').textContent = resumen.paginasEnBlanco;
  $('resFormularios').textContent = resumen.formulariosLeidos;
  $('resCarga').textContent = resumen.filasCarga;
  $('resRevisar').textContent = resumen.filasRevisar;
  const unificadas = resumen.filasUnificadas || 0;
  $('resUnificadas').textContent =
    unificadas === 1
      ? 'Se unificó 1 fila repetida de cambios de turno del mismo día entre las mismas personas.'
      : `Se unificaron ${unificadas} filas repetidas de cambios de turno del mismo día entre las mismas personas.`;
  $('resUnificadas').hidden = unificadas === 0;

  el.tablaCuerpo.replaceChildren();
  for (const fila of resumen.revisar || []) {
    const tr = document.createElement('tr');
    tr.append(celda(fila.pagina), celda(fila.legajo), celda(fila.concepto), celda(fila.motivo));
    el.tablaCuerpo.appendChild(tr);
  }
  el.sinRevisar.hidden = (resumen.revisar || []).length > 0;
  el.zonaResultado.hidden = false;
}

function manejarEvento(evento, control) {
  switch (evento.tipo) {
    case 'inicio':
      el.barraProgreso.max = evento.paginas;
      el.barraProgreso.value = 0;
      el.textoProgreso.textContent = `Procesando página 0 de ${evento.paginas}…`;
      break;
    case 'progreso':
      el.barraProgreso.max = evento.totales;
      el.barraProgreso.value = evento.procesadas;
      el.textoProgreso.textContent =
        evento.procesadas >= evento.totales
          ? 'Generando el Excel…'
          : `Procesando página ${evento.procesadas} de ${evento.totales}…`;
      break;
    case 'latido':
      break;
    case 'resultado':
      control.terminado = true;
      estado.ultimoBlob = new Blob([base64AUint8Array(evento.excelBase64)], { type: MIME_XLSX });
      estado.ultimoNombre = evento.nombreArchivo;
      descargar();
      el.textoProgreso.textContent = 'Listo. El Excel se descargó.';
      mostrarResultado(evento.resumen);
      break;
    case 'error':
      control.terminado = true;
      mostrarError(evento.mensaje || 'Ocurrió un error al procesar el PDF.');
      break;
    default:
      break;
  }
}

async function procesar(evento) {
  evento.preventDefault();
  if (!estado.archivo || estado.procesando) return;

  limpiarError();
  estado.procesando = true;
  actualizarBoton();
  el.zonaResultado.hidden = true;
  el.zonaProgreso.hidden = false;
  el.barraProgreso.removeAttribute('value');
  el.textoProgreso.textContent = 'Subiendo el archivo…';

  const cuerpo = new FormData();
  cuerpo.append('archivo', estado.archivo);
  const headers = {};
  if (estado.config.requiereCodigo) headers['X-Codigo-Acceso'] = el.codigoAcceso.value;

  const control = { terminado: false };
  try {
    const respuesta = await fetch('/api/procesar', { method: 'POST', body: cuerpo, headers });
    if (!respuesta.ok) {
      let mensaje = `El servidor respondió con un error (${respuesta.status}).`;
      if ((respuesta.headers.get('Content-Type') || '').includes('application/json')) {
        const datos = await respuesta.json().catch(() => null);
        if (datos && datos.mensaje) mensaje = datos.mensaje;
      }
      mostrarError(mensaje);
      el.zonaProgreso.hidden = true;
      return;
    }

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
        if (linea) manejarEvento(JSON.parse(linea), control);
      }
      if (done) break;
    }
    if (pendiente.trim()) manejarEvento(JSON.parse(pendiente.trim()), control);
    if (!control.terminado) mostrarError('Se cortó la conexión antes de terminar. Volvé a intentarlo.');
  } catch {
    if (!control.terminado) mostrarError('Se cortó la conexión antes de terminar. Volvé a intentarlo.');
  } finally {
    estado.procesando = false;
    actualizarBoton();
    if (!control.terminado || !el.errores.hidden) el.zonaProgreso.hidden = true;
  }
}

el.zonaArchivo.addEventListener('click', () => el.archivo.click());
el.zonaArchivo.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    el.archivo.click();
  }
});
el.archivo.addEventListener('change', () => elegirArchivo(el.archivo.files[0] || null));
el.zonaArchivo.addEventListener('dragover', (e) => {
  e.preventDefault();
  el.zonaArchivo.classList.add('arrastrando');
});
el.zonaArchivo.addEventListener('dragleave', () => el.zonaArchivo.classList.remove('arrastrando'));
el.zonaArchivo.addEventListener('drop', (e) => {
  e.preventDefault();
  el.zonaArchivo.classList.remove('arrastrando');
  if (estado.procesando) return;
  elegirArchivo(e.dataTransfer.files[0] || null);
});
el.formulario.addEventListener('submit', procesar);
el.botonDescargar.addEventListener('click', descargar);

cargarConfig();
