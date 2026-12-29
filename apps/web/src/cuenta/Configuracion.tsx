import {
  Aviso,
  Campo,
  Elegir,
  Falla,
  pedir,
  Tabla,
  Titulo,
  useAccion,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';

interface Datos {
  nombre: string;
  direccion: string;
  registroDigemid: string | null;
  anexoSunat: string;
  umbralVencimiento: number;
  ruc: string;
  razonSocial: string;
  series: { tipo: string; serie: string; ultimo: number }[] | null;
  ambientes: { nombre: string; tMin: number; tMax: number; hMin: number; hMax: number }[] | null;
}
const TIPOS: Record<string, string> = {
  '01': 'Factura',
  '03': 'Boleta',
  '07': 'Nota de crédito',
};

/** Los datos de la sede activa: lo que sale impreso y cuándo se avisa. */
export function Configuracion() {
  const { datos, falla, recargar } = useDatos<Datos>('configuracion');
  const [aviso, setAviso] = useState<string>();
  return (
    <>
      <Titulo detalle="Los datos de la sede en la que estás. Salen en tus boletas, libros y expediente.">
        Configuración
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      {datos && (
        <>
          <Editar
            key={JSON.stringify(datos)}
            datos={datos}
            alGuardar={() => {
              setAviso('Guardado.');
              recargar();
            }}
          />
          <Tabla
            titulo="Series de comprobantes"
            filas={datos.series ?? []}
            clave={(s) => s.serie}
            vacio="Esta sede no tiene series."
            columnas={[
              { titulo: 'Serie', celda: (s) => <b>{s.serie}</b> },
              { titulo: 'Para', celda: (s) => TIPOS[s.tipo] ?? s.tipo },
              { titulo: 'Último número', numero: true, celda: (s) => s.ultimo },
            ]}
          />
          <Tabla
            titulo="Ambientes que se miden"
            filas={datos.ambientes ?? []}
            clave={(a) => a.nombre}
            vacio="Agrégalos en «Temperatura»."
            columnas={[
              { titulo: 'Ambiente', celda: (a) => <b>{a.nombre}</b> },
              { titulo: 'Temperatura', celda: (a) => `De ${a.tMin} a ${a.tMax} °C` },
              { titulo: 'Humedad', celda: (a) => `De ${a.hMin} a ${a.hMax} %` },
            ]}
          />
        </>
      )}
    </>
  );
}

function Editar({ datos, alGuardar }: { datos: Datos; alGuardar: () => void }) {
  const [d, setD] = useState({
    nombre: datos.nombre,
    direccion: datos.direccion,
    registroDigemid: datos.registroDigemid ?? '',
    umbralVencimiento: String(datos.umbralVencimiento),
  });
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (campo: keyof typeof d) => (valor: string) => setD({ ...d, [campo]: valor });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('PUT', 'configuracion', { ...d, umbralVencimiento: Number(d.umbralVencimiento) });
      alGuardar();
    });
  }
  return (
    <form className="tarjeta ancha" onSubmit={enviar}>
      <h2>{datos.razonSocial}</h2>
      <p className="tenue">
        RUC {datos.ruc} · Anexo SUNAT {datos.anexoSunat}
      </p>
      <div className="dos-columnas">
        <Campo etiqueta="Nombre de la sede" value={d.nombre} alCambiar={cambiar('nombre')} />
        <Campo etiqueta="Dirección" value={d.direccion} alCambiar={cambiar('direccion')} />
        <Campo
          etiqueta="Registro del establecimiento en DIGEMID"
          value={d.registroDigemid}
          alCambiar={cambiar('registroDigemid')}
        />
        <Elegir
          etiqueta="Avisar un vencimiento con"
          value={d.umbralVencimiento}
          alCambiar={cambiar('umbralVencimiento')}
          opciones={['30', '60', '90'].map((dias) => ({
            valor: dias,
            nombre: `${dias} días de anticipación`,
          }))}
        />
      </div>
      <Falla mensaje={mensaje} />
      <button className="boton principal" disabled={ocupado}>
        Guardar
      </button>
    </form>
  );
}
