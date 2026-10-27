// Panel lateral para corregir una fila. Valida en el navegador; el servidor vuelve a validar al descargar.
import { $, h, icono, nombreCorto } from './dom.js';

const MAX_OBSERVACIONES = 250;

const campos = {
  legajo: $('cLegajo'),
  cantidad: $('cCantidad'),
  concepto: $('cConcepto'),
  fechaDesde: $('cFechaDesde'),
  fechaHasta: $('cFechaHasta'),
  horaDesde: $('cHoraDesde'),
  horaHasta: $('cHoraHasta'),
  fechaValidarFichadas: $('cFechaValidar'),
  fechaNov28: $('cFechaNov28'),
  observaciones: $('cObservaciones'),
  anioNovedad: $('cAnio'),
  mesNovedad: $('cMes'),
  codigoFuturo: $('cCodigoFuturo'),
};

const dialogo = $('editor');
const formulario = $('editorFormulario');
const botonEliminar = $('editorEliminar');
const botonGuardar = $('editorGuardar');
const contadorObservaciones = $('cObservacionesContador');

let actual = null;

// Fechas y horas se escriben como texto con formato fijo (dd/mm/aaaa y HH:MM),
// para no depender del idioma del navegador.
function leerFecha(texto) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (!m) return undefined;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const fecha = new Date(Date.UTC(a, mes - 1, d));
  if (fecha.getUTCFullYear() !== a || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== d) return undefined;
  return `${String(d).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${a}`;
}
function leerHora(texto) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(texto.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}
const aIso = (texto) => texto.split('/').reverse().join('-');

export function cargarCodigos(codigos) {
  campos.concepto.replaceChildren(
    h('option', { value: '' }, 'Elegir código…'),
    ...codigos.map((c) => h('option', { value: c.codigo }, `${c.codigo} · ${nombreCorto(c.nombre)}`))
  );
}

function limpiarErrores() {
  for (const campo of Object.values(campos)) {
    campo.removeAttribute('aria-invalid');
    campo.removeAttribute('aria-describedby');
    campo.parentElement.querySelector('.error-campo')?.remove();
  }
}

function marcarError(nombre, mensaje) {
  const campo = campos[nombre];
  const id = `error-${nombre}`;
  campo.setAttribute('aria-invalid', 'true');
  campo.setAttribute('aria-describedby', id);
  campo.parentElement.append(h('p', { class: 'error-campo', id }, mensaje));
}

function leerFormulario() {
  const texto = (campo) => campo.value.trim();
  const numero = (campo) => (texto(campo) === '' ? null : Number(texto(campo)));
  // null = vacío; undefined = escrito con formato inválido.
  const opcional = (campo, leer) => (texto(campo) === '' ? null : leer(texto(campo)));
  return {
    legajo: numero(campos.legajo),
    cantidad: numero(campos.cantidad),
    concepto: numero(campos.concepto),
    fechaDesde: opcional(campos.fechaDesde, leerFecha),
    fechaHasta: opcional(campos.fechaHasta, leerFecha),
    horaDesde: opcional(campos.horaDesde, leerHora),
    horaHasta: opcional(campos.horaHasta, leerHora),
    fechaValidarFichadas: opcional(campos.fechaValidarFichadas, leerFecha),
    fechaNov28: opcional(campos.fechaNov28, leerFecha),
    observaciones: texto(campos.observaciones) || null,
    anioNovedad: numero(campos.anioNovedad),
    mesNovedad: numero(campos.mesNovedad),
    codigoFuturo: numero(campos.codigoFuturo),
  };
}

// Mismas reglas que verifica el servidor para una fila que va a la hoja de carga.
function validar(datos) {
  const errores = [];
  const entero = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  if (!entero(datos.legajo, 1, 99999999)) errores.push(['legajo', 'Ingresá el legajo (solo números).']);
  if (!entero(datos.cantidad, 1, 999)) errores.push(['cantidad', 'Ingresá una cantidad entre 1 y 999.']);
  if (datos.concepto === null) errores.push(['concepto', 'Elegí el código de la novedad.']);
  for (const [campo, nombre] of [['fechaDesde', 'la fecha desde'], ['fechaHasta', 'la fecha hasta'], ['fechaValidarFichadas', 'la fecha'], ['fechaNov28', 'la fecha']]) {
    if (datos[campo] === undefined) errores.push([campo, 'Fecha inválida o inexistente: escribila como dd/mm/aaaa.']);
    else if (datos[campo] === null && (campo === 'fechaDesde' || campo === 'fechaHasta')) errores.push([campo, `Ingresá ${nombre} (dd/mm/aaaa).`]);
  }
  if (datos.concepto === 37 && datos.fechaNov28 === null) errores.push(['fechaNov28', 'El cambio de turno (37) necesita la fecha de devolución.']);
  for (const campo of ['horaDesde', 'horaHasta']) {
    if (datos[campo] === undefined) errores.push([campo, 'Hora inválida: escribila como HH:MM (24 horas).']);
  }
  if (datos.fechaDesde && datos.fechaHasta && aIso(datos.fechaHasta) < aIso(datos.fechaDesde)) {
    errores.push(['fechaHasta', 'La fecha hasta no puede ser anterior a la fecha desde.']);
  }
  if (datos.concepto === 28 && datos.horaDesde === null) errores.push(['horaDesde', 'La devolución de horas (28) necesita la hora desde.']);
  if (datos.anioNovedad !== null && !entero(datos.anioNovedad, 2000, 2100)) errores.push(['anioNovedad', 'Año inválido.']);
  if (datos.mesNovedad !== null && !entero(datos.mesNovedad, 1, 12)) errores.push(['mesNovedad', 'El mes va de 1 a 12.']);
  if (datos.codigoFuturo !== null && !entero(datos.codigoFuturo, 1, 9999)) errores.push(['codigoFuturo', 'El código futuro tiene que ser un número.']);
  if ((datos.observaciones || '').length > MAX_OBSERVACIONES) errores.push(['observaciones', `Máximo ${MAX_OBSERVACIONES} caracteres.`]);
  return errores;
}

function actualizarContador() {
  contadorObservaciones.textContent = campos.observaciones.value.length;
}

function cerrar() {
  dialogo.close();
  actual = null;
}

export function abrirEditor(fila, { alGuardar, alEliminar }) {
  actual = { fila, alGuardar, alEliminar };
  limpiarErrores();
  botonEliminar.classList.remove('confirmando');
  botonEliminar.textContent = 'Eliminar fila';

  const aRevisar = fila.destino === 'revisar';
  $('editorTitulo').textContent = aRevisar ? 'Corregir fila' : 'Editar fila';
  $('editorSubtitulo').textContent = `Página ${fila.pagina ?? '—'} del PDF`;
  botonGuardar.textContent = aRevisar ? 'Guardar y marcar como revisada' : 'Guardar cambios';

  const motivos = [...fila.erroresServidor, ...(aRevisar ? fila.motivos : [])];
  $('editorMotivos').hidden = motivos.length === 0;
  $('editorMotivosLista').replaceChildren(...motivos.map((m) => h('li', {}, icono('alerta', 14), m)));

  campos.legajo.value = fila.legajo ?? '';
  campos.cantidad.value = fila.cantidad ?? '';
  campos.concepto.value = fila.concepto ?? '';
  campos.fechaDesde.value = fila.fechaDesde ?? '';
  campos.fechaHasta.value = fila.fechaHasta ?? '';
  campos.horaDesde.value = fila.horaDesde ?? '';
  campos.horaHasta.value = fila.horaHasta ?? '';
  campos.fechaValidarFichadas.value = fila.fechaValidarFichadas ?? '';
  campos.fechaNov28.value = fila.fechaNov28 ?? '';
  campos.observaciones.value = fila.observaciones ?? '';
  campos.anioNovedad.value = fila.anioNovedad ?? '';
  campos.mesNovedad.value = fila.mesNovedad ?? '';
  campos.codigoFuturo.value = fila.codigoFuturo ?? '';
  actualizarContador();

  dialogo.showModal();
  dialogo.querySelector('.panel-cuerpo').scrollTop = 0;
  campos.legajo.focus();
}

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault();
  if (!actual) return;
  limpiarErrores();
  const datos = leerFormulario();
  const errores = validar(datos);
  if (errores.length > 0) {
    for (const [nombre, mensaje] of errores) {
      if (!campos[nombre].hasAttribute('aria-invalid')) marcarError(nombre, mensaje);
    }
    campos[errores[0][0]].focus();
    return;
  }
  const { alGuardar } = actual;
  cerrar();
  alGuardar(datos);
});

botonEliminar.addEventListener('click', () => {
  if (!actual) return;
  if (!botonEliminar.classList.contains('confirmando')) {
    botonEliminar.classList.add('confirmando');
    botonEliminar.textContent = 'Confirmar eliminación';
    return;
  }
  const { alEliminar } = actual;
  cerrar();
  alEliminar();
});

for (const boton of dialogo.querySelectorAll('[data-cerrar]')) boton.addEventListener('click', cerrar);
dialogo.addEventListener('close', () => { actual = null; });
// Clic en el fondo oscuro cierra el panel.
dialogo.addEventListener('click', (evento) => { if (evento.target === dialogo) cerrar(); });
campos.observaciones.addEventListener('input', actualizarContador);
