// Franco compensatorio → código 38 (sección 13.8).
import { formatear } from '../util/fechas.js';
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, leerFechaPosterior, leerHora, personaPorRol, unirPartes } from './comunes.js';
import { controlFranco, controlesPeriodo } from './coherencia.js';

export function reglaFrancoCompensatorio({ datos, pagina, hoy }) {
  const f = datos.francoCompensatorio || {};
  const fila = crearFila({ pagina, hoy });
  fila.concepto = 38;
  fila.cantidad = 1;
  asignarPersona(fila, personaPorRol(datos, 'titular'));

  const trabajada = leerFecha(f.fechaTrabajada, hoy);
  const franco = leerFechaPosterior(f.fechaFranco, trabajada.fecha, hoy);
  agregarMotivos(fila, [...trabajada.avisos, ...franco.avisos]);
  fila.fechaDesde = franco.fecha;
  fila.fechaHasta = franco.fecha;
  fila.fechaValidarFichadas = trabajada.fecha;

  const h1 = leerHora(f.horaDesdeTrabajo);
  const h2 = leerHora(f.horaHastaTrabajo);
  agregarMotivos(fila, [...h1.avisos, ...h2.avisos]);

  const rango = h1.hora || h2.hora ? `${h1.hora ?? '?'}-${h2.hora ?? '?'}` : null;
  const trabajo = unirPartes(['Franco por trabajo', trabajada.fecha ? `el ${formatear(trabajada.fecha)}` : null, rango]);
  fila.observaciones = unirPartes([`${trabajo}.`, f.motivo]);

  const motivosFormulario = [
    ...controlFranco({ fechaTrabajada: trabajada.fecha, fechaFranco: franco.fecha }),
    ...controlesPeriodo({ desde: fila.fechaDesde, hasta: fila.fechaHasta, hoy, largo: false }),
  ];

  return finalizarFormulario([fila], datos, {
    motivosFormulario,
    esperados: [38],
    tipoLegible: 'franco compensatorio',
  });
}
