/**
 * Abre la app de la botica en esta computadora, con datos de prueba y sin publicar nada:
 * `pnpm demo`, o doble clic en `ver-boticapro.bat`. Solo necesita Node: baja las piezas del
 * proyecto y levanta su propio PostgreSQL, que empieza de cero cada vez y se borra al cerrar.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const enRaiz = (...partes) => join(RAIZ, ...partes);
const WINDOWS = process.platform === 'win32';

function terminar(mensaje) {
  console.error(`\n${mensaje}\n`);
  process.exit(1);
}

if (Number(process.versions.node.split('.')[0]) !== 26) {
  terminar(
    `Tienes Node ${process.versions.node} y BoticaPro usa Node 26. Instálalo desde https://nodejs.org/es/download`,
  );
}
if (WINDOWS && !existsSync(join(process.env.SystemRoot, 'System32', 'vcruntime140.dll'))) {
  terminar(
    'Falta un componente de Microsoft que usa la base de datos. Instálalo desde https://aka.ms/vs/17/release/vc_redist.x64.exe y vuelve a intentarlo',
  );
}

console.log('Preparando BoticaPro. La primera vez puede tardar varios minutos…\n');
const { packageManager } = JSON.parse(await readFile(enRaiz('package.json'), 'utf8'));
for (const orden of ['install --frozen-lockfile', 'exec tsc -b']) {
  const { status } = spawnSync(`npx --yes ${packageManager} ${orden}`, {
    cwd: RAIZ,
    shell: true,
    stdio: 'inherit',
  });
  if (status !== 0) {
    terminar(
      'No se pudo preparar. Si arriba dice «network», «fetch» o «timeout», revisa tu internet y vuelve a intentarlo. Si no, manda una captura de esta ventana.',
    );
  }
}

// Las tres direcciones son fijas porque una enlaza a la otra: si alguna está ocupada, mejor decirlo ya.
const ocupado = (port) =>
  new Promise((listo) => {
    const intento = connect({ port, host: 'localhost' }, () => {
      intento.destroy();
      listo(true);
    });
    intento.once('error', () => listo(false));
  });
for (const puerto of [5173, 5174, 4321]) {
  if (await ocupado(puerto)) {
    terminar(
      `Ya hay un programa en http://localhost:${puerto}. Si es otra ventana de BoticaPro, ciérrala y vuelve a intentarlo.`,
    );
  }
}

const puertoLibre = () =>
  new Promise((listo, falla) => {
    const servidor = createServer();
    servidor.once('error', falla);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => listo(port));
    });
  });

console.log('\nCargando los datos de prueba…');
const { default: PostgreSql } = await import('embedded-postgres');
const mensajes = [];
const base = new PostgreSql({
  databaseDir: await mkdtemp(join(tmpdir(), 'boticapro-')),
  port: await puertoLibre(),
  password: randomBytes(16).toString('hex'),
  persistent: false,
  autoRehydrateSymlinks: true,
  // ICU: para que mayúsculas y tildes se comporten igual en cualquier computadora.
  initdbFlags: ['--encoding=UTF8', '--locale=C', '--locale-provider=icu', '--icu-locale=es-PE'],
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  onLog: (mensaje) => mensajes.push(mensaje),
  onError: (error) => mensajes.push(String(error)),
});

const urls = {};
const hijos = [];
let cerrando = false;
let pararBase = () => base.stop();
try {
  await base.initialise();
  await iniciarBase();
  await base.createDatabase('boticapro_demo');
  await cargarDatos();
  await abrirApp();
} catch (error) {
  console.error(mensajes.slice(-15).join('\n'));
  console.error(error);
  await cerrar(1);
}

/**
 * PostgreSQL se niega a correr como administrador, y hay Windows donde todo corre así. `pg_ctl`
 * lo arranca soltando esos permisos.
 */
async function iniciarBase() {
  try {
    await base.start();
  } catch (error) {
    if (!WINDOWS || !/administrative permissions/i.test(mensajes.join(''))) throw error;
    const { pg_ctl } = await import(pathToFileURL(rutaDePostgres()).href);
    const datos = base.options.databaseDir;
    const orden = (...partes) =>
      spawnSync(pg_ctl, [...partes, '-D', datos, '-w'], { stdio: 'ignore' }).status;
    const opciones = `-p ${base.options.port} -c listen_addresses=127.0.0.1`;
    if (orden('start', '-l', join(datos, 'registro.log'), '-o', opciones) !== 0) {
      throw new Error('PostgreSQL no arrancó', { cause: error });
    }
    pararBase = async () => {
      orden('stop', '-m', 'fast');
      await rm(datos, { recursive: true, force: true });
    };
  }
}

/** Las piezas de Windows las instala `embedded-postgres`, no este proyecto: se buscan desde ahí. */
function rutaDePostgres() {
  const desde = createRequire(import.meta.resolve('embedded-postgres'));
  return desde.resolve('@embedded-postgres/windows-x64');
}

async function cargarDatos() {
  const claveApi = randomBytes(16).toString('hex');
  const claveConsola = randomBytes(16).toString('hex');
  const cliente = base.getPgClient('boticapro_demo', '127.0.0.1');
  await cliente.connect();
  for (const archivo of (await readdir(enRaiz('db', 'migraciones'))).sort()) {
    await cliente.query(await readFile(enRaiz('db', 'migraciones', archivo), 'utf8'));
  }
  for (const archivo of ['datos_de_prueba.sql', 'datos_de_demostracion.sql']) {
    await cliente.query(sinOrdenesDePsql(await readFile(enRaiz('db', archivo), 'utf8')));
  }
  await cliente.query(`ALTER ROLE boticapro_app LOGIN PASSWORD '${claveApi}'`);
  await cliente.query(`ALTER ROLE boticapro_consola LOGIN PASSWORD '${claveConsola}'`);
  await cliente.end();
  const url = (rol, clave) =>
    `postgres://${rol}:${clave}@127.0.0.1:${base.options.port}/boticapro_demo`;
  urls.api = url('boticapro_app', claveApi);
  urls.consola = url('boticapro_consola', claveConsola);
}

/** `\set nombre 'valor'` y `:'nombre'` los entiende psql, no el servidor. */
function sinOrdenesDePsql(sql) {
  const valores = new Map();
  return sql
    .replace(/^\\set (\w+) ('.*')\r?$/gm, (_, nombre, valor) => {
      valores.set(nombre, valor);
      return '';
    })
    .replace(/:'(\w+)'/g, (_, nombre) => valores.get(nombre));
}

async function abrirApp() {
  // La botica y la consola son dos programas aparte, cada uno con su rol de base de datos.
  const [puertoApi, puertoConsola] = [await puertoLibre(), await puertoLibre()];
  const api = `http://127.0.0.1:${puertoApi}`;
  const apiConsola = `http://127.0.0.1:${puertoConsola}`;
  const compilado = enRaiz('apps', 'api', 'dist');
  abrir(
    join(compilado, 'main.js'),
    [],
    { PORT: String(puertoApi), DATABASE_URL: urls.api, INTEGRACIONES: 'prueba' },
    'ignore',
  );
  abrir(
    join(compilado, 'main-consola.js'),
    [],
    {
      PORT: String(puertoConsola),
      DATABASE_URL_CONSOLA: urls.consola,
      CODIGO_DE_PRUEBA: '000000',
      INTEGRACIONES: 'prueba',
      TAREAS: 'si',
    },
    'ignore',
  );
  await responde(`${api}/salud`);
  await responde(`${apiConsola}/salud`);

  console.log(`
  BoticaPro está listo. Se abrirá en tu navegador (usa Chrome o Edge).

  Correo                Quién es
  luis@sanmartin.pe     Cajero, dos sedes
  nadia@sanmartin.pe    Cajero, una sola sede
  diego@sanmartin.pe    Químico farmacéutico
  rosa@sanmartin.pe     Director técnico
  jorge@sanmartin.pe    Dueño

  Clave para todos: Clave-de-prueba-1

  Sitio público: http://localhost:4321

  Consola del proveedor: http://localhost:5174
  admin@consola.test, con la misma clave y el código 000000

  SUNAT, la consulta de DNI y RUC y el cobro de la suscripción son de prueba: nada sale de esta computadora.
  Clientes para probar: DNI 40404041, RUC 20100070970 y RUC 20000000001 (SUNAT lo rechaza).

  Deja esta ventana abierta mientras lo usas. Para cerrarlo, pulsa Ctrl + C.
`);
  const conVite = (app, argumentos, entorno) => {
    const carpeta = enRaiz('apps', app);
    const vite = join(carpeta, 'node_modules', 'vite', 'bin', 'vite.js');
    abrir(vite, argumentos, entorno, 'inherit', carpeta);
  };
  conVite('consola', ['--strictPort'], { API_CONSOLA_URL: apiConsola });
  const sitio = enRaiz('apps', 'sitio');
  abrir(
    join(sitio, 'node_modules', 'astro', 'bin', 'astro.mjs'),
    // Sin candado: en primer plano, para que se cierre con lo demás.
    ['dev', '--ignore-lock'],
    {
      API_CONSOLA_URL: apiConsola,
      PUBLIC_URL_APP: 'http://localhost:5173',
      ASTRO_TELEMETRY_DISABLED: '1',
    },
    'ignore',
    sitio,
  );
  conVite(
    'web',
    ['--strictPort', ...(process.argv.includes('--sin-navegador') ? [] : ['--open'])],
    { API_URL: api },
  );
}

function abrir(archivo, argumentos, entorno, stdio, cwd = RAIZ) {
  const hijo = spawn(process.execPath, [archivo, ...argumentos], {
    cwd,
    stdio: ['ignore', stdio, 'inherit'],
    env: { ...process.env, ...entorno },
  });
  hijo.once('exit', () => void cerrar(1));
  hijos.push(hijo);
}

async function responde(url) {
  for (let intento = 0; intento < 60; intento++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await esperar(500);
  }
  throw new Error('La API no respondió');
}

async function cerrar(codigo) {
  if (cerrando) return;
  cerrando = true;
  for (const hijo of hijos) hijo.kill();
  await pararBase().catch(() => {});
  process.exit(codigo);
}
for (const senal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(senal, () => void cerrar(0));
