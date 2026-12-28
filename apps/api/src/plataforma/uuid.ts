const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** Para revisar un id antes de consultar: PostgreSQL falla si no tiene forma de uuid. */
export const esUuid = (valor: unknown): valor is string =>
  typeof valor === 'string' && UUID.test(valor);
