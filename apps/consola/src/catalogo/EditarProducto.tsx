import { Campo, Dialogo, Elegir, Falla, Marcar, pedir, useAccion } from '@boticapro/ui';
import { useState, type FormEvent } from 'react';

export interface DatosProducto {
  nombre: string;
  principioActivo: string | null;
  concentracion: string | null;
  formaFarmaceutica: string | null;
  laboratorio: string | null;
  registroSanitario: string | null;
  codigoOppf: string | null;
  esGenerico: boolean;
  condicionVenta: 'sin_receta' | 'receta' | 'receta_especial';
  tipoFiscalizado: 'estupefaciente' | 'psicotropico' | null;
  listaFiscalizacion: string | null;
  afectacionIgv: 'gravado' | 'exonerado' | 'inafecto';
  requiereFrio: boolean;
  prohibido: boolean;
  motivoProhibicion: string | null;
}
const VACIO: DatosProducto = {
  nombre: '',
  principioActivo: null,
  concentracion: null,
  formaFarmaceutica: null,
  laboratorio: null,
  registroSanitario: null,
  codigoOppf: null,
  esGenerico: false,
  condicionVenta: 'sin_receta',
  tipoFiscalizado: null,
  listaFiscalizacion: null,
  afectacionIgv: 'gravado',
  requiereFrio: false,
  prohibido: false,
  motivoProhibicion: null,
};
const TEXTOS = [
  ['principioActivo', 'Principio activo (DCI)'],
  ['laboratorio', 'Laboratorio'],
  ['concentracion', 'Concentración'],
  ['formaFarmaceutica', 'Forma farmacéutica'],
  ['registroSanitario', 'Registro sanitario'],
  ['codigoOppf', 'Código del Observatorio'],
] as const;

export function EditarProducto({
  producto = VACIO,
  referenciaId,
  alCerrar,
  alGuardar,
}: {
  producto?: DatosProducto;
  referenciaId?: string;
  alCerrar: () => void;
  alGuardar: (nombre: string) => void;
}) {
  const [d, setD] = useState(producto);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (cambios: Partial<DatosProducto>) => setD({ ...d, ...cambios });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'catalogo/cambios', { tipo: 'producto', referenciaId, datos: d });
      alGuardar(d.nombre);
    });
  }
  return (
    <Dialogo
      ancho
      titulo={referenciaId ? producto.nombre : 'Nuevo producto'}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <Campo etiqueta="Nombre" value={d.nombre} alCambiar={(nombre) => cambiar({ nombre })} />
        <div className="dos-columnas">
          {TEXTOS.map(([campo, etiqueta]) => (
            <Campo
              key={campo}
              etiqueta={etiqueta}
              value={d[campo] ?? ''}
              alCambiar={(valor) => cambiar({ [campo]: valor })}
            />
          ))}
          <Elegir
            etiqueta="Cómo se vende"
            value={d.condicionVenta}
            alCambiar={(valor) =>
              cambiar({ condicionVenta: valor as DatosProducto['condicionVenta'] })
            }
            opciones={[
              { valor: 'sin_receta', nombre: 'Sin receta' },
              { valor: 'receta', nombre: 'Con receta' },
              { valor: 'receta_especial', nombre: 'Controlado: receta especial' },
            ]}
          />
          <Elegir
            etiqueta="IGV"
            value={d.afectacionIgv}
            alCambiar={(valor) =>
              cambiar({ afectacionIgv: valor as DatosProducto['afectacionIgv'] })
            }
            opciones={['gravado', 'exonerado', 'inafecto'].map((valor) => ({
              valor,
              nombre: valor,
            }))}
          />
          {d.condicionVenta === 'receta_especial' && (
            <>
              <Elegir
                etiqueta="Libro"
                vacia="Elige uno"
                value={d.tipoFiscalizado ?? ''}
                alCambiar={(valor) =>
                  cambiar({ tipoFiscalizado: valor as DatosProducto['tipoFiscalizado'] })
                }
                opciones={[
                  { valor: 'psicotropico', nombre: 'Psicotrópicos' },
                  { valor: 'estupefaciente', nombre: 'Estupefacientes' },
                ]}
              />
              <Campo
                etiqueta="Lista de fiscalización"
                nota="Según el Anexo 2 del DS 023-2001-SA vigente."
                value={d.listaFiscalizacion ?? ''}
                alCambiar={(listaFiscalizacion) => cambiar({ listaFiscalizacion })}
              />
            </>
          )}
        </div>
        <Marcar marcado={d.esGenerico} alCambiar={(esGenerico) => cambiar({ esGenerico })}>
          Es genérico
        </Marcar>
        <Marcar marcado={d.requiereFrio} alCambiar={(requiereFrio) => cambiar({ requiereFrio })}>
          Necesita frío
        </Marcar>
        <Marcar marcado={d.prohibido} alCambiar={(prohibido) => cambiar({ prohibido })}>
          Prohibido en boticas
        </Marcar>
        {d.prohibido && (
          <Campo
            etiqueta="Norma que lo prohíbe"
            nota="Lo verá la botica cuando intente venderlo."
            value={d.motivoProhibicion ?? ''}
            alCambiar={(motivoProhibicion) => cambiar({ motivoProhibicion })}
          />
        )}
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Guardar cambio
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
