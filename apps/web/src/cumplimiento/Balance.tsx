export interface ProductoControlado {
  productoId: string;
  producto: string;
  libro: string;
  lista: string;
  saldoInicial: number;
  ingresos: number;
  dispensado: number;
  otrasSalidas: number;
  saldoFinal: number;
  dispensaciones: number;
  existencias: number;
}

/** Con cuánto empezó, qué entró, qué salió y con cuánto terminó cada controlado (RN-DIS-03). */
export function TablaBalance({ productos }: { productos: ProductoControlado[] }) {
  if (productos.length === 0) return <p>Esta sede no maneja productos controlados.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Producto</th>
          <th>Lista</th>
          <th className="numero">Saldo inicial</th>
          <th className="numero">Ingresos</th>
          <th className="numero">Dispensado</th>
          <th className="numero">Otras salidas</th>
          <th className="numero">Saldo final</th>
        </tr>
      </thead>
      <tbody>
        {productos.map((p) => (
          <tr key={p.productoId}>
            <td>{p.producto}</td>
            <td>{p.lista}</td>
            <td className="numero">{p.saldoInicial}</td>
            <td className="numero">{p.ingresos}</td>
            <td className="numero">{p.dispensado}</td>
            <td className="numero">{p.otrasSalidas}</td>
            <td className="numero">
              <b>{p.saldoFinal}</b>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
