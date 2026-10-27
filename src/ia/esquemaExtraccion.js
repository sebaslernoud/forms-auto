// Esquema JSON de extracción (sección 12). Se usa igual como responseJsonSchema en Gemini y en ajv.
// El enum de novedad.codigosDeducidos sale de reglas/codigos.js.
import Ajv from 'ajv';
import { LISTA_CODIGOS } from '../reglas/codigos.js';

const textoONulo = { type: ['string', 'null'] };

export const ESQUEMA_EXTRACCION = {
  type: 'object',
  additionalProperties: false,
  properties: {
    paginaEnBlanco: { type: 'boolean' },
    tipoFormulario: {
      type: 'string',
      enum: ['comunicacion_vacacional', 'retiro_ingreso_fuera_horario', 'licencia_especial', 'franco_compensatorio', 'franco_autorizado', 'cambio_turno', 'otro'],
    },
    confianzaTipo: { type: 'string', enum: ['alta', 'media', 'baja'] },
    tituloFormulario: textoONulo,
    fechaFormulario: textoONulo,
    personas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          rol: { type: 'string', enum: ['titular', 'solicitante', 'aceptante'] },
          nombre: textoONulo,
          legajoTexto: textoONulo,
          legajoDudoso: { type: 'boolean' },
          sector: textoONulo,
        },
        required: ['rol', 'nombre', 'legajoTexto', 'legajoDudoso', 'sector'],
      },
    },
    vacaciones: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        fechaDesde: textoONulo,
        fechaHasta: textoONulo,
        fechaReintegro: textoONulo,
        cantidadDiasNumero: { type: ['integer', 'null'] },
        cantidadDiasTexto: textoONulo,
      },
      required: ['fechaDesde', 'fechaHasta', 'fechaReintegro', 'cantidadDiasNumero', 'cantidadDiasTexto'],
    },
    retiroIngreso: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        opcionMarcada: { type: 'string', enum: ['retirarme', 'ingresar', 'ambas', 'ninguna', 'dudosa'] },
        fecha: textoONulo,
        hora: textoONulo,
        horarioLaboralDesde: textoONulo,
        horarioLaboralHasta: textoONulo,
        motivo: textoONulo,
        devoluciones: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              fecha: textoONulo,
              horaDesde: textoONulo,
              horaHasta: textoONulo,
            },
            required: ['fecha', 'horaDesde', 'horaHasta'],
          },
        },
      },
      required: ['opcionMarcada', 'fecha', 'hora', 'horarioLaboralDesde', 'horarioLaboralHasta', 'motivo', 'devoluciones'],
    },
    licenciaEspecial: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        motivoTexto: textoONulo,
        tipoLicencia: {
          type: 'string',
          enum: [
            'matrimonio', 'pre_matrimoniales', 'nacimiento_adopcion', 'casamiento_hijos', 'dador_sangre', 'mudanza',
            'comparecencia_reparticiones_oficiales', 'examen', 'estudio', 'extraordinaria_sin_goce', 'congreso',
            'jornada_capacitacion', 'festividad', 'maternidad', 'estado_excedencia', 'no_identificado',
          ],
        },
        fechaDesde: textoONulo,
        fechaHasta: textoONulo,
        fechaReintegro: textoONulo,
        cantidadDiasNumero: { type: ['integer', 'null'] },
      },
      required: ['motivoTexto', 'tipoLicencia', 'fechaDesde', 'fechaHasta', 'fechaReintegro', 'cantidadDiasNumero'],
    },
    francoCompensatorio: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        fechaFranco: textoONulo,
        horaDesdeFranco: textoONulo,
        horaHastaFranco: textoONulo,
        diasTrabajados: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              fecha: textoONulo,
              horaDesde: textoONulo,
              horaHasta: textoONulo,
            },
            required: ['fecha', 'horaDesde', 'horaHasta'],
          },
        },
        francoADeterminar: { type: 'boolean' },
        motivo: textoONulo,
      },
      required: ['fechaFranco', 'horaDesdeFranco', 'horaHastaFranco', 'diasTrabajados', 'francoADeterminar', 'motivo'],
    },
    francoAutorizado: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        fechaFranco: textoONulo,
        motivo: textoONulo,
      },
      required: ['fechaFranco', 'motivo'],
    },
    cambioTurno: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        fechaCambio: textoONulo,
        fechaDevolucion: textoONulo,
      },
      required: ['fechaCambio', 'fechaDevolucion'],
    },
    novedad: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        nombreEscrito: textoONulo,
        codigosDeducidos: {
          type: 'array',
          items: { type: 'integer', enum: LISTA_CODIGOS },
        },
        fundamento: textoONulo,
      },
      required: ['nombreEscrito', 'codigosDeducidos', 'fundamento'],
    },
    datosGenerales: {
      type: ['object', 'null'],
      additionalProperties: false,
      properties: {
        fechaDesde: textoONulo,
        fechaHasta: textoONulo,
        horaDesde: textoONulo,
        horaHasta: textoONulo,
        cantidadNumero: { type: ['number', 'null'] },
        fechaValidarFichadas: textoONulo,
      },
      required: ['fechaDesde', 'fechaHasta', 'horaDesde', 'horaHasta', 'cantidadNumero', 'fechaValidarFichadas'],
    },
    resumenContenido: textoONulo,
    dudas: { type: 'array', items: { type: 'string' } },
    inconsistencias: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'paginaEnBlanco', 'tipoFormulario', 'confianzaTipo', 'tituloFormulario', 'fechaFormulario',
    'personas', 'vacaciones', 'retiroIngreso', 'licenciaEspecial', 'francoCompensatorio', 'francoAutorizado',
    'cambioTurno', 'novedad', 'datosGenerales', 'resumenContenido', 'dudas', 'inconsistencias',
  ],
};

// Compilado una sola vez.
const ajv = new Ajv({ allErrors: true, strict: false });
export const validarExtraccion = ajv.compile(ESQUEMA_EXTRACCION);
