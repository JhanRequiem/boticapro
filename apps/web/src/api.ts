/** Una petición que no salió bien. `message` ya está escrito para mostrarse a la persona. */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    /** Código estable del dominio. Falta si no hubo respuesta o si el servidor falló. */
    readonly codigo?: string,
    readonly datos: Record<string, unknown> = {},
  ) {
    super(mensaje);
  }
}

let alVencer = () => {};
/** Qué hacer si la sesión terminó mientras se usaba cualquier pantalla. */
export const alVencerSesion = (accion: () => void) => {
  alVencer = accion;
};

/** Llama a la API, que se sirve desde el mismo origen bajo `/api` (doc 05 §4). */
export async function pedir<T>(metodo: string, ruta: string, cuerpo?: object): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`/api/${ruta}`, {
      method: metodo,
      headers: cuerpo && { 'content-type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo),
    });
  } catch {
    throw new ErrorApi('No hay conexión con BoticaPro. Revisa tu internet y vuelve a intentarlo');
  }
  const datos = (await respuesta.json().catch(() => ({}))) as Record<string, unknown>;
  if (respuesta.ok) return datos as T;

  // Sin código, el mensaje es del servidor y no está pensado para la persona.
  const { codigo, message } = datos;
  if (typeof codigo === 'string' && typeof message === 'string') {
    if (codigo === 'SESION_REQUERIDA' && !ruta.startsWith('sesion')) alVencer();
    throw new ErrorApi(message, codigo, datos);
  }
  throw new ErrorApi('Algo falló en BoticaPro. Vuelve a intentarlo');
}

/** No se sabe si la API hizo lo pedido: se cortó la conexión o no hubo una respuesta suya. */
export const sinRespuesta = (error: unknown) =>
  error instanceof ErrorApi && error.codigo === undefined;

export const mensajeDe = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'Algo falló en BoticaPro. Vuelve a intentarlo';

export const esCodigo = (error: unknown, codigo: string): error is ErrorApi =>
  error instanceof ErrorApi && error.codigo === codigo;
