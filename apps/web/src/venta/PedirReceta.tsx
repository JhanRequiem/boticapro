import { useState, type FormEvent } from 'react';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { useAccion } from '../useAccion';
import type { Receta } from './venta';

interface Props {
  producto: string;
  /** Un controlado: receta especial, que se retiene. */
  especial?: boolean;
  alCerrar: () => void;
  alAceptar: (receta: Receta) => Promise<void>;
}

const VACIA: Receta = {
  pacienteNombre: '',
  pacienteDocumento: '',
  prescriptorNombre: '',
  prescriptorColegiatura: '',
  fechaEmision: '',
};

export function PedirReceta({ producto, especial, alCerrar, alAceptar }: Props) {
  const [receta, setReceta] = useState(VACIA);
  const { ocupado, mensaje, ejecutar } = useAccion();
  const de = (campo: keyof Receta) => ({
    value: receta[campo] ?? '',
    alCambiar: (valor: string) => setReceta({ ...receta, [campo]: valor }),
  });

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(() => alAceptar(receta));
  }

  return (
    <Dialogo
      titulo={`Receta ${especial ? 'especial ' : ''}para ${producto}`}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        {especial && (
          <>
            <p className="nota aviso">
              Es un controlado. La receta especial vale 3 días desde su emisión y se queda en la
              botica. El asiento del libro se anota recién al cobrar.
            </p>
            <Campo etiqueta="Número de la receta especial" {...de('numeroReceta')} />
          </>
        )}
        <Campo etiqueta="Paciente" {...de('pacienteNombre')} />
        <Campo
          etiqueta={especial ? 'Documento del paciente' : 'DNI del paciente (si lo hay)'}
          inputMode={especial ? 'text' : 'numeric'}
          {...de('pacienteDocumento')}
        />
        {especial && (
          <>
            <Campo etiqueta="Diagnóstico" {...de('diagnostico')} />
            <Campo etiqueta="Quién recoge el producto" {...de('adquiriente')} />
          </>
        )}
        <Campo etiqueta="Médico que firma" {...de('prescriptorNombre')} />
        <div className="dos-columnas">
          <Campo etiqueta="Colegiatura (CMP)" {...de('prescriptorColegiatura')} />
          <Campo etiqueta="Fecha de la receta" type="date" {...de('fechaEmision')} />
        </div>
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button type="button" className="boton" disabled={ocupado} onClick={alCerrar}>
            Cancelar
          </button>
          <button className="boton principal" disabled={ocupado}>
            Agregar a la venta
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
