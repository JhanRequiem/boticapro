import {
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
import { pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { soles } from '../dinero';
import { fechaYHora, hoyEnLima } from '../fechas';
import { useAccion } from '../useAccion';

interface Producto {
  id: string;
  nombre: string;
  principioActivo: string;
  codigo: string | null;
  presentacion: string;
  precio: string;
}
interface Reporte {
  id: string;
  periodo: string;
  productos: number;
  sinCodigo: number;
  generadoEn: string;
  generadoPor: string;
}
const MESES =
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(
    ' ',
  );
export const mesDe = (periodo: string) =>
  `${MESES[Number(periodo.slice(4)) - 1]} de ${periodo.slice(0, 4)}`;

/** El mes en curso y los once anteriores. */
function periodos(): { valor: string; nombre: string }[] {
  const [anio, mes] = hoyEnLima().split('-').map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => {
    const cual = anio * 12 + mes - 1 - i;
    const valor = `${Math.floor(cual / 12)}${String((cual % 12) + 1).padStart(2, '0')}`;
    return { valor, nombre: mesDe(valor) };
  });
}

export function Observatorio() {
  const { datos, falla, recargar } = useDatos<{ productos: Producto[]; reportes: Reporte[] }>(
    'observatorio',
  );
  const opciones = periodos();
  const [periodo, setPeriodo] = useState(opciones[0]!.valor);
  const [mapeando, setMapeando] = useState<Producto>();
  const [aviso, setAviso] = useState<string>();
  const { ocupado, mensaje, ejecutar } = useAccion();
  const sin = datos?.productos.filter((p) => !p.codigo).length ?? 0;

  const bajar = async (id: string) => {
    const { archivo, contenido } = await pedir<{ archivo: string; contenido: string }>(
      'GET',
      `observatorio/reportes/${id}`,
    );
    descargar(archivo, contenido);
  };
  const { filtros, poner, limpiar, hay } = useFiltros({ buscar: '', codigo: '' });
  const visibles = datos?.productos.filter(
    (p) =>
      (!filtros.codigo || !!p.codigo === (filtros.codigo === 'si')) &&
      coincide(filtros.buscar, p.nombre, p.principioActivo, p.codigo),
  );
  const generar = () =>
    void ejecutar(async () => {
      const reporte = await pedir<Reporte>('POST', 'observatorio/reportes', { periodo });
      await bajar(reporte.id);
      setAviso(
        `Archivo de ${mesDe(periodo)} generado con ${reporte.productos} productos${reporte.sinCodigo ? `; ${reporte.sinCodigo} quedaron fuera por no tener código` : ''}.`,
      );
      recargar();
    });

  return (
    <>
      <Titulo detalle="Cada medicamento necesita su código del catálogo oficial para entrar al archivo del mes.">
        Reporte al Observatorio de precios
      </Titulo>
      <p className="nota aviso">
        El formato de este archivo es provisional: falta obtener el oficial de DIGEMID. Todavía no
        lo subas.
      </p>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla ?? mensaje} />
      {datos && (
        <Indicadores
          de={[
            {
              nombre: 'Medicamentos a reportar',
              valor: datos.productos.length,
              nota: 'De tu catálogo',
              icono: 'observatorio',
            },
            {
              nombre: 'Con código',
              valor: datos.productos.length - sin,
              nota: 'Entran al archivo',
              icono: 'listo',
              tono: 'bien',
            },
            {
              nombre: 'Falta código',
              valor: sin,
              tono: sin ? 'aviso' : undefined,
              nota: 'No entran al archivo',
              icono: 'alerta',
              ver: sin
                ? {
                    texto: 'Ver cuáles son',
                    activo: filtros.codigo === 'no',
                    alPulsar: () => poner({ codigo: filtros.codigo === 'no' ? '' : 'no' }),
                  }
                : undefined,
            },
          ]}
        />
      )}
      <div className="tarjeta ancha con-accion">
        <Elegir etiqueta="Mes" value={periodo} alCambiar={setPeriodo} opciones={opciones} />
        <button className="boton principal" disabled={ocupado} onClick={generar}>
          Generar archivo
        </button>
      </div>
      <div className="separado">
        <Filtros
          etiqueta="Producto, principio activo o código"
          ejemplo="Ej. omeprazol"
          texto={filtros.buscar}
          alBuscar={(buscar) => poner({ buscar })}
          hallados={[visibles?.length, 'medicamento', 'medicamentos']}
          hay={hay}
          alLimpiar={limpiar}
        >
          <Elegir
            etiqueta="Código"
            vacia="Todos"
            value={filtros.codigo}
            alCambiar={(codigo) => poner({ codigo })}
            opciones={[
              { valor: 'no', nombre: 'Falta código' },
              { valor: 'si', nombre: 'Con código' },
            ]}
          />
        </Filtros>
      </div>
      <Tabla
        titulo="Códigos"
        tono={(p) => (p.codigo ? undefined : 'aviso')}
        filas={visibles}
        clave={(p) => p.id}
        vacio={
          hay
            ? 'Ningún medicamento coincide. Cambia o limpia los filtros.'
            : 'Todavía no tienes medicamentos en tu catálogo.'
        }
        columnas={[
          {
            titulo: 'Producto',
            celda: (p) => (
              <>
                <b>{p.nombre}</b>
                <small className="tenue">{p.principioActivo}</small>
              </>
            ),
          },
          {
            titulo: 'Precio a reportar',
            numero: true,
            celda: (p) => (
              <>
                {soles(p.precio)}
                <small className="tenue">{p.presentacion}</small>
              </>
            ),
          },
          {
            titulo: 'Código',
            celda: (p) => p.codigo ?? <Etiqueta tono="aviso">Falta código</Etiqueta>,
          },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (p) =>
              !p.codigo && (
                <button className="boton chico" onClick={() => setMapeando(p)}>
                  Poner código
                </button>
              ),
          },
        ]}
      />
      <Tabla
        titulo="Archivos generados"
        filas={datos?.reportes}
        clave={(r) => r.id}
        vacio="Todavía no se generó ninguno en esta sede."
        columnas={[
          { titulo: 'Mes', celda: (r) => <b>{mesDe(r.periodo)}</b> },
          {
            titulo: 'Generado',
            celda: (r) => (
              <>
                {fechaYHora(r.generadoEn)}
                <small className="tenue">{r.generadoPor}</small>
              </>
            ),
          },
          { titulo: 'Productos', numero: true, celda: (r) => r.productos },
          { titulo: 'Sin código', numero: true, celda: (r) => r.sinCodigo },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (r) => (
              <button
                className="boton chico"
                disabled={ocupado}
                onClick={() => void ejecutar(() => bajar(r.id))}
              >
                Descargar
              </button>
            ),
          },
        ]}
      />
      {mapeando && (
        <PonerCodigo
          producto={mapeando}
          alCerrar={() => setMapeando(undefined)}
          alGuardar={() => {
            setMapeando(undefined);
            setAviso(`${mapeando.nombre} ya tiene su código.`);
            recargar();
          }}
        />
      )}
    </>
  );
}

function descargar(archivo: string, contenido: string) {
  // La marca del inicio es para que Excel lea bien las tildes.
  const url = URL.createObjectURL(new Blob(['\ufeff', contenido], { type: 'text/csv' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = archivo;
  enlace.click();
  URL.revokeObjectURL(url);
}

function PonerCodigo({
  producto,
  alCerrar,
  alGuardar,
}: {
  producto: Producto;
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const [codigo, setCodigo] = useState('');
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('PUT', `observatorio/productos/${producto.id}`, { codigo });
      alGuardar();
    });
  }
  return (
    <Dialogo titulo={producto.nombre} alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Campo
          etiqueta="Código del Observatorio"
          placeholder="EN00000"
          nota="Búscalo en el catálogo de DIGEMID. BoticaPro no lo adivina."
          value={codigo}
          alCambiar={setCodigo}
        />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Guardar
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
