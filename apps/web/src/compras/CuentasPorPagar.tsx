import {
  Aviso,
  Barras,
  Elegir,
  Etiqueta,
  Indicadores,
  Marcar,
  Tabla,
  Titulo,
  useDatos,
} from '@boticapro/ui';
import { useState, type FormEvent } from 'react';
import { pedir } from '../api';
import { Campo, Falla } from '../Campo';
import { Dialogo } from '../Dialogo';
import { centimos, soles } from '../dinero';
import { dia, hoyEnLima } from '../fechas';
import { useAccion } from '../useAccion';
import type { Proveedor } from './Proveedores';

interface Documento {
  id: string;
  tipo: keyof typeof TIPOS;
  numero: string;
  proveedor: string;
  emitidoEl: string;
  venceEl: string;
  dias: number;
  monto: string;
  saldo: string;
}
const TIPOS = { factura: 'Factura', letra: 'Letra', nota_credito: 'Nota de crédito' };

export function CuentasPorPagar() {
  const [todos, setTodos] = useState(false);
  const { datos, falla, recargar } = useDatos<{
    documentos: Documento[];
    resumen: { deuda: string; vencido: string; estaSemana: string };
  }>(`cuentas-por-pagar${todos ? '?todos=si' : ''}`);
  const { datos: lista, recargar: recargarDeudas } = useDatos<{ proveedores: Proveedor[] }>(
    'proveedores',
  );
  const [pagando, setPagando] = useState<Documento>();
  const [creando, setCreando] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const listo = (mensaje: string) => {
    setPagando(undefined);
    setCreando(false);
    setAviso(mensaje);
    recargar();
    recargarDeudas();
  };
  const conDeuda = lista?.proveedores.filter((p) => centimos(p.deuda)! > 0) ?? [];

  return (
    <>
      <Titulo
        detalle="Facturas y letras de las droguerías. El saldo es siempre el documento menos sus pagos."
        acciones={
          <button className="boton principal" onClick={() => setCreando(true)}>
            Registrar documento
          </button>
        }
      >
        Cuentas por pagar
      </Titulo>
      <Aviso>{aviso}</Aviso>
      <Falla mensaje={falla} />
      {datos && (
        <Indicadores
          de={[
            { nombre: 'Deuda', valor: soles(datos.resumen.deuda) },
            {
              nombre: 'Vencido',
              valor: soles(datos.resumen.vencido),
              tono: centimos(datos.resumen.vencido) ? 'mal' : undefined,
            },
            { nombre: 'Vence en 7 días', valor: soles(datos.resumen.estaSemana) },
          ]}
        />
      )}
      <Marcar marcado={todos} alCambiar={setTodos}>
        Mostrar también lo pagado
      </Marcar>
      <Tabla
        filas={datos?.documentos}
        clave={(d) => d.id}
        vacio="No se le debe nada a ninguna droguería."
        columnas={[
          { titulo: 'Proveedor', celda: (d) => <b>{d.proveedor}</b> },
          {
            titulo: 'Documento',
            celda: (d) => (
              <>
                {d.numero}
                <small className="tenue">{TIPOS[d.tipo]}</small>
              </>
            ),
          },
          {
            titulo: 'Vence',
            celda: (d) => (
              <>
                {dia(d.venceEl)}
                {centimos(d.saldo) !== 0 && d.tipo !== 'nota_credito' && d.dias <= 7 && (
                  <small>
                    <Etiqueta tono={d.dias < 0 ? 'mal' : 'aviso'}>
                      {d.dias < 0 ? 'Vencido' : d.dias === 0 ? 'Hoy' : `En ${d.dias} días`}
                    </Etiqueta>
                  </small>
                )}
              </>
            ),
          },
          { titulo: 'Monto', numero: true, celda: (d) => soles(d.monto) },
          { titulo: 'Saldo', numero: true, celda: (d) => <b>{soles(d.saldo)}</b> },
          {
            titulo: <span className="oculto">Acciones</span>,
            numero: true,
            celda: (d) =>
              centimos(d.saldo) !== 0 && (
                <button className="boton chico" onClick={() => setPagando(d)}>
                  {d.tipo === 'nota_credito' ? 'Aplicar' : 'Pagar'}
                </button>
              ),
          },
        ]}
      />
      {conDeuda.length > 0 && (
        <section className="tarjeta ancha">
          <h2>Deuda por proveedor</h2>
          <Barras
            de={conDeuda.map((p) => ({
              nombre: p.razonSocial,
              valor: centimos(p.deuda)!,
              texto: soles(p.deuda),
            }))}
          />
        </section>
      )}
      {pagando && (
        <Pagar documento={pagando} alCerrar={() => setPagando(undefined)} alPagar={listo} />
      )}
      {creando && (
        <NuevoDocumento
          proveedores={lista?.proveedores ?? []}
          alCerrar={() => setCreando(false)}
          alCrear={listo}
        />
      )}
    </>
  );
}

function Pagar({
  documento,
  alCerrar,
  alPagar,
}: {
  documento: Documento;
  alCerrar: () => void;
  alPagar: (mensaje: string) => void;
}) {
  const [monto, setMonto] = useState(documento.saldo);
  const [pagadoEl, setPagadoEl] = useState(hoyEnLima());
  const [medio, setMedio] = useState('Transferencia');
  const { ocupado, mensaje, ejecutar } = useAccion();
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      const { saldo } = await pedir<{ saldo: string }>(
        'POST',
        `cuentas-por-pagar/${documento.id}/pagos`,
        { monto: monto.trim().replace(',', '.'), pagadoEl, medio },
      );
      alPagar(
        centimos(saldo)
          ? `${documento.numero}: quedan ${soles(saldo)}.`
          : `${documento.numero} quedó pagado.`,
      );
    });
  }
  return (
    <Dialogo
      titulo={`${documento.proveedor} · ${documento.numero}`}
      alCerrar={ocupado ? undefined : alCerrar}
    >
      <form onSubmit={enviar}>
        <p className="por-cobrar">{soles(documento.saldo)}</p>
        <div className="dos-columnas">
          <Campo etiqueta="Monto (S/)" inputMode="decimal" value={monto} alCambiar={setMonto} />
          <Campo etiqueta="Fecha" type="date" value={pagadoEl} alCambiar={setPagadoEl} />
        </div>
        <Elegir
          etiqueta="Cómo se pagó"
          value={medio}
          alCambiar={setMedio}
          opciones={['Transferencia', 'Efectivo', 'Depósito', 'Cheque', 'Compensación'].map(
            (valor) => ({
              valor,
              nombre: valor,
            }),
          )}
        />
        <Falla mensaje={mensaje} />
        <div className="acciones">
          <button className="boton principal" disabled={ocupado}>
            Registrar pago
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function NuevoDocumento({
  proveedores,
  alCerrar,
  alCrear,
}: {
  proveedores: Proveedor[];
  alCerrar: () => void;
  alCrear: (mensaje: string) => void;
}) {
  const [d, setD] = useState({
    proveedorId: proveedores.length === 1 ? proveedores[0]!.id : '',
    tipo: 'factura',
    numero: '',
    emitidoEl: hoyEnLima(),
    venceEl: '',
    monto: '',
  });
  const { ocupado, mensaje, ejecutar } = useAccion();
  const cambiar = (campo: keyof typeof d) => (valor: string) => setD({ ...d, [campo]: valor });
  function enviar(evento: FormEvent) {
    evento.preventDefault();
    void ejecutar(async () => {
      await pedir('POST', 'cuentas-por-pagar', { ...d, monto: d.monto.trim().replace(',', '.') });
      alCrear(`${d.numero} quedó registrado.`);
    });
  }
  return (
    <Dialogo titulo="Registrar documento" alCerrar={ocupado ? undefined : alCerrar}>
      <form onSubmit={enviar}>
        <Elegir
          etiqueta="Proveedor"
          vacia="Elige uno"
          value={d.proveedorId}
          alCambiar={cambiar('proveedorId')}
          opciones={proveedores.map((p) => ({ valor: p.id, nombre: p.razonSocial }))}
        />
        <div className="dos-columnas">
          <Elegir
            etiqueta="Tipo"
            value={d.tipo}
            alCambiar={cambiar('tipo')}
            opciones={Object.entries(TIPOS).map(([valor, nombre]) => ({ valor, nombre }))}
          />
          <Campo
            etiqueta="Número"
            placeholder="F001-0001234"
            value={d.numero}
            alCambiar={cambiar('numero')}
          />
          <Campo
            etiqueta="Fecha de emisión"
            type="date"
            value={d.emitidoEl}
            alCambiar={cambiar('emitidoEl')}
          />
          <Campo
            etiqueta="Vence"
            type="date"
            nota="Vacío: se cuenta con los días de crédito del proveedor."
            value={d.venceEl}
            alCambiar={cambiar('venceEl')}
          />
          <Campo
            etiqueta="Monto (S/)"
            inputMode="decimal"
            value={d.monto}
            alCambiar={cambiar('monto')}
          />
        </div>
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
