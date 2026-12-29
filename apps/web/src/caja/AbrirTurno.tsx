import { useState, type FormEvent } from 'react';
import { Campo, Falla } from '../Campo';
import { aTexto, centimos } from '../dinero';
import { useAccion } from '../useAccion';
import { abrirTurno, type Turno } from './turno';

export function AbrirTurno({ alAbrir }: { alAbrir: (turno: Turno | null) => void }) {
  const [monto, setMonto] = useState('');
  const { ocupado, mensaje, setMensaje, ejecutar } = useAccion();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const valor = centimos(monto);
    if (valor === null || valor < 0) {
      return setMensaje('Escribe con cuánto efectivo empieza la caja, aunque sea 0');
    }
    void ejecutar(async () => alAbrir((await abrirTurno(aTexto(valor))).turno));
  }

  return (
    <form className="tarjeta" onSubmit={enviar}>
      <h2>Abre la caja para vender</h2>
      <p className="tenue">Cuenta el efectivo con el que empiezas. Con eso se compara el cierre.</p>
      <Campo
        etiqueta="Efectivo inicial (S/)"
        inputMode="decimal"
        placeholder="150.00"
        autoFocus
        value={monto}
        alCambiar={setMonto}
      />
      <Falla mensaje={mensaje} />
      <button className="boton principal" disabled={ocupado}>
        Abrir turno
      </button>
    </form>
  );
}
