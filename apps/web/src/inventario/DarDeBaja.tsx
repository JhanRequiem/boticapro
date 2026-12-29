import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { useAccion } from '../useAccion';
import type { Lote } from './Inventario';

export function DarDeBaja({
  lote,
  alCerrar,
  alSalir,
}: {
  lote: Lote;
  alCerrar: () => void;
  alSalir: (mensaje: string) => void;
}) {
  const [unidades, setUnidades] = useState(String(lote.stock));
  const [motivo, setMotivo] = useState('');
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'bajas', { loteId: lote.id, unidades: Number(unidades), motivo });
      alSalir(`Salieron ${unidades} unidades del lote ${lote.lote}.`);
    });
  }
  return (
    <Dialogo titulo={`Baja · ${lote.producto}`} alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <p className="tenue">
          Lote {lote.lote}, con {lote.stock} unidades. Es para lo roto, perdido o destruido: queda
          en el kardex con tu usuario. Si la droguería lo recibe, usa «Canje».
        </p>
        <Campo etiqueta="Unidades" inputMode="numeric" value={unidades} alCambiar={setUnidades} />
        <Campo etiqueta="Por qué" data-foco value={motivo} alCambiar={setMotivo} />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton peligro" disabled={ocupado}>
            Dar de baja
          </button>
        </div>
      </form>
    </Dialogo>
  );
}
