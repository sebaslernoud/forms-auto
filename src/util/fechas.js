// Fechas como objetos {a, m, d}. Nunca se usan Date con hora, para evitar corrimientos de zona horaria.
import { config } from '../config.js';

const MS_DIA = 86400000;

function aUtc(f) {
  return Date.UTC(f.a, f.m - 1, f.d);
}

function desdeUtc(ms) {
  const fecha = new Date(ms);
  return { a: fecha.getUTCFullYear(), m: fecha.getUTCMonth() + 1, d: fecha.getUTCDate() };
}

// Devuelve las partes de fecha y hora de un instante en la zona del negocio.
export function partesNegocio(instante = new Date()) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.tzNegocio,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instante);
  const valor = (tipo) => Number(partes.find((p) => p.type === tipo).value);
  return { a: valor('year'), m: valor('month'), d: valor('day'), hh: valor('hour'), mm: valor('minute') };
}

// Hoy en la zona horaria del negocio (America/Argentina/Buenos_Aires por defecto).
export function hoyNegocio(instante = new Date()) {
  const { a, m, d } = partesNegocio(instante);
  return { a, m, d };
}

export function esFechaValida(a, m, d) {
  if (!Number.isInteger(a) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(a, m, 0)).getUTCDate();
}

// Interpreta una fecha escrita en orden día/mes/año.
// Devuelve { fecha: {a,m,d} | null, avisos: [], sinAnio: boolean }.
export function parsearFecha(texto, { anioReferencia, hoy } = {}) {
  const avisos = [];
  if (texto === null || texto === undefined || String(texto).trim() === '') {
    return { fecha: null, avisos, sinAnio: false };
  }
  const original = String(texto).trim();
  const hoyRef = hoy || hoyNegocio();
  const anioRef = anioReferencia ?? hoyRef.a;

  const partes = original.split(/[\/\-.\s]+/).filter((p) => p !== '');
  const invalida = () => ({ fecha: null, avisos: [`Fecha ilegible o inválida ("${original}")`], sinAnio: false });

  if (partes.length < 2 || partes.length > 3 || !partes.every((p) => /^\d+$/.test(p))) {
    return invalida();
  }

  const d = Number(partes[0]);
  const m = Number(partes[1]);
  let a;
  let sinAnio = false;
  if (partes.length === 2) {
    a = anioRef;
    sinAnio = true;
    avisos.push(`Año no indicado en el formulario; se asumió ${a}`);
  } else if (partes[2].length === 2) {
    a = 2000 + Number(partes[2]);
  } else if (partes[2].length === 4) {
    a = Number(partes[2]);
  } else {
    return invalida();
  }

  if (!esFechaValida(a, m, d)) return invalida();

  if (a < hoyRef.a - 1 || a > hoyRef.a + 1) {
    avisos.push(`Fecha fuera del rango esperable ("${original}"), confirmar`);
  }
  return { fecha: { a, m, d }, avisos, sinAnio };
}

// Parsea un par desde/hasta. Si ninguna trae año y hasta queda antes que desde, hasta pasa al año siguiente.
export function parsearPeriodo(textoDesde, textoHasta, opciones = {}) {
  const desde = parsearFecha(textoDesde, opciones);
  const hasta = parsearFecha(textoHasta, opciones);
  if (desde.fecha && hasta.fecha && desde.sinAnio && hasta.sinAnio && compararFechas(hasta.fecha, desde.fecha) < 0) {
    const anioSiguiente = hasta.fecha.a + 1;
    if (esFechaValida(anioSiguiente, hasta.fecha.m, hasta.fecha.d)) {
      hasta.fecha = { ...hasta.fecha, a: anioSiguiente };
      hasta.avisos = hasta.avisos.map((aviso) =>
        aviso.startsWith('Año no indicado') ? `Año no indicado en el formulario; se asumió ${anioSiguiente}` : aviso
      );
    }
  }
  return { desde, hasta };
}

export function diasInclusivos(desde, hasta) {
  return Math.round((aUtc(hasta) - aUtc(desde)) / MS_DIA) + 1;
}

// Días corridos de a hasta b (b − a).
export function diferenciaDias(a, b) {
  return Math.round((aUtc(b) - aUtc(a)) / MS_DIA);
}

export function compararFechas(a, b) {
  const diferencia = aUtc(a) - aUtc(b);
  return diferencia < 0 ? -1 : diferencia > 0 ? 1 : 0;
}

export function sumarDias(f, n) {
  return desdeUtc(aUtc(f) + n * MS_DIA);
}

export function restarUnDia(f) {
  return sumarDias(f, -1);
}

export function formatear(f) {
  if (!f) return '';
  return `${String(f.d).padStart(2, '0')}/${String(f.m).padStart(2, '0')}/${f.a}`;
}

export function aDateUtc(f) {
  return new Date(aUtc(f));
}
