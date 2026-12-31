import {
  Aviso,
  Etiqueta,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  coincide,
  Elegir,
  Filtros,
  Seccion,
  useFiltros,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { BuscarProducto, type Producto } from '../BuscarProducto';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { aTexto, centimos, soles } from '../dinero';
import { fechaYHora } from '../fechas';
import { costo } from '../inventario/costo';
import { useAccion } from '../useAccion';

export interface Proveedor {
  id: string;
  ruc: string;
  razonSocial: string;
  diasCredito: number;
  telefono: string | null;
  deuda: string;
  ultimaCompra: string | null;
}

export function Proveedores() {
  const { datos, falla, recargar } = useDatos<{ proveedores: Proveedor[] }>('proveedores');
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const lista = datos?.proveedores;
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', deuda: '' });
  const conDeuda = (p: Proveedor) => centimos(p.deuda)! > 0;
  const visibles = lista?.filter(
    (p) =>
      (!filtros.deuda || conDeuda(p) === (filtros.deuda === 'si')) &&
      coincide(filtros.buscar, p.razonSocial, p.ruc, p.telefono),
  );
  const deuda = lista?.reduce((suma, p) => suma + centimos(p.deuda)!, 0) ?? 0;

  return (
    <>
      <Titulo
        detalle="Las droguerías a las que compras, su crédito, lo que se les debe y a cómo venden."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Nuevo proveedor
          </button>
        }
      >
        Proveedores
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      <Indicadores
        de={[
          {
            nombre: 'Proveedores',
            valor: lista?.length,
            nota: 'Droguerías registradas',
            icono: 'proveedores',
          },
          {
            nombre: 'Deuda total',
            valor: lista && soles(aTexto(deuda)),
            nota: 'Lo que falta pagarles',
            icono: 'dinero',
            tono: deuda ? 'aviso' : undefined,
            ver: deuda
              ? {
                  texto: 'Ver a quién se le debe',
                  activo: filtros.deuda === 'si',
                  alPulsar: () => poner({ deuda: filtros.deuda === 'si' ? '' : 'si' }),
                }
              : undefined,
          },
        ]}
      />
      <Filtros
        etiqueta="Nombre, RUC o teléfono"
        ejemplo="Ej. droguería o 20100"
        texto={filtros.buscar}
        alBuscar={(buscar) => poner({ buscar })}
        hallados={[visibles?.length, 'proveedor', 'proveedores']}
        hay={hay}
        alLimpiar={limpiar}
      >
        <Elegir
          etiqueta="Deuda"
          vacia="Todos"
          value={filtros.deuda}
          alCambiar={(deuda) => poner({ deuda })}
          opciones={[
            { valor: 'si', nombre: 'Se les debe' },
            { valor: 'no', nombre: 'Sin deuda' },
          ]}
        />
      </Filtros>
      <Tabla
        titulo="Droguerías"
        filas={visibles}
        clave={(p) => p.id}
        vacio={
          hay
            ? 'Ningún proveedor coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay proveedores.'
        }
        columnas={[
          {
            titulo: 'Proveedor',
            celda: (p) => (
              <>
                <b>{p.razonSocial}</b>
                <small className="tenue">RUC {p.ruc}</small>
              </>
            ),
          },
          { titulo: 'Teléfono', celda: (p) => p.telefono ?? '—' },
          {
            titulo: 'Crédito',
            celda: (p) => (p.diasCredito ? `${p.diasCredito} días` : 'Al contado'),
          },
          { titulo: 'Deuda', numero: true, celda: (p) => soles(p.deuda) },
          {
            titulo: 'Última compra',
            celda: (p) => (p.ultimaCompra ? fechaYHora(p.ultimaCompra) : 'Ninguna'),
          },
        ]}
      />
      <Comparador />
      {creando && (
        <NuevoProveedor
          alCerrar={() => setCreando(false)}
          alCrear={(nombre) => {
            setCreando(false);
            setAviso(`${nombre} quedó registrado.`);
            recargar();
          }}
        />
      )}
    </>
  );
}

function Comparador() {
  const [producto, setProducto] = useState<Producto>();
  const { datos, falla } = useDatos<{
    precios: { proveedorId: string; proveedor: string; costoUnitario: string; fecha: string }[];
  }>(producto ? `productos/${producto.id}/precios-de-compra` : null);
  return (
    <section className="tarjeta ancha">
      <h2>Comparar precio de compra</h2>
      <p className="tenue">
        Lo último que cobró cada droguería, por unidad. Sale de lo que recibiste.
      </p>
      <BuscarProducto elegido={producto} alElegir={setProducto} />
      <Falla mensaje={falla} />
      {datos?.precios.length === 0 && (
        <p className="tenue">Todavía no recibiste ese producto de ninguna droguería.</p>
      )}
      <ul className="lista">
        {datos?.precios.map((p, i) => (
          <li key={p.proveedorId}>
            <span>
              <b>{p.proveedor}</b> <small className="tenue">{fechaYHora(p.fecha)}</small>
            </span>
            <span>
              {i === 0 && datos.precios.length > 1 && <Etiqueta tono="bien">El mejor</Etiqueta>}{' '}
              {costo(p.costoUnitario)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NuevoProveedor({
  ruc: rucInicial = '',
  alCerrar,
  alCrear,
}: {
  ruc?: string;
  alCerrar: () => void;
  alCrear: (nombre: string) => void;
}) {
  const [d, setD] = useState({ ruc: rucInicial, razonSocial: '', diasCredito: '', telefono: '' });
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (campo: keyof typeof d) => (valor: string) => setD({ ...d, [campo]: valor });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'proveedores', {
        ruc: d.ruc.trim(),
        razonSocial: d.razonSocial,
        telefono: d.telefono,
        diasCredito: d.diasCredito.trim() ? Number(d.diasCredito) : 0,
      });
      alCrear(d.razonSocial.trim());
    });
  }
  return (
    <Dialogo
      titulo="Nuevo proveedor"
      detalle="La droguería o el laboratorio al que le compras."
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <Seccion titulo="Datos de la empresa">
          <Campo
            etiqueta="RUC"
            obligatorio
            placeholder="11 dígitos"
            inputMode="numeric"
            maxLength={11}
            value={d.ruc}
            alCambiar={cambiar('ruc')}
          />
          <Campo
            etiqueta="Razón social"
            obligatorio
            value={d.razonSocial}
            alCambiar={cambiar('razonSocial')}
          />
        </Seccion>
        <Seccion titulo="Crédito y contacto">
          <div className="dos-columnas">
            <Campo
              etiqueta="Días de crédito"
              inputMode="numeric"
              nota="Vacío si se paga al contado."
              value={d.diasCredito}
              alCambiar={cambiar('diasCredito')}
            />
            <Campo
              etiqueta="Teléfono"
              inputMode="tel"
              value={d.telefono}
              alCambiar={cambiar('telefono')}
            />
          </div>
        </Seccion>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Guardar
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
