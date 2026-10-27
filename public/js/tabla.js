// Tabla de filas con pestañas: "Para revisar", "Listas" y "Todas".
import { h, icono, nombreCorto } from './dom.js';

const COLUMNAS = ['Pág.', 'Legajo', 'Código', 'Cant.', 'Desde', 'Hasta', 'Horario', 'Observaciones'];

function valor(texto) {
  return texto === null || texto === undefined || texto === '' ? h('span', { class: 'vacio-celda' }, '—') : String(texto);
}

function horario(fila) {
  if (!fila.horaDesde && !fila.horaHasta) return null;
  return `${fila.horaDesde ?? '?'} a ${fila.horaHasta ?? '?'}`;
}

function celdaCodigo(fila, codigos) {
  if (fila.concepto === null || fila.concepto === undefined) return valor(null);
  const nombre = codigos.get(fila.concepto);
  const futuro = fila.codigoFuturo !== null && fila.codigoFuturo !== undefined ? `Código futuro: ${fila.codigoFuturo}`
    : fila.fechaNov28 ? `Devuelve: ${fila.fechaNov28}` : null;
  return h('span', { class: 'codigo' },
    h('span', { class: 'codigo-numero' }, String(fila.concepto)),
    nombre ? h('span', { class: 'codigo-nombre' }, nombreCorto(nombre)) : null,
    futuro ? h('span', { class: 'codigo-nombre' }, futuro) : null);
}

function estado(fila) {
  if (fila.destino === 'revisar') return h('span', { class: 'estado estado-revisar' }, 'Revisar');
  if (fila.corregida) return h('span', { class: 'estado estado-corregida' }, 'Corregida');
  return h('span', { class: 'estado estado-carga' }, 'Lista');
}

export function filtrar(filas, pestana) {
  if (pestana === 'todas') return filas;
  return filas.filter((f) => f.destino === pestana);
}

export function renderTabla(contenedor, { filas, pestana, codigos, alCorregir }) {
  const visibles = filtrar(filas, pestana);

  if (visibles.length === 0) {
    const mensajes = {
      revisar: ['No queda nada por revisar', 'Todas las filas están listas para cargar.'],
      carga: ['Todavía no hay filas listas', 'Corregí las filas de "Para revisar" para pasarlas acá.'],
      todas: ['El PDF no generó filas', 'No se encontraron formularios con datos.'],
    };
    const [titulo, detalle] = mensajes[pestana];
    contenedor.replaceChildren(h('div', { class: 'vacio' },
      pestana === 'revisar' ? h('div', { class: 'vacio-icono' }, icono('ok', 28)) : null,
      h('strong', {}, titulo), detalle));
    return;
  }

  const conEstado = pestana === 'todas';
  const encabezado = h('tr', {}, ...(conEstado ? ['Estado', ...COLUMNAS] : COLUMNAS).map((c) => h('th', { scope: 'col' }, c)),
    h('th', { scope: 'col', 'aria-label': 'Acción' }));

  const cuerpo = h('tbody');
  for (const fila of visibles) {
    const aRevisar = fila.destino === 'revisar';
    const celdas = [
      conEstado ? h('td', { 'data-etiqueta': 'Estado' }, estado(fila)) : null,
      h('td', { class: 'numero', 'data-etiqueta': 'Página' }, valor(fila.pagina)),
      h('td', { class: 'numero', 'data-etiqueta': 'Legajo' }, valor(fila.legajo)),
      h('td', { 'data-etiqueta': 'Código' }, celdaCodigo(fila, codigos)),
      h('td', { class: 'numero', 'data-etiqueta': 'Cantidad' }, valor(fila.cantidad)),
      h('td', { class: 'numero', 'data-etiqueta': 'Desde' }, valor(fila.fechaDesde)),
      h('td', { class: 'numero', 'data-etiqueta': 'Hasta' }, valor(fila.fechaHasta)),
      h('td', { class: 'numero', 'data-etiqueta': 'Horario' }, valor(horario(fila))),
      h('td', { class: 'observaciones', 'data-etiqueta': 'Observaciones' }, valor(fila.observaciones)),
      h('td', { class: 'accion' },
        h('button', {
          type: 'button',
          class: `boton boton-chico ${aRevisar ? 'boton-principal' : 'boton-secundario'}`,
          'aria-label': `${aRevisar ? 'Corregir' : 'Editar'} fila de la página ${fila.pagina}, legajo ${fila.legajo ?? 'sin legajo'}`,
          onclick: () => alCorregir(fila.id),
        }, aRevisar ? 'Corregir' : 'Editar')),
    ];
    const tieneMotivos = aRevisar || fila.erroresServidor.length > 0;
    cuerpo.append(h('tr', { class: `fila${tieneMotivos ? ' fila-revisar' : ''}`, 'data-id': fila.id }, ...celdas));

    if (tieneMotivos) {
      const items = [
        ...fila.erroresServidor.map((m) => h('li', { class: 'motivo-error' }, icono('alerta', 14), m)),
        ...(aRevisar ? fila.motivos : []).map((m) => h('li', {}, icono('alerta', 14), m)),
      ];
      cuerpo.append(h('tr', { class: 'motivos-fila' },
        h('td', { colspan: celdas.filter(Boolean).length }, h('ul', { class: 'motivos' }, items))));
    }
  }

  contenedor.replaceChildren(h('table', {}, h('thead', {}, encabezado), cuerpo));
}
