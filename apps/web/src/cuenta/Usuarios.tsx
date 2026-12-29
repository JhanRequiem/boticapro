import {
  Aviso,
  Campo,
  Dialogo,
  Elegir,
  Etiqueta,
  Falla,
  Marcar,
  pedir,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { ROLES } from '../permisos';

interface Usuario {
  id: string;
  nombre: string;
  email: string;
  documento: string;
  rol: string;
  colegiatura: string | null;
  activo: boolean;
  sedes: string[];
}
interface Sede {
  id: string;
  nombre: string;
  direccion: string;
  activa: boolean;
}

/** Quién entra a la botica y qué puede. Los permisos los aplica el servidor, no esta pantalla. */
const PERMISOS: [que: string, roles: string[]][] = [
  ['Vender, cobrar y cerrar su caja', Object.keys(ROLES)],
  ['Dispensar antibióticos y controlados', ['quimico_farmaceutico', 'director_tecnico']],
  ['Ver datos de los pacientes', ['quimico_farmaceutico', 'director_tecnico']],
  ['Ver costos y márgenes', ['director_tecnico', 'administrador', 'dueno']],
  ['Ingresar mercadería y cambiar precios', ['director_tecnico', 'administrador', 'dueno']],
  ['Contar el inventario', ['director_tecnico', 'administrador']],
  ['Ver el panel del dueño', ['administrador', 'dueno']],
  ['Administrar usuarios y la suscripción', ['director_tecnico', 'dueno']],
];

export function Usuarios({ yo }: { yo: string }) {
  const { datos, falla, recargar } = useDatos<{ usuarios: Usuario[]; sedes: Sede[] }>('usuarios');
  const [aviso, setAviso] = useState<string>();
  const [abierto, setAbierto] = useState<'nuevo' | 'sede' | Usuario>();
  const { mensaje, ocupado, ejecutar } = useAccion();
  const sedes = datos?.sedes ?? [];
  const nombreDe = (id: string) => sedes.find((s) => s.id === id)?.nombre;
  const listo = (texto: string) => {
    setAbierto(undefined);
    setAviso(texto);
    recargar();
  };

  const activar = (u: Usuario) =>
    ejecutar(async () => {
      await pedir('PUT', `usuarios/${u.id}/activo`, { activo: !u.activo });
      listo(u.activo ? `${u.nombre} ya no puede entrar.` : `${u.nombre} puede volver a entrar.`);
    });

  return (
    <>
      <Titulo
        detalle="Cada persona entra con su propio usuario. Cuando alguien se va, se desactiva ese mismo día."
        acciones={
          <>
            <button className="boton principal" onClick={() => setAbierto('nuevo')}>
              Nuevo usuario
            </button>
            <button className="boton" onClick={() => setAbierto('sede')}>
              Abrir otra sede
            </button>
          </>
        }
      >
        Usuarios y sedes
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      <Tabla
        titulo="Usuarios"
        filas={datos?.usuarios}
        clave={(u) => u.id}
        vacio="Todavía no hay usuarios."
        columnas={[
          {
            titulo: 'Usuario',
            celda: (u) => (
              <>
                <b>{u.nombre}</b>
                <small className="tenue">{u.email}</small>
              </>
            ),
          },
          {
            titulo: 'Rol',
            celda: (u) => (
              <>
                {ROLES[u.rol]}
                {u.colegiatura && <small className="tenue">CQFP {u.colegiatura}</small>}
              </>
            ),
          },
          { titulo: 'Sedes', celda: (u) => u.sedes.map(nombreDe).join(', ') },
          {
            titulo: 'Estado',
            celda: (u) => (
              <Etiqueta tono={u.activo ? 'bien' : undefined}>
                {u.activo ? 'Activo' : 'Desactivado'}
              </Etiqueta>
            ),
          },
          {
            titulo: '',
            celda: (u) => (
              <span className="fila-acciones">
                <button
                  className="boton chico"
                  aria-label={`Editar a ${u.nombre}`}
                  onClick={() => setAbierto(u)}
                >
                  Editar
                </button>
                {u.id !== yo && (
                  <button
                    className="boton chico"
                    disabled={ocupado}
                    aria-label={`${u.activo ? 'Desactivar' : 'Reactivar'} a ${u.nombre}`}
                    onClick={() => void activar(u)}
                  >
                    {u.activo ? 'Desactivar' : 'Reactivar'}
                  </button>
                )}
              </span>
            ),
          },
        ]}
      />
      <Tabla
        titulo="Sedes"
        filas={datos?.sedes}
        clave={(s) => s.id}
        vacio="Todavía no hay sedes."
        columnas={[
          { titulo: 'Sede', celda: (s) => <b>{s.nombre}</b> },
          { titulo: 'Dirección', celda: (s) => s.direccion },
        ]}
      />
      <Tabla
        titulo="Qué puede cada rol"
        filas={PERMISOS}
        clave={([que]) => que}
        vacio=""
        columnas={[
          { titulo: 'Permiso', celda: ([que]) => que },
          ...Object.entries(ROLES).map(([rol, nombre]) => ({
            titulo: nombre,
            celda: ([, roles]: (typeof PERMISOS)[number]) =>
              roles.includes(rol) ? <Etiqueta tono="bien">Sí</Etiqueta> : <Etiqueta>No</Etiqueta>,
          })),
        ]}
      />
      {abierto === 'sede' && <AbrirSede alCerrar={() => setAbierto(undefined)} alAbrir={listo} />}
      {abierto && abierto !== 'sede' && (
        <Editar
          usuario={abierto === 'nuevo' ? undefined : abierto}
          sedes={sedes}
          alCerrar={() => setAbierto(undefined)}
          alGuardar={listo}
        />
      )}
    </>
  );
}

function Editar({
  usuario,
  sedes,
  alCerrar,
  alGuardar,
}: {
  usuario?: Usuario;
  sedes: Sede[];
  alCerrar: () => void;
  alGuardar: (aviso: string) => void;
}) {
  const [d, setD] = useState({
    nombre: usuario?.nombre ?? '',
    email: '',
    documento: '',
    rol: usuario?.rol ?? 'cajero',
    colegiatura: usuario?.colegiatura ?? '',
    clave: '',
    sedes: usuario?.sedes ?? (sedes.length === 1 ? [sedes[0]!.id] : []),
  });
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (campo: keyof typeof d) => (valor: string) => setD({ ...d, [campo]: valor });
  const colegiado = d.rol === 'quimico_farmaceutico' || d.rol === 'director_tecnico';
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      if (!usuario) await pedir('POST', 'usuarios', d);
      else {
        const { nombre, rol, colegiatura } = d;
        await pedir('PUT', `usuarios/${usuario.id}`, { nombre, rol, colegiatura, sedes: d.sedes });
        if (d.clave) await pedir('PUT', `usuarios/${usuario.id}/clave`, { clave: d.clave });
      }
      alGuardar(usuario ? `Guardado: ${d.nombre}.` : `${d.nombre} ya puede entrar con su correo.`);
    });
  }
  return (
    <Dialogo
      titulo={usuario ? usuario.nombre : 'Nuevo usuario'}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre completo" value={d.nombre} alCambiar={cambiar('nombre')} />
        {!usuario && (
          <div className="dos-columnas">
            <Campo etiqueta="Correo" type="email" value={d.email} alCambiar={cambiar('email')} />
            <Campo
              etiqueta="Documento de identidad"
              value={d.documento}
              alCambiar={cambiar('documento')}
            />
          </div>
        )}
        <div className="dos-columnas">
          <Elegir
            etiqueta="Rol"
            value={d.rol}
            alCambiar={cambiar('rol')}
            opciones={Object.entries(ROLES).map(([valor, nombre]) => ({ valor, nombre }))}
          />
          {colegiado && (
            <Campo
              etiqueta="Colegiatura (CQFP)"
              value={d.colegiatura}
              alCambiar={cambiar('colegiatura')}
            />
          )}
        </div>
        <Campo
          etiqueta={usuario ? 'Clave nueva (solo si la olvidó)' : 'Clave inicial'}
          type="password"
          autoComplete="new-password"
          nota="Al menos 10 caracteres"
          value={d.clave}
          alCambiar={cambiar('clave')}
        />
        <fieldset>
          <legend>Sedes donde trabaja</legend>
          {sedes.map((s) => (
            <Marcar
              key={s.id}
              marcado={d.sedes.includes(s.id)}
              alCambiar={(si) =>
                setD({ ...d, sedes: si ? [...d.sedes, s.id] : d.sedes.filter((id) => id !== s.id) })
              }
            >
              {s.nombre}
            </Marcar>
          ))}
        </fieldset>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            {usuario ? 'Guardar' : 'Crear usuario'}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function AbrirSede({
  alCerrar,
  alAbrir,
}: {
  alCerrar: () => void;
  alAbrir: (aviso: string) => void;
}) {
  const [d, setD] = useState({ nombre: '', direccion: '', registroDigemid: '' });
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'sedes', d);
      alAbrir(`${d.nombre} quedó abierta con sus propias series. Vuelve a entrar para elegirla.`);
    });
  }
  return (
    <Dialogo titulo="Abrir otra sede" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <p className="tenue">
          Cada sede lleva su inventario, su caja, sus series y su libro de controlados.
        </p>
        <Campo etiqueta="Nombre" value={d.nombre} alCambiar={(nombre) => setD({ ...d, nombre })} />
        <Campo
          etiqueta="Dirección"
          value={d.direccion}
          alCambiar={(direccion) => setD({ ...d, direccion })}
        />
        <Campo
          etiqueta="Registro del establecimiento en DIGEMID (si ya lo tienes)"
          value={d.registroDigemid}
          alCambiar={(registroDigemid) => setD({ ...d, registroDigemid })}
        />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Abrir sede
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
