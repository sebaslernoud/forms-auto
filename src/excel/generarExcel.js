// Excel de salida con las hojas "Carga" y "Revisar" (sección 14).
// Se replica la plantilla Francos.xlsx. FechaNov28 va siempre vacía; CODIGOFUTURO lleva el
// código en que se transforma el 41 cuando se entrega la documentación. CODIGOMOTIVOHE,
// LEGAJOCOBERTURA y CANTIDADHE están en la plantilla para uso futuro: por ahora van vacías.
import ExcelJS from 'exceljs';
import { NOMBRE_HOJA_CARGA, NOMBRE_HOJA_REVISAR } from '../config.js';
import { aDateUtc, partesNegocio } from '../util/fechas.js';
import { horaAFraccion } from '../util/horas.js';

const COLUMNAS_CARGA = [
  { header: 'Legajo', key: 'legajo', width: 12, numFmt: '0', tipo: 'numero' },
  { header: 'Concepto', key: 'concepto', width: 11, numFmt: '0', tipo: 'numero' },
  { header: 'Cantidad', key: 'cantidad', width: 10, numFmt: '0', tipo: 'numero' },
  { header: 'FechaDesde', key: 'fechaDesde', width: 14, numFmt: 'dd/mm/yyyy', tipo: 'fecha' },
  { header: 'FechaHasta', key: 'fechaHasta', width: 14, numFmt: 'dd/mm/yyyy', tipo: 'fecha' },
  { header: 'Observaciones', key: 'observaciones', width: 50, tipo: 'texto' },
  { header: 'AnioNovedad', key: 'anioNovedad', width: 13, numFmt: '0', tipo: 'numero' },
  { header: 'mesNovedad', key: 'mesNovedad', width: 12, numFmt: '0', tipo: 'numero' },
  { header: 'FechaValidarFichadas', key: 'fechaValidarFichadas', width: 20, numFmt: 'dd/mm/yyyy', tipo: 'fecha' },
  { header: 'FechaNov28', key: 'fechaNov28', width: 14, numFmt: 'dd/mm/yyyy', tipo: 'fecha' },
  { header: 'HORADESDE', key: 'horaDesde', width: 11, numFmt: 'hh:mm', tipo: 'hora' },
  { header: 'HORAHASTA', key: 'horaHasta', width: 11, numFmt: 'hh:mm', tipo: 'hora' },
  { header: 'CODIGOFUTURO', key: 'codigoFuturo', width: 15, numFmt: '0', tipo: 'numero' },
  { header: 'CODIGOMOTIVOHE', key: 'codigoMotivoHe', width: 16, numFmt: '0', tipo: 'numero' },
  { header: 'LEGAJOCOBERTURA', key: 'legajoCobertura', width: 17, numFmt: '0', tipo: 'numero' },
  { header: 'CANTIDADHE', key: 'cantidadHe', width: 12, numFmt: '0', tipo: 'numero' },
];

const COLUMNAS_REVISAR = [
  ...COLUMNAS_CARGA,
  { header: 'Motivo', key: 'motivo', width: 70, tipo: 'texto', wrap: true },
  { header: 'Archivo', key: 'archivo', width: 25, tipo: 'texto' },
  { header: 'Página', key: 'pagina', width: 8, numFmt: '0', tipo: 'numero' },
];

function valorCelda(columna, valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  switch (columna.tipo) {
    case 'fecha':
      return aDateUtc(valor);
    case 'hora':
      return horaAFraccion(valor);
    case 'numero':
      return Number(valor);
    default:
      return String(valor);
  }
}

function crearHoja(workbook, nombre, columnas, filas, opciones = {}) {
  const hoja = workbook.addWorksheet(nombre, {
    views: [{ state: 'frozen', ySplit: 1 }],
    properties: opciones.tabColor ? { tabColor: { argb: opciones.tabColor } } : {},
  });
  hoja.columns = columnas.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  hoja.getRow(1).font = { bold: true };

  filas.forEach((fila, indice) => {
    const filaExcel = hoja.getRow(indice + 2);
    columnas.forEach((columna, posicion) => {
      const valor = valorCelda(columna, fila[columna.key]);
      // Las celdas sin valor no se escriben (ni "", ni 0, ni "null").
      if (valor === null) return;
      const celda = filaExcel.getCell(posicion + 1);
      celda.value = valor;
      if (columna.numFmt) celda.numFmt = columna.numFmt;
      if (columna.wrap) celda.alignment = { wrapText: true, vertical: 'top' };
    });
    filaExcel.commit();
  });
  return hoja;
}

export function nombreArchivoExcel(nombrePdf, instante = new Date()) {
  const base = String(nombrePdf || 'archivo')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9]/g, '_')
    .slice(0, 40);
  const p = partesNegocio(instante);
  const dos = (n) => String(n).padStart(2, '0');
  return `Novedades_${base}_${p.a}${dos(p.m)}${dos(p.d)}-${dos(p.hh)}${dos(p.mm)}.xlsx`;
}

// Devuelve un Buffer con el .xlsx.
export async function generarExcel({ carga, revisar, nombrePdf }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Novedades RR.HH.';
  workbook.created = new Date();

  crearHoja(workbook, NOMBRE_HOJA_CARGA, COLUMNAS_CARGA, carga);
  // Sin filas pendientes, el Excel queda con una sola hoja, listo para subir.
  if (revisar.length > 0) {
    const filasRevisar = revisar.map((f) => ({ ...f, motivo: f.motivos.join('; '), archivo: nombrePdf }));
    crearHoja(workbook, NOMBRE_HOJA_REVISAR, COLUMNAS_REVISAR, filasRevisar, { tabColor: 'FFC00000' });
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
