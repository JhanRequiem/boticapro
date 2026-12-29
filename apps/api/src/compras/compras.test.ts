import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { iniciarApi, producto, type ApiDePrueba } from '../pruebas/api-de-prueba.js';

const PANADOL = producto('01');
const PARACETAMOL = producto('02');
const LOSARTAN = producto('07');
const LORATADINA = producto('11');
const IBUPROFENO = producto('12');
const QUIMICA_SUIZA = '80000000-0000-0000-0000-000000000001';
const EN_REVISION = '81000000-0000-0000-0000-000000000001';

let api: ApiDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
}, 180_000);
afterAll(() => api?.cerrar());

interface Item {
  id: string;
  descripcion: string;
  loteId: string | null;
  unidades: number | null;
  costoUnitario: string | null;
  motivo?: string | null;
}
interface Recepcion {
  id: string;
  confirmadoEn: string | null;
  ingresadas: number;
  items: Item[];
  encargosQueLlegaron: { numero: string }[];
}
interface Orden {
  id: string;
  numero: string;
  estado: string;
  items: { productoId: string; unidades: number; recibidas: number }[];
  encargos: { numero: string; estado: string }[];
}

let siguiente = 0;
const documento = () => `F900-${String(++siguiente).padStart(6, '0')}`;
const linea = (productoId: string, cambios: object = {}) => ({
  productoId,
  lote: `T-${++siguiente}`,
  vencimiento: '2099-06-30',
  cantidad: 100,
  costoUnitario: '0.05',
  ...cambios,
});
const recibir = (cambios: object) =>
  api.exito<Recepcion>('DT', 'POST', 'recepciones', {
    proveedorId: QUIMICA_SUIZA,
    documento: documento(),
    ...cambios,
  });
const ordenar = (items: object[], proveedorId = QUIMICA_SUIZA) =>
  api.exito<Orden>('DT', 'POST', 'ordenes', { proveedorId, items });
const encargar = (productoId: string, unidades: number) =>
  api.exito<{ id: string; numero: string }>('cajero', 'POST', 'encargos', {
    productoId,
    unidades,
    telefono: '987 654 321',
  });
const encargos = async () =>
  (
    await api.exito<{
      encargos: { id: string; numero: string; estado: string; whatsapp: string | null }[];
    }>('cajero', 'GET', 'encargos')
  ).encargos;
const estadoDe = async (id: string) => (await encargos()).find((e) => e.id === id)!.estado;
const kardexYLotes = () =>
  api.sql(
    'SELECT (SELECT count(*) FROM app.movimiento_inventario) || $$/$$ || (SELECT count(*) FROM app.lote)',
  );

describe('proveedores (F2-01)', () => {
  it('se registra con un RUC válido, una sola vez', async () => {
    const datos = { ruc: '20131312955', razonSocial: 'Droguería de Prueba', diasCredito: 45 };
    await api.exito('DT', 'POST', 'proveedores', datos);
    await api.rechazo(409, { codigo: 'PROVEEDOR_DUPLICADO' }, 'DT', 'POST', 'proveedores', datos);
    await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'DT', 'POST', 'proveedores', {
      ...datos,
      ruc: '20131312954', // el último dígito no cuadra
    });
  });

  it.each(['cajero', 'QF'] as const)('el %s no entra a compras', async (rol) => {
    for (const ruta of ['proveedores', 'ordenes', 'recepciones', 'cuentas-por-pagar']) {
      await api.rechazo(403, { codigo: 'PERMISO_COSTOS' }, rol, 'GET', ruta);
    }
  });

  it('RN-PLA-01 otra empresa no ve los proveedores ni puede comprarles', async () => {
    expect(await api.exito('otraEmpresa', 'GET', 'proveedores')).toEqual({ proveedores: [] });
    expect(
      (
        await api.enviar('otraEmpresa', 'POST', 'ordenes', {
          proveedorId: QUIMICA_SUIZA,
          items: [{ productoId: PANADOL, unidades: 1 }],
        })
      ).status,
    ).toBe(404);
  });
});

describe('RN-COM-01, RN-COM-02 · órdenes de compra (F2-01)', () => {
  const sugerencia = async (productoId: string) =>
    (
      await api.exito<{
        sugerencias: { productoId: string; sugerido: number; encargado: number }[];
      }>('DT', 'GET', 'ordenes/sugerencia')
    ).sugerencias.find((s) => s.productoId === productoId);

  it('un encargo pendiente aparece en la sugerencia, pasa a la orden y llega con la mercadería', async () => {
    expect(await sugerencia(LORATADINA)).toBeUndefined();
    const { id, numero } = await encargar(LORATADINA, 60);
    expect(await sugerencia(LORATADINA)).toMatchObject({ sugerido: 60, encargado: 60 });

    const orden = await ordenar([{ productoId: LORATADINA, unidades: 60, costoEstimado: '0.09' }]);
    expect(orden).toMatchObject({ estado: 'enviada', encargos: [{ numero, estado: 'en_orden' }] });
    expect(orden.numero).toMatch(/^OC-\d{5}$/);
    // Ya está pedido: no se sugiere otra vez.
    expect(await sugerencia(LORATADINA)).toBeUndefined();

    const recepcion = await recibir({
      ordenId: orden.id,
      items: [linea(LORATADINA, { cantidad: 60 })],
    });
    expect(recepcion.encargosQueLlegaron).toMatchObject([{ numero }]);
    expect(await estadoDe(id)).toBe('llego');
    expect(await api.exito('DT', 'GET', `ordenes/${orden.id}`)).toMatchObject({
      estado: 'recibida',
    });
  });

  it('bajo el punto de reposición sugiere completar hasta él más lo vendido en 30 días', async () => {
    await api.exito('DT', 'PUT', `productos/${LOSARTAN}/reposicion`, { punto: 400 });
    // Hay 330 y no se vendió ninguno este mes.
    expect(await sugerencia(LOSARTAN)).toMatchObject({ sugerido: 70 });
    await ordenar([{ productoId: LOSARTAN, unidades: 100 }]);
    expect(await sugerencia(LOSARTAN)).toBeUndefined(); // vienen en camino
  });

  it('una recepción incompleta deja la orden en parcial', async () => {
    const orden = await ordenar([
      { productoId: PANADOL, unidades: 200 },
      { productoId: PARACETAMOL, unidades: 100 },
    ]);
    await recibir({ ordenId: orden.id, items: [linea(PANADOL, { cantidad: 200 })] });
    const parcial = await api.exito<Orden>('DT', 'GET', `ordenes/${orden.id}`);
    expect(parcial.estado).toBe('parcial');
    expect(parcial.items.find((i) => i.productoId === PANADOL)).toMatchObject({ recibidas: 200 });
    await api.rechazo(409, { codigo: 'ORDEN_CERRADA' }, 'DT', 'POST', `ordenes/${orden.id}/anular`);
    await recibir({ ordenId: orden.id, items: [linea(PARACETAMOL)] });
    expect((await api.exito<Orden>('DT', 'GET', `ordenes/${orden.id}`)).estado).toBe('recibida');
    await api.rechazo(409, { codigo: 'ORDEN_CERRADA' }, 'DT', 'POST', 'recepciones', {
      proveedorId: QUIMICA_SUIZA,
      documento: documento(),
      ordenId: orden.id,
      items: [linea(PANADOL)],
    });
  });

  it('anular la orden devuelve sus encargos a pendiente', async () => {
    const { id } = await encargar(PANADOL, 5);
    const orden = await ordenar([{ productoId: PANADOL, unidades: 5 }]);
    expect(await estadoDe(id)).toBe('en_orden');
    await api.exito('DT', 'POST', `ordenes/${orden.id}/anular`);
    expect(await estadoDe(id)).toBe('pendiente');
    await api.exito('cajero', 'POST', `encargos/${id}/estado`, { estado: 'cancelado' });
  });

  it('compara lo último que cobró cada droguería, de la más barata a la más cara', async () => {
    const { id: otra } = await api.exito<{ id: string }>('DT', 'POST', 'proveedores', {
      ruc: '20506285314',
      razonSocial: 'Otra Droguería',
    });
    await recibir({ items: [linea(IBUPROFENO, { costoUnitario: '0.12' })] });
    await recibir({ items: [linea(IBUPROFENO, { costoUnitario: '0.10' })] });
    await recibir({ proveedorId: otra, items: [linea(IBUPROFENO, { costoUnitario: '0.09' })] });
    const { precios } = await api.exito<{ precios: object[] }>(
      'DT',
      'GET',
      `productos/${IBUPROFENO}/precios-de-compra`,
    );
    expect(precios).toMatchObject([
      { proveedor: 'Otra Droguería', costoUnitario: '0.090000' },
      { proveedor: 'Química Suiza', costoUnitario: '0.100000' },
    ]);
  });

  it('CA-08 un producto prohibido no se pide', async () => {
    await api.sql(`UPDATE app.producto SET prohibido = true WHERE id = '${LOSARTAN}'`);
    await api.rechazo(409, { codigo: 'PRODUCTO_PROHIBIDO' }, 'DT', 'POST', 'ordenes', {
      proveedorId: QUIMICA_SUIZA,
      items: [{ productoId: LOSARTAN, unidades: 1 }],
    });
    await api.sql(`UPDATE app.producto SET prohibido = false WHERE id = '${LOSARTAN}'`);
  });
});

describe('RN-INV-07 · recepción (F2-02)', () => {
  it('CA-21 si una línea no se puede ingresar, no entra ninguna', async () => {
    const antes = await kardexYLotes();
    const casos: [object, number, string][] = [
      [{ vencimiento: '' }, 400, 'DATOS_INVALIDOS'],
      [{ vencimiento: '2020-01-31' }, 409, 'LOTE_VENCIDO'],
      [{ productoId: PANADOL, lote: 'L-2291' }, 409, 'LOTE_CON_OTRO_VENCIMIENTO'],
    ];
    for (const [mala, estado, codigo] of casos) {
      await api.rechazo(estado, { codigo }, 'DT', 'POST', 'recepciones', {
        proveedorId: QUIMICA_SUIZA,
        documento: 'F900-MALA',
        items: [linea(PANADOL), linea(IBUPROFENO, mala)],
      });
    }
    expect(await kardexYLotes()).toBe(antes);
    expect(
      await api.sql(`SELECT count(*) FROM app.recepcion WHERE documento_proveedor = 'F900-MALA'`),
    ).toBe('0');
  });

  it('el kardex apunta a la recepción, y la misma factura no entra dos veces', async () => {
    const cuerpo = {
      proveedorId: QUIMICA_SUIZA,
      documento: 'f900-unica',
      items: [linea(IBUPROFENO, { lote: 'ORIGEN-1' })],
    };
    const { id } = await api.exito<Recepcion>('DT', 'POST', 'recepciones', cuerpo);
    expect(
      await api.filas(`SELECT documento_tipo, documento_id, tipo FROM app.movimiento_inventario
                        WHERE lote_id = (SELECT id FROM app.lote WHERE numero = 'ORIGEN-1')`),
    ).toEqual([{ documento_tipo: 'recepcion', documento_id: id, tipo: 'ingreso_compra' }]);
    await api.rechazo(409, { codigo: 'DOCUMENTO_DUPLICADO' }, 'DT', 'POST', 'recepciones', cuerpo);
  });
});

const xml = (
  cambios: { ruc?: string; numero?: string; lineas?: string } = {},
) => `<?xml version="1.0"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cac="urn:oasis:cac" xmlns:cbc="urn:oasis:cbc">
  <cbc:ID>${cambios.numero ?? 'F001-0009001'}</cbc:ID>
  <cbc:IssueDate>2026-12-01</cbc:IssueDate>
  <cac:AccountingSupplierParty><cac:Party>
    <cac:PartyIdentification><cbc:ID schemeID="6">${cambios.ruc ?? '20100085225'}</cbc:ID></cac:PartyIdentification>
  </cac:Party></cac:AccountingSupplierParty>
  <cac:LegalMonetaryTotal><cbc:PayableAmount currencyID="PEN">118.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
  ${cambios.lineas ?? LINEAS}
</Invoice>`;
const lineaXml = (descripcion: string, cantidad: number, precio: string, lote = '', vence = '') => `
  <cac:InvoiceLine><cbc:InvoicedQuantity unitCode="BX">${cantidad}</cbc:InvoicedQuantity>
    <cac:Item><cbc:Description><![CDATA[${descripcion}]]></cbc:Description>
      <cac:ItemInstance><cac:LotIdentification>
        ${lote && `<cbc:LotNumberID>${lote}</cbc:LotNumberID>`}
        ${vence && `<cbc:ExpiryDate>${vence}</cbc:ExpiryDate>`}
      </cac:LotIdentification></cac:ItemInstance></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="PEN">${precio}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`;
const LINEAS =
  lineaXml('PANADOL FTE 500MG CJ X 100', 3, '21.00', 'X-100', '2098-05-31') +
  lineaXml('IBUPROFENO 400 TAB CJ X 100', 2, '9.00', 'X-200') + // sin vencimiento
  lineaXml('PRODUCTO DESCONOCIDO', 1, '5.00', 'X-300', '2098-05-31'); // sin vincular

const importar = (cuerpo: string) =>
  api.exito<Recepcion>('DT', 'POST', 'recepciones/xml', { xml: cuerpo });
const vincular = (r: Recepcion, descripcion: string, correccion: object) =>
  api.exito<Recepcion>(
    'DT',
    'PUT',
    `recepciones/${r.id}/items/${r.items.find((i) => i.descripcion.startsWith(descripcion))!.id}`,
    correccion,
  );

describe('RN-INV-07 · factura XML (F2-03)', () => {
  it('CA-20 lo que no tiene vencimiento o producto queda en revisión, sin lote ni movimiento; el resto entra', async () => {
    const recepcion = await importar(xml());
    expect(recepcion.items.every((i) => !i.loteId)).toBe(true);
    // Nadie vinculó todavía esas descripciones: ninguna se adivina.
    await vincular(recepcion, 'PANADOL', {
      productoId: PANADOL,
      factor: 100,
      lote: 'X-100',
      vencimiento: '2098-05-31',
    });
    await vincular(recepcion, 'IBUPROFENO', { productoId: IBUPROFENO, factor: 100, lote: 'X-200' });

    const confirmada = await api.exito<Recepcion>(
      'DT',
      'POST',
      `recepciones/${recepcion.id}/confirmar`,
    );
    expect(confirmada).toMatchObject({ ingresadas: 1, confirmadoEn: null });
    const por = (d: string) => confirmada.items.find((i) => i.descripcion.startsWith(d))!;
    // 3 cajas de 100 a S/ 21,00 la caja.
    expect(por('PANADOL')).toMatchObject({
      unidades: 300,
      costoUnitario: '0.210000',
      loteId: expect.any(String) as string,
    });
    expect(por('IBUPROFENO')).toMatchObject({
      loteId: null,
      motivo: expect.stringContaining('vencimiento') as string,
    });
    expect(por('PRODUCTO')).toMatchObject({
      loteId: null,
      motivo: expect.stringContaining('producto') as string,
    });
    expect(
      await api.sql(`SELECT string_agg(numero, ',') FROM app.lote WHERE numero LIKE 'X-_00'`),
    ).toBe('X-100');

    // Confirmar otra vez no repite lo que ya entró.
    expect(await api.exito('DT', 'POST', `recepciones/${recepcion.id}/confirmar`)).toMatchObject({
      ingresadas: 0,
    });
    await api.rechazo(
      409,
      { codigo: 'LINEA_INGRESADA' },
      'DT',
      'PUT',
      `recepciones/${recepcion.id}/items/${por('PANADOL').id}`,
      { productoId: PANADOL },
    );
  });

  it('el costo es lo que se paga, con el descuento de la línea; en dólares no entra', async () => {
    const conDescuento = LINEAS.replace(
      '</cbc:InvoicedQuantity>',
      '</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="PEN">50.40</cbc:LineExtensionAmount>',
    );
    const { items } = await importar(xml({ numero: 'F001-0009050', lineas: conDescuento }));
    // 3 cajas a S/ 21.00 con 20 % de descuento: S/ 16.80 cada una, S/ 0.168 la tableta.
    expect(items.find((i) => i.descripcion.startsWith('PANADOL'))).toMatchObject({
      costoUnitario: '0.168000',
    });
    const enDolares = xml({ numero: 'F001-0009051' }).replace(
      '<cac:AccountingSupplierParty>',
      '<cbc:DocumentCurrencyCode>USD</cbc:DocumentCurrencyCode><cac:AccountingSupplierParty>',
    );
    await api.rechazo(
      400,
      { message: expect.stringContaining('soles') as string },
      'DT',
      'POST',
      'recepciones/xml',
      { xml: enDolares },
    );
  });

  it('la siguiente factura ya reconoce lo que se vinculó, con sus unidades por caja', async () => {
    const { items } = await importar(xml({ numero: 'F001-0009002' }));
    expect(items.find((i) => i.descripcion.startsWith('PANADOL'))).toMatchObject({
      producto: 'Panadol Forte 500 mg',
      unidades: 300,
      costoUnitario: '0.210000',
    });
    expect(items.find((i) => i.descripcion.startsWith('PRODUCTO'))).toMatchObject({
      producto: null,
    });
  });

  it('CA-20 un RUC que no es proveedor bloquea la importación', async () => {
    await api.rechazo(
      409,
      { codigo: 'PROVEEDOR_NO_REGISTRADO', ruc: '20100047218' },
      'DT',
      'POST',
      'recepciones/xml',
      { xml: xml({ ruc: '20100047218' }) },
    );
  });

  it('lee el lote y el vencimiento escritos dentro de la descripción', async () => {
    const { items } = await importar(
      xml({
        numero: 'F001-0009003',
        lineas: lineaXml('LORATADINA 10MG LOTE: G-7120 VCTO: 12/2097', 1, '3.00'),
      }),
    );
    expect(items[0]).toMatchObject({ lote: 'G-7120', vencimiento: '2097-12-31' });
  });

  it.each([
    ['un texto cualquiera', 'hola'],
    ['otro XML', '<html><body/></html>'],
    ['una factura sin líneas', xml({ lineas: ' ' })],
    ['un XML con entidades', `<!DOCTYPE a [<!ENTITY b "c">]>${xml()}`],
  ])('rechaza %s', async (_caso, cuerpo) => {
    await api.rechazo(400, { codigo: 'DATOS_INVALIDOS' }, 'DT', 'POST', 'recepciones/xml', {
      xml: cuerpo,
    });
  });

  it('la recepción en revisión del juego de datos se completa y entra', async () => {
    const recepcion = await api.exito<Recepcion>('DT', 'GET', `recepciones/${EN_REVISION}`);
    expect(await api.exito('DT', 'POST', `recepciones/${EN_REVISION}/confirmar`)).toMatchObject({
      ingresadas: 0,
    });
    await vincular(recepcion, 'Ibuprofeno', {
      productoId: IBUPROFENO,
      lote: 'g-5590',
      vencimiento: '2098-03-31',
    });
    await vincular(recepcion, 'LORATADINA', {
      productoId: LORATADINA,
      lote: 'G-7120',
      vencimiento: '2098-03-31',
    });
    const lista = await api.exito<Recepcion>('DT', 'POST', `recepciones/${EN_REVISION}/confirmar`);
    expect(lista).toMatchObject({ ingresadas: 2, confirmadoEn: expect.any(String) as string });
    expect(await api.sql(`SELECT stock FROM app.lote WHERE numero = 'G-5590'`)).toBe('200');
  });
});

describe('encargos (F2-04)', () => {
  it('recorre pendiente → llegó → avisado → entregado y no se salta pasos', async () => {
    const { id } = await encargar(IBUPROFENO, 10);
    const pasar = (estado: string) =>
      api.exito('cajero', 'POST', `encargos/${id}/estado`, { estado });
    await api.rechazo(
      409,
      { codigo: 'ENCARGO_NO_AVANZA' },
      'cajero',
      'POST',
      `encargos/${id}/estado`,
      {
        estado: 'entregado',
      },
    );
    for (const estado of ['llego', 'avisado', 'entregado']) {
      await pasar(estado);
      expect(await estadoDe(id)).toBe(estado);
    }
    await api.rechazo(
      409,
      { codigo: 'ENCARGO_NO_AVANZA' },
      'cajero',
      'POST',
      `encargos/${id}/estado`,
      {
        estado: 'cancelado',
      },
    );
  });

  it('RN-CLI-02 el WhatsApp va al teléfono del encargo y no nombra el medicamento', async () => {
    const { id, numero } = await encargar(LORATADINA, 10);
    await api.exito('cajero', 'POST', `encargos/${id}/estado`, { estado: 'llego' });
    const enlace = new URL((await encargos()).find((e) => e.id === id)!.whatsapp!);
    expect(enlace.origin + enlace.pathname).toBe('https://wa.me/51987654321');
    expect(enlace.searchParams.get('text')).toContain(numero);
    expect(enlace.searchParams.get('text')).not.toMatch(/loratadina/i);
  });

  it('con unidades para uno solo, llega el encargo más antiguo', async () => {
    const primero = await encargar(LOSARTAN, 30);
    const segundo = await encargar(LOSARTAN, 30);
    await recibir({ items: [linea(LOSARTAN, { cantidad: 40 })] });
    expect(await estadoDe(primero.id)).toBe('llego');
    expect(await estadoDe(segundo.id)).toBe('pendiente');
  });
});

describe('RN-COM-03 · cuentas por pagar (F2-08)', () => {
  interface Cuentas {
    documentos: { id: string; numero: string; saldo: string; venceEl: string }[];
    resumen: { deuda: string; vencido: string };
  }
  const cuentas = (todos = '') => api.exito<Cuentas>('DT', 'GET', `cuentas-por-pagar${todos}`);
  const centimos = (monto: string) => Math.round(Number(monto) * 100);

  it('la factura recibida se debe; vence con el crédito del proveedor y su saldo es documentos menos pagos', async () => {
    const antes = centimos((await cuentas()).resumen.deuda);
    await recibir({
      documento: 'F900-DEUDA',
      total: '300.00',
      emitidaEl: '2026-01-10',
      items: [linea(IBUPROFENO)],
    });
    const deuda = (await cuentas()).documentos.find((d) => d.numero === 'F900-DEUDA')!;
    expect(deuda).toMatchObject({ saldo: '300.00', venceEl: '2026-02-09' }); // 30 días

    const pagar = (monto: string) => ({ pagadoEl: '2026-02-01', monto, medio: 'Transferencia' });
    const ruta = `cuentas-por-pagar/${deuda.id}/pagos`;
    expect(await api.exito('DT', 'POST', ruta, pagar('120.50'))).toEqual({ saldo: '179.50' });
    await api.rechazo(409, { codigo: 'PAGO_MAYOR_QUE_SALDO' }, 'DT', 'POST', ruta, pagar('179.51'));
    expect(centimos((await cuentas()).resumen.deuda)).toBe(antes + 17950);
    await api.exito('DT', 'POST', ruta, pagar('179.50'));
    expect((await cuentas()).documentos.some((d) => d.id === deuda.id)).toBe(false);
    expect((await cuentas('?todos=si')).documentos.find((d) => d.id === deuda.id)).toMatchObject({
      saldo: '0.00',
    });
  });

  it('dos pagos a la vez no pasan de la deuda', async () => {
    const { id } = await api.exito<{ id: string }>('DT', 'POST', 'cuentas-por-pagar', {
      proveedorId: QUIMICA_SUIZA,
      tipo: 'letra',
      numero: 'L-1',
      emitidoEl: '2026-01-10',
      venceEl: '2026-03-10',
      monto: '100',
    });
    const pagos = await Promise.all(
      [1, 2, 3].map(() =>
        api.enviar('DT', 'POST', `cuentas-por-pagar/${id}/pagos`, {
          pagadoEl: '2026-02-01',
          monto: '60',
          medio: 'Efectivo',
        }),
      ),
    );
    expect(pagos.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
  });

  it('una nota de crédito de la droguería baja la deuda', async () => {
    const antes = centimos((await cuentas()).resumen.deuda);
    await api.exito('DT', 'POST', 'cuentas-por-pagar', {
      proveedorId: QUIMICA_SUIZA,
      tipo: 'nota_credito',
      numero: 'FC01-1',
      emitidoEl: '2026-01-10',
      monto: '25.00',
    });
    expect(centimos((await cuentas()).resumen.deuda)).toBe(antes - 2500);
  });
});
