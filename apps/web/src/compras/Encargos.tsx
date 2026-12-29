import {
  Aviso,
  Elegir,
  Etiqueta,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  type Tono,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { BuscarProducto, type Producto } from '../BuscarProducto';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { fechaYHora } from '../fechas';
import { useAccion } from '../useAccion';

type Estado = 'pendiente' | 'en_orden' | 'llego' | 'avisado' | 'entregado' | 'cancelado';
interface Encargo {
  id: string;
  numero: string;
  producto: string;
  unidades: number;
  estado: Estado;
  creadoEn: string;
  cliente_nombre: string | null;
  telefono: string | null;
  orden: string | null;
  whatsapp: string | null;
}
const ESTADOS: Record<Estado, [string, Tono?]> = {
  pendiente: ['Por pedir', 'aviso'],
  en_orden: ['Pedido'],
  llego: ['Llegó: avisar', 'mal'],
  avisado: ['Avisado', 'bien'],
  entregado: ['Entregado', 'bien'],
  cancelado: ['Cancelado'],
};

export function Encargos() {
  const { datos, falla, recargar } = useDatos<{ encargos: Encargo[] }>('encargos');
  const { ocupado, mensaje, ejecutar } = useAccion();
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const lista = datos?.encargos;
  const cuantos = (...estados: Estado[]) => lista?.filter((e) => estados.includes(e.estado)).length;
  const pasar = (encargo: Encargo, estado: Estado) =>
    void ejecutar(async () => {
      await pedir('POST', `encargos/${encargo.id}/estado`, { estado });
      recargar();
    });

  return (
    <>
      <Titulo
        detalle="Lo que un cliente pidió y no había. Entra solo a la próxima orden de compra, y al recibirla te avisa a quién llamar."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Nuevo encargo
          </button>
        }
      >
        Encargos
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      <Indicadores
        de={[
          { nombre: 'Por pedir', valor: cuantos('pendiente') },
          { nombre: 'Pedidos', valor: cuantos('en_orden') },
          {
            nombre: 'Llegaron: avisar',
            valor: cuantos('llego'),
            tono: cuantos('llego') ? 'mal' : undefined,
          },
          { nombre: 'Avisados, por recoger', valor: cuantos('avisado') },
        ]}
      />
      <Tabla
        filas={lista}
        clave={(e) => e.id}
        vacio="No hay encargos."
        columnas={[
          {
            titulo: 'Encargo',
            celda: (e) => (
              <>
                <b>{e.numero}</b>
                <small className="tenue">{fechaYHora(e.creadoEn)}</small>
              </>
            ),
          },
          {
            titulo: 'Cliente',
            celda: (e) => (
              <>
                {e.cliente_nombre ?? 'Sin registrar'}
                <small className="tenue">{e.telefono ?? 'Sin teléfono'}</small>
              </>
            ),
          },
          { titulo: 'Producto', celda: (e) => e.producto },
          { titulo: 'Unidades', numero: true, celda: (e) => e.unidades },
          {
            titulo: 'Estado',
            celda: (e) => (
              <>
                <Etiqueta tono={ESTADOS[e.estado][1]}>{ESTADOS[e.estado][0]}</Etiqueta>
                {e.orden && <small className="tenue">{e.orden}</small>}
              </>
            ),
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            celda: (e) => (
              <div className="fila-acciones">
                {(e.estado === 'pendiente' || e.estado === 'en_orden') && (
                  <button
                    className="boton chico"
                    disabled={ocupado}
                    onClick={() => pasar(e, 'llego')}
                  >
                    Ya llegó
                  </button>
                )}
                {e.whatsapp && (
                  <a
                    className="boton chico"
                    href={e.whatsapp}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => e.estado === 'llego' && pasar(e, 'avisado')}
                  >
                    WhatsApp
                  </a>
                )}
                {e.estado === 'llego' && !e.whatsapp && (
                  <button
                    className="boton chico"
                    disabled={ocupado}
                    onClick={() => pasar(e, 'avisado')}
                  >
                    Ya le avisé
                  </button>
                )}
                {(e.estado === 'llego' || e.estado === 'avisado') && (
                  <button
                    className="boton chico"
                    disabled={ocupado}
                    onClick={() => pasar(e, 'entregado')}
                  >
                    Entregado
                  </button>
                )}
                {e.estado !== 'entregado' && e.estado !== 'cancelado' && (
                  <button
                    className="boton chico"
                    aria-label={`Cancelar ${e.numero}`}
                    disabled={ocupado}
                    onClick={() => pasar(e, 'cancelado')}
                  >
                    Cancelar
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />
      {creando && (
        <NuevoEncargo
          alCerrar={() => setCreando(false)}
          alCrear={(numero) => {
            setCreando(false);
            setAviso(`Encargo ${numero} registrado.`);
            recargar();
          }}
        />
      )}
    </>
  );
}

function NuevoEncargo({
  alCerrar,
  alCrear,
}: {
  alCerrar: () => void;
  alCrear: (numero: string) => void;
}) {
  const [producto, setProducto] = useState<Producto>();
  const [presentacion, setPresentacion] = useState('');
  const [cantidad, setCantidad] = useState('1');
  const [telefono, setTelefono] = useState('');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  const factor = producto?.presentaciones.find((p) => p.id === presentacion)?.factor ?? 1;
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!producto) return setMensaje('Busca el producto y elígelo de la lista');
    void ejecutar(async () => {
      const { numero } = await pedir<{ numero: string }>('POST', 'encargos', {
        productoId: producto.id,
        unidades: Number(cantidad) * factor,
        telefono,
      });
      alCrear(numero);
    });
  }
  return (
    <Dialogo titulo="Nuevo encargo" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <BuscarProducto
          elegido={producto}
          alElegir={(p) => {
            setProducto(p);
            setPresentacion(p?.presentaciones[0]?.id ?? '');
          }}
        />
        <div className="dos-columnas">
          {producto && (
            <Elegir
              etiqueta="Presentación"
              value={presentacion}
              alCambiar={setPresentacion}
              opciones={producto.presentaciones.map((p) => ({ valor: p.id, nombre: p.nombre }))}
            />
          )}
          <Campo etiqueta="Cantidad" inputMode="numeric" value={cantidad} alCambiar={setCantidad} />
          <Campo
            etiqueta="Teléfono del cliente"
            inputMode="tel"
            value={telefono}
            alCambiar={setTelefono}
          />
        </div>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Registrar encargo
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
