/** Escribe un libro de Excel (.xlsx) sin librerías: un ZIP sin comprimir con XML dentro. */

export interface Hoja {
  nombre: string;
  columnas: string[];
  filas: (string | number | null | undefined)[][];
}

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (datos: Uint8Array) => {
  let crc = ~0;
  for (const byte of datos) crc = TABLA_CRC[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return ~crc >>> 0;
};

function zip(archivos: [nombre: string, contenido: string][]): Uint8Array<ArrayBuffer> {
  const texto = new TextEncoder();
  const partes: Uint8Array[] = [];
  const indice: Uint8Array[] = [];
  let posicion = 0;
  for (const [nombre, contenido] of archivos) {
    const ruta = texto.encode(nombre);
    const datos = texto.encode(contenido);
    // Lo que comparten la cabecera del archivo y su entrada en el índice.
    const comun = new DataView(new ArrayBuffer(26));
    comun.setUint16(0, 20, true); // versión
    comun.setUint16(2, 0x0800, true); // nombres en UTF-8
    comun.setUint16(8, 0x21, true); // 1 de enero de 1980: el ZIP exige una fecha
    comun.setUint32(10, crc32(datos), true);
    comun.setUint32(14, datos.length, true);
    comun.setUint32(18, datos.length, true);
    comun.setUint16(22, ruta.length, true);
    const cabecera = new Uint8Array(comun.buffer);
    partes.push(new Uint8Array([0x50, 0x4b, 3, 4]), cabecera, ruta, datos);

    const entrada = new DataView(new ArrayBuffer(46));
    entrada.setUint32(0, 0x02014b50, true);
    entrada.setUint16(4, 20, true);
    new Uint8Array(entrada.buffer).set(cabecera, 6);
    entrada.setUint32(42, posicion, true);
    indice.push(new Uint8Array(entrada.buffer), ruta);
    posicion += 30 + ruta.length + datos.length;
  }
  const largo = indice.reduce((suma, parte) => suma + parte.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(8, archivos.length, true);
  fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, largo, true);
  fin.setUint32(16, posicion, true);

  const todo = [...partes, ...indice, new Uint8Array(fin.buffer)];
  const salida = new Uint8Array(posicion + largo + 22);
  let en = 0;
  for (const parte of todo) {
    salida.set(parte, en);
    en += parte.length;
  }
  return salida;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const xml = (texto: string) =>
  // Los caracteres de control no caben en XML.
  // eslint-disable-next-line no-control-regex
  texto.replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, (c) => ESCAPES[c]!);

const celda = (valor: string | number | null | undefined, estilo = '') => {
  if (valor === null || valor === undefined || valor === '') return '<c/>';
  if (typeof valor === 'number') return `<c${estilo}><v>${valor}</v></c>`;
  return `<c${estilo} t="inlineStr"><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
};

const DECLARACION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const HOJAS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELACIONES = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PAQUETE = 'http://schemas.openxmlformats.org/package/2006';
const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

export function escribirXlsx(hojas: Hoja[]): Uint8Array<ArrayBuffer> {
  const nombre = (texto: string) => xml(texto.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31));
  return zip([
    [
      '[Content_Types].xml',
      `${DECLARACION}<Types xmlns="${PAQUETE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/>${hojas
        .map(
          (_, i) =>
            `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TIPO}.worksheet+xml"/>`,
        )
        .join('')}</Types>`,
    ],
    [
      '_rels/.rels',
      `${DECLARACION}<Relationships xmlns="${PAQUETE}/relationships"><Relationship Id="rId1" Type="${RELACIONES}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `${DECLARACION}<workbook xmlns="${HOJAS}" xmlns:r="${RELACIONES}"><sheets>${hojas
        .map((h, i) => `<sheet name="${nombre(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
        .join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${DECLARACION}<Relationships xmlns="${PAQUETE}/relationships">${hojas
        .map(
          (_, i) =>
            `<Relationship Id="rId${i + 1}" Type="${RELACIONES}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
        )
        .join(
          '',
        )}<Relationship Id="rId0" Type="${RELACIONES}/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      'xl/styles.xml', // el estilo 1 es negrita, para los títulos
      `${DECLARACION}<styleSheet xmlns="${HOJAS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    ],
    ...hojas.map(({ columnas, filas }, i): [string, string] => [
      `xl/worksheets/sheet${i + 1}.xml`,
      `${DECLARACION}<worksheet xmlns="${HOJAS}"><cols>${columnas
        .map((c, n) => {
          const largo = Math.max(
            c.length,
            ...filas.slice(0, 200).map((f) => String(f[n] ?? '').length),
          );
          return `<col min="${n + 1}" max="${n + 1}" width="${Math.min(largo + 3, 60)}" customWidth="1"/>`;
        })
        .join('')}</cols><sheetData><row>${columnas
        .map((c) => celda(c, ' s="1"'))
        .join('')}</row>${filas
        .map((fila) => `<row>${fila.map((valor) => celda(valor)).join('')}</row>`)
        .join('')}</sheetData></worksheet>`,
    ]),
  ]);
}

const EN_TITULO = (campo: string) =>
  campo.charAt(0).toUpperCase() +
  campo
    .slice(1)
    .replace(/([A-Z])/g, ' $1')
    .replaceAll('_', ' ')
    .toLowerCase();

/** Una hoja con lo que entregó la API: una columna por campo. El dinero pasa a número, para poder sumarlo. */
export function hojaDe(
  nombre: string,
  filas: Record<string, unknown>[],
  dinero: string[] = [],
): Hoja {
  const campos = Object.keys(filas[0] ?? { Vacío: '' });
  return {
    nombre,
    columnas: campos.map(EN_TITULO),
    filas: filas.map((fila) =>
      campos.map((campo) => {
        const valor = fila[campo];
        if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
        if (typeof valor === 'number') return valor;
        const texto = (valor ?? '') as string;
        return dinero.includes(campo) && texto !== '' ? Number(texto) : texto;
      }),
    ),
  };
}

export function descargar(nombre: string, contenido: BlobPart, tipo: string) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000);
}
export const descargarExcel = (nombre: string, hojas: Hoja[]) =>
  descargar(`${nombre}.xlsx`, escribirXlsx(hojas), `${TIPO}.sheet`);
