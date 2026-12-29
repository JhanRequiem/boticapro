import {
  Aviso,
  Etiqueta,
  Falla,
  Indicadores,
  hoyEnLima,
  mensajeDe,
  pedir,
  Titulo,
  useAccion,
} from '@boticapro/ui';
import { useState } from 'react';
import { descargar } from '../hoja/escribir';
import { aCantidad, aFecha, aNumero, leerHoja } from '../hoja/leer';

interface Opcion {
  id: string;
  nombre: string;
  laboratorio: string | null;
  prohibido: boolean;
  /** Ya lo vende la botica: tiene su precio. */
  enBotica: boolean;
}
interface Fila {
  fila: number;
  nombre: string;
  registroSanitario: string;
  lote: string;
  vencimiento: string;
  cantidad: string;
  costo: string;
  precio: string;
  seguro: boolean;
  opciones: Opcion[];
  elegido: string;
}

/** Cómo suelen llamarse las columnas en otros sistemas. La primera que calce, gana. */
const COLUMNAS: [campo: CampoLeido, nombres: RegExp][] = [
  ['registroSanitario', /registro|reg\.? ?san/],
  ['lote', /lote/],
  ['vencimiento', /venc|expira|caduc/],
  ['costo', /costo|compra/],
  ['precio', /precio|venta|pvp/],
  ['cantidad', /cant|stock|saldo|exist|unid/],
  ['nombre', /prod|nombre|descrip|art[ií]culo|medic/],
];
type CampoLeido =
  'nombre' | 'registroSanitario' | 'lote' | 'vencimiento' | 'cantidad' | 'costo' | 'precio';
const OBLIGATORIAS: Partial<Record<CampoLeido, string>> = {
  nombre: 'producto',
  lote: 'lote',
  vencimiento: 'vencimiento',
  cantidad: 'cantidad',
  costo: 'costo',
};
const POR_ENVIO = 100;

const PLANTILLA = `producto;registro sanitario;lote;vencimiento;cantidad;costo por unidad;precio por unidad
Paracetamol 500 mg;;L-001;31/12/2027;500;0,05;0,20
`;

export function interpretar(filas: string[][]): Omit<Fila, 'seguro' | 'opciones' | 'elegido'>[] {
  const [titulos = [], ...resto] = filas;
  const libres = titulos.map((t) => t.toLowerCase());
  const donde = Object.fromEntries(
    COLUMNAS.map(([campo, patron]) => {
      const i = libres.findIndex((t) => patron.test(t));
      if (i >= 0) libres[i] = '';
      return [campo, i];
    }),
  ) as Record<CampoLeido, number>;
  const faltan = Object.entries(OBLIGATORIAS).filter(([campo]) => donde[campo as CampoLeido] < 0);
  if (faltan.length) {
    throw new Error(
      `No encuentro la columna de ${faltan.map(([, nombre]) => nombre).join(', ')}. La primera fila lleva los títulos`,
    );
  }
  return resto.map((valores, i) => {
    const de = (campo: CampoLeido) => valores[donde[campo]] ?? '';
    return {
      fila: i + 2,
      nombre: de('nombre'),
      registroSanitario: de('registroSanitario'),
      lote: de('lote'),
      vencimiento: aFecha(de('vencimiento')),
      cantidad: aCantidad(de('cantidad')),
      costo: redondear(aNumero(de('costo')), 6),
      precio: redondear(aNumero(de('precio')), 2),
    };
  });
}

/** Una caja de S/ 10 entre 30 deja más decimales de los que se guardan. */
function redondear(numero: string, decimales: number): string {
  const sobran = (numero.split('.')[1]?.length ?? 0) > decimales;
  return sobran ? String(Number(Number(numero).toFixed(decimales))) : numero;
}

const unDia = (vencimiento: string) =>
  vencimiento.length === 7 ? `${vencimiento}-31` : vencimiento;

/**
 * Por qué una fila no puede entrar, con las mismas reglas de la API: una sola frenaría su envío.
 * Un vencimiento no se inventa: se lee en el estante.
 */
function faltaEn(f: Fila): string | null {
  if (!f.lote) return 'Falta el lote';
  if (!/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(f.vencimiento)) {
    return 'Falta el vencimiento';
  }
  if (unDia(f.vencimiento) < hoyEnLima()) return 'Está vencido: sepáralo';
  if (!Number(f.cantidad)) return 'Falta la cantidad';
  if (Number(f.cantidad) < 0) return 'La cantidad es negativa';
  if (!Number.isInteger(Number(f.cantidad))) return 'La cantidad va en unidades enteras';
  if (!f.costo) return 'Falta el costo';
  if (!/^\d{1,8}(\.\d+)?$/.test(f.costo)) return 'Revisa el costo';
  if (f.precio && !(/^\d{1,8}(\.\d+)?$/.test(f.precio) && Number(f.precio) > 0)) {
    return 'Revisa el precio';
  }
  const elegido = f.opciones.find(({ id }) => id === f.elegido);
  return elegido && !elegido.enBotica && !f.precio ? 'Falta el precio' : null;
}

/** El mismo lote en dos filas va en el mismo envío: ahí se suma, y en otro sería una repetición. */
function enTandas(filas: Fila[]): Fila[][] {
  const lotes = Map.groupBy(filas, (f) => `${f.elegido}|${f.lote.toUpperCase()}`);
  const tandas: Fila[][] = [[]];
  for (const lote of lotes.values()) {
    if (tandas.at(-1)!.length + lote.length > POR_ENVIO) tandas.push([]);
    tandas.at(-1)!.push(...lote);
  }
  return tandas.filter(({ length }) => length > 0);
}

export function Migracion() {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  const listas = filas.filter((f) => f.elegido && !faltaEn(f));
  const porElegir = filas.length - listas.length;

  const abrir = (archivo: File | undefined) =>
    ejecutar(async () => {
      if (!archivo) return;
      setAviso(undefined);
      setFilas([]);
      let leidas;
      try {
        leidas = interpretar(await leerHoja(archivo));
      } catch (error) {
        return setMensaje(error instanceof Error ? error.message : mensajeDe(error));
      }
      if (!leidas.length) return setMensaje('Ese archivo no tiene filas debajo de los títulos');
      if (leidas.length > 5000) return setMensaje('Son más de 5000 filas. Divide el archivo');
      const nuevas: Fila[] = [];
      for (let i = 0; i < leidas.length; i += POR_ENVIO) {
        const tanda = leidas.slice(i, i + POR_ENVIO);
        const { filas: vistas } = await pedir<{ filas: { seguro: boolean; opciones: Opcion[] }[] }>(
          'POST',
          'migracion/reconocer',
          { filas: tanda.map(({ nombre, registroSanitario }) => ({ nombre, registroSanitario })) },
        );
        nuevas.push(
          ...tanda.map((fila, n) => {
            const { seguro, opciones } = vistas[n]!;
            const primera = opciones[0];
            return {
              ...fila,
              seguro,
              opciones,
              elegido: seguro && primera && !primera.prohibido ? primera.id : '',
            };
          }),
        );
      }
      setFilas(nuevas);
    });

  const ingresar = () =>
    ejecutar(async () => {
      let quedan = filas;
      let hechas = 0;
      let yaEstaban = 0;
      try {
        for (const tanda of enTandas(listas)) {
          const { ingresadas, repetidas } = await pedir<{ ingresadas: number; repetidas: number }>(
            'POST',
            'migracion/ingresar',
            {
              filas: tanda.map((f) => ({
                fila: f.fila,
                productoMaestroId: f.elegido,
                lote: f.lote,
                vencimiento: f.vencimiento,
                cantidad: Number(f.cantidad),
                costoUnitario: f.costo,
                precio: f.precio,
              })),
            },
          );
          // Lo que ya entró sale de la lista: repetirlo duplicaría el stock.
          quedan = quedan.filter((f) => !tanda.includes(f));
          hechas += ingresadas;
          yaEstaban += repetidas;
        }
      } finally {
        setFilas(quedan);
        if (hechas || yaEstaban) {
          setAviso(
            `${hechas} ${hechas === 1 ? 'lote ingresado' : 'lotes ingresados'}.` +
              (yaEstaban
                ? ` ${yaEstaban} ya ${yaEstaban === 1 ? 'estaba y no se sumó' : 'estaban y no se sumaron'} otra vez.`
                : ''),
          );
        }
      }
    });

  const elegir = (fila: number, elegido: string) =>
    setFilas(filas.map((f) => (f.fila === fila ? { ...f, elegido } : f)));

  return (
    <>
      <Titulo
        detalle="Sube el Excel o CSV de tu sistema anterior. Reconocemos cada producto y tú confirmas los que dejen duda."
        acciones={
          <button
            className="boton"
            onClick={() => descargar('plantilla-inventario.csv', `\ufeff${PLANTILLA}`, 'text/csv')}
          >
            Descargar plantilla
          </button>
        }
      >
        Traer inventario
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <section className="tarjeta ancha">
        <h2>Tu archivo</h2>
        <p className="tenue">
          Necesita producto, lote, vencimiento, cantidad y costo. Las cantidades, el costo y el
          precio van por unidad: por tableta, no por caja.
        </p>
        <div className="campo">
          <label htmlFor="archivo">Archivo Excel (.xlsx) o CSV</label>
          <input
            id="archivo"
            type="file"
            accept=".xlsx,.csv,.txt"
            disabled={ocupado}
            onChange={(e) => {
              void abrir(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <Falla mensaje={mensaje} />
        {ocupado && <p className="tenue">Trabajando…</p>}
      </section>
      {filas.length > 0 && (
        <>
          <Indicadores
            de={[
              { nombre: 'Filas', valor: filas.length },
              { nombre: 'Listas para ingresar', valor: listas.length, tono: 'bien' },
              {
                nombre: 'Por completar',
                valor: porElegir,
                tono: porElegir ? 'aviso' : 'bien',
                nota: 'Las incompletas no entran',
              },
            ]}
          />
          <section className="tarjeta ancha con-desborde">
            <div className="encabezado">
              <h2>Revisa antes de ingresar</h2>
              <button
                className="boton principal"
                disabled={ocupado || !listas.length}
                onClick={() => void ingresar()}
              >
                Ingresar {listas.length} {listas.length === 1 ? 'lote' : 'lotes'}
              </button>
            </div>
            <table>
              <thead>
                <tr>
                  {['Fila', 'En tu archivo', 'En BoticaPro', 'Lote', 'Vence'].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                  {['Cantidad', 'Costo', 'Precio'].map((t) => (
                    <th key={t} className="numero">
                      {t}
                    </th>
                  ))}
                  <th>
                    <span className="oculto">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filas.slice(0, 300).map((f) => (
                  <tr key={f.fila}>
                    <td>{f.fila}</td>
                    <td>{f.nombre}</td>
                    <td>
                      {f.opciones.length === 0 ? (
                        <Etiqueta tono="aviso">No está en el catálogo nacional</Etiqueta>
                      ) : f.seguro && f.elegido ? (
                        <Etiqueta tono="bien">{f.opciones[0]!.nombre}</Etiqueta>
                      ) : (
                        <select
                          aria-label={`Producto de la fila ${f.fila}`}
                          value={f.elegido}
                          onChange={(e) => elegir(f.fila, e.target.value)}
                        >
                          <option value="">Elige cuál es…</option>
                          {f.opciones.map((o) => (
                            <option key={o.id} value={o.id} disabled={o.prohibido}>
                              {o.nombre}
                              {o.laboratorio && ` · ${o.laboratorio}`}
                              {o.prohibido && ' (prohibido)'}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>{f.lote}</td>
                    <td>
                      {f.vencimiento.split('-').reverse().join('/')}
                      {faltaEn(f) && <Etiqueta tono="mal">{faltaEn(f)}</Etiqueta>}
                    </td>
                    <td className="numero">{f.cantidad}</td>
                    <td className="numero">{f.costo}</td>
                    <td className="numero">{f.precio || '—'}</td>
                    <td>
                      <button
                        className="boton chico"
                        aria-label={`Quitar la fila ${f.fila}`}
                        onClick={() => setFilas(filas.filter((otra) => otra !== f))}
                      >
                        Quitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filas.length > 300 && (
              <p className="tenue">
                Se muestran las primeras 300. Al ingresar entran todas las listas.
              </p>
            )}
          </section>
        </>
      )}
    </>
  );
}
