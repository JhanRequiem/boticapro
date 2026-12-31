import {
  Area,
  Aviso,
  Elegir,
  Etiqueta,
  Indicadores,
  Tabla,
  Titulo,
  useDatos,
  coincide,
  Filtros,
  useFiltros,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { esCodigo, pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { dia, fechaYHora, hoyEnLima } from '../fechas';
import { puedeConfigurar } from '../permisos';
import { useAccion } from '../useAccion';

interface Ambiente {
  id: string;
  nombre: string;
  tMin: string;
  tMax: string;
  hMin: string;
  hMax: string;
  registradoHoy: boolean;
}
export interface Registro {
  id: string;
  ambiente: string;
  tomadoEn: string;
  temperatura: string;
  humedad: string;
  fueraDeRango: boolean;
  accionCorrectiva: string | null;
  usuario: string;
}
export interface Hueco {
  ambiente: string;
  dia: string;
}

export function Temperatura({ rol }: { rol: string }) {
  const [dias, setDias] = useState('30');
  const { datos, falla, recargar } = useDatos<{
    ambientes: Ambiente[];
    registros: Registro[];
    huecos: Hueco[];
  }>(`temperatura?desde=${hoyEnLima(1 - Number(dias))}&hasta=${hoyEnLima()}`);
  const [aviso, setAviso] = useState<string>();
  const [creando, setCreando] = useState(false);
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', ambiente: '', rango: '' });
  const visibles = datos?.registros.filter(
    (r) =>
      (!filtros.ambiente || r.ambiente === filtros.ambiente) &&
      (!filtros.rango || r.fueraDeRango === (filtros.rango === 'fuera')) &&
      coincide(filtros.buscar, r.usuario, r.ambiente, r.accionCorrectiva),
  );
  const fuera = datos?.registros.filter((r) => r.fueraDeRango).length ?? 0;
  const conHueco = new Set(datos?.huecos.map((h) => h.dia)).size;

  return (
    <>
      <Titulo
        detalle="Un registro al día por ambiente. No se puede editar ni borrar, y el día que falte se ve."
        acciones={
          puedeConfigurar(rol) && (
            <button className="boton" onClick={() => setCreando(true)}>
              Agregar ambiente
            </button>
          )
        }
      >
        Temperatura y humedad
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      {datos && (
        <Indicadores
          de={[
            {
              nombre: 'Registros',
              valor: datos.registros.length,
              nota: `Últimos ${dias} días`,
              icono: 'temperatura',
            },
            {
              nombre: 'Fuera de rango',
              valor: fuera,
              nota: 'Con su acción correctiva',
              tono: fuera ? 'aviso' : undefined,
              icono: 'alerta',
              ver: fuera
                ? {
                    texto: 'Ver cuáles son',
                    activo: filtros.rango === 'fuera',
                    alPulsar: () => poner({ rango: filtros.rango === 'fuera' ? '' : 'fuera' }),
                  }
                : undefined,
            },
            {
              nombre: 'Días con algún hueco',
              valor: conHueco,
              nota: 'Faltó registrar algún ambiente',
              icono: 'reloj',
              tono: conHueco ? 'aviso' : 'bien',
            },
            {
              nombre: 'Falta hoy',
              valor: datos.ambientes.filter((a) => !a.registradoHoy).length,
              nota: `De ${datos.ambientes.length} ambientes`,
              icono: 'listo',
            },
          ]}
        />
      )}
      {datos?.ambientes.length === 0 ? (
        <p className="nota aviso">
          Esta sede todavía no tiene ambientes. Agrega la sala de dispensación, el almacén y la
          refrigeración con sus límites.
        </p>
      ) : (
        <Registrar
          ambientes={datos?.ambientes ?? []}
          alGuardar={(mensaje) => {
            setAviso(mensaje);
            recargar();
          }}
        />
      )}
      <div className="separado">
        <Filtros
          etiqueta="Quien registró, ambiente o acción"
          ejemplo="Ej. refrigeración"
          texto={filtros.buscar}
          alBuscar={(buscar) => poner({ buscar })}
          hallados={[visibles?.length, 'registro', 'registros']}
          hay={hay}
          alLimpiar={limpiar}
        >
          <Elegir
            etiqueta="Fechas"
            value={dias}
            alCambiar={setDias}
            opciones={[
              { valor: '7', nombre: 'Últimos 7 días' },
              { valor: '30', nombre: 'Últimos 30 días' },
              { valor: '90', nombre: 'Últimos 90 días' },
            ]}
          />
          <Elegir
            etiqueta="Ambiente"
            vacia="Todos"
            value={filtros.ambiente}
            alCambiar={(ambiente) => poner({ ambiente })}
            opciones={(datos?.ambientes ?? []).map((a) => ({ valor: a.nombre, nombre: a.nombre }))}
          />
          <Elegir
            etiqueta="Estado"
            vacia="Todos"
            value={filtros.rango}
            alCambiar={(rango) => poner({ rango })}
            opciones={[
              { valor: 'fuera', nombre: 'Fuera de rango' },
              { valor: 'bien', nombre: 'En rango' },
            ]}
          />
        </Filtros>
      </div>
      <Tabla
        titulo="Registros"
        tono={(r) => (r.fueraDeRango ? 'mal' : undefined)}
        filas={visibles}
        clave={(r) => r.id}
        vacio={
          hay
            ? 'Ningún registro coincide. Cambia o limpia los filtros.'
            : 'Todavía no hay registros.'
        }
        columnas={[
          {
            titulo: 'Cuándo',
            celda: (r) => (
              <>
                {fechaYHora(r.tomadoEn)}
                <small className="tenue">{r.usuario}</small>
              </>
            ),
          },
          { titulo: 'Ambiente', celda: (r) => r.ambiente },
          { titulo: 'Temp.', numero: true, celda: (r) => <b>{r.temperatura} °C</b> },
          { titulo: 'Humedad', numero: true, celda: (r) => `${r.humedad} %` },
          {
            titulo: 'Estado',
            celda: (r) => (
              <Etiqueta tono={r.fueraDeRango ? 'mal' : 'bien'}>
                {r.fueraDeRango ? 'Fuera de rango' : 'En rango'}
              </Etiqueta>
            ),
          },
          { titulo: 'Acción correctiva', celda: (r) => r.accionCorrectiva ?? '—' },
        ]}
      />
      {!!datos?.huecos.length && (
        <Tabla
          titulo="Días sin registro"
          filas={porDia(datos.huecos)}
          clave={(h) => h.dia}
          vacio=""
          columnas={[
            { titulo: 'Día', celda: (h) => dia(h.dia) },
            { titulo: 'Ambientes', celda: (h) => h.ambientes.join(', ') },
          ]}
        />
      )}
      {creando && (
        <NuevoAmbiente
          alCerrar={() => setCreando(false)}
          alCrear={(nombre) => {
            setCreando(false);
            setAviso(`${nombre} quedó registrado.`);
            recargar();
          }}
        />
      )}
    </>
  );
}

export function porDia(huecos: Hueco[]): { dia: string; ambientes: string[] }[] {
  const dias = new Map<string, string[]>();
  for (const h of huecos) dias.set(h.dia, [...(dias.get(h.dia) ?? []), h.ambiente]);
  return [...dias].map(([cual, ambientes]) => ({ dia: cual, ambientes }));
}

const numero = (texto: string) => texto.trim().replace(',', '.');

function Registrar({
  ambientes,
  alGuardar,
}: {
  ambientes: Ambiente[];
  alGuardar: (mensaje: string) => void;
}) {
  const [elegido, setElegido] = useState('');
  const [temperatura, setTemperatura] = useState('');
  const [humedad, setHumedad] = useState('');
  const [accion, setAccion] = useState('');
  const [exige, setExige] = useState(false);
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();
  // Primero el que falta hoy.
  const ambiente =
    ambientes.find((a) => a.id === elegido) ??
    ambientes.find((a) => !a.registradoHoy) ??
    ambientes[0];
  const fuera =
    !!ambiente &&
    ((temperatura !== '' &&
      (Number(numero(temperatura)) < Number(ambiente.tMin) ||
        Number(numero(temperatura)) > Number(ambiente.tMax))) ||
      (humedad !== '' &&
        (Number(numero(humedad)) < Number(ambiente.hMin) ||
          Number(numero(humedad)) > Number(ambiente.hMax))));

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!ambiente) return;
    if (!temperatura || !humedad) return setMensaje('Escribe la temperatura y la humedad');
    void ejecutar(async () => {
      try {
        await pedir('POST', 'temperatura', {
          ambienteId: ambiente.id,
          temperatura: numero(temperatura),
          humedad: numero(humedad),
          accionCorrectiva: accion,
        });
      } catch (error) {
        if (esCodigo(error, 'ACCION_REQUERIDA')) setExige(true);
        throw error;
      }
      setElegido('');
      setTemperatura('');
      setHumedad('');
      setAccion('');
      setExige(false);
      alGuardar(`${ambiente.nombre}: registrado.`);
    });
  }

  return (
    <form className="tarjeta ancha" onSubmit={enviar}>
      <h2>Nuevo registro</h2>
      <div className="dos-columnas">
        <Elegir
          etiqueta="Ambiente"
          value={ambiente?.id ?? ''}
          alCambiar={setElegido}
          opciones={ambientes.map((a) => ({
            valor: a.id,
            nombre: `${a.nombre}${a.registradoHoy ? ' (listo hoy)' : ''}`,
          }))}
        />
        <Campo
          etiqueta="Temperatura (°C)"
          inputMode="decimal"
          value={temperatura}
          alCambiar={setTemperatura}
          nota={ambiente && `De ${Number(ambiente.tMin)} a ${Number(ambiente.tMax)}`}
        />
        <Campo
          etiqueta="Humedad (%)"
          inputMode="decimal"
          value={humedad}
          alCambiar={setHumedad}
          nota={ambiente && `De ${Number(ambiente.hMin)} a ${Number(ambiente.hMax)}`}
        />
      </div>
      {(fuera || exige) && (
        <>
          <p className="nota aviso">Está fuera de rango: anota qué hiciste para corregirlo.</p>
          <Area
            etiqueta="Acción correctiva"
            value={accion}
            alCambiar={setAccion}
            placeholder="Se ajustó el termostato y se volvió a medir a los 30 minutos"
          />
        </>
      )}
      <Falla mensaje={mensaje} />
      <button className="boton principal" disabled={ocupado || !ambiente}>
        Guardar registro
      </button>
    </form>
  );
}

const LIMITES = [
  ['tMin', 'Temperatura mínima (°C)'],
  ['tMax', 'Temperatura máxima (°C)'],
  ['hMin', 'Humedad mínima (%)'],
  ['hMax', 'Humedad máxima (%)'],
] as const;

function NuevoAmbiente({
  alCerrar,
  alCrear,
}: {
  alCerrar: () => void;
  alCrear: (nombre: string) => void;
}) {
  const [d, setD] = useState({ nombre: '', tMin: '15', tMax: '25', hMin: '30', hMax: '70' });
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'ambientes', {
        nombre: d.nombre,
        ...Object.fromEntries(LIMITES.map(([campo]) => [campo, numero(d[campo])])),
      });
      alCrear(d.nombre);
    });
  }
  return (
    <Dialogo titulo="Agregar ambiente" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Campo
          etiqueta="Nombre"
          placeholder="Sala de dispensación"
          value={d.nombre}
          alCambiar={(nombre) => setD({ ...d, nombre })}
        />
        <div className="dos-columnas">
          {LIMITES.map(([campo, etiqueta]) => (
            <Campo
              key={campo}
              etiqueta={etiqueta}
              inputMode="decimal"
              value={d[campo]}
              alCambiar={(valor) => setD({ ...d, [campo]: valor })}
            />
          ))}
        </div>
        <p className="tenue">Los límites los fija el director técnico. Después no se cambian.</p>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Agregar
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
