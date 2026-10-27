// Motor de reglas: despacha cada página según tipoFormulario y arma las filas de "Carga" y "Revisar".
import { formatear, hoyNegocio } from '../util/fechas.js';
import { sinDatos } from './comunes.js';
import { reglaVacaciones } from './vacaciones.js';
import { reglaRetiroIngreso } from './retiroIngreso.js';
import { reglaLicenciaEspecial } from './licenciaEspecial.js';
import { reglaFrancoCompensatorio } from './francoCompensatorio.js';
import { reglaFrancoAutorizado } from './francoAutorizado.js';
import { reglaCambioTurno } from './cambioTurno.js';
import { filaPaginaConError, filaSinCompletar, reglaGenerica } from './generico.js';
import { unificarCambiosTurno } from './unificarCambiosTurno.js';

const REGLAS = {
  comunicacion_vacacional: { regla: reglaVacaciones, bloque: 'vacaciones' },
  retiro_ingreso_fuera_horario: { regla: reglaRetiroIngreso, bloque: 'retiroIngreso' },
  licencia_especial: { regla: reglaLicenciaEspecial, bloque: 'licenciaEspecial' },
  franco_compensatorio: { regla: reglaFrancoCompensatorio, bloque: 'francoCompensatorio' },
  franco_autorizado: { regla: reglaFrancoAutorizado, bloque: 'francoAutorizado' },
  cambio_turno: { regla: reglaCambioTurno, bloque: 'cambioTurno' },
};

function estaSinCompletar(datos, bloque) {
  const personasVacias = (datos.personas || []).every((p) => sinDatos(p.nombre) && sinDatos(p.legajoTexto));
  return personasVacias && sinDatos(datos[bloque]);
}

// Aplica las reglas a una página. Devuelve { filas, enBlanco, conError, formulario }.
export function reglasDePagina({ pagina, resultado, hoy }) {
  if (!resultado.ok) {
    return { filas: filaPaginaConError({ pagina, codigoError: resultado.error }), enBlanco: false, conError: true, formulario: false };
  }
  const datos = resultado.datos;
  if (datos.paginaEnBlanco) {
    return { filas: [], enBlanco: true, conError: false, formulario: false };
  }
  const definicion = REGLAS[datos.tipoFormulario];
  if (definicion && estaSinCompletar(datos, definicion.bloque)) {
    return { filas: filaSinCompletar({ datos, pagina, hoy }), enBlanco: false, conError: false, formulario: true };
  }
  const regla = definicion ? definicion.regla : reglaGenerica;
  return { filas: regla({ datos, pagina, hoy }), enBlanco: false, conError: false, formulario: true };
}

// paginas: [{ numero, resultado: { ok, datos } | { ok: false, error } }]
// Fila serializada para el frontend: fechas como dd/mm/aaaa y destino según tenga motivos.
function filaParaPantalla(f, id) {
  const fecha = (x) => (x ? formatear(x) : null);
  return {
    id,
    pagina: f.pagina,
    legajo: f.legajo,
    concepto: f.concepto,
    cantidad: f.cantidad,
    fechaDesde: fecha(f.fechaDesde),
    fechaHasta: fecha(f.fechaHasta),
    observaciones: f.observaciones,
    anioNovedad: f.anioNovedad,
    mesNovedad: f.mesNovedad,
    fechaValidarFichadas: fecha(f.fechaValidarFichadas),
    fechaNov28: fecha(f.fechaNov28),
    horaDesde: f.horaDesde,
    horaHasta: f.horaHasta,
    codigoFuturo: f.codigoFuturo,
    motivos: [...f.motivos],
    destino: f.motivos.length > 0 ? 'revisar' : 'carga',
  };
}

export function aplicarReglas(paginas, { hoy = hoyNegocio() } = {}) {
  const todas = [];
  let paginasEnBlanco = 0;
  let paginasConError = 0;
  let formulariosLeidos = 0;

  for (const { numero, resultado } of paginas) {
    const r = reglasDePagina({ pagina: numero, resultado, hoy });
    todas.push(...r.filas);
    if (r.enBlanco) paginasEnBlanco++;
    if (r.conError) paginasConError++;
    if (r.formulario) formulariosLeidos++;
  }

  todas.sort((a, b) => a.pagina - b.pagina || a.orden - b.orden);
  const { filas, filasUnificadas } = unificarCambiosTurno(todas);
  const carga = filas.filter((f) => f.motivos.length === 0);
  const revisar = filas.filter((f) => f.motivos.length > 0);

  return {
    carga,
    revisar,
    resumen: {
      paginasTotales: paginas.length,
      paginasEnBlanco,
      formulariosLeidos,
      paginasConError,
      filasCarga: carga.length,
      filasRevisar: revisar.length,
      filasUnificadas,
      filas: filas.map((f, id) => filaParaPantalla(f, id)),
    },
  };
}
