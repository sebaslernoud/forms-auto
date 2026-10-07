// Separación del PDF en páginas individuales con pdf-lib, en memoria.
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream } from 'pdf-lib';

export class PdfIlegibleError extends Error {
  constructor() {
    super('PDF ilegible');
    this.name = 'PdfIlegibleError';
  }
}

// Umbrales del prefiltro de páginas en blanco. Son conservadores: ante la duda la página se envía a Gemini.
const MAX_BYTES_IMAGEN_BLANCO = 4000;
const MAX_BYTES_CONTENIDO_BLANCO = 200;

// Abre el PDF y verifica que tenga páginas legibles.
export async function abrirPdf(buffer) {
  try {
    const documento = await PDFDocument.load(buffer, { updateMetadata: false });
    if (documento.getPageCount() === 0) throw new PdfIlegibleError();
    return documento;
  } catch {
    // Incluye PDFs corruptos, sin páginas y protegidos con contraseña (pdf-lib lanza EncryptedPDFError).
    throw new PdfIlegibleError();
  }
}

function resolver(contexto, objeto) {
  return objeto instanceof PDFRef ? contexto.lookup(objeto) : objeto;
}

function bytesDeStream(stream) {
  if (stream instanceof PDFRawStream) return stream.contents.length;
  if (stream instanceof PDFStream) return stream.getContentsSize();
  return 0;
}

// Estima si una página escaneada está en blanco a partir del tamaño comprimido de sus imágenes
// y de su contenido. Un dorso en blanco escaneado comprime a muy pocos bytes.
function pareceEnBlanco(pagina) {
  const contexto = pagina.doc.context;
  const recursos = pagina.node.Resources();

  if (recursos) {
    const fuentes = resolver(contexto, recursos.get(PDFName.of('Font')));
    if (fuentes instanceof PDFDict && fuentes.keys().length > 0) return false;
  }

  let bytesContenido = 0;
  const contenido = resolver(contexto, pagina.node.Contents());
  if (contenido instanceof PDFArray) {
    for (const item of contenido.asArray()) bytesContenido += bytesDeStream(resolver(contexto, item));
  } else if (contenido) {
    bytesContenido += bytesDeStream(contenido);
  }

  let bytesImagenes = 0;
  const xObjects = recursos ? resolver(contexto, recursos.get(PDFName.of('XObject'))) : null;
  if (xObjects instanceof PDFDict) {
    for (const clave of xObjects.keys()) {
      const objeto = resolver(contexto, xObjects.get(clave));
      if (!(objeto instanceof PDFRawStream) && !(objeto instanceof PDFStream)) continue;
      const subtipo = objeto.dict.get(PDFName.of('Subtype'));
      // Un formulario XObject puede contener cualquier cosa: no se arriesga.
      if (subtipo !== PDFName.of('Image')) return false;
      bytesImagenes += bytesDeStream(objeto);
    }
  }

  if (bytesImagenes === 0) return bytesContenido <= MAX_BYTES_CONTENIDO_BLANCO;
  return bytesImagenes <= MAX_BYTES_IMAGEN_BLANCO && bytesContenido <= MAX_BYTES_CONTENIDO_BLANCO;
}

// Devuelve [{ numero, buffer, probablementeEnBlanco }], con número de página 1-based.
export async function separarPaginas(documento, { prefiltroBlanco = true } = {}) {
  const paginas = [];
  const total = documento.getPageCount();
  for (let indice = 0; indice < total; indice++) {
    let probablementeEnBlanco = false;
    if (prefiltroBlanco) {
      try {
        probablementeEnBlanco = pareceEnBlanco(documento.getPage(indice));
      } catch {
        probablementeEnBlanco = false;
      }
    }
    const nuevo = await PDFDocument.create();
    const [copia] = await nuevo.copyPages(documento, [indice]);
    nuevo.addPage(copia);
    const buffer = Buffer.from(await nuevo.save());
    paginas.push({ numero: indice + 1, buffer, probablementeEnBlanco });
  }
  return paginas;
}
