// Flujo de la aplicación: subir → procesar → revisar y descargar.
// Las filas viven solo en memoria: no se guardan en el navegador ni en el servidor.
import { ErrorApi, obtenerConfig, pedirExcel, procesarPdf } from './api.js';
import { $, h } from './dom.js';
import { abrirEditor, cargarCodigos } from './editor.js';
import { renderTabla } from './tabla.js';

const estado = {
  config: null,
  codigos: new Map(),
  archivo: null,
  controlador: null,
  nombrePdf: null,
  resumen: null,
  filas: [],
  pestana: 'revisar',
  sinDescargar: false,
  eliminada: null,
};

const el = {
  pasos: document.querySelectorAll('.pasos li'),
  paneles: { subir: $('pasoSubir'), procesando: $('pasoProcesando'), resultado: $('pasoResultado') },
  avisoPrueba: $('avisoPrueba'),
  formulario: $('formulario'),
  grupoCodigo: $('grupoCodigo'),
  codigoAcceso: $('codigoAcceso'),
  zonaArchivo: $('zonaArchivo'),
  archivo: $('archivo'),
  detalleArchivo: $('detalleArchivo'),
  limitesArchivo: $('limitesArchivo'),
  erroresSubir: $('erroresSubir'),
  botonProcesar: $('botonProcesar'),
  nombreProcesando: $('nombreProcesando'),
  barraProgreso: $('barraProgreso'),
  textoProgreso: $('textoProgreso'),
  textoRestante: $('textoRestante'),
  erroresProcesar: $('erroresProcesar'),
  botonCancelar: $('botonCancelar'),
  botonReintentar: $('botonReintentar'),
  botonOtroArchivo: $('botonOtroArchivo'),
  nombreResultado: $('nombreResultado'),
  botonNuevo: $('botonNuevo'),
  botonDescargar: $('botonDescargar'),
  estadoDescarga: $('estadoDescarga'),
  erroresResultado: $('erroresResultado'),
  pestanas: document.querySelectorAll('.pestana'),
  tablaFilas: $('tablaFilas'),
  confirmar: $('confirmar'),
  notificacion: $('notificacion'),
  notificacionTexto: $('notificacionTexto'),
  notificacionAccion: $('notificacionAccion'),
};

// ---------- Utilidades ----------

const formatearMb = (bytes) => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
const formatearTamano = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${formatearMb(bytes)} MB`);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function mostrarError(contenedor, mensaje, detalles = []) {
  contenedor.replaceChildren(mensaje);
  if (detalles.length > 0) contenedor.append(h('ul', {}, detalles.map((d) => h('li', {}, d))));
  contenedor.hidden = false;
}

function ocultarError(contenedor) {
  contenedor.replaceChildren();
  contenedor.hidden = true;
}

let temporizadorNotificacion = null;
function notificar(texto, accion = null) {
  clearTimeout(temporizadorNotificacion);
  el.notificacionTexto.textContent = texto;
  el.notificacionAccion.hidden = !accion;
  el.notificacionAccion.onclick = accion ? () => { el.notificacion.hidden = true; accion(); } : null;
  el.notificacion.hidden = false;
  temporizadorNotificacion = setTimeout(() => { el.notificacion.hidden = true; }, accion ? 8000 : 4000);
}

function irAPaso(paso) {
  const orden = ['subir', 'procesando', 'resultado'];
  const indice = orden.indexOf(paso);
  for (const li of el.pasos) {
    const i = orden.indexOf(li.dataset.paso);
    li.classList.toggle('actual', i === indice);
    li.classList.toggle('hecho', i < indice);
    if (i === indice) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  }
  for (const [nombre, panel] of Object.entries(el.paneles)) panel.hidden = nombre !== paso;
  window.scrollTo({ top: 0 });
}

// ---------- Paso 1: elegir archivo ----------

function elegirArchivo(archivo) {
  ocultarError(el.erroresSubir);
  estado.archivo = null;
  el.detalleArchivo.hidden = true;
  el.zonaArchivo.classList.remove('con-archivo');

  if (archivo) {
    const esPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
    if (!esPdf) {
      mostrarError(el.erroresSubir, 'El archivo elegido no es un PDF.');
    } else if (archivo.size > estado.config.maxUploadMb * 1024 * 1024) {
      mostrarError(el.erroresSubir,
        `El archivo pesa ${formatearMb(archivo.size)} MB y el máximo es ${estado.config.maxUploadMb} MB. Escaneá en blanco y negro o escala de grises a 200–300 ppp.`);
    } else {
      estado.archivo = archivo;
      el.detalleArchivo.textContent = `${archivo.name} · ${formatearTamano(archivo.size)}`;
      el.detalleArchivo.hidden = false;
      el.zonaArchivo.classList.add('con-archivo');
    }
  }
  el.botonProcesar.disabled = !estado.archivo;
}

// ---------- Paso 2: procesar ----------

function textoRestante(inicio, procesadas, totales) {
  if (procesadas < 2 || procesadas >= totales) return '';
  const segundos = Math.round(((Date.now() - inicio) / procesadas) * (totales - procesadas) / 1000);
  if (segundos < 60) return `Quedan unos ${Math.max(5, Math.ceil(segundos / 5) * 5)} segundos`;
  return `Quedan unos ${Math.ceil(segundos / 60)} minutos`;
}

async function procesar() {
  if (!estado.archivo) return;
  irAPaso('procesando');
  ocultarError(el.erroresProcesar);
  el.botonCancelar.hidden = false;
  el.botonReintentar.hidden = true;
  el.botonOtroArchivo.hidden = true;
  el.nombreProcesando.textContent = estado.archivo.name;
  el.barraProgreso.removeAttribute('value');
  el.textoProgreso.textContent = 'Subiendo el archivo…';
  el.textoRestante.textContent = '';

  estado.controlador = new AbortController();
  let inicio = Date.now();
  try {
    const resultado = await procesarPdf({
      archivo: estado.archivo,
      codigo: estado.config.requiereCodigo ? el.codigoAcceso.value : null,
      signal: estado.controlador.signal,
      alEvento: (evento) => {
        if (evento.tipo === 'inicio') {
          inicio = Date.now();
          el.barraProgreso.max = evento.paginas;
          el.barraProgreso.value = 0;
          el.textoProgreso.textContent = `0 de ${evento.paginas} páginas leídas`;
        } else if (evento.tipo === 'progreso') {
          el.barraProgreso.max = evento.totales;
          el.barraProgreso.value = evento.procesadas;
          el.textoProgreso.textContent = evento.procesadas >= evento.totales
            ? 'Armando las filas…'
            : `${evento.procesadas} de ${evento.totales} páginas leídas`;
          el.textoRestante.textContent = textoRestante(inicio, evento.procesadas, evento.totales);
        }
      },
    });
    mostrarResultado(resultado);
  } catch (error) {
    if (error instanceof ErrorApi && error.cancelado) {
      irAPaso('subir');
      return;
    }
    el.barraProgreso.value = 0;
    el.textoProgreso.textContent = 'No se pudo terminar.';
    el.textoRestante.textContent = '';
    mostrarError(el.erroresProcesar, error instanceof ErrorApi ? error.message : 'Ocurrió un error inesperado. Volvé a intentarlo.');
    el.botonCancelar.hidden = true;
    el.botonReintentar.hidden = false;
    el.botonOtroArchivo.hidden = false;
  } finally {
    estado.controlador = null;
  }
}

// ---------- Paso 3: revisar y descargar ----------

function mostrarResultado(resultado) {
  estado.nombrePdf = estado.archivo.name;
  estado.resumen = resultado.resumen;
  estado.filas = (resultado.resumen.filas || []).map((f) => ({ ...f, corregida: false, erroresServidor: [] }));
  estado.pestana = estado.filas.some((f) => f.destino === 'revisar') ? 'revisar' : 'carga';
  estado.sinDescargar = estado.filas.length > 0;
  ocultarError(el.erroresResultado);

  const r = estado.resumen;
  el.nombreResultado.textContent = estado.nombrePdf;
  $('resPaginas').textContent = r.paginasTotales;
  $('resBlanco').textContent = r.paginasEnBlanco;
  $('resFormularios').textContent = r.formulariosLeidos;
  $('resUnificadas').textContent = r.filasUnificadas || 0;
  $('grupoUnificadas').hidden = !r.filasUnificadas;

  renderResultado();
  irAPaso('resultado');
}

function renderResultado() {
  const cuenta = { carga: 0, revisar: 0, todas: estado.filas.length };
  for (const fila of estado.filas) cuenta[fila.destino]++;

  $('cifraListas').textContent = cuenta.carga;
  $('cifraRevisar').textContent = cuenta.revisar;
  $('cifraRevisar').parentElement.classList.toggle('en-cero', cuenta.revisar === 0);
  for (const contador of document.querySelectorAll('[data-contador]')) contador.textContent = cuenta[contador.dataset.contador];

  for (const pestana of el.pestanas) {
    const elegida = pestana.dataset.pestana === estado.pestana;
    pestana.setAttribute('aria-selected', String(elegida));
    pestana.tabIndex = elegida ? 0 : -1;
  }

  const aviso = el.estadoDescarga;
  if (estado.filas.length === 0) {
    aviso.hidden = true;
  } else if (cuenta.revisar > 0) {
    aviso.hidden = false;
    aviso.className = 'aviso aviso-pendiente';
    aviso.replaceChildren(h('strong', {}, `${plural(cuenta.revisar, 'fila queda', 'filas quedan')} por revisar.`),
      ' Si descargás ahora, el Excel incluye la hoja "Revisar - no subir" y no se puede subir así al sistema.');
  } else {
    aviso.hidden = false;
    aviso.className = 'aviso aviso-ok';
    aviso.replaceChildren(h('strong', {}, 'Todo revisado.'), ' El Excel sale con una sola hoja, listo para subir al sistema.');
  }
  el.botonDescargar.disabled = estado.filas.length === 0;

  renderTabla(el.tablaFilas, {
    filas: estado.filas,
    pestana: estado.pestana,
    codigos: estado.codigos,
    alCorregir: corregir,
  });
}

function corregir(id) {
  const fila = estado.filas.find((f) => f.id === id);
  if (!fila) return;
  const eraRevisar = fila.destino === 'revisar';
  abrirEditor(fila, {
    alGuardar: (datos) => {
      Object.assign(fila, datos, { destino: 'carga', corregida: true, erroresServidor: [] });
      estado.sinDescargar = true;
      renderResultado();
      notificar(eraRevisar ? `Fila de la página ${fila.pagina} marcada como revisada.` : 'Cambios guardados.');
      enfocarTabla();
    },
    alEliminar: () => {
      const indice = estado.filas.indexOf(fila);
      estado.filas.splice(indice, 1);
      estado.sinDescargar = true;
      renderResultado();
      notificar(`Fila de la página ${fila.pagina} eliminada.`, () => {
        estado.filas.splice(indice, 0, fila);
        renderResultado();
      });
      enfocarTabla();
    },
  });
}

// Después de cerrar el panel, el foco vuelve a la tabla y no se pierde.
function enfocarTabla() {
  const destino = el.tablaFilas.querySelector('button') || document.querySelector('.pestana[aria-selected="true"]');
  destino?.focus();
}

async function descargar() {
  ocultarError(el.erroresResultado);
  el.botonDescargar.disabled = true;
  try {
    const { blob, nombre } = await pedirExcel({
      nombrePdf: estado.nombrePdf,
      codigo: estado.config.requiereCodigo ? el.codigoAcceso.value : null,
      filas: estado.filas.map((f) => ({
        id: f.id,
        pagina: f.pagina,
        legajo: f.legajo,
        concepto: f.concepto,
        cantidad: f.cantidad,
        fechaDesde: f.fechaDesde,
        fechaHasta: f.fechaHasta,
        observaciones: f.observaciones,
        anioNovedad: f.anioNovedad,
        mesNovedad: f.mesNovedad,
        codigoFuturo: f.codigoFuturo,
        fechaValidarFichadas: f.fechaValidarFichadas,
        fechaNov28: f.fechaNov28,
        horaDesde: f.horaDesde,
        horaHasta: f.horaHasta,
        motivos: f.motivos,
        destino: f.destino,
      })),
    });
    const url = URL.createObjectURL(blob);
    const enlace = h('a', { href: url, download: nombre, hidden: true });
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    estado.sinDescargar = false;
    notificar('Excel descargado.');
  } catch (error) {
    if (error instanceof ErrorApi && error.errores.length > 0) {
      marcarErroresServidor(error.errores);
    } else {
      mostrarError(el.erroresResultado, error instanceof ErrorApi ? error.message : 'No se pudo generar el Excel. Volvé a intentarlo.');
    }
  } finally {
    el.botonDescargar.disabled = estado.filas.length === 0;
  }
}

function marcarErroresServidor(errores) {
  for (const fila of estado.filas) fila.erroresServidor = [];
  const conError = new Set();
  for (const { id, mensaje } of errores) {
    const fila = estado.filas.find((f) => f.id === id);
    if (fila) {
      fila.erroresServidor.push(mensaje);
      conError.add(fila);
    }
  }
  const primera = [...conError][0];
  if (primera) estado.pestana = primera.destino;
  renderResultado();
  mostrarError(el.erroresResultado,
    `No se generó el Excel: ${plural(conError.size || errores.length, 'fila tiene', 'filas tienen')} datos inválidos. Están marcadas en rojo; corregilas y volvé a descargar.`);
}

// ---------- Volver a empezar ----------

function reiniciar() {
  estado.filas = [];
  estado.resumen = null;
  estado.sinDescargar = false;
  el.archivo.value = '';
  elegirArchivo(null);
  irAPaso('subir');
}

function procesarOtro() {
  if (!estado.sinDescargar) return reiniciar();
  el.confirmar.returnValue = '';
  el.confirmar.showModal();
}

// ---------- Eventos ----------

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
  elegirArchivo(e.dataTransfer.files[0] || null);
});
el.formulario.addEventListener('submit', (e) => {
  e.preventDefault();
  procesar();
});

el.botonCancelar.addEventListener('click', () => estado.controlador?.abort());
el.botonReintentar.addEventListener('click', procesar);
el.botonOtroArchivo.addEventListener('click', reiniciar);

el.botonDescargar.addEventListener('click', descargar);
el.botonNuevo.addEventListener('click', procesarOtro);
el.confirmar.addEventListener('close', () => {
  if (el.confirmar.returnValue === 'confirmar') reiniciar();
});

for (const pestana of el.pestanas) {
  pestana.addEventListener('click', () => {
    estado.pestana = pestana.dataset.pestana;
    renderResultado();
  });
  pestana.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const lista = [...el.pestanas];
    const siguiente = lista[(lista.indexOf(pestana) + (e.key === 'ArrowRight' ? 1 : lista.length - 1)) % lista.length];
    estado.pestana = siguiente.dataset.pestana;
    renderResultado();
    siguiente.focus();
  });
}

window.addEventListener('beforeunload', (e) => {
  if (estado.sinDescargar || estado.controlador) e.preventDefault();
});

// ---------- Inicio ----------

estado.config = await obtenerConfig();
estado.codigos = new Map(estado.config.codigos.map((c) => [c.codigo, c.nombre]));
cargarCodigos(estado.config.codigos);
el.grupoCodigo.hidden = !estado.config.requiereCodigo;
el.avisoPrueba.hidden = !estado.config.modoPrueba;
el.limitesArchivo.textContent = `PDF de hasta ${estado.config.maxUploadMb} MB y ${estado.config.maxPaginas} páginas`;
irAPaso('subir');
