import {
  Aviso,
  Campo,
  Etiqueta,
  Falla,
  fechaYHora,
  Indicadores,
  Marcar,
  pedir,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState } from 'react';
import { EditarProducto, type DatosProducto } from './EditarProducto';

interface Producto extends DatosProducto {
  id: string;
  version: number;
}
interface Principio {
  id: string;
  nombre: string;
  enListadoEsencial: boolean;
  productos: number;
}
interface Versiones {
  pendientes: {
    id: string;
    tipo: 'producto' | 'principio';
    referenciaId: string | null;
    datos: DatosProducto & { enListadoEsencial?: boolean };
    creadoEn: string;
    operador: string;
  }[];
  versiones: {
    numero: number;
    publicadoEn: string;
    nota: string;
    cambios: number;
    operador: string | null;
  }[];
}

/** La única fuente de lo regulatorio para todas las boticas (T-10). Nada rige hasta publicarlo. */
export function Catalogo() {
  const [texto, setTexto] = useState('');
  const productos = useDatos<{ productos: Producto[]; hayMas: boolean }>(
    `catalogo/productos?buscar=${encodeURIComponent(texto)}`,
    texto ? 200 : 0,
  );
  const principios = useDatos<{ principios: Principio[] }>('catalogo/principios');
  const versiones = useDatos<Versiones>('catalogo/versiones');
  const [editando, setEditando] = useState<Producto | 'nuevo'>();
  const [nota, setNota] = useState('');
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const pendientes = versiones.datos?.pendientes ?? [];
  const actual = versiones.datos?.versiones[0];
  const enEspera = (id: string) => pendientes.find((p) => p.referenciaId === id);
  const recargar = () => {
    productos.recargar();
    principios.recargar();
    versiones.recargar();
  };

  const publicar = () =>
    void ejecutar(async () => {
      const { version, cambios } = await pedir<{ version: number; cambios: number }>(
        'POST',
        'catalogo/publicar',
        { nota },
      );
      setNota('');
      setAviso(
        `Versión ${version} publicada con ${cambios} ${cambios === 1 ? 'cambio' : 'cambios'}. Ya rige en todas las boticas.`,
      );
      recargar();
    });

  return (
    <>
      <Titulo
        detalle="Lo que cambies aquí espera hasta que lo publiques. Al publicar, rige en todas las boticas a la vez."
        acciones={
          <button className="boton principal" onClick={() => setEditando('nuevo')}>
            Nuevo producto
          </button>
        }
      >
        Catálogo maestro
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={mensaje ?? productos.falla ?? versiones.falla} />
      {actual && (
        <Indicadores
          de={[
            {
              nombre: 'Versión publicada',
              valor: actual.numero,
              nota: fechaYHora(actual.publicadoEn),
            },
            {
              nombre: 'Cambios por publicar',
              valor: pendientes.length,
              tono: pendientes.length ? 'aviso' : undefined,
              nota: pendientes.length ? 'Ninguna botica los ve todavía' : 'Todo publicado',
            },
          ]}
        />
      )}
      {pendientes.length > 0 && (
        <section className="tarjeta ancha">
          <h2>Por publicar</h2>
          <ul className="lista">
            {pendientes.map((p) => (
              <li key={p.id}>
                <span>
                  <b>{p.datos.nombre}</b>
                  <small className="tenue">
                    {p.referenciaId ? 'Cambia' : 'Nuevo'} ·{' '}
                    {p.tipo === 'principio'
                      ? p.datos.enListadoEsencial
                        ? 'entra al listado de genéricos esenciales'
                        : 'sale del listado de genéricos esenciales'
                      : p.datos.prohibido
                        ? `prohibido: ${p.datos.motivoProhibicion}`
                        : 'producto'}{' '}
                    · {p.operador}
                  </small>
                </span>
                <button
                  className="boton chico"
                  disabled={ocupado}
                  onClick={() =>
                    void ejecutar(async () => {
                      await pedir('POST', `catalogo/cambios/${p.id}/descartar`);
                      recargar();
                    })
                  }
                >
                  Descartar
                </button>
              </li>
            ))}
          </ul>
          <div className="con-accion">
            <Campo
              etiqueta="Qué cambia y por qué norma"
              value={nota}
              alCambiar={setNota}
              placeholder="RM 734-2025: se retiran…"
            />
            <button
              className="boton principal"
              disabled={ocupado || !nota.trim()}
              onClick={publicar}
            >
              Publicar versión {(actual?.numero ?? 0) + 1}
            </button>
          </div>
        </section>
      )}
      <Campo
        etiqueta="Buscar por nombre, principio activo, laboratorio, registro o código"
        type="search"
        value={texto}
        alCambiar={setTexto}
      />
      <Tabla
        titulo="Productos"
        filas={productos.datos?.productos}
        clave={(p) => p.id}
        vacio="Ningún producto coincide."
        columnas={[
          {
            titulo: 'Producto',
            celda: (p) => (
              <>
                <b>{p.nombre}</b>
                <small className="tenue">
                  {[p.principioActivo, p.laboratorio, p.registroSanitario]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </>
            ),
          },
          {
            titulo: 'Venta',
            celda: (p) =>
              p.prohibido ? (
                <Etiqueta tono="mal">Prohibido</Etiqueta>
              ) : p.condicionVenta === 'receta_especial' ? (
                <Etiqueta tono="aviso">Controlado {p.listaFiscalizacion}</Etiqueta>
              ) : p.condicionVenta === 'receta' ? (
                'Con receta'
              ) : (
                'Sin receta'
              ),
          },
          { titulo: 'IGV', celda: (p) => p.afectacionIgv },
          {
            titulo: 'Observatorio',
            celda: (p) => p.codigoOppf ?? <span className="tenue">Falta</span>,
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (p) => (
              <span className="fila-acciones">
                {enEspera(p.id) && <Etiqueta tono="aviso">Por publicar</Etiqueta>}
                <button
                  className="boton chico"
                  aria-label={`Editar ${p.nombre}`}
                  onClick={() => setEditando(p)}
                >
                  Editar
                </button>
              </span>
            ),
          },
        ]}
      />
      {productos.datos?.hayMas && <p className="tenue">Hay más. Busca para acortar la lista.</p>}
      <Tabla
        titulo="Principios activos"
        filas={principios.datos?.principios}
        clave={(p) => p.id}
        vacio="Todavía no hay principios activos."
        columnas={[
          { titulo: 'Nombre (DCI)', celda: (p) => <b>{p.nombre}</b> },
          { titulo: 'Productos', numero: true, celda: (p) => p.productos },
          {
            titulo: 'Listado de genéricos esenciales (30 %)',
            celda: (p) => {
              const espera = enEspera(p.id);
              return (
                <Marcar
                  marcado={espera?.datos.enListadoEsencial ?? p.enListadoEsencial}
                  alCambiar={(enListadoEsencial) =>
                    void ejecutar(async () => {
                      await pedir('POST', 'catalogo/cambios', {
                        tipo: 'principio',
                        referenciaId: p.id,
                        datos: { nombre: p.nombre, enListadoEsencial },
                      });
                      recargar();
                    })
                  }
                >
                  {espera ? 'Por publicar' : p.enListadoEsencial ? 'Está' : 'No está'}
                </Marcar>
              );
            },
          },
        ]}
      />
      <Tabla
        titulo="Versiones publicadas"
        filas={versiones.datos?.versiones}
        clave={(v) => String(v.numero)}
        vacio=""
        columnas={[
          { titulo: 'Versión', celda: (v) => <b>{v.numero}</b> },
          {
            titulo: 'Publicada',
            celda: (v) => (
              <>
                {fechaYHora(v.publicadoEn)}
                <small className="tenue">{v.operador}</small>
              </>
            ),
          },
          { titulo: 'Qué cambió', celda: (v) => v.nota },
          { titulo: 'Cambios', numero: true, celda: (v) => v.cambios },
        ]}
      />
      {editando && (
        <EditarProducto
          producto={editando === 'nuevo' ? undefined : (enEspera(editando.id)?.datos ?? editando)}
          referenciaId={editando === 'nuevo' ? undefined : editando.id}
          alCerrar={() => setEditando(undefined)}
          alGuardar={(nombre) => {
            setEditando(undefined);
            setAviso(`${nombre} espera a que publiques la versión.`);
            recargar();
          }}
        />
      )}
    </>
  );
}
