import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CENTRAL, iniciarApi, SAN_MARTIN, type ApiDePrueba } from '../pruebas/api-de-prueba.js';
import { iniciarConsola, type ConsolaDePrueba } from '../pruebas/consola-de-prueba.js';
import { BaseConsola } from './base-consola.js';
import { Cobranza } from './cobranza.js';
import { PasarelaDePrueba } from './pasarela.js';
import { BitacoraConsola } from './bitacora-consola.js';
import { urlConRol } from '../pruebas/base-efimera.js';

let api: ApiDePrueba;
let consola: ConsolaDePrueba;
beforeAll(async () => {
  api = await iniciarApi();
  consola = await iniciarConsola(api);
}, 120_000);
afterAll(async () => {
  await consola?.cerrar();
  await api?.cerrar();
});

const publico = (ruta: string, cuerpo: object, ip = '1') =>
  fetch(`${consola.url}/publico/${ruta}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${ip}` },
    body: JSON.stringify(cuerpo),
  });
const BOTICA = {
  ruc: '20100070970',
  razonSocial: 'Botica Nueva S.A.C.',
  direccion: 'Av. Prueba 1',
  nombre: 'Directora de prueba',
  documento: '70000001',
  colegiatura: '12345',
  correo: 'dt@nueva.test',
  clave: 'Clave-larga-1',
  aceptaTerminos: true,
};

describe('contactos del sitio (doc 11)', () => {
  it('CS-03 «Agendar demo» crea el contacto con su origen y avisa a quien le toca', async () => {
    const respuesta = await publico('leads', {
      formulario: 'demo',
      nombre: 'Interesada de prueba',
      whatsapp: '900000111',
      sedes: 2,
      consiente: true,
      origen: { utmSource: 'facebook', utmCampaign: 'inspeccion', paginaEntrada: '/cumplimiento' },
    });
    expect(respuesta.status).toBe(204);
    const { leads } = await consola.exito<{ leads: Record<string, unknown>[] }>(
      'comercial',
      'GET',
      'leads',
    );
    expect(leads[0]).toMatchObject({
      etapa: 'nuevo',
      utmSource: 'facebook',
      utmCampaign: 'inspeccion',
      paginaEntrada: '/cumplimiento',
      responsable: 'Comercial de prueba',
      puntaje: 70,
      consiente: true,
    });
    const { avisos } = await consola.exito<{ avisos: object[] }>(
      'comercial',
      'GET',
      'leads/avisos',
    );
    expect(avisos).toHaveLength(1);
    await consola.exito('comercial', 'GET', `leads/${String(leads[0]!.id)}`);
    expect(await consola.exito('comercial', 'GET', 'leads/avisos')).toEqual({ avisos: [] });
  });

  it('CS-04 sin consentimiento se guarda para responder, no para campañas', async () => {
    await publico('leads', {
      formulario: 'contacto',
      nombre: 'A',
      correo: 'a@b.pe',
      mensaje: 'Hola',
    });
    expect(
      await api.filas(
        `SELECT consiente_comunicaciones AS si, consentimiento_en AS cuando FROM consola.lead WHERE nombre = 'A'`,
      ),
    ).toEqual([{ si: false, cuando: null }]);
  });

  it('un robot cae en la casilla oculta y los envíos seguidos tienen tope', async () => {
    const lead = { formulario: 'recurso', nombre: 'Robot', correo: 'r@b.pe' };
    expect((await publico('leads', { ...lead, sitioWeb: 'http://spam' }, '2')).status).toBe(204);
    expect(await api.filas(`SELECT 1 FROM consola.lead WHERE nombre = 'Robot'`)).toEqual([]);
    const estados = [];
    for (let i = 0; i < 9; i++)
      estados.push((await publico('leads', { ...lead, nombre: `R${i}` }, '3')).status);
    expect(estados).toEqual([...Array<number>(8).fill(204), 429]);
  });

  it('CS-05 el registro rechaza un RUC inválido y abre la cuenta con uno válido', async () => {
    const malo = await publico('registro', { ...BOTICA, ruc: '20100070971' }, '4');
    expect(malo.status).toBe(400);
    expect((await publico('registro', { ...BOTICA, plan: 'gratis' }, '4')).status).toBe(400);
    expect((await publico('registro', BOTICA, '4')).status).toBe(201);
    expect(
      await api.filas(`
        SELECT c.estado, c.prueba_hasta - app.hoy_lima() AS dias, s.nombre AS sede, u.rol,
               (SELECT count(*)::int FROM app.serie x WHERE x.sede_id = s.id) AS series, l.etapa
          FROM app.empresa e JOIN consola.cuenta c ON c.tenant_id = e.id JOIN app.sede s ON s.tenant_id = e.id
          JOIN app.usuario u ON u.tenant_id = e.id JOIN consola.lead l ON l.tenant_id = e.id WHERE e.ruc = '${BOTICA.ruc}'`),
    ).toEqual([
      {
        estado: 'prueba',
        dias: 14,
        sede: 'Sede principal',
        rol: 'director_tecnico',
        series: 4,
        etapa: 'prueba',
      },
    ]);
    const repetido = await publico('registro', BOTICA, '4');
    expect(await repetido.json()).toMatchObject({ codigo: 'RUC_REGISTRADO' });
    // Y entra de una vez.
    const ingreso = await fetch(`${await api.app.getUrl()}/sesion`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: BOTICA.correo, clave: BOTICA.clave }),
    });
    expect(await ingreso.json()).toMatchObject({ cuenta: 'prueba', plan: 'Botica + Cumplimiento' });
  });

  it('CS-09 perdido exige motivo, ganado exige cuenta, y la cuenta muestra de dónde vino', async () => {
    const [{ id }] = (await api.filas<{ id: string }>(
      `SELECT id FROM consola.lead WHERE nombre = 'Interesada de prueba'`,
    )) as [{ id: string }];
    for (const etapa of ['perdido', 'ganado']) {
      await consola.rechazo(
        409,
        { codigo: 'ETAPA_INCOMPLETA' },
        'comercial',
        'PUT',
        `leads/${id}/etapa`,
        { etapa },
      );
    }
    await consola.exito('comercial', 'POST', `leads/${id}/actividades`, {
      tipo: 'demo',
      detalle: 'Le gustó',
    });
    await consola.exito('comercial', 'PUT', `leads/${id}/etapa`, {
      etapa: 'ganado',
      tenantId: SAN_MARTIN,
    });
    expect(await consola.exito('comercial', 'GET', `cuentas/${SAN_MARTIN}`)).toMatchObject({
      origen: 'facebook · inspeccion',
      leads: [{ utmCampaign: 'inspeccion' }],
    });
  });

  it('CS-08 un reclamo recibe su número de hoja y una sola respuesta', async () => {
    const respuesta = await publico(
      'reclamos',
      {
        tipo: 'reclamo',
        nombre: 'B',
        documento: '70000002',
        domicilio: 'x',
        correo: 'b@b.pe',
        servicio: 'Suscripción',
        detalle: 'No funcionó',
        pedido: 'Que funcione',
      },
      '5',
    );
    expect(await respuesta.json()).toMatchObject({ numero: 1 });
    const { reclamos } = await consola.exito<{ reclamos: { id: string }[] }>(
      'soporte',
      'GET',
      'reclamos',
    );
    await consola.exito('soporte', 'POST', `reclamos/${reclamos[0]!.id}/respuesta`, {
      respuesta: 'Listo',
    });
    await consola.rechazo(404, {}, 'soporte', 'POST', `reclamos/${reclamos[0]!.id}/respuesta`, {
      respuesta: 'Otra',
    });
  });
});

describe('acceso de soporte (RN-PLA-03)', () => {
  const pedido = {
    rol: 'director_tecnico',
    motivo: 'Consulta',
    detalle: 'Revisar una boleta',
    autorizado: true,
  };
  const entrar = async (pase: string) => {
    const url = await api.app.getUrl();
    const respuesta = await fetch(`${url}/sesion/soporte`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pase }),
    });
    const cookie = respuesta.headers.get('set-cookie')?.split(';')[0] ?? '';
    return {
      respuesta,
      enviar: (method: string, ruta: string, cuerpo?: object) =>
        fetch(`${url}/${ruta}`, {
          method,
          headers: { cookie, 'content-type': 'application/json' },
          body: cuerpo && JSON.stringify(cuerpo),
        }),
    };
  };

  it('CA-14 entra una vez, sin pacientes, sin dispensar y sin cambiar nada, y deja sus dos asientos', async () => {
    await consola.rechazo(400, {}, 'soporte', 'POST', `cuentas/${SAN_MARTIN}/soporte`, {
      ...pedido,
      autorizado: false,
    });
    await consola.rechazo(403, {}, 'comercial', 'POST', `cuentas/${SAN_MARTIN}/soporte`, pedido);
    const { pase } = await consola.exito<{ pase: string }>(
      'soporte',
      'POST',
      `cuentas/${SAN_MARTIN}/soporte`,
      pedido,
    );
    const soporte = await entrar(pase);
    expect(await soporte.respuesta.json()).toMatchObject({
      soporte: true,
      usuario: { nombre: 'Soporte de prueba', rol: 'director_tecnico' },
    });
    expect((await entrar(pase)).respuesta.status).toBe(401);

    await soporte.enviar('PUT', 'sesion/sede', { sedeId: CENTRAL });
    await api.sql(`
      INSERT INTO app.receta (tenant_id, sede_id, tipo, fecha_emision, paciente_nombre, prescriptor_nombre, prescriptor_colegiatura, registrado_por)
      SELECT '${SAN_MARTIN}', '${CENTRAL}', 'simple', app.hoy_lima(), 'Nombre Secreto', 'Dr.', '1', id FROM app.usuario LIMIT 1`);
    expect((await soporte.enviar('GET', 'lotes')).status).toBe(200);
    // Ni el nombre ni el teléfono de un cliente, tampoco por el CRM o los encargos.
    await api.sql(`
      INSERT INTO app.encargo (tenant_id, sede_id, numero, cliente_id, telefono, descripcion, unidades, estado, creado_por)
      SELECT '${SAN_MARTIN}', '${CENTRAL}', 'E-90001', c.id, '987654321', 'Metformina', 1, 'llego', u.id
        FROM app.cliente c, app.usuario u WHERE c.tenant_id = '${SAN_MARTIN}' AND u.tenant_id = '${SAN_MARTIN}' LIMIT 1;
      UPDATE app.cliente SET cumpleanos = to_char(app.hoy_lima(), 'MM') || '-01' WHERE tenant_id = '${SAN_MARTIN}';
      UPDATE consola.cuenta SET plan_codigo = 'cadena' WHERE tenant_id = '${SAN_MARTIN}'`);
    for (const ruta of ['crm', 'encargos', 'clientes']) {
      const respuesta = await soporte.enviar('GET', ruta);
      const texto = await respuesta.text();
      expect(respuesta.status, ruta).toBe(200);
      expect(texto, ruta).not.toMatch(/Quispe|Paredes|Rosa|987654321|wa\.me/);
    }
    await api.sql(
      `UPDATE consola.cuenta SET plan_codigo = 'cumplimiento' WHERE tenant_id = '${SAN_MARTIN}'`,
    );
    for (const [metodo, ruta] of [
      ['POST', 'ventas/cotizar'],
      ['POST', 'ingresos'],
      ['POST', 'conteos'],
      ['GET', 'suscripcion/exportar'],
      ['GET', 'usuarios'],
    ] as const) {
      expect(
        (await soporte.enviar(metodo, ruta, metodo === 'POST' ? {} : undefined)).status,
        ruta,
      ).toBe(403);
    }
    expect((await soporte.enviar('DELETE', 'sesion')).status).toBe(204);
    expect((await soporte.enviar('GET', 'lotes')).status).toBe(401);
    expect(
      await api.filas(
        `SELECT actor_tipo, accion FROM app.bitacora WHERE accion LIKE 'acceso_soporte%' ORDER BY id`,
      ),
    ).toEqual([
      { actor_tipo: 'soporte', accion: 'acceso_soporte_inicio' },
      { actor_tipo: 'soporte', accion: 'acceso_soporte_fin' },
    ]);
  });

  it('la consola puede cerrar un acceso abierto', async () => {
    const { pase } = await consola.exito<{ pase: string }>(
      'soporte',
      'POST',
      `cuentas/${SAN_MARTIN}/soporte`,
      pedido,
    );
    const soporte = await entrar(pase);
    const { accesos } = await consola.exito<{ accesos: { id: string; abierto: boolean }[] }>(
      'administrador',
      'GET',
      'bitacora',
    );
    expect(accesos[0]!.abierto).toBe(true);
    await consola.exito('soporte', 'POST', `soporte/${accesos[0]!.id}/cerrar`);
    expect((await soporte.enviar('GET', 'sesion')).status).toBe(401);
  });
});

describe('cuentas y cobranza', () => {
  it('lista las cuentas con su uso y sin datos de la botica', async () => {
    const { cuentas } = await consola.exito<{ cuentas: { uso: object; senales: string[] }[] }>(
      'soporte',
      'GET',
      'cuentas',
    );
    expect(cuentas).toHaveLength(3);
    expect(JSON.stringify(cuentas)).not.toMatch(/paciente|costo|Nombre Secreto/i);
    await consola.rechazo(403, { codigo: 'PERMISO_OPERADOR' }, 'catalogo', 'GET', 'cuentas');
  });

  it('cobra una vez por mes, reintenta con espera y suspende tras el quinto rechazo', async () => {
    const base = new BaseConsola(await urlConsola());
    const cobranza = new Cobranza(base, new BitacoraConsola(base), new PasarelaDePrueba());
    const correr = () => base.enTransaccion(() => cobranza.cobrarLoDeHoy());
    const aMano = async () => {
      const id = await api.sql(
        `SELECT id FROM consola.cobro WHERE tenant_id = '${SAN_MARTIN}' LIMIT 1`,
      );
      const operador = await api.sql(`SELECT id FROM consola.operador LIMIT 1`);
      return base.enTransaccion(() => cobranza.reintentar(id, operador));
    };
    try {
      await api.sql(`INSERT INTO consola.medio_pago (tenant_id, token_pasarela, marca, ultimos4, vence_mes, vence_anio)
                     VALUES ('${SAN_MARTIN}', 'tok_prueba_1_rechaza', 'Visa', '0002', 12, 2099)`);
      // Vida Sana no tiene tarjeta: también falla. La cuenta en prueba no se cobra.
      expect(await correr()).toEqual({ pagados: 0, fallidos: 2 });
      expect(await correr()).toEqual({ pagados: 0, fallidos: 0 });
      const estado = async () =>
        (
          await api.filas<{ estado: string }>(
            `SELECT estado FROM consola.cuenta WHERE tenant_id = '${SAN_MARTIN}'`,
          )
        )[0]!.estado;
      expect(await estado()).toBe('morosa');
      const esperas = [];
      for (let i = 0; i < 4; i++) {
        const [fila] = await api.filas<{ dias: number }>(
          `SELECT proximo_intento_el - app.hoy_lima() AS dias FROM consola.cobro WHERE tenant_id = '${SAN_MARTIN}'`,
        );
        esperas.push(fila!.dias);
        await api.sql(
          `UPDATE consola.cobro SET proximo_intento_el = app.hoy_lima(), creado_en = creado_en - ${fila!.dias} * interval '1 day'
            WHERE tenant_id = '${SAN_MARTIN}'`,
        );
        // Reintentar a mano el mismo día no adelanta la suspensión.
        if (i < 3) await aMano();
        await correr();
      }
      expect(esperas).toEqual([1, 2, 4, 3]);
      expect(await estado()).toBe('suspendida');

      await api.exito('DT', 'POST', 'suscripcion/tarjeta', {
        token: 'tok_prueba_2',
        marca: 'Visa',
        ultimos4: '4242',
        venceMes: 12,
        venceAnio: 2099,
      });
      expect(await correr()).toMatchObject({ pagados: 1 });
      expect(await estado()).toBe('activa');
      expect(
        await api.filas(
          `SELECT estado, monto::text FROM consola.cobro WHERE tenant_id = '${SAN_MARTIN}'`,
        ),
      ).toEqual([{ estado: 'pagado', monto: '129.00' }]);

      // Una cuenta cancelada no se cobra, aunque debiera un mes.
      const estadoDe = (estado: string) =>
        api.sql(
          `UPDATE consola.cuenta SET estado = '${estado}', prueba_hasta = app.hoy_lima() WHERE tenant_id = '${SAN_MARTIN}'`,
        );
      await api.sql(`UPDATE consola.cobro SET estado = 'reintento', proximo_intento_el = app.hoy_lima()
                      WHERE tenant_id = '${SAN_MARTIN}'`);
      await estadoDe('cancelada');
      expect(await correr()).toEqual({ pagados: 0, fallidos: 0 });
      await expect(aMano()).rejects.toThrow('cancelada');

      // Quien dejó su tarjeta durante la prueba empieza a pagar cuando termina, no antes.
      await api.sql(`DELETE FROM consola.cobro WHERE tenant_id = '${SAN_MARTIN}'`);
      await estadoDe('prueba');
      expect(await correr()).toEqual({ pagados: 0, fallidos: 0 });
      await api.sql(
        `UPDATE consola.cuenta SET prueba_hasta = app.hoy_lima() - 1 WHERE tenant_id = '${SAN_MARTIN}'`,
      );
      expect(await correr()).toEqual({ pagados: 1, fallidos: 0 });
      expect(await estado()).toBe('activa');
    } finally {
      await base.onApplicationShutdown();
    }
  });
});

describe('ayuda, comunicados y operadores', () => {
  it('la botica pide ayuda, soporte responde y solo ella ve su pedido', async () => {
    await api.exito('cajero', 'POST', 'ayuda', {
      asunto: 'No imprime',
      categoria: 'comprobantes',
      texto: 'La ticketera\nno responde',
    });
    const { tickets } = await consola.exito<{ tickets: { id: string; cuenta: string }[] }>(
      'soporte',
      'GET',
      'tickets',
    );
    expect(tickets[0]!.cuenta).toBe('Botica San Martín');
    await consola.exito('soporte', 'POST', `tickets/${tickets[0]!.id}/respuesta`, {
      texto: 'Revisa el cable',
    });
    expect(await api.exito('cajero', 'GET', 'ayuda')).toMatchObject({
      tickets: [
        {
          estado: 'respondido',
          mensajes: [{ deBotica: true }, { deBotica: false, texto: 'Revisa el cable' }],
        },
      ],
    });
    expect(await api.exito('otraEmpresa', 'GET', 'ayuda')).toEqual({ tickets: [] });
    await api.rechazo(404, {}, 'otraEmpresa', 'POST', 'ayuda', {
      ticketId: tickets[0]!.id,
      texto: 'x',
    });
  });

  it('un comunicado llega solo a las boticas de su plan', async () => {
    await consola.exito('soporte', 'POST', 'comunicados', {
      titulo: 'Aviso',
      cuerpo: 'Texto',
      plan: 'cadena',
      hasta: '2099-01-01',
    });
    expect(await api.exito('otraEmpresa', 'GET', 'inicio')).toMatchObject({
      avisos: [{ titulo: 'Aviso' }],
    });
    expect(await api.exito('cajero', 'GET', 'inicio')).toMatchObject({ avisos: [], hitos: null });
  });

  it('un operador nuevo entra con su clave, y desactivarlo le cierra la puerta', async () => {
    const { secreto } = await consola.exito<{ secreto: string | null }>(
      'administrador',
      'POST',
      'operadores',
      {
        nombre: 'Nuevo',
        correo: 'nuevo@consola.test',
        rol: 'soporte',
        clave: 'Clave-larga-1',
      },
    );
    expect(secreto).toBeNull();
    const ingreso = await consola.enviar(null, 'POST', 'sesion', {
      email: 'nuevo@consola.test',
      clave: 'Clave-larga-1',
    });
    expect(ingreso.status).toBe(200);
    const lista = await consola.exito<{ operadores: { id: string; correo: string }[] }>(
      'administrador',
      'GET',
      'operadores',
    );
    const soporte = lista.operadores.find(({ correo }) => correo === 'soporte@consola.test')!;
    await consola.exito('administrador', 'PUT', `operadores/${soporte.id}`, {
      rol: 'soporte',
      activo: false,
    });
    await consola.rechazo(401, {}, 'soporte', 'GET', 'tickets');
    await consola.rechazo(403, {}, 'comercial', 'GET', 'operadores');
  });
});

const urlConsola = () => Promise.resolve(urlConRol(api.base, 'boticapro_consola'));
