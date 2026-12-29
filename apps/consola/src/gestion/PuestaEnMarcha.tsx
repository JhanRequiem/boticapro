import { Etiqueta, Falla, Indicadores, Titulo, useDatos } from '@boticapro/ui';
import { diasDesde, HITOS, type Cuenta } from './tipos';

/** Hitos reales de cada cuenta: nadie los marca a mano (doc 08). */
export function PuestaEnMarcha() {
  const { datos, falla } = useDatos<{ cuentas: Cuenta[] }>('cuentas');
  const filas = (datos?.cuentas ?? [])
    .filter(({ estado }) => estado !== 'cancelada')
    .map((c) => {
      const hechos = HITOS.filter(([hito]) => c.uso.hitos[hito]).length;
      const opera = !!c.uso.hitos.comprobante;
      return { c, hechos, opera, trabada: !opera && diasDesde(c.altaEn) >= 3 };
    })
    .sort((a, b) => a.hechos - b.hechos);
  return (
    <>
      <Titulo detalle="Una botica queda cuando carga su inventario con lotes y emite su primer comprobante, no cuando firma.">
        Puesta en marcha
      </Titulo>
      <Falla mensaje={falla} />
      {datos && (
        <Indicadores
          de={[
            { nombre: 'En implementación', valor: filas.filter(({ opera }) => !opera).length },
            {
              nombre: 'Trabadas',
              valor: filas.filter(({ trabada }) => trabada).length,
              nota: 'Tres días o más sin emitir',
              tono: filas.some(({ trabada }) => trabada) ? 'mal' : 'bien',
            },
            { nombre: 'Operando', valor: filas.filter(({ opera }) => opera).length, tono: 'bien' },
          ]}
        />
      )}
      {filas.map(({ c, hechos, opera, trabada }) => (
        <section className="tarjeta ancha" key={c.tenantId}>
          <h2>
            {c.uso.nombre}{' '}
            <Etiqueta tono={opera ? 'bien' : trabada ? 'mal' : 'aviso'}>
              {opera ? 'Operando' : trabada ? 'Trabada' : 'En camino'}
            </Etiqueta>
          </h2>
          <span className="medidor">
            {hechos} de {HITOS.length} · {diasDesde(c.altaEn)} días desde el alta
            <i>
              <i style={{ width: `${(hechos / HITOS.length) * 100}%` }} />
            </i>
          </span>
          <p className="etiquetas">
            {HITOS.map(([hito, nombre]) => (
              <Etiqueta key={hito} tono={c.uso.hitos[hito] ? 'bien' : undefined}>
                {c.uso.hitos[hito] ? '✓ ' : ''}
                {nombre}
              </Etiqueta>
            ))}
          </p>
        </section>
      ))}
    </>
  );
}
