import { Marco, useDatos, useVista } from '@boticapro/ui';
import { useEffect, type ReactNode } from 'react';
import { Caja } from './caja/Caja';
import { Clientes } from './clientes/Clientes';
import { Crm } from './clientes/Crm';
import { Compras } from './compras/Compras';
import { CuentasPorPagar } from './compras/CuentasPorPagar';
import { Encargos } from './compras/Encargos';
import { Proveedores } from './compras/Proveedores';
import { Comprobantes } from './comprobantes/Comprobantes';
import { Controlados } from './cumplimiento/Controlados';
import { Expediente } from './cumplimiento/Expediente';
import { Genericos } from './cumplimiento/Genericos';
import { Observatorio } from './cumplimiento/Observatorio';
import { Temperatura } from './cumplimiento/Temperatura';
import { Ayuda } from './cuenta/Ayuda';
import { Configuracion } from './cuenta/Configuracion';
import { Franja } from './cuenta/Franja';
import { Migracion } from './cuenta/Migracion';
import { Suscripcion } from './cuenta/Suscripcion';
import { Usuarios } from './cuenta/Usuarios';
import { Panel } from './gestion/Panel';
import { Reportes } from './gestion/Reportes';
import { Hoy } from './Hoy';
import logo from './img/logo-blanco.png';
import { Inventario } from './inventario/Inventario';
import { Productos } from './inventario/Productos';
import { Traslados } from './inventario/Traslados';
import { puedeAdministrar, puedeVerInventario, ROLES } from './permisos';
import type { Sesion } from './sesion';
import { useAccion } from './useAccion';
import { useVenta } from './venta/useVenta';
import { Venta } from './venta/PuntoDeVenta';
import { vistasDe } from './vistas';

interface Props {
  sesion: Sesion;
  alElegirSede: (sedeId: string, ventaEnCurso?: boolean) => Promise<void>;
  alSalir: () => Promise<void>;
  /** Vuelve a leer la sesión: cambió el plan o el estado de la cuenta. */
  alRecargar: () => Promise<void>;
}

export function Inicio({ sesion, alElegirSede, alSalir, alRecargar }: Props) {
  const { usuario, empresa, sedes, sedeId } = sesion;
  const { rol } = usuario;
  const { ocupado, mensaje, ejecutar } = useAccion();
  const sede = sedes.find(({ id }) => id === sedeId)?.nombre;
  const grupos = vistasDe(sesion);
  const [vista, ir] = useVista(grupos.flatMap(({ vistas }) => vistas.map(({ id }) => id)));
  // Vive aquí para no perderla al mirar otra pantalla.
  const venta = useVenta();
  const ventaEnCurso = venta.lineas.length > 0;

  useEffect(() => {
    const alPulsar = (evento: KeyboardEvent) => {
      if (evento.key !== 'F4' || evento.altKey) return; // Alt + F4 cierra el navegador
      evento.preventDefault();
      if (puedeVerInventario(rol) && !document.querySelector('dialog[open]')) ir('inventario');
    };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  });

  // Los avisos del menú: se vuelven a contar al cambiar de pantalla o de sede.
  const { datos: porResolver, recargar } = useDatos<Record<string, number>>('inicio/pendientes');
  useEffect(recargar, [recargar, vista, sedeId]);

  // «QF. Rosa Mendoza» → Rosa, Mendoza
  const nombres = usuario.nombre.replace(/^QF\.\s*/, '').split(/\s+/);

  const pantallas: Record<string, () => ReactNode> = {
    inicio: () => <Hoy nombre={nombres[0]!} empresa={empresa} rol={rol} alIr={ir} />,
    venta: () => <Venta rol={rol} sedeId={sedeId!} venta={venta} />,
    comprobantes: () => <Comprobantes />,
    caja: () => <Caja rol={rol} ventaEnCurso={ventaEnCurso} />,
    inventario: () => <Inventario rol={rol} />,
    productos: () => <Productos />,
    traslados: () => <Traslados rol={rol} />,
    encargos: () => <Encargos />,
    clientes: () => <Clientes rol={rol} />,
    crm: () => <Crm />,
    panel: () => <Panel rol={rol} variasSedes={sedes.length > 1} />,
    reportes: () => <Reportes rol={rol} variasSedes={sedes.length > 1} />,
    compras: () => <Compras />,
    proveedores: () => <Proveedores />,
    cuentaspagar: () => <CuentasPorPagar />,
    controlados: () => <Controlados rol={rol} />,
    observatorio: () => <Observatorio />,
    genericos: () => <Genericos alPedir={() => ir('compras')} />,
    temperatura: () => <Temperatura rol={rol} />,
    expediente: () => <Expediente />,
    migracion: () => <Migracion />,
    usuarios: () => <Usuarios yo={usuario.id} />,
    config: () => <Configuracion />,
    suscripcion: () => <Suscripcion alCambiar={alRecargar} />,
    ayuda: () => <Ayuda />,
  };

  return (
    <Marco
      logo={logo}
      grupos={grupos.map(({ nombre, vistas }) => ({
        nombre,
        vistas: vistas.map(({ id, nombre: cual, icono }) => ({
          id,
          nombre: cual,
          icono,
          senal:
            id === 'venta' && ventaEnCurso && vista !== 'venta' ? (
              <span className="etiqueta aviso">En curso</span>
            ) : (
              !!porResolver?.[id] && (
                <span className="cuantos">
                  {porResolver[id]} <span className="oculto">por resolver</span>
                </span>
              )
            ),
        })),
      }))}
      vista={vista}
      alElegir={ir}
      franja={
        <Franja
          sesion={sesion}
          alPagar={puedeAdministrar(rol) ? () => ir('suscripcion') : undefined}
        />
      }
      cabecera={
        <>
          {sedes.length > 1 ? (
            <select
              aria-label="Sede activa"
              value={sedeId ?? ''}
              disabled={ocupado}
              onChange={(e) => void ejecutar(() => alElegirSede(e.target.value, ventaEnCurso))}
            >
              {sedes.map(({ id, nombre }) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
          ) : (
            <b className="sede-unica">{sede}</b>
          )}
          <div className="quien">
            <div>
              <b>{usuario.nombre}</b>
              <span>{ROLES[rol] ?? rol}</span>
            </div>
            <span className="iniciales" aria-hidden="true">
              {nombres
                .slice(0, 2)
                .map((nombre) => nombre[0])
                .join('')}
            </span>
            <button className="boton" disabled={ocupado} onClick={() => void ejecutar(alSalir)}>
              Salir
            </button>
          </div>
        </>
      }
    >
      {/* La sede en la clave: al cambiarla, cada pantalla vuelve a leer lo suyo. */}
      <main className="vista" key={sedeId}>
        {mensaje && (
          <p className="nota error" role="alert">
            {mensaje}
          </p>
        )}
        {pantallas[vista]!()}
      </main>
    </Marco>
  );
}
