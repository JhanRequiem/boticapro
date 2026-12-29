import { alVencerSesion, esCodigo, mensajeDe, pedir } from '@boticapro/ui';
import { useEffect, useState } from 'react';
import { Consola } from './Consola';
import { Ingreso, Portada } from './Ingreso';

export interface Operador {
  id: string;
  nombre: string;
  rol: 'soporte' | 'comercial' | 'catalogo' | 'administrador';
}

type Estado =
  | { paso: 'cargando' }
  | { paso: 'sin_respuesta'; mensaje: string }
  | { paso: 'ingreso'; aviso?: string }
  | { paso: 'dentro'; operador: Operador };

const consultar = (): Promise<Estado> =>
  pedir<{ operador: Operador }>('GET', 'sesion').then(
    ({ operador }) => ({ paso: 'dentro', operador }),
    (error: unknown) =>
      esCodigo(error, 'SESION_REQUERIDA')
        ? { paso: 'ingreso' }
        : { paso: 'sin_respuesta', mensaje: mensajeDe(error) },
  );

export function App() {
  const [estado, setEstado] = useState<Estado>({ paso: 'cargando' });

  useEffect(() => {
    let vigente = true;
    void consultar().then((nuevo) => vigente && setEstado(nuevo));
    alVencerSesion(() =>
      setEstado({ paso: 'ingreso', aviso: 'Tu sesión terminó. Vuelve a ingresar' }),
    );
    return () => {
      vigente = false;
    };
  }, []);

  switch (estado.paso) {
    case 'cargando':
      return (
        <Portada>
          <p className="tenue">Abriendo la consola…</p>
        </Portada>
      );
    case 'sin_respuesta':
      return (
        <Portada>
          <p className="nota error" role="alert">
            {estado.mensaje}
          </p>
          <button className="boton principal" onClick={() => void consultar().then(setEstado)}>
            Reintentar
          </button>
        </Portada>
      );
    case 'ingreso':
      return (
        <Ingreso
          aviso={estado.aviso}
          alEntrar={(operador) => setEstado({ paso: 'dentro', operador })}
        />
      );
    case 'dentro':
      return (
        <Consola
          operador={estado.operador}
          alSalir={async () => {
            await pedir('DELETE', 'sesion');
            setEstado({ paso: 'ingreso' });
          }}
        />
      );
  }
}
