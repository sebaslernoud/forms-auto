// Franco autorizado → una sola fila con código 40 en el día del franco.
import { agregarMotivos, asignarPersona, crearFila, finalizarFormulario, leerFecha, personaPorRol, unirPartes } from './comunes.js';
import { controlesPeriodo } from './coherencia.js';

export function reglaFrancoAutorizado({ datos, pagina, hoy }) {
  const f = datos.francoAutorizado || {};
  const fila = crearFila({ pagina, hoy });
  fila.concepto = 40;
  fila.cantidad = 1;
  asignarPersona(fila, personaPorRol(datos, 'titular'));

  const franco = leerFecha(f.fechaFranco, hoy);
  agregarMotivos(fila, franco.avisos);
  fila.fechaDesde = franco.fecha;
  fila.fechaHasta = franco.fecha;
  fila.observaciones = unirPartes(['Franco autorizado.', f.motivo]);

  return finalizarFormulario([fila], datos, {
    motivosFormulario: controlesPeriodo({ desde: fila.fechaDesde, hasta: fila.fechaHasta, hoy, largo: false }),
    esperados: [40],
    tipoLegible: 'franco autorizado',
  });
}
