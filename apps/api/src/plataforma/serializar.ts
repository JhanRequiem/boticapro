import type { Permiso } from './permisos.js';

const OCULTO = '········';

/** Costos, márgenes, valorizados y crédito de clientes (doc 05 §2). */
const COSTO =
  /(^|_)(costos?|margen(es)?|valorizad[oa]s?|valorizacion|utilidad(es)?|ganancias?|rentabilidad|credito)(_|$)/;
/** Llevan «credito» pero no son el crédito de un cliente. */
const NO_ES_COSTO = /(^|_)(notas?_(de_)?|dias_)credito(_|$)/;

const PACIENTE = /(^|_)(pacientes?|tratamientos?|diagnosticos?|adquirientes?)(_|$)/;

/**
 * Lo que el servidor deja salir según los permisos (CA-12, CA-13, RN-CLI-01): omite los
 * campos de costo y enmascara los de paciente. Decide por el nombre del campo, en
 * snake_case o camelCase, para que una ruta que olvide filtrar tampoco los entregue.
 *
 * `nombre` y `telefono` solo se enmascaran junto a `numero_documento`, que identifica una
 * ficha de cliente: así «nombre» de un producto o de una sede no se toca.
 */
export function serializar(valor: unknown, permisos: ReadonlySet<Permiso>): unknown {
  if (typeof valor !== 'object' || valor === null) return valor;
  if ('toJSON' in valor && typeof valor.toJSON === 'function') {
    return serializar(valor.toJSON(), permisos);
  }
  if (Array.isArray(valor)) return valor.map((elemento) => serializar(elemento, permisos));

  const campos = Object.entries(valor).map(([campo, v]) => ({
    campo,
    clave: enSnakeCase(campo),
    v,
  }));
  const esFicha = campos.some(({ clave }) => clave === 'numero_documento');
  const salida: [string, unknown][] = [];
  for (const { campo, clave, v } of campos) {
    if (!permisos.has('costos') && COSTO.test(clave) && !NO_ES_COSTO.test(clave)) continue;
    const oculto = permisos.has('paciente') ? undefined : enmascarar(clave, v, esFicha);
    salida.push([campo, oculto ? oculto.valor : serializar(v, permisos)]);
  }
  return Object.fromEntries(salida);
}

/** El valor enmascarado, o nada si el campo no es de paciente. Igual que app.v_receta_enmascarada. */
function enmascarar(
  clave: string,
  valor: unknown,
  esFicha: boolean,
): { valor: unknown } | undefined {
  const deFicha = esFicha && ['nombre', 'numero_documento', 'telefono'].includes(clave);
  if (!deFicha && !PACIENTE.test(clave)) return undefined;

  // Lo que no existe sigue vacío: no simula que hay un dato.
  if (valor === null || valor === undefined || (Array.isArray(valor) && valor.length === 0)) {
    return { valor };
  }
  if (/(^|_)(telefono|diagnosticos?)$/.test(clave)) return { valor: null };
  if (/^((paciente|adquiriente)_)?nombre$/.test(clave) && typeof valor === 'string')
    return { valor: iniciales(valor) };
  return { valor: OCULTO };
}

const iniciales = (nombre: string) => nombre.replace(/(\S)\S*/gu, '$1·');

const enSnakeCase = (campo: string) => campo.replace(/([a-z\d])([A-Z])/g, '$1_$2').toLowerCase();
