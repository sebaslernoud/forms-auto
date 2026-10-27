// Cambio de turno → 2 filas 37, una por persona (sección 13.9).
// Cada persona tiene un 37 en el día que trabaja por la otra y, en FechaNov28, el día en que se
// devuelve el cambio. Ej.: Juan trabaja el 28/10 y Cata el 29/10 → Juan: 37 el 28/10 con
// FechaNov28 29/10; Cata: 37 el 29/10 con FechaNov28 28/10.
import { normalizarLegajo } from '../util/legajo.js';
import { MOTIVOS } from './motivos.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, listaDias, personaPorRol, separarInconsistencias } from './comunes.js';
import { controlCambioTurno, controlMismaPersona } from './coherencia.js';

// La Observación del 37 dice cuándo se devuelve el cambio (la fecha de FechaNov28).
export function observacionCambio({ nombres, fechas = [] }) {
  const dias = listaDias(fechas);
  return dias ? `Cambio de turno ${nombres} y devuelve ${dias}` : `Cambio de turno ${nombres}`;
}

export function reglaCambioTurno({ datos, pagina, hoy }) {
  const ct = datos.cambioTurno || {};
  const solicitante = personaPorRol(datos, 'solicitante');
  const aceptante = personaPorRol(datos, 'aceptante');

  const cambio = leerFecha(ct.fechaCambio, hoy);
  const devolucion = leerFechaPosterior(ct.fechaDevolucion, cambio.fecha, hoy);
  const C = cambio.fecha;
  const D = devolucion.fecha;
  // Cada fila usa las dos fechas, así que lleva los avisos de ambas.
  const avisos = [...cambio.avisos, ...devolucion.avisos];

  const nombres = `${solicitante?.nombre ?? '(sin nombre)'} / ${aceptante?.nombre ?? '(sin nombre)'}`;
  const definicion = [
    { persona: solicitante, rol: 'solicitante', fecha: C, devuelve: D },
    { persona: aceptante, rol: 'aceptante', fecha: D, devuelve: C },
  ];

  const filas = definicion.map((d, orden) => {
    const fila = crearFila({ pagina, orden, hoy });
    fila.concepto = 37;
    fila.cantidad = 1;
    if (d.persona) {
      asignarPersona(fila, d.persona);
    } else {
      agregarMotivos(fila, MOTIVOS.faltaIdentificar(d.rol));
    }
    agregarMotivos(fila, avisos);
    fila.fechaDesde = d.fecha;
    fila.fechaHasta = d.fecha;
    fila.fechaNov28 = d.devuelve;
    fila.nombresCambio = nombres;
    fila.fechasRelacionadas = d.devuelve ? [d.devuelve] : [];
    fila.observaciones = observacionCambio({ nombres, fechas: fila.fechasRelacionadas });
    return fila;
  });

  // Pareja del cambio, para unificar formularios repetidos entre páginas (unificarCambiosTurno.js).
  // Solo se marca si ambos legajos se pudieron interpretar.
  const legajoSol = solicitante ? normalizarLegajo(solicitante.legajoTexto, false).legajo : null;
  const legajoAcep = aceptante ? normalizarLegajo(aceptante.legajoTexto, false).legajo : null;
  if (legajoSol !== null && legajoAcep !== null) {
    for (const fila of filas) fila.parejaCambio = `${legajoSol}/${legajoAcep}`;
  }

  const motivosFormulario = [
    ...controlCambioTurno({ fechaCambio: C, fechaDevolucion: D }),
    ...controlMismaPersona(solicitante, aceptante),
  ];

  // Devolver el cambio por adelantado está permitido: se descartan los avisos de la IA que lo marquen.
  const { datos: datosFormulario } = separarInconsistencias(datos, /devoluci[\s\S]*(anterior|antes)|(anterior|antes)[\s\S]*devoluci/i);

  return finalizarFormulario(filas, datosFormulario, {
    motivosFormulario,
    esperados: [37],
    tipoLegible: 'cambio de turno',
    agrupar: true,
  });
}
