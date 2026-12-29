import {
  aTexto,
  Aviso,
  centimos,
  dia,
  Etiqueta,
  Falla,
  Indicadores,
  pedir,
  soles,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState } from 'react';

interface Cobro {
  id: string;
  periodo: string;
  monto: string;
  estado: 'pagado' | 'pendiente' | 'reintento' | 'fallido';
  intentos: number;
  razon: string | null;
  proximoIntento: string | null;
  referencia: string | null;
  cuenta: string;
  plan: string;
}
const ESTADO = {
  pagado: ['Pagado', 'bien'],
  pendiente: ['Por cobrar', undefined],
  reintento: ['Se reintenta', 'aviso'],
  fallido: ['Fallido', 'mal'],
} as const;

export function Cobranza() {
  const { datos, falla, recargar } = useDatos<{
    cobros: Cobro[];
    tarjetasPorVencer: {
      cuenta: string;
      marca: string;
      ultimos4: string;
      venceMes: number;
      venceAnio: number;
    }[];
  }>('cobranza');
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const total = (...estados: Cobro['estado'][]) =>
    soles(
      aTexto(
        (datos?.cobros ?? [])
          .filter(({ estado }) => estados.includes(estado))
          .reduce((suma, k) => suma + centimos(k.monto)!, 0),
      ),
    );
  const reintentar = (k: Cobro) =>
    ejecutar(async () => {
      const { pagado } = await pedir<{ pagado: boolean }>('POST', `cobranza/${k.id}/reintentar`);
      setAviso(pagado ? `Se cobró a ${k.cuenta}.` : `${k.cuenta}: la tarjeta volvió a rechazar.`);
      recargar();
    });
  return (
    <>
      <Titulo detalle="Se cobra solo, una vez por mes y cuenta. Con la pasarela de prueba no se mueve dinero.">
        Suscripciones y cobros
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      {datos && (
        <Indicadores
          de={[
            { nombre: 'Cobrado', valor: total('pagado'), tono: 'bien' },
            { nombre: 'Por cobrar', valor: total('pendiente') },
            { nombre: 'Rechazado', valor: total('reintento', 'fallido'), tono: 'mal' },
          ]}
        />
      )}
      <Tabla
        titulo="Cobros"
        filas={datos?.cobros}
        clave={(k) => k.id}
        vacio="Todavía no hay cobros."
        columnas={[
          { titulo: 'Mes', celda: (k) => `${k.periodo.slice(4)}/${k.periodo.slice(0, 4)}` },
          {
            titulo: 'Cuenta',
            celda: (k) => (
              <>
                <b>{k.cuenta}</b>
                <small className="tenue">{k.plan}</small>
              </>
            ),
          },
          { titulo: 'Monto', numero: true, celda: (k) => soles(k.monto) },
          {
            titulo: 'Estado',
            celda: (k) => (
              <>
                <Etiqueta tono={ESTADO[k.estado][1]}>{ESTADO[k.estado][0]}</Etiqueta>
                <small className="tenue">{k.razon ?? k.referencia}</small>
              </>
            ),
          },
          { titulo: 'Intentos', numero: true, celda: (k) => k.intentos },
          { titulo: 'Próximo', celda: (k) => (k.proximoIntento ? dia(k.proximoIntento) : '—') },
          {
            titulo: '',
            celda: (k) =>
              k.estado !== 'pagado' && (
                <button
                  className="boton chico"
                  disabled={ocupado}
                  aria-label={`Reintentar a ${k.cuenta}`}
                  onClick={() => void reintentar(k)}
                >
                  Reintentar
                </button>
              ),
          },
        ]}
      />
      <div className="dos-columnas">
        <section className="tarjeta ancha">
          <h2>Qué pasa si una tarjeta rechaza</h2>
          <ul className="lista">
            <li>
              <span>Días 1, 3 y 7</span> <b>Se vuelve a intentar solo</b>
            </li>
            <li>
              <span>Desde el primer rechazo</span> <b>La botica ve el aviso y sigue operando</b>
            </li>
            <li>
              <span>Día 10</span> <b>Se suspende: solo lectura y exportar</b>
            </li>
          </ul>
        </section>
        <section className="tarjeta ancha">
          <h2>Tarjetas por vencer</h2>
          {datos?.tarjetasPorVencer.length === 0 && <p className="tenue">Ninguna en dos meses.</p>}
          <ul className="lista">
            {datos?.tarjetasPorVencer.map((t) => (
              <li key={t.cuenta}>
                <b>{t.cuenta}</b>
                <span>
                  {t.marca} {t.ultimos4}, {t.venceMes}/{t.venceAnio}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
