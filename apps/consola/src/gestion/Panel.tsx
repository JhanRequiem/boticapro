import {
  aTexto,
  Barras,
  centimos,
  Etiqueta,
  Falla,
  Indicadores,
  soles,
  Titulo,
  useDatos,
} from '@boticapro/ui';
import { dePago, type Cuenta } from './tipos';

interface Datos {
  cuentas: Cuenta[];
  historia: { periodo: string; monto: string }[];
  embudo: Record<'visitas' | 'leads' | 'demos' | 'pruebas' | 'clientes', number>;
}
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

export function Panel({ alVerCuentas }: { alVerCuentas: () => void }) {
  const { datos, falla } = useDatos<Datos>('panel');
  const pagan = datos?.cuentas.filter(dePago) ?? [];
  const suma = (lista: Cuenta[]) => lista.reduce((total, c) => total + centimos(c.mensual)!, 0);
  const sedes = pagan.reduce((total, c) => total + c.uso.sedes, 0);
  const cuantas = (estado: string) => datos?.cuentas.filter((c) => c.estado === estado).length ?? 0;
  const atencion = datos?.cuentas.filter(({ senales }) => senales.length) ?? [];
  return (
    <>
      <Titulo detalle="El ingreso recurrente, las cuentas y lo que necesita atención.">
        Panel del negocio
      </Titulo>
      <Falla mensaje={falla} />
      {datos && (
        <>
          <Indicadores
            de={[
              {
                nombre: 'Ingreso recurrente',
                valor: soles(aTexto(suma(pagan))),
                nota: `Al mes, de ${pagan.length} ${pagan.length === 1 ? 'cuenta' : 'cuentas'}`,
                tono: 'bien',
              },
              {
                nombre: 'Ingreso por sede',
                valor: sedes ? soles(aTexto(Math.round(suma(pagan) / sedes))) : '—',
                nota: `${sedes} sedes`,
              },
              { nombre: 'En prueba', valor: cuantas('prueba') },
              {
                nombre: 'Por recuperar',
                valor: soles(aTexto(suma(datos.cuentas.filter((c) => c.estado === 'morosa')))),
                nota: `${cuantas('morosa')} morosas · ${cuantas('suspendida')} suspendidas`,
                tono: cuantas('morosa') + cuantas('suspendida') ? 'mal' : undefined,
              },
            ]}
          />
          <div className="dos-columnas">
            <section className="tarjeta ancha">
              <h2>Cobrado por mes</h2>
              {datos.historia.length ? (
                <Barras
                  de={datos.historia.map(({ periodo, monto }) => ({
                    nombre: `${MESES[Number(periodo.slice(4)) - 1]} ${periodo.slice(0, 4)}`,
                    valor: Number(monto),
                    texto: soles(monto),
                  }))}
                />
              ) : (
                <p className="tenue">Todavía no se cobró ningún mes.</p>
              )}
            </section>
            <section className="tarjeta ancha">
              <h2>Del sitio al cliente, 30 días</h2>
              <Barras
                de={(
                  [
                    ['Visitas', 'visitas'],
                    ['Contactos', 'leads'],
                    ['Con demo', 'demos'],
                    ['En prueba', 'pruebas'],
                    ['Clientes', 'clientes'],
                  ] as const
                ).map(([nombre, campo]) => ({
                  nombre,
                  valor: datos.embudo[campo],
                  texto: String(datos.embudo[campo]),
                }))}
              />
            </section>
          </div>
          <section className="tarjeta ancha">
            <h2>Lo que exige atención</h2>
            {atencion.length === 0 ? (
              <p className="tenue">Ninguna cuenta necesita atención.</p>
            ) : (
              <ul className="lista">
                {atencion.map((c) => (
                  <li key={c.tenantId}>
                    <span>
                      <b>{c.uso.nombre}</b>
                      <br />
                      {c.senales.map((senal) => (
                        <Etiqueta key={senal} tono="aviso">
                          {senal}
                        </Etiqueta>
                      ))}
                    </span>
                    <button
                      className="boton chico"
                      aria-label={`Ver cuentas: ${c.uso.nombre}`}
                      onClick={alVerCuentas}
                    >
                      Ver
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
