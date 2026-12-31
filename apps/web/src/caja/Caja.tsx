import { Titulo } from '@boticapro/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { mensajeDe, pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { aTexto, centimos, soles } from '../dinero';
import { fechaYHora } from '../fechas';
import { puedeVerPanel } from '../permisos';
import { useAccion } from '../useAccion';
import { AbrirTurno } from './AbrirTurno';
import {
  cerrarTurno,
  consultarTurno,
  MEDIOS,
  registrarEgreso,
  type Cierre,
  type Medio,
  type Turno,
} from './turno';

export function Caja({ rol, ventaEnCurso }: { rol: string; ventaEnCurso: boolean }) {
  const [turno, setTurno] = useState<Turno | null>();
  const [cierre, setCierre] = useState<Cierre>();
  const [falla, setFalla] = useState<string>();

  useEffect(() => {
    consultarTurno().then(
      (respuesta) => setTurno(respuesta.turno),
      (error: unknown) => setFalla(mensajeDe(error)),
    );
  }, []);

  return (
    <>
      <Titulo detalle="Abre tu turno, anota el efectivo que sale y ciérralo contando lo que hay.">
        Caja
      </Titulo>
      <Falla mensaje={falla} />
      {cierre && <ResultadoDelCierre cierre={cierre} />}
      {turno === null && (
        <AbrirTurno
          alAbrir={(nuevo) => {
            setCierre(undefined);
            setTurno(nuevo);
          }}
        />
      )}
      {turno && (
        <>
          <p className="nota bien">
            Turno abierto por {turno.abiertoPor} el {fechaYHora(turno.abiertoEn)} con{' '}
            {soles(turno.montoInicial)}.
          </p>
          <div className="dos-columnas">
            <CerrarTurno
              ventaEnCurso={ventaEnCurso}
              alCerrar={(resultado) => {
                setCierre(resultado);
                setTurno(null);
              }}
            />
            <Egresos turno={turno} alRegistrar={setTurno} />
          </div>
        </>
      )}
      {puedeVerPanel(rol) && <Diferencias key={cierre ? 'cerrado' : 'abierto'} />}
    </>
  );
}

function CerrarTurno({
  ventaEnCurso,
  alCerrar,
}: {
  ventaEnCurso: boolean;
  alCerrar: (cierre: Cierre) => void;
}) {
  const [contado, setContado] = useState<Record<string, string>>({});
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (ventaEnCurso) {
      return setMensaje('Hay una venta en curso. Cóbrala o vacíala antes de cerrar');
    }
    const declarado = {} as Record<Medio, string>;
    for (const medio of Object.keys(MEDIOS) as Medio[]) {
      const valor = centimos(contado[medio] ?? '');
      if (valor === null || valor < 0) {
        return setMensaje(`Escribe lo que contaste en ${MEDIOS[medio]}, aunque sea 0`);
      }
      declarado[medio] = aTexto(valor);
    }
    void ejecutar(async () => alCerrar(await cerrarTurno(declarado)));
  }

  return (
    <form className="tarjeta" onSubmit={enviar}>
      <h2>Cerrar turno</h2>
      <p className="tenue">
        Cuenta y escribe lo que hay. Lo que debería haber se muestra después de cerrar.
      </p>
      {(Object.keys(MEDIOS) as Medio[]).map((medio) => (
        <Campo
          key={medio}
          etiqueta={MEDIOS[medio]}
          nota={
            medio === 'efectivo' ? 'Todo lo que hay en la caja, incluido el inicial.' : undefined
          }
          inputMode="decimal"
          placeholder="0.00"
          value={contado[medio] ?? ''}
          alCambiar={(valor) => setContado({ ...contado, [medio]: valor })}
        />
      ))}
      <Falla mensaje={mensaje} />
      <button className="boton principal" disabled={ocupado}>
        Cerrar turno
      </button>
    </form>
  );
}

function ResultadoDelCierre({ cierre }: { cierre: Cierre }) {
  const cuadra = centimos(cierre.diferencia) === 0;
  const todoCuadra = cierre.lineas.every(({ diferencia }) => centimos(diferencia) === 0);
  return (
    <section className="tarjeta ancha" aria-label="Resultado del cierre">
      <h2>Turno cerrado</h2>
      <p className={`nota ${todoCuadra ? 'bien' : 'aviso'}`} role="status">
        {todoCuadra
          ? 'La caja cuadra.'
          : cuadra
            ? 'El total cuadra, pero hay medios de pago con diferencias.'
            : `Diferencia de ${soles(cierre.diferencia)}. Quedó registrada con tu usuario.`}
      </p>
      <div className="con-desborde">
        <table>
          <thead>
            <tr>
              <th>Medio</th>
              <th className="numero">Esperado</th>
              <th className="numero">Contado</th>
              <th className="numero">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {cierre.lineas.map(({ medio, esperado, declarado, diferencia }) => (
              <tr key={medio}>
                <td>{MEDIOS[medio]}</td>
                <td className="numero">{soles(esperado)}</td>
                <td className="numero">{soles(declarado)}</td>
                <td className="numero">
                  {centimos(diferencia) === 0 ? 'Cuadra' : soles(diferencia)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Egresos({ turno, alRegistrar }: { turno: Turno; alRegistrar: (t: Turno | null) => void }) {
  const [monto, setMonto] = useState('');
  const [motivo, setMotivo] = useState('');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const valor = centimos(monto);
    if (!valor || valor < 0) return setMensaje('Escribe cuánto sale de la caja');
    if (!motivo.trim()) return setMensaje('Escribe para qué sale el dinero');
    void ejecutar(async () => {
      alRegistrar((await registrarEgreso(aTexto(valor), motivo)).turno);
      setMonto('');
      setMotivo('');
    });
  }

  return (
    <form className="tarjeta" onSubmit={enviar}>
      <h2>Salidas de efectivo</h2>
      {turno.egresos.length > 0 ? (
        <ul className="lista">
          {turno.egresos.map((egreso, i) => (
            <li key={i}>
              <span>
                {egreso.motivo}
                <small className="tenue">{egreso.usuario}</small>
              </span>
              <b>{soles(egreso.monto)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tenue">Ninguna en este turno.</p>
      )}
      <Campo etiqueta="Monto (S/)" inputMode="decimal" value={monto} alCambiar={setMonto} />
      <Campo
        etiqueta="Motivo"
        placeholder="Movilidad, útiles…"
        value={motivo}
        alCambiar={setMotivo}
      />
      <Falla mensaje={mensaje} />
      <button className="boton" disabled={ocupado}>
        Registrar salida
      </button>
    </form>
  );
}

interface Persona {
  nombre: string;
  cierres: number;
  conDiferencia: number;
  diferencia: string;
}

function Diferencias() {
  const [personas, setPersonas] = useState<Persona[]>();
  useEffect(() => {
    pedir<{ personas: Persona[] }>('GET', 'caja/diferencias').then(
      (respuesta) => setPersonas(respuesta.personas),
      () => {},
    );
  }, []);
  if (!personas?.length) return null;

  return (
    <section className="tarjeta ancha">
      <h2>Diferencias por persona, últimos 30 días</h2>
      <div className="con-desborde">
        <table>
          <thead>
            <tr>
              <th>Quien cerró</th>
              <th className="numero">Cierres</th>
              <th className="numero">Con diferencia</th>
              <th className="numero">Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {personas.map(({ nombre, cierres, conDiferencia, diferencia }) => (
              <tr key={nombre}>
                <td>{nombre}</td>
                <td className="numero">{cierres}</td>
                <td className="numero">{conDiferencia}</td>
                <td className="numero">{soles(diferencia)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
