import { Campo, esCodigo, Falla, pedir, useAccion } from '@boticapro/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { Operador } from './App';
import logoBlanco from './img/logo-blanco.png';
import logo from './img/logo.png';

export const Portada = ({ children }: { children: ReactNode }) => (
  <div className="portada">
    <aside className="portada-marca">
      <img src={logoBlanco} alt="BoticaPro" />
      <div>
        <p className="lema">Consola del proveedor</p>
        <p>Solo para el equipo de BoticaPro. Las boticas entran por su propia dirección.</p>
      </div>
    </aside>
    <main className="portada-paso">
      <div className="portada-caja">
        <img className="portada-logo para-claro" src={logo} alt="" />
        <img className="portada-logo para-oscuro" src={logoBlanco} alt="" />
        {children}
      </div>
    </main>
  </div>
);

export function Ingreso({
  aviso,
  alEntrar,
}: {
  aviso?: string;
  alEntrar: (operador: Operador) => void;
}) {
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [codigo, setCodigo] = useState('');
  // Lo decide el servidor: solo lo pide con el segundo factor activo.
  const [pideCodigo, setPideCodigo] = useState(false);
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion(aviso);
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!email.trim() || !clave) return setMensaje('Escribe tu correo y tu clave');
    void ejecutar(async () => {
      try {
        const { operador } = await pedir<{ operador: Operador }>('POST', 'sesion', {
          email,
          clave,
          codigo,
        });
        alEntrar(operador);
      } catch (error) {
        if (esCodigo(error, 'CODIGO_REQUERIDO')) setPideCodigo(true);
        setCodigo(''); // cada código sirve una vez
        throw error;
      }
    });
  }
  return (
    <Portada>
      <h1>Ingresa a la consola</h1>
      <form onSubmit={enviar} noValidate>
        <Campo
          etiqueta="Correo"
          type="email"
          autoComplete="username"
          value={email}
          alCambiar={setEmail}
        />
        <Campo
          etiqueta="Clave"
          type="password"
          autoComplete="current-password"
          value={clave}
          alCambiar={setClave}
        />
        {pideCodigo && (
          <Campo
            etiqueta="Código de tu celular"
            inputMode="numeric"
            autoComplete="one-time-code"
            nota="Las 6 cifras de tu aplicación de códigos."
            value={codigo}
            alCambiar={setCodigo}
          />
        )}
        <Falla mensaje={mensaje} />
        <button className="boton principal ancho" disabled={ocupado}>
          {ocupado ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </Portada>
  );
}
