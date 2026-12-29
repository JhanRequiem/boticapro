export type Alcance = 'esta' | 'todas';

/** El dueño puede mirar todas sus sedes juntas. Mirar no cambia dónde opera (RN-REP-02). */
export const ElegirSedes = ({
  valor,
  alCambiar,
}: {
  valor: Alcance;
  alCambiar: (valor: Alcance) => void;
}) => (
  <div className="pestanas sin-margen" role="group" aria-label="Qué sedes se muestran">
    {(
      [
        ['todas', 'Todas las sedes'],
        ['esta', 'Solo esta sede'],
      ] as const
    ).map(([cual, nombre]) => (
      <button
        key={cual}
        className={`boton chico ${valor === cual ? 'principal' : ''}`}
        aria-pressed={valor === cual}
        onClick={() => alCambiar(cual)}
      >
        {nombre}
      </button>
    ))}
  </div>
);
