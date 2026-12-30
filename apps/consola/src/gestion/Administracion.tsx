import {
  Aviso,
  Campo,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  fechaYHora,
  pedir,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import type { Operador } from '../App';
import { hace } from './tipos';

interface Persona extends Operador {
  correo: string;
  activo: boolean;
  ultimoAcceso: string | null;
}
export const ROLES: Record<Operador['rol'], string> = {
  administrador: 'Administración',
  soporte: 'Soporte',
  comercial: 'Comercial',
  catalogo: 'Catálogo',
};
const OPCIONES = Object.entries(ROLES).map(([valor, nombre]) => ({ valor, nombre }));

export function Operadores({ yo }: { yo: string }) {
  const { datos, falla, recargar } = useDatos<{ operadores: Persona[] }>('operadores');
  const [creando, setCreando] = useState(false);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (o: Persona, mas: Partial<Persona>) =>
    ejecutar(async () => {
      await pedir('PUT', `operadores/${o.id}`, { rol: o.rol, activo: o.activo, ...mas });
      recargar();
    });
  return (
    <>
      <Titulo
        detalle="Quién trabaja en la consola. Cada persona entra con su correo y su clave."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Nuevo operador
          </button>
        }
      >
        Operadores
      </Titulo>
      <Falla mensaje={falla ?? mensaje} />
      <Tabla
        filas={datos?.operadores}
        clave={(o) => o.id}
        vacio="Todavía no hay operadores."
        columnas={[
          {
            titulo: 'Operador',
            celda: (o) => (
              <>
                <b>{o.nombre}</b>
                <small className="tenue">{o.correo}</small>
              </>
            ),
          },
          {
            titulo: 'Rol',
            celda: (o) =>
              o.id === yo ? (
                ROLES[o.rol]
              ) : (
                <select
                  aria-label={`Rol de ${o.nombre}`}
                  value={o.rol}
                  disabled={ocupado}
                  onChange={(e) => void cambiar(o, { rol: e.target.value as Operador['rol'] })}
                >
                  {OPCIONES.map(({ valor, nombre }) => (
                    <option key={valor} value={valor}>
                      {nombre}
                    </option>
                  ))}
                </select>
              ),
          },
          { titulo: 'Último acceso', celda: (o) => hace(o.ultimoAcceso) },
          {
            titulo: 'Estado',
            celda: (o) => (
              <Etiqueta tono={o.activo ? 'bien' : undefined}>
                {o.activo ? 'Activo' : 'Desactivado'}
              </Etiqueta>
            ),
          },
          {
            titulo: '',
            celda: (o) =>
              o.id !== yo && (
                <button
                  className="boton chico"
                  disabled={ocupado}
                  aria-label={`${o.activo ? 'Desactivar' : 'Reactivar'} a ${o.nombre}`}
                  onClick={() => void cambiar(o, { activo: !o.activo })}
                >
                  {o.activo ? 'Desactivar' : 'Reactivar'}
                </button>
              ),
          },
        ]}
      />
      {creando && (
        <Nuevo
          alCerrar={() => {
            setCreando(false);
            recargar();
          }}
        />
      )}
    </>
  );
}

function Nuevo({ alCerrar }: { alCerrar: () => void }) {
  const [d, setD] = useState({ nombre: '', correo: '', rol: 'soporte', clave: '' });
  const [creado, setCreado] = useState<{ secreto: string | null }>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (campo: keyof typeof d) => (valor: string) => setD({ ...d, [campo]: valor });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      setCreado(await pedir<{ secreto: string | null }>('POST', 'operadores', d));
    });
  }
  if (creado) {
    return (
      <Dialogo titulo={`${d.nombre} ya tiene acceso`} alCerrar={alCerrar}>
        <p>Entra con su correo y la clave que acabas de poner.</p>
        {creado.secreto && (
          <>
            <p>
              Entrégale este secreto para que lo cargue en su aplicación de códigos (Google
              Authenticator u otra). <b>No se vuelve a mostrar.</b>
            </p>
            <p className="secreto">{creado.secreto.match(/.{4}/g)!.join(' ')}</p>
          </>
        )}
      </Dialogo>
    );
  }
  return (
    <Dialogo titulo="Nuevo operador" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" value={d.nombre} alCambiar={cambiar('nombre')} />
        <Campo etiqueta="Correo" type="email" value={d.correo} alCambiar={cambiar('correo')} />
        <Elegir etiqueta="Rol" value={d.rol} alCambiar={cambiar('rol')} opciones={OPCIONES} />
        <Campo
          etiqueta="Clave inicial"
          type="password"
          autoComplete="new-password"
          nota="Al menos 10 caracteres"
          value={d.clave}
          alCambiar={cambiar('clave')}
        />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Crear operador
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

const ACCIONES: Record<string, string> = {
  alta_cuenta: 'Alta de cuenta',
  cambio_plan: 'Cambio de plan',
  cambio_estado: 'Cambio de estado',
  acceso_soporte: 'Acceso de soporte',
  reintento_cobro: 'Reintento de cobro',
  cobro_fallido: 'Cobro rechazado',
  suspension: 'Suspensión',
  operador: 'Operadores',
  comunicado: 'Comunicado',
};

export function Bitacora() {
  const { datos, falla, recargar } = useDatos<{
    asientos: {
      id: string;
      creadoEn: string;
      operador: string;
      accion: string;
      detalle: string;
      cuenta: string | null;
    }[];
    accesos: {
      id: string;
      inicio: string;
      usadoEn: string | null;
      fin: string | null;
      motivo: string;
      detalle: string;
      operador: string;
      cuenta: string;
      abierto: boolean;
    }[];
  }>('bitacora');
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  return (
    <>
      <Titulo detalle="Todo lo que el equipo hizo sobre una cuenta. No se edita ni se borra, y la botica ve en la suya cada entrada de soporte.">
        Bitácora
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      <Tabla
        titulo="Accesos de soporte"
        filas={datos?.accesos}
        clave={(a) => a.id}
        vacio="Nadie entró todavía a una cuenta."
        columnas={[
          { titulo: 'Cuándo', celda: (a) => fechaYHora(a.inicio) },
          { titulo: 'Quién', celda: (a) => a.operador },
          { titulo: 'Cuenta', celda: (a) => <b>{a.cuenta}</b> },
          {
            titulo: 'Motivo',
            celda: (a) => (
              <>
                {a.motivo}
                <small className="tenue">{a.detalle}</small>
              </>
            ),
          },
          {
            titulo: 'Duró',
            celda: (a) =>
              a.abierto ? (
                <button
                  className="boton chico"
                  disabled={ocupado}
                  onClick={() =>
                    void ejecutar(async () => {
                      await pedir('POST', `soporte/${a.id}/cerrar`);
                      setAviso('Acceso cerrado.');
                      recargar();
                    })
                  }
                >
                  Cerrar ahora
                </button>
              ) : !a.usadoEn ? (
                'No se usó'
              ) : a.fin ? (
                `${Math.max(1, Math.round((Date.parse(a.fin) - Date.parse(a.usadoEn)) / 60_000))} min`
              ) : (
                'Venció'
              ),
          },
        ]}
      />
      <Tabla
        titulo="Actividad"
        filas={datos?.asientos}
        clave={(b) => b.id}
        vacio="Todavía no hay actividad."
        columnas={[
          { titulo: 'Cuándo', celda: (b) => fechaYHora(b.creadoEn) },
          { titulo: 'Quién', celda: (b) => b.operador },
          { titulo: 'Acción', celda: (b) => <Etiqueta>{ACCIONES[b.accion] ?? b.accion}</Etiqueta> },
          { titulo: 'Cuenta', celda: (b) => b.cuenta ?? '—' },
          { titulo: 'Detalle', celda: (b) => b.detalle },
        ]}
      />
    </>
  );
}
