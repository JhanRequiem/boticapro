import { expect, it } from 'vitest';
import { escribirXlsx, hojaDe } from './escribir';
import { aCantidad, aFecha, aNumero, leerCsv, leerHoja } from './leer';

it('lo que escribe como Excel lo vuelve a leer igual', async () => {
  const libro = escribirXlsx([
    hojaDe(
      'Lotes',
      [{ producto: 'Ñame & <b> «x»', costoUnitario: '0.50', activo: true }],
      ['costoUnitario'],
    ),
    hojaDe('Vacía', []),
  ]);
  expect(await leerHoja(new File([libro], 'a.xlsx'))).toEqual([
    ['Producto', 'Costo unitario', 'Activo'],
    ['Ñame & <b> «x»', '0.5', 'Sí'],
  ]);
});

it('lee un CSV con el separador que traiga, comillas y tildes de Windows', async () => {
  expect(leerCsv('producto;lote\n"Jarabe; 60 ml ""X""";L-1\r\n')).toEqual([
    ['producto', 'lote'],
    ['Jarabe; 60 ml "X"', 'L-1'],
    [''],
  ]);
  const windows = new Uint8Array([0x46, 0xf3, 0x6c, 0x69, 0x63, 0x6f, 0x2c, 0x31]);
  expect(await leerHoja(new File([windows], 'a.csv'))).toEqual([['Fólico', '1']]);
});

it.each([
  ['31/12/2027', '2027-12-31'],
  ['5-3-28', '2028-03-05'],
  ['12/2027', '2027-12'],
  ['2027-06-30', '2027-06-30'],
  ['46752', '2027-12-31'],
  ['pronto', 'pronto'],
])('entiende la fecha %s', (texto, fecha) => expect(aFecha(texto)).toBe(fecha));

it.each([
  ['S/ 1,234.50', '1234.50'],
  ['1.234,50', '1234.50'],
  ['0,5', '0.5'],
  ['12', '12'],
  ['-5', '-5'],
])('entiende el monto %s', (texto, monto) => expect(aNumero(texto)).toBe(monto));

it.each([
  ['1,000', '1000'],
  ['1.000', '1000'],
  ['12,500.00', '12500.00'],
  ['-5', '-5'],
  ['12,5', '12.5'],
])('entiende la cantidad %s', (texto, cantidad) => expect(aCantidad(texto)).toBe(cantidad));

it('los números de un Excel se leen por su valor, no por cómo los guardó', async () => {
  const celda = (valor: number) => hojaDe('L', [{ costo: valor }], ['costo']);
  const leido = async (valor: number) =>
    (await leerHoja(new File([escribirXlsx([celda(valor)])], 'a.xlsx')))[1]![0]!;
  expect(aNumero(await leido(0.00000012))).toBe('0');
  expect(aNumero(await leido(0.07 + Number.EPSILON / 8))).toBe('0.07');
  // 1.234 en un Excel es una unidad y fracción, no mil doscientas.
  expect(Number(aCantidad(await leido(1.234)))).toBe(1.234);
});
