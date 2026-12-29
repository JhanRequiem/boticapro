/** Los módulos de `consola.plan.modulos`, como los lee la botica. */
export const MODULOS: Record<string, string> = {
  pos: 'Punto de venta',
  comprobantes: 'Comprobantes',
  inventario: 'Inventario por lote',
  encargos: 'Encargos',
  clientes: 'Clientes',
  caja: 'Caja y arqueo',
  proveedores: 'Proveedores',
  compras: 'Compras',
  cuentaspagar: 'Cuentas por pagar',
  controlados: 'Controlados',
  observatorio: 'Observatorio de precios',
  genericos: 'Genéricos (30 %)',
  temperatura: 'Temperatura',
  expediente: 'Expediente de inspección',
  panel: 'Panel del dueño',
  reportes: 'Reportes',
  crm: 'Campañas',
  traslados: 'Traslados entre sedes',
};

export const NOMBRE_DEL_ESTADO: Record<string, [string, 'bien' | 'aviso' | 'mal']> = {
  prueba: ['Prueba gratuita', 'aviso'],
  vencida: ['Prueba terminada', 'mal'],
  activa: ['Activa', 'bien'],
  morosa: ['Pago pendiente', 'aviso'],
  suspendida: ['Suspendida', 'mal'],
  cancelada: ['Cancelada', 'mal'],
};
