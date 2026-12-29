import { Etiqueta, Falla, soles, Tabla, Titulo, useDatos } from '@boticapro/ui';

interface Plan {
  codigo: string;
  nombre: string;
  precio: string;
  porSede: boolean;
  minSedes: number;
  maxSedes: number | null;
  maxUsuarios: number | null;
  modulos: string[];
  cuentas: number;
}
const MODULOS: Record<string, string> = {
  pos: 'Punto de venta',
  comprobantes: 'Comprobantes',
  inventario: 'Inventario por lote',
  encargos: 'Encargos',
  clientes: 'Clientes',
  caja: 'Caja y arqueo',
  proveedores: 'Proveedores',
  compras: 'Compras',
  cuentaspagar: 'Cuentas por pagar',
  controlados: 'Controlados',
  observatorio: 'Observatorio de precios',
  genericos: 'Genéricos (30 %)',
  temperatura: 'Temperatura',
  expediente: 'Expediente de inspección',
  panel: 'Panel del dueño',
  reportes: 'Reportes',
  crm: 'Campañas a clientes',
  traslados: 'Traslados entre sedes',
};

export function Planes() {
  const { datos, falla } = useDatos<{ planes: Plan[] }>('planes');
  const planes = datos?.planes ?? [];
  return (
    <>
      <Titulo detalle="Los límites y los módulos se revisan en cada operación, no solo al contratar.">
        Planes y módulos
      </Titulo>
      <Falla mensaje={falla} />
      <div className="planes">
        {planes.map((p) => (
          <article key={p.codigo} className="tarjeta">
            <b>{p.nombre}</b>
            <strong>
              {soles(p.precio)} al mes{p.porSede && ' por sede'}
            </strong>
            <small className="tenue">
              {p.maxSedes ? `${p.maxSedes} sede` : `Desde ${p.minSedes} sedes`} ·{' '}
              {p.maxUsuarios ? `hasta ${p.maxUsuarios} usuarios` : 'usuarios sin tope'}
            </small>
            <Etiqueta tono="bien">
              {p.cuentas} {p.cuentas === 1 ? 'cuenta' : 'cuentas'}
            </Etiqueta>
          </article>
        ))}
      </div>
      <Tabla
        titulo="Módulos por plan"
        filas={Object.entries(MODULOS)}
        clave={([codigo]) => codigo}
        vacio=""
        columnas={[
          { titulo: 'Módulo', celda: ([, nombre]) => nombre },
          ...planes.map((p) => ({
            titulo: p.nombre,
            celda: ([codigo]: [string, string]) =>
              p.modulos.includes(codigo) ? (
                <Etiqueta tono="bien">Sí</Etiqueta>
              ) : (
                <Etiqueta>No</Etiqueta>
              ),
          })),
        ]}
      />
      <p className="tenue">
        Los precios son los del plan comercial. Falta decidir si se publican con IGV incluido
        (D-08).
      </p>
    </>
  );
}
