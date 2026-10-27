// POST /api/excel: arma el Excel con las filas corregidas en pantalla.
// Todo lo que llega del navegador se vuelve a validar acá.
import { OBSERVACIONES_MAX_CARACTERES } from '../config.js';
import { generarExcel, nombreArchivoExcel } from '../excel/generarExcel.js';
import { LISTA_CODIGOS } from '../reglas/codigos.js';
import { normalizarObservaciones, verificarObligatorios } from '../reglas/comunes.js';
import { parsearFecha } from '../util/fechas.js';
import { normalizarHora } from '../util/horas.js';
import { logger } from '../logger.js';

const MAX_FILAS = 2000;
const MAX_MOTIVOS = 30;
const MAX_LARGO_MOTIVO = 500;
const CAMPOS_FECHA = ['fechaDesde', 'fechaHasta', 'fechaValidarFichadas', 'fechaNov28'];
const CAMPOS_HORA = ['horaDesde', 'horaHasta'];

const vacio = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

function entero(valor, minimo, maximo) {
  const n = typeof valor === 'string' ? Number(valor.trim()) : valor;
  return Number.isInteger(n) && n >= minimo && n <= maximo ? n : undefined;
}

// Convierte una fila del navegador al formato interno. Devuelve { fila, errores }.
function leerFila(entrada, indice) {
  const id = entero(entrada?.id, 0, 1e9) ?? indice;
  const errores = [];
  const error = (campo, mensaje) => errores.push({ id, campo, mensaje });

  if (typeof entrada !== 'object' || entrada === null) {
    error(null, 'Fila con formato inválido');
    return { fila: null, errores };
  }

  const fila = {
    pagina: entero(entrada.pagina, 1, 100000) ?? null,
    orden: 0,
    legajo: null,
    concepto: null,
    cantidad: null,
    fechaDesde: null,
    fechaHasta: null,
    observaciones: null,
    anioNovedad: null,
    mesNovedad: null,
    fechaValidarFichadas: null,
    fechaNov28: null,
    horaDesde: null,
    horaHasta: null,
    codigoFuturo: null,
    motivos: [],
  };

  const numericos = [
    ['legajo', 1, 99999999, 'El legajo tiene que ser un número entero'],
    ['concepto', 0, 9999, 'Código inválido'],
    ['cantidad', 1, 999, 'La cantidad tiene que ser un número entero entre 1 y 999'],
    ['anioNovedad', 2000, 2100, 'Año de novedad inválido'],
    ['mesNovedad', 1, 12, 'El mes de novedad tiene que estar entre 1 y 12'],
    ['codigoFuturo', 1, 9999, 'El código futuro tiene que ser un número entero'],
  ];
  for (const [campo, minimo, maximo, mensaje] of numericos) {
    if (vacio(entrada[campo])) continue;
    const n = entero(entrada[campo], minimo, maximo);
    if (n === undefined) error(campo, mensaje);
    else fila[campo] = n;
  }
  if (fila.concepto !== null && !LISTA_CODIGOS.includes(fila.concepto)) {
    error('concepto', `El código ${fila.concepto} no está en la tabla de códigos`);
    fila.concepto = null;
  }

  for (const campo of CAMPOS_FECHA) {
    if (vacio(entrada[campo])) continue;
    const texto = String(entrada[campo]).trim();
    const fecha = /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(texto) ? parsearFecha(texto).fecha : null;
    if (fecha) fila[campo] = fecha;
    else error(campo, 'Fecha inválida: usar dd/mm/aaaa');
  }

  for (const campo of CAMPOS_HORA) {
    if (vacio(entrada[campo])) continue;
    const texto = String(entrada[campo]).trim();
    const hora = /^\d{1,2}:\d{2}$/.test(texto) ? normalizarHora(texto).hora : null;
    if (hora) fila[campo] = hora;
    else error(campo, 'Hora inválida: usar HH:MM');
  }

  // Una fila pendiente puede superar el máximo: va completa a la hoja Revisar.
  // Una fila para la hoja de carga tiene que respetar el máximo de GMS.
  if (!vacio(entrada.observaciones)) {
    fila.observaciones = normalizarObservaciones(String(entrada.observaciones));
    if (entrada.destino === 'carga' && fila.observaciones.length > OBSERVACIONES_MAX_CARACTERES) {
      error('observaciones', `Las observaciones tienen ${fila.observaciones.length} caracteres y el máximo es ${OBSERVACIONES_MAX_CARACTERES}: acortarlas`);
    }
  }

  if (Array.isArray(entrada.motivos)) {
    fila.motivos = entrada.motivos
      .filter((m) => typeof m === 'string' && m.trim() !== '')
      .slice(0, MAX_MOTIVOS)
      .map((m) => m.trim().slice(0, MAX_LARGO_MOTIVO));
  }

  return { fila, errores, id, destino: entrada.destino === 'carga' ? 'carga' : 'revisar' };
}

// Valida las filas y las separa en carga y revisar. Exportada para las pruebas.
export function validarFilas(filas) {
  if (!Array.isArray(filas)) return { errores: [{ id: null, campo: null, mensaje: 'Falta la lista de filas' }] };
  if (filas.length > MAX_FILAS) return { errores: [{ id: null, campo: null, mensaje: `Máximo ${MAX_FILAS} filas` }] };

  const carga = [];
  const revisar = [];
  const errores = [];
  filas.forEach((entrada, indice) => {
    const leida = leerFila(entrada, indice);
    errores.push(...leida.errores);
    if (!leida.fila) return;
    if (leida.destino === 'carga') {
      // Una fila que va a la hoja de carga tiene que tener todos los obligatorios.
      const control = { ...leida.fila, motivos: [] };
      verificarObligatorios(control);
      for (const motivo of control.motivos) errores.push({ id: leida.id, campo: null, mensaje: motivo });
      carga.push({ ...leida.fila, motivos: [] });
    } else {
      if (leida.fila.motivos.length === 0) leida.fila.motivos.push('Marcada para revisar');
      revisar.push(leida.fila);
    }
  });
  return { carga, revisar, errores };
}

export async function descargarExcel(req, res) {
  const nombrePdf = typeof req.body?.nombrePdf === 'string' && req.body.nombrePdf.trim()
    ? req.body.nombrePdf.trim().slice(0, 200)
    : 'archivo.pdf';
  const { carga, revisar, errores } = validarFilas(req.body?.filas);
  if (errores.length > 0) {
    return res.status(422).json({ codigo: 'DATOS_INVALIDOS', mensaje: 'Hay filas con datos inválidos.', errores });
  }

  const excel = await generarExcel({ carga, revisar, nombrePdf });
  logger.info('Excel corregido generado', { filasCarga: carga.length, filasRevisar: revisar.length });
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="${nombreArchivoExcel(nombrePdf)}"`,
    'Cache-Control': 'no-store',
  });
  return res.send(excel);
}
