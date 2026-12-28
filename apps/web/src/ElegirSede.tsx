import { Opciones } from './Opciones';
import { Portada } from './Portada';
import type { Sesion } from './sesion';
import { useAccion } from './useAccion';

interface Props {
  sesion: Sesion;
  alElegirSede: (sedeId: string) => Promise<void>;
  alSalir: () => Promise<void>;
}

export function ElegirSede({ sesion, alElegirSede, alSalir }: Props) {
  const { ocupado, mensaje, ejecutar } = useAccion();

  return (
    <Portada>
      {sesion.sedes.length > 0 ? (
        <Opciones
          titulo="¿En qué sede estás hoy?"
          detalle={`${sesion.usuario.nombre} · ${sesion.empresa}`}
          opciones={sesion.sedes}
          ocupado={ocupado}
          alElegir={(sedeId) => void ejecutar(() => alElegirSede(sedeId))}
        />
      ) : (
        <>
          <h1>Falta asignarte una sede</h1>
          <p className="nota aviso">
            No tienes ninguna sede asignada en {sesion.empresa}. Pídesela al dueño o al director
            técnico y vuelve a ingresar.
          </p>
        </>
      )}
      {mensaje && (
        <p className="nota error" role="alert">
          {mensaje}
        </p>
      )}
      <button className="boton enlace" disabled={ocupado} onClick={() => void ejecutar(alSalir)}>
        Salir
      </button>
    </Portada>
  );
}
