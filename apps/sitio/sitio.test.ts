import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { enlaceDeWhatsapp, origenDe } from './src/guion/origen';

const SALIDA = mkdtempSync(join(tmpdir(), 'sitio-'));
const leer = (ruta: string) => readFileSync(join(SALIDA, ruta), 'utf8');
/** Cada página por su dirección: `/precios/` → su HTML. */
let paginas: Map<string, string>;
let mapa: string;

beforeAll(() => {
  execFileSync(
    process.execPath,
    ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', SALIDA],
    { cwd: import.meta.dirname, env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' } },
  );
  paginas = new Map(
    readdirSync(SALIDA, { recursive: true, encoding: 'utf8' })
      .map((ruta) => ruta.replaceAll('\\', '/'))
      .filter((ruta) => ruta.endsWith('index.html'))
      .map((ruta) => [`/${ruta.replace('index.html', '')}`, leer(ruta)]),
  );
  mapa = leer('sitemap-0.xml');
}, 60_000);
afterAll(() => rmSync(SALIDA, { recursive: true }));

const DEL_MAPA = [
  '/',
  '/funcionalidades/',
  '/cumplimiento/',
  '/cadenas/',
  '/precios/',
  '/demo/',
  '/registro/',
  '/blog/',
  '/recursos/checklist-inspeccion/',
  '/nosotros/',
  '/contacto/',
  '/legal/privacidad/',
  '/legal/terminos/',
  '/legal/libro-de-reclamaciones/',
  '/ingresar/',
];
const articulos = readdirSync(join(import.meta.dirname, 'contenido/blog')).map((archivo) =>
  archivo.replace('.md', ''),
);

describe('CS-01: páginas del mapa', () => {
  it('existen todas y están en el sitemap', () => {
    for (const ruta of DEL_MAPA) {
      expect(paginas.has(ruta), ruta).toBe(true);
      expect(mapa, ruta).toContain(`<loc>https://boticapro.com${ruta}</loc>`);
    }
  });

  it('cada una con su título y su descripción', () => {
    const titulos = [...paginas.values()].map((html) => /<title>(.+?)<\/title>/.exec(html)![1]!);
    const descripciones = [...paginas.values()].map(
      (html) => /name="description" content="(.+?)"/.exec(html)![1]!,
    );
    expect(new Set(titulos).size).toBe(paginas.size);
    expect(new Set(descripciones).size).toBe(paginas.size);
  });

  it('ningún enlace interno lleva a una página que no existe', () => {
    for (const [desde, html] of paginas) {
      for (const [, destino] of html.matchAll(/href="(\/[^"#?]*)/g)) {
        const esArchivo = /\.\w+$/.test(destino!);
        expect(esArchivo || paginas.has(destino!), `${desde} enlaza a ${destino}`).toBe(true);
      }
    }
  });
});

it('CS-02: el video no se pide hasta tocarlo', () => {
  const html = paginas.get('/')!;
  expect(html).toContain('data-video="/video/recorrido.mp4"');
  expect(html).not.toMatch(/<video|<iframe|preload="[^"]*video|src="[^"]*recorrido\.mp4/);
});

it('CS-06: cada artículo sale en el blog con su categoría, y en el sitemap', () => {
  expect(articulos.length).toBeGreaterThanOrEqual(10);
  const blog = paginas.get('/blog/')!;
  for (const slug of articulos) {
    expect(blog).toContain(`href="/blog/${slug}/"`);
    expect(mapa).toContain(`/blog/${slug}/`);
    expect(paginas.get(`/blog/${slug}/`)).toContain('"@type":"Article"');
  }
  // El más nuevo va en el pie de todas las páginas.
  expect(paginas.get('/precios/')).toContain('/blog/boletas-electronicas-para-boticas/');
});

it('CS-08: el Libro de Reclamaciones está en el pie de todas las páginas', () => {
  for (const [ruta, html] of paginas) {
    expect(html, ruta).toContain('href="/legal/libro-de-reclamaciones/"');
  }
});

it('nada viene aceptado de antemano y la prueba no pide tarjeta', () => {
  for (const [ruta, html] of paginas) {
    expect(html, ruta).not.toMatch(/type="checkbox"[^>]*\schecked/);
  }
  expect(paginas.get('/registro/')).not.toMatch(/name="(tarjeta|cvv)/);
});

describe('de dónde llegó la persona', () => {
  const en = (ruta: string) => new URL(ruta, 'https://boticapro.com');

  it('CS-03: guarda los UTM y la página de entrada', () => {
    expect(
      origenDe(
        en('/cumplimiento/?utm_source=facebook&utm_campaign=inspeccion'),
        'https://l.facebook.com/l.php?u=secreto',
        null,
      ),
    ).toMatchObject({
      utmSource: 'facebook',
      utmCampaign: 'inspeccion',
      paginaEntrada: '/cumplimiento/',
      referente: 'https://l.facebook.com/l.php',
    });
  });

  it('conserva la primera página mientras no llegue por otra campaña', () => {
    const primero = origenDe(en('/blog/x/'), '', null);
    expect(origenDe(en('/demo/'), 'https://boticapro.com/blog/x/', primero)).toBe(primero);
    expect(origenDe(en('/demo/?utm_source=google'), '', primero)).toMatchObject({
      utmSource: 'google',
      paginaEntrada: '/demo/',
    });
  });

  it('CS-07: el mensaje de WhatsApp dice la página', () => {
    expect(decodeURIComponent(enlaceDeWhatsapp('51999', '/precios/'))).toContain('/precios/');
  });
});
