import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { iniciarApi, producto, type ApiDePrueba } from '../pruebas/api-de-prueba.js';
import { iniciarConsola, SECRETO, type ConsolaDePrueba } from '../pruebas/consola-de-prueba.js';
import { urlConRol } from '../pruebas/base-efimera.js';
import { BaseConsola } from './base-consola.js';
import { Operadores } from './operadores.js';
import { codigoDe, pasoDe, pasoValido } from './totp.js';

let api: ApiDePrueba;
let consola: ConsolaDePrueba;
let conCodigo: ConsolaDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
  consola = await iniciarConsola(api);
  conCodigo = await iniciarConsola(api, { segundoFactor: true });
}, 180_000);
afterAll(async () => {
  await conCodigo?.cerrar();
  await consola?.cerrar();
  await api?.cerrar();
});

describe('el código del celular (RFC 6238)', () => {
  // Los vectores del apéndice B, con la clave «12345678901234567890» y seis cifras.
  const RFC = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  it.each([
    [59, '287082'],
    [1_111_111_109, '081804'],
    [2_000_000_000, '279037'],
  ])('a los %i segundos es %s', (segundos, codigo) => {
    expect(codigoDe(RFC, pasoDe(new Date(segundos * 1000)))).toBe(codigo);
  });
  it('tolera medio minuto de diferencia, no más', () => {
    const ahora = new Date();
    const paso = pasoDe(ahora);
    expect(pasoValido(RFC, codigoDe(RFC, paso - 1), ahora)).toBe(paso - 1);
    expect(pasoValido(RFC, codigoDe(RFC, paso - 3), ahora)).toBeUndefined();
  });
});

describe('ingreso a la consola', () => {
  const ingresar = (cambios: object) =>
    consola.enviar(null, 'POST', 'sesion', {
      email: 'soporte@consola.test',
      clave: 'Clave-de-prueba-1',
      ...cambios,
    });

  it('entra con correo y clave, tenga o no un secreto guardado de antes', async () => {
    expect((await ingresar({})).status).toBe(200);
    await api.sql(
      `UPDATE consola.operador SET mfa_secreto = NULL WHERE email = 'catalogo@consola.test'`,
    );
    expect((await ingresar({ email: 'catalogo@consola.test' })).status).toBe(200);
  });

  it('con la clave o el correo mal no entra, y no dice qué falló', async () => {
    for (const mal of [{ clave: 'otra' }, { clave: '' }, { email: 'x@x.pe' }]) {
      const respuesta = await ingresar(mal);
      expect(respuesta.status).toBe(401);
      expect(await respuesta.json()).toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
    }
  });

  it('al quinto intento fallido se bloquea aunque después acierte', async () => {
    const email = 'comercial@consola.test';
    for (let i = 0; i < 5; i++) await ingresar({ email, clave: 'otra' });
    expect((await ingresar({ email })).status).toBe(401);
  });

  it('la sesión de una botica no abre la consola, ni al revés', async () => {
    await consola.rechazo(401, { codigo: 'SESION_REQUERIDA' }, null, 'GET', 'catalogo/versiones');
    const respuesta = await fetch(`${consola.url}/catalogo/versiones`, {
      headers: { cookie: '__Host-sesion=cualquiera' },
    });
    expect(respuesta.status).toBe(401);
  });

  it('su rol de base de datos no puede leer nada de las boticas', async () => {
    const ve = await api.sql(
      `SELECT count(*) FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relkind IN ('r','v')
         AND has_table_privilege('boticapro_consola', oid, 'SELECT, INSERT, UPDATE, DELETE')`,
    );
    expect(ve).toBe('0');
  });
});

describe('ingreso con SEGUNDO_FACTOR=si', () => {
  const ingresar = (cambios: object) =>
    conCodigo.enviar(null, 'POST', 'sesion', {
      email: 'soporte@consola.test',
      clave: 'Clave-de-prueba-1',
      codigo: codigoDe(SECRETO, pasoDe(new Date()) + 1),
      ...cambios,
    });

  it('sin código lo pide, sin decir si la clave era buena', async () => {
    for (const clave of ['Clave-de-prueba-1', 'otra']) {
      const respuesta = await ingresar({ clave, codigo: '' });
      expect(respuesta.status).toBe(401);
      expect(await respuesta.json()).toMatchObject({ codigo: 'CODIGO_REQUERIDO' });
    }
  });

  it('sin clave o con un código ya usado no entra, y no dice qué falló', async () => {
    const usado = codigoDe(SECRETO, pasoDe(new Date()));
    for (const mal of [{ clave: 'otra' }, { codigo: usado }, { email: 'x@x.pe' }]) {
      const respuesta = await ingresar(mal);
      expect(respuesta.status).toBe(401);
      expect(await respuesta.json()).toMatchObject({ codigo: 'CREDENCIALES_INVALIDAS' });
    }
    expect((await ingresar({})).status).toBe(200);
  });

  it('un operador nuevo recibe su secreto una sola vez', async () => {
    const { secreto } = await conCodigo.exito<{ secreto: string }>(
      'administrador',
      'POST',
      'operadores',
      { nombre: 'Ana', correo: 'ana@consola.test', rol: 'soporte', clave: 'Clave-larga-1' },
    );
    expect(secreto).toMatch(/^[A-Z2-7]{32}$/);
    const lista = await conCodigo.exito<object>('administrador', 'GET', 'operadores');
    expect(JSON.stringify(lista)).not.toContain(secreto);
  });

  it('quien no tiene secreto no entra hasta que se le da uno', async () => {
    const email = 'catalogo@consola.test';
    await api.sql(`UPDATE consola.operador SET mfa_secreto = NULL WHERE email = '${email}'`);
    expect((await ingresar({ email })).status).toBe(401);
    const base = new BaseConsola(urlConRol(api.base, 'boticapro_consola'));
    const operadores = new Operadores(base, undefined, true);
    const secreto = await operadores.renovarSecreto(email);
    expect(await operadores.renovarSecreto('x@x.pe')).toBeUndefined();
    await base.onApplicationShutdown();
    const codigo = codigoDe(secreto!, pasoDe(new Date()) + 1);
    expect((await ingresar({ email, codigo })).status).toBe(200);
  });
});

describe('F3-01 · catálogo maestro con versiones', () => {
  interface Maestro {
    id: string;
    nombre: string;
  }
  const buscar = async (texto: string) =>
    (
      await consola.exito<{ productos: Maestro[] }>(
        'catalogo',
        'GET',
        `catalogo/productos?buscar=${encodeURIComponent(texto)}`,
      )
    ).productos;
  const cotizar = async () => {
    const id = await api.sql(
      `SELECT id FROM app.presentacion WHERE producto_id = '${producto('02')}' AND factor = 1`,
    );
    return api.enviar('cajero', 'POST', 'ventas/cotizar', {
      lineas: [{ presentacionId: id, cantidad: 1 }],
    });
  };

  it('marcar un producto como prohibido no rige hasta publicar; publicado, bloquea en todas las cuentas', async () => {
    const [paracetamol] = await buscar('Paracetamol 500');
    await consola.exito('catalogo', 'POST', 'catalogo/cambios', {
      tipo: 'producto',
      referenciaId: paracetamol!.id,
      datos: { ...paracetamol, prohibido: true, motivoProhibicion: 'Prueba: retirado del mercado' },
    });
    expect((await cotizar()).ok).toBe(true);

    expect(
      await consola.exito('catalogo', 'POST', 'catalogo/publicar', { nota: 'Alerta de prueba' }),
    ).toEqual({ version: 2, cambios: 1 });

    const respuesta = await cotizar();
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ codigo: 'PRODUCTO_PROHIBIDO' });
    // La otra empresa todavía no lo tenía: tampoco lo puede dar de alta.
    await api.rechazo(409, { codigo: 'PRODUCTO_PROHIBIDO' }, 'otraEmpresa', 'POST', 'productos', {
      productoMaestroId: paracetamol!.id,
      presentaciones: [{ nombre: 'Tableta', factor: 1, precio: '0.20' }],
    });
  });

  it('un producto nuevo llega a las boticas al publicar, con su principio activo y laboratorio', async () => {
    const datos = {
      nombre: 'Cetirizina 10 mg',
      principioActivo: 'Cetirizina',
      laboratorio: 'medifarma',
      registroSanitario: 'EN-90001',
      esGenerico: true,
      condicionVenta: 'sin_receta',
      afectacionIgv: 'gravado',
    };
    await consola.exito('catalogo', 'POST', 'catalogo/cambios', { tipo: 'producto', datos });
    await consola.exito('catalogo', 'POST', 'catalogo/cambios', {
      tipo: 'principio',
      datos: { nombre: 'Cetirizina', enListadoEsencial: true },
    });
    const enBotica = async () =>
      (
        await api.exito<{ productos: { laboratorio: string }[] }>(
          'DT',
          'GET',
          'catalogo-maestro?buscar=cetirizina',
        )
      ).productos;
    expect(await enBotica()).toEqual([]);
    await consola.exito('catalogo', 'POST', 'catalogo/publicar', { nota: 'Producto nuevo' });
    expect(await enBotica()).toMatchObject([{ laboratorio: 'Medifarma' }]);
    expect(
      await api.sql(
        `SELECT en_listado_esencial FROM catalogo.principio_activo WHERE nombre = 'cetirizina'`,
      ),
    ).toBe('t');
  });

  it('si un cambio choca, no se publica ninguno', async () => {
    const base = { condicionVenta: 'sin_receta', afectacionIgv: 'gravado' };
    const proponer = (datos: object) =>
      consola.exito<{ id: string }>('catalogo', 'POST', 'catalogo/cambios', {
        tipo: 'producto',
        datos: { ...base, ...datos },
      });
    await proponer({ nombre: 'Uno bueno', registroSanitario: 'EN-90002' });
    const { id } = await proponer({ nombre: 'Repetido', registroSanitario: 'EN-90001' });
    await consola.rechazo(
      409,
      { codigo: 'REGISTRO_DUPLICADO' },
      'catalogo',
      'POST',
      'catalogo/publicar',
      { nota: 'x' },
    );
    expect(await buscar('Uno bueno')).toEqual([]);
    await consola.exito('catalogo', 'POST', `catalogo/cambios/${id}/descartar`);
    await consola.exito('catalogo', 'POST', 'catalogo/publicar', { nota: 'Sin el repetido' });
    expect(await buscar('Uno bueno')).toHaveLength(1);
    await consola.rechazo(
      409,
      { codigo: 'NADA_QUE_PUBLICAR' },
      'catalogo',
      'POST',
      'catalogo/publicar',
      { nota: 'x' },
    );
  });

  it('un controlado necesita libro y lista; un prohibido, la norma', async () => {
    const datos = { nombre: 'X', condicionVenta: 'sin_receta', afectacionIgv: 'gravado' };
    for (const mal of [
      { condicionVenta: 'receta_especial' },
      { prohibido: true },
      { afectacionIgv: 'otro' },
      { nombre: '' },
    ]) {
      await consola.rechazo(
        400,
        { codigo: 'DATOS_INVALIDOS' },
        'catalogo',
        'POST',
        'catalogo/cambios',
        {
          tipo: 'producto',
          datos: { ...datos, ...mal },
        },
      );
    }
  });

  it('soporte y comercial no tocan el catálogo', async () => {
    await consola.rechazo(
      403,
      { codigo: 'PERMISO_OPERADOR' },
      'soporte',
      'GET',
      'catalogo/productos?buscar=',
    );
  });
});
