import { Etiqueta, Titulo, useDatos, type Tono } from '@boticapro/ui';
import type { ReactNode } from 'react';
import { Falla } from '../Campo';
import { dia, fechaYHora } from '../fechas';
import { TablaBalance, type ProductoControlado } from './Balance';
import { porciento, type Cobertura } from './Genericos';
import { Firmas, Membrete, type Establecimiento } from './Membrete';
import { mesDe } from './Observatorio';
import { porDia, type Hueco, type Registro } from './Temperatura';

interface Datos {
  establecimiento: Establecimiento;
  controlados: { trimestre: string; productos: ProductoControlado[] };
  genericos: Cobertura[];
  temperatura: {
    desde: string;
    hasta: string;
    ambientes: { nombre: string }[];
    registros: number;
    fueraDeRango: Registro[];
    huecos: Hueco[];
  };
  prohibidos: {
    enCatalogo: { nombre: string; motivo: string | null; stock: number }[];
    enListaNacional: number;
    version: number;
  };
  vencimientos: {
    producto: string;
    lote: string;
    vencimiento: string;
    stock: number;
    vencido: boolean;
  }[];
  observatorio: {
    ultimo: { periodo: string; generadoEn: string; productos: number } | null;
    productos: number;
    sinCodigo: string[];
  };
}

function Seccion({
  titulo,
  estado: [tono, texto],
  children,
}: {
  titulo: string;
  estado: [Tono, string];
  children: ReactNode;
}) {
  return (
    <section>
      <h2>
        {titulo} <Etiqueta tono={tono}>{texto}</Etiqueta>
      </h2>
      {children}
    </section>
  );
}

/** Lo que se le entrega a un inspector: solo esta sede, con lo que hay en este momento (RN-CUM-05). */
export function Expediente() {
  const { datos: d, falla, recargar } = useDatos<Datos>('expediente');
  return (
    <>
      <Titulo
        detalle="Lo que pide una inspección, solo de esta sede y con los datos de este momento."
        acciones={
          <>
            <button className="boton" onClick={recargar}>
              Volver a generar
            </button>
            <button className="boton principal" disabled={!d} onClick={() => window.print()}>
              Imprimir en A4
            </button>
          </>
        }
      >
        Expediente de inspección
      </Titulo>
      <Falla mensaje={falla} />
      {!d && !falla && <p className="tenue">Armando el expediente…</p>}
      {d && (
        <article className="hoja">
          <Membrete titulo="Expediente de inspección" de={d.establecimiento} />
          <Seccion
            titulo="1. Libro de controlados"
            estado={
              d.controlados.productos.every((p) => p.saldoFinal === p.existencias)
                ? ['bien', 'Cuadra con el estante']
                : ['mal', 'No cuadra']
            }
          >
            <p>
              Balance del trimestre {d.controlados.trimestre.split('-').reverse().join(' de ')}.
            </p>
            <TablaBalance productos={d.controlados.productos} />
          </Seccion>

          <Seccion
            titulo="2. Stock mínimo de genéricos (30 %)"
            estado={
              d.genericos.some((g) => g.faltan > 0) ? ['mal', 'Falta genérico'] : ['bien', 'Cumple']
            }
          >
            {d.genericos.length === 0 ? (
              <p>No se ofrece en marca ningún principio activo del listado.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Principio activo</th>
                    <th className="numero">Marca</th>
                    <th className="numero">Genérico</th>
                    <th className="numero">Cobertura</th>
                    <th className="numero">Faltan</th>
                  </tr>
                </thead>
                <tbody>
                  {d.genericos.map((g) => (
                    <tr key={g.principioActivo}>
                      <td>{g.principioActivo}</td>
                      <td className="numero">{g.marca}</td>
                      <td className="numero">{g.genericos}</td>
                      <td className="numero">{porciento(g.cobertura)}</td>
                      <td className="numero">{g.faltan || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Seccion>

          <Seccion
            titulo="3. Temperatura y humedad"
            estado={
              d.temperatura.huecos.length
                ? ['aviso', 'Con días sin registro']
                : ['bien', 'Completa']
            }
          >
            <p>
              Del {dia(d.temperatura.desde)} al {dia(d.temperatura.hasta)}:{' '}
              {d.temperatura.registros} registros en {d.temperatura.ambientes.length} ambientes.
            </p>
            {d.temperatura.fueraDeRango.length > 0 && (
              <table>
                <thead>
                  <tr>
                    <th>Fuera de rango</th>
                    <th>Ambiente</th>
                    <th className="numero">Medida</th>
                    <th>Acción correctiva</th>
                  </tr>
                </thead>
                <tbody>
                  {d.temperatura.fueraDeRango.map((r) => (
                    <tr key={r.id}>
                      <td>{fechaYHora(r.tomadoEn)}</td>
                      <td>{r.ambiente}</td>
                      <td className="numero">
                        {r.temperatura} °C, {r.humedad} %
                      </td>
                      <td>{r.accionCorrectiva}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {d.temperatura.huecos.length > 0 && (
              <p>
                Días sin registro completo:{' '}
                {porDia(d.temperatura.huecos)
                  .map((h) => dia(h.dia).slice(0, 5))
                  .join(', ')}
                .
              </p>
            )}
          </Seccion>

          <Seccion
            titulo="4. Productos prohibidos"
            estado={
              d.prohibidos.enCatalogo.some((p) => p.stock > 0)
                ? ['mal', 'Hay que retirarlos']
                : ['bien', 'Ninguno en venta']
            }
          >
            <p>
              El sistema bloquea {d.prohibidos.enListaNacional}{' '}
              {d.prohibidos.enListaNacional === 1 ? 'producto' : 'productos'} de la lista nacional,
              versión {d.prohibidos.version}.
            </p>
            {d.prohibidos.enCatalogo.map((p) => (
              <p key={p.nombre}>
                <b>{p.nombre}</b>: {p.stock} unidades por retirar. {p.motivo}
              </p>
            ))}
          </Seccion>

          <Seccion
            titulo="5. Vencimientos"
            estado={
              d.vencimientos.some((v) => v.vencido)
                ? ['aviso', 'Vencidos separados']
                : ['bien', 'Sin vencidos']
            }
          >
            {d.vencimientos.length === 0 ? (
              <p>Ningún lote vencido ni por vencer.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Lote</th>
                    <th>Vencimiento</th>
                    <th className="numero">Unidades</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {d.vencimientos.map((v) => (
                    <tr key={v.producto + v.lote}>
                      <td>{v.producto}</td>
                      <td>{v.lote}</td>
                      <td>{dia(v.vencimiento)}</td>
                      <td className="numero">{v.stock}</td>
                      <td>{v.vencido ? 'Vencido, bloqueado' : 'Por vencer'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Seccion>

          <Seccion
            titulo="6. Observatorio de precios"
            estado={d.observatorio.ultimo ? ['bien', 'Generado'] : ['aviso', 'Pendiente']}
          >
            <p>
              {d.observatorio.ultimo
                ? `Último archivo: ${mesDe(d.observatorio.ultimo.periodo)}, generado el ${fechaYHora(d.observatorio.ultimo.generadoEn)} con ${d.observatorio.ultimo.productos} productos.`
                : 'Todavía no se generó ningún archivo en esta sede.'}
              {d.observatorio.sinCodigo.length > 0 &&
                ` Falta el código de: ${d.observatorio.sinCodigo.join(', ')}.`}
            </p>
          </Seccion>
          <Firmas de={d.establecimiento} />
        </article>
      )}
    </>
  );
}
