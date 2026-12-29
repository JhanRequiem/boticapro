import { useEffect, useState } from 'react';
import { alVencerSesion, esCodigo, mensajeDe, type ErrorApi } from './api';
import { ElegirSede } from './ElegirSede';
import { Ingreso } from './Ingreso';
import { Inicio } from './Inicio';
import { Portada } from './Portada';
import {
  cerrarSesion,
  consultarSesion,
  elegirSede,
  entrarComoSoporte,
  type Sesion,
} from './sesion';

type Estado =
  | { paso: 'cargando' }
  | { paso: 'sin_respuesta'; mensaje: string }
  | { paso: 'ingreso'; aviso?: string }
  | { paso: 'dentro'; sesion: Sesion };

const SESION_TERMINADA = 'Tu sesión terminó. Vuelve a ingresar';

/** El pase viaja después del #: no llega al servidor de páginas ni queda en el historial. */
let entrando: Promise<Sesion> | undefined;
function abrir(): Promise<Sesion> {
  const pase = /^#soporte=([\w-]+)$/.exec(location.hash)?.[1];
  if (!pase) return entrando ?? consultarSesion();
  history.replaceState(null, '', location.pathname);
  entrando = entrarComoSoporte(pase).finally(() => (entrando = undefined));
  return entrando;
}

const consultar = (): Promise<Estado> =>
  abrir().then(
    (sesion) => ({ paso: 'dentro', sesion }),
    (error: unknown) =>
      esCodigo(error, 'SESION_REQUERIDA')
        ? { paso: 'ingreso', aviso: avisoDe(error) }
        : { paso: 'sin_respuesta', mensaje: mensajeDe(error) },
  );

/** «Inicia sesión» no hace falta decirlo; que el enlace de soporte venció, sí. */
const avisoDe = (error: ErrorApi) => (error.message.includes('enlace') ? error.message : undefined);

export function App() {
  const [estado, setEstado] = useState<Estado>({ paso: 'cargando' });

  useEffect(() => {
    let vigente = true;
    void consultar().then((nuevo) => vigente && setEstado(nuevo));
    return () => {
      vigente = false;
    };
  }, []);

  useEffect(
    () => alVencerSesion(() => setEstado({ paso: 'ingreso', aviso: SESION_TERMINADA })),
    [],
  );

  const entrar = (sesion: Sesion) => setEstado({ paso: 'dentro', sesion });

  /** Si falla, lanza el error para que la pantalla lo muestre; si la sesión venció, vuelve al ingreso. */
  async function cambiarSede(sedeId: string, ventaEnCurso?: boolean) {
    try {
      entrar(await elegirSede(sedeId, ventaEnCurso));
    } catch (error) {
      if (esCodigo(error, 'SESION_REQUERIDA')) {
        return setEstado({ paso: 'ingreso', aviso: SESION_TERMINADA });
      }
      // Le quitaron esa sede: se vuelven a leer las que le quedan.
      if (esCodigo(error, 'PERMISO_SEDE')) setEstado(await consultar());
      throw error;
    }
  }

  async function salir() {
    try {
      await cerrarSesion();
    } catch (error) {
      if (!esCodigo(error, 'SESION_REQUERIDA')) throw error;
    }
    setEstado({ paso: 'ingreso' });
  }

  switch (estado.paso) {
    case 'cargando':
      return (
        <Portada>
          <p className="tenue">Abriendo BoticaPro…</p>
        </Portada>
      );
    case 'sin_respuesta':
      return (
        <Portada>
          <p className="nota error" role="alert">
            {estado.mensaje}
          </p>
          <button
            className="boton principal"
            onClick={() => {
              setEstado({ paso: 'cargando' });
              void consultar().then(setEstado);
            }}
          >
            Reintentar
          </button>
        </Portada>
      );
    case 'ingreso':
      return <Ingreso aviso={estado.aviso} alEntrar={entrar} />;
    case 'dentro': {
      const Pantalla = estado.sesion.sedeId ? Inicio : ElegirSede;
      return (
        <Pantalla
          sesion={estado.sesion}
          alElegirSede={cambiarSede}
          alSalir={salir}
          alRecargar={async () => entrar(await consultarSesion())}
        />
      );
    }
  }
}
