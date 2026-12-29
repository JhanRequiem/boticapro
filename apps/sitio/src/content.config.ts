import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { defineCollection } from 'astro:content';

export const CATEGORIAS = [
  'Cumplimiento DIGEMID',
  'Gestión de inventario',
  'Ventas y caja',
  'Novedades normativas',
  'Casos de boticas',
] as const;

/** Un artículo es un archivo Markdown en `contenido/blog`; su nombre es su dirección (D-10). */
export const collections = {
  blog: defineCollection({
    loader: glob({ pattern: '*.md', base: './contenido/blog' }),
    schema: z.object({
      titulo: z.string().max(80),
      resumen: z.string().max(170),
      categoria: z.enum(CATEGORIAS),
      fecha: z.coerce.date(),
      etiquetas: z.array(z.string()).default([]),
      /** Qué se ofrece al final: la guía, la prueba o la demo. */
      llamado: z.enum(['guia', 'prueba', 'demo']).default('prueba'),
      fuentes: z.array(z.object({ nombre: z.string(), url: z.url() })).default([]),
      noindex: z.boolean().default(false),
    }),
  }),
};
