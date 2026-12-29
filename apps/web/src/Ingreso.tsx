import { useRef, useState, type FormEvent } from 'react';
import { esCodigo } from './api';
import { Opciones } from './Opciones';
import { Portada } from './Portada';
import { abrirSesion, type Empresa, type Sesion } from './sesion';
import { useAccion } from './useAccion';

interface Props {
  /** Por qué se le vuelve a pedir la clave, si estaba dentro. */
  aviso?: string;
  alEntrar: (sesion: Sesion) => void;
}

export function Ingreso({ aviso, alEntrar }: Props) {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [visible, setVisible] = useState(false);
  const [empresas, setEmpresas] = useState<Empresa[]>();
  const campoClave = useRef<HTMLInputElement>(null);
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion(aviso);

  const ingresar = (ruc?: string) =>
    ejecutar(async () => {
      try {
        alEntrar(await abrirSesion({ email, clave, ruc }));
      } catch (error) {
        if (esCodigo(error, 'EMPRESA_REQUERIDA')) {
          return setEmpresas(error.datos.empresas as Empresa[]);
        }
        if (esCodigo(error, 'CREDENCIALES_INVALIDAS')) {
          setEmpresas(undefined);
          setClave('');
          campoClave.current?.focus();
        }
        throw error;
      }
    });

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!email.trim() || !clave) return setMensaje('Escribe tu correo y tu clave');
    void ingresar();
  }

  const nota = mensaje && (
    <p className="nota error" role="alert">
      {mensaje}
    </p>
  );

  if (empresas) {
    return (
      <Portada>
        <Opciones
          titulo="¿Con qué empresa entras?"
          detalle="Tu correo está registrado en más de una."
          opciones={empresas.map(({ ruc, nombre }) => ({ id: ruc, nombre, nota: `RUC ${ruc}` }))}
          ocupado={ocupado}
          alElegir={(ruc) => void ingresar(ruc)}
        />
        {nota}
        <button
          className="boton enlace"
          disabled={ocupado}
          onClick={() => {
            setEmpresas(undefined);
            setClave('');
          }}
        >
          Usar otro correo
        </button>
      </Portada>
    );
  }

  return (
    <Portada>
      <h1>Ingresa a tu botica</h1>
      <p className="tenue">Cada persona entra con su propio usuario.</p>
      <form onSubmit={enviar} noValidate>
        <div className="campo">
          <label htmlFor="correo">Correo</label>
          <input
            id="correo"
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="campo">
          <label htmlFor="clave">Clave</label>
          <div className="con-boton">
            <input
              id="clave"
              ref={campoClave}
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
            />
            <button
              type="button"
              aria-label={visible ? 'Ocultar la clave' : 'Mostrar la clave'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </div>
        {nota}
        <button className="boton principal ancho" disabled={ocupado}>
          {ocupado ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </Portada>
  );
}
