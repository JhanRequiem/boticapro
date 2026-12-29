import { Indicadores, Tabla, useDatos } from '@boticapro/ui';
import { useState } from 'react';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { soles } from '../dinero';
import { fechaYHora, hoyEnLima } from '../fechas';
import { costo } from './costo';
import type { Lote } from './Inventario';

const TIPOS: Record<string, string> = {
  ingreso_inicial: 'Inventario inicial',
  ingreso_compra: 'Compra',
  venta: 'Venta',
  devolucion_venta: 'Devolución',
  ajuste_conteo: 'Ajuste por conteo',
  canje_salida: 'Canje',
  baja: 'Baja',
  traslado_salida: 'Traslado: salió',
  traslado_entrada: 'Traslado: entró',
};

interface Datos {
  producto: string;
  stock: number;
  vencidas: number;
  valorizado?: string;
  hayMas: boolean;
  movimientos: {
    id: string;
    creadoEn: string;
    tipo: string;
    cantidad: number;
    lote: string;
    costoUnitario?: string;
    documento: string | null;
    motivo: string | null;
    usuario: string;
    saldo: number;
    saldoValorizado?: string;
  }[];
}

/** Por qué hay lo que hay: cada entrada y salida con el saldo que dejó (RN-INV-09). */
export function Kardex({ lote, alCerrar }: { lote: Lote; alCerrar: () => void }) {
  const [desde, setDesde] = useState(hoyEnLima(-30));
  const [hasta, setHasta] = useState(hoyEnLima());
  const { datos, falla } = useDatos<Datos>(
    desde && hasta ? `productos/${lote.productoId}/kardex?desde=${desde}&hasta=${hasta}` : null,
  );
  const conCosto = datos?.valorizado !== undefined;
  return (
    <Dialogo ancho titulo={`Kardex · ${lote.producto}`} alCerrar={alCerrar}>
      <div className="dos-columnas">
        <Campo etiqueta="Desde" type="date" value={desde} alCambiar={setDesde} />
        <Campo etiqueta="Hasta" type="date" value={hasta} alCambiar={setHasta} />
      </div>
      <Falla mensaje={falla} />
      {datos && (
        <Indicadores
          de={[
            {
              nombre: 'Unidades en estante',
              valor: datos.stock,
              nota: datos.vencidas ? `${datos.vencidas} vencidas` : 'En esta sede',
            },
            { nombre: 'Valorizado', valor: datos.valorizado && soles(datos.valorizado) },
          ]}
        />
      )}
      <Tabla
        filas={datos?.movimientos}
        clave={(m) => m.id}
        vacio="Sin movimientos en esas fechas."
        columnas={[
          {
            titulo: 'Cuándo',
            celda: (m) => (
              <>
                {fechaYHora(m.creadoEn)}
                <small className="tenue">{m.usuario}</small>
              </>
            ),
          },
          {
            titulo: 'Movimiento',
            celda: (m) => (
              <>
                {TIPOS[m.tipo] ?? m.tipo}
                <small className="tenue">
                  {m.documento ?? (m.tipo === 'ingreso_inicial' ? '' : m.motivo)}
                </small>
              </>
            ),
          },
          { titulo: 'Lote', celda: (m) => m.lote },
          {
            titulo: 'Unidades',
            numero: true,
            celda: (m) => (m.cantidad > 0 ? `+${m.cantidad}` : `− ${-m.cantidad}`),
          },
          conCosto && { titulo: 'Costo', numero: true, celda: (m) => costo(m.costoUnitario!) },
          { titulo: 'Saldo', numero: true, celda: (m) => <b>{m.saldo}</b> },
          conCosto && {
            titulo: 'Saldo valorizado',
            numero: true,
            celda: (m) => soles(m.saldoValorizado!),
          },
        ]}
      />
      {datos?.hayMas && <p className="tenue">Hay más. Acorta las fechas.</p>}
    </Dialogo>
  );
}
