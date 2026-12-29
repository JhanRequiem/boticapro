/** Lee la primera hoja de un Excel (.xlsx) o un CSV, sin librerías. Devuelve filas de texto. */

export async function leerHoja(archivo: File): Promise<string[][]> {
  const datos = new Uint8Array(await archivo.arrayBuffer());
  const esZip = datos[0] === 0x50 && datos[1] === 0x4b;
  if (!esZip && /\.xls$/i.test(archivo.name)) {
    throw new Error('Ese Excel es del formato antiguo. Ábrelo y guárdalo como .xlsx o CSV');
  }
  const filas = esZip ? await leerXlsx(datos) : leerCsv(aTexto(datos));
  return filas.filter((fila) => fila.some((valor) => valor !== ''));
}

/** Excel en español guarda los CSV en Windows-1252: si no es UTF-8, es eso. */
function aTexto(datos: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(datos);
  } catch {
    return new TextDecoder('windows-1252').decode(datos);
  }
}

export function leerCsv(texto: string): string[][] {
  const primera = texto.slice(0, texto.indexOf('\n') + 1 || undefined);
  const separador = [';', '\t', ','].reduce((mejor, s) =>
    primera.split(s).length > primera.split(mejor).length ? s : mejor,
  );
  const filas: string[][] = [[]];
  let valor = '';
  let entreComillas = false;
  const cerrarValor = () => {
    filas.at(-1)!.push(valor.trim());
    valor = '';
  };
  for (let i = texto.charCodeAt(0) === 0xfeff ? 1 : 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (entreComillas) {
      if (c !== '"') valor += c;
      else if (texto[i + 1] === '"') valor += texto[++i];
      else entreComillas = false;
    } else if (c === '"' && valor.trim() === '') entreComillas = true;
    else if (c === separador) cerrarValor();
    else if (c === '\n') {
      cerrarValor();
      filas.push([]);
    } else if (c !== '\r') valor += c;
  }
  cerrarValor();
  return filas;
}

async function leerXlsx(datos: Uint8Array): Promise<string[][]> {
  const archivos = indiceDe(datos);
  const xml = async (nombre: string) => {
    const texto = await archivos.get(nombre)?.();
    return texto === undefined ? null : new DOMParser().parseFromString(texto, 'text/xml');
  };
  const hoja =
    (await xml('xl/worksheets/sheet1.xml')) ??
    (await xml([...archivos.keys()].find((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)) ?? ''));
  if (!hoja) throw new Error('No se pudo leer ese Excel. Guárdalo como CSV y vuelve a intentar');
  const compartidos = await xml('xl/sharedStrings.xml');
  const textos = [...(compartidos?.getElementsByTagName('si') ?? [])].map((si) =>
    [...si.getElementsByTagName('t')].map((t) => t.textContent).join(''),
  );
  return [...hoja.getElementsByTagName('row')].map((fila) => {
    const valores: string[] = [];
    for (const celda of fila.getElementsByTagName('c')) {
      const donde = celda.getAttribute('r')?.replace(/\d+/g, '');
      const columna = donde
        ? [...donde].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0) - 1
        : valores.length;
      while (valores.length < columna) valores.push('');
      const v = celda.getElementsByTagName('v')[0]?.textContent ?? '';
      const tipo = celda.getAttribute('t');
      valores[columna] = (
        tipo === 's'
          ? (textos[Number(v)] ?? '')
          : tipo === 'inlineStr'
            ? [...celda.getElementsByTagName('t')].map((t) => t.textContent).join('')
            : tipo === null || tipo === 'n'
              ? comoSeVe(v)
              : v
      ).trim();
    }
    return valores;
  });
}

/** El índice de un ZIP está al final: dice dónde empieza y cómo se guardó cada archivo. */
function indiceDe(datos: Uint8Array): Map<string, () => Promise<string>> {
  const vista = new DataView(datos.buffer, datos.byteOffset, datos.byteLength);
  let fin = datos.length - 22;
  while (fin >= 0 && vista.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) throw new Error('El archivo está dañado');
  const archivos = new Map<string, () => Promise<string>>();
  let en = vista.getUint32(fin + 16, true);
  for (let i = vista.getUint16(fin + 10, true); i > 0; i--) {
    const metodo = vista.getUint16(en + 10, true);
    const largo = vista.getUint32(en + 20, true);
    const nombre = vista.getUint16(en + 28, true);
    const inicio = vista.getUint32(en + 42, true);
    const ruta = new TextDecoder().decode(datos.subarray(en + 46, en + 46 + nombre));
    archivos.set(ruta, async () => {
      const desde =
        inicio + 30 + vista.getUint16(inicio + 26, true) + vista.getUint16(inicio + 28, true);
      const crudo = datos.slice(desde, desde + largo);
      if (metodo === 0) return new TextDecoder().decode(crudo);
      const flujo = new Response(crudo).body!.pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(flujo).text();
    });
    en += 46 + nombre + vista.getUint16(en + 30, true) + vista.getUint16(en + 32, true);
  }
  return archivos;
}

/** Fecha como la escribe la gente o como la guarda Excel (días desde 1900) → `AAAA-MM-DD` o `AAAA-MM`. */
export function aFecha(texto: string): string {
  if (/^\d{5}(\.\d+)?$/.test(texto)) {
    return new Date((Math.floor(Number(texto)) - 25_569) * 86_400_000).toISOString().slice(0, 10);
  }
  const alReves = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/.exec(texto);
  if (alReves) return unir(alReves[1]!, alReves[2]!, alReves[3]);
  const diaMes = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(texto);
  if (diaMes) return unir(diaMes[3]!, diaMes[2]!, diaMes[1]);
  const mesAnio = /^(\d{1,2})[-/.](\d{2}|\d{4})$/.exec(texto);
  return mesAnio ? unir(mesAnio[2]!, mesAnio[1]!) : texto;
}
const unir = (anio: string, mes: string, dia?: string) =>
  [anio.length === 2 ? `20${anio}` : anio, mes.padStart(2, '0'), dia?.padStart(2, '0')]
    .filter(Boolean)
    .join('-');

/** «S/ 1,234.50», «1.234,50» y «0,5» → `1234.50`, `1234.50`, `0.5`. El signo se queda: un −5 no es un 5. */
export function aNumero(texto: string): string {
  const [, signo = '', limpio = ''] = /(-?)\s*(\d[\d.,]*)/.exec(texto) ?? [];
  const coma = limpio.lastIndexOf(',');
  const punto = limpio.lastIndexOf('.');
  if (coma > punto) return signo + limpio.replaceAll('.', '').replace(',', '.');
  return signo + limpio.replaceAll(',', '');
}

/** En una cantidad, «1,000» y «1.000» son mil: no hay milésimas de tableta. */
export const aCantidad = (texto: string) =>
  /^-?[1-9]\d{0,2}([.,]\d{3})+$/.test(texto) ? texto.replace(/[.,]/g, '') : aNumero(texto);

/**
 * Excel guarda 0.07 como `7.0000000000000007E-2`. Se escribe como se ve; con tres decimales
 * justos lleva un cero más, para que 1.234 no se confunda con mil doscientos treinta y cuatro.
 */
function comoSeVe(v: string): string {
  if (!/^-?\d*\.?\d+(E[+-]?\d+)?$/i.test(v)) return v;
  const [entero, decimales = ''] = Number(v).toFixed(6).replace(/0+$/, '').split('.');
  return decimales ? `${entero}.${decimales.length === 3 ? `${decimales}0` : decimales}` : entero!;
}
