/** Lo que el sitio dice de la empresa y del producto. Lo legal se completa antes de publicar. */
export const EMPRESA = {
  titular: 'Grupo de Soluciones Creativas',
  // Sin confirmar todavía: mientras estén vacíos, las páginas legales lo dicen.
  ruc: '',
  direccion: '',
  correo: '',
};

/** Solo dígitos, con código de país. Vacío: WhatsApp abre con el mensaje y la persona elige a quién. */
export const WHATSAPP: string = import.meta.env.PUBLIC_WHATSAPP ?? '';
export const URL_APP: string = import.meta.env.PUBLIC_URL_APP ?? 'https://app.boticapro.com';

export interface Modulo {
  id: string;
  img: string;
  tema: string;
  titulo: string;
  puntos: string[];
}

export const MODULOS: Modulo[] = [
  {
    id: 'venta',
    img: 'venta',
    tema: 'Venta y caja',
    titulo: 'Cobra rápido. El sistema elige el lote por ti.',
    puntos: [
      'Lector de código de barras y atajos de teclado: la venta avanza sin tocar el mouse.',
      'Caja, blíster o unidad suelta: descuenta las unidades correctas.',
      'Sale primero el lote que vence primero, aunque la venta se reparta entre dos.',
      'Efectivo, Yape, Plin, tarjeta o mixto, y arqueo a ciegas al cerrar el turno.',
    ],
  },
  {
    id: 'inventario',
    img: 'inventario',
    tema: 'Inventario por lote',
    titulo: 'Entérate de qué vence antes de que sea merma.',
    puntos: [
      'Stock por lote, con su vencimiento y su costo.',
      'Aviso a 30, 60 o 90 días, y canje con la droguería.',
      'Conteo por lote sin cerrar la botica.',
      'Kardex de cada producto, por sede.',
    ],
  },
  {
    id: 'controlados',
    img: 'controlados',
    tema: 'Controlados',
    titulo: 'El libro de control se llena al cobrar.',
    puntos: [
      'La receta especial se valida: vigencia de tres días y datos completos.',
      'Cada entrega queda anotada con su correlativo.',
      'El balance trimestral sale de lo que ya está anotado.',
      'Solo el químico farmacéutico dispensa. Los datos del paciente quedan reservados.',
    ],
  },
  {
    id: 'cumplimiento',
    img: 'genericos',
    tema: 'Cumplimiento',
    titulo: 'Lo que pide la inspección, medido cada día.',
    puntos: [
      'El 30 % de genéricos por principio activo, con las unidades que faltan.',
      'Los productos prohibidos no se pueden vender.',
      'Temperatura diaria, con acción correctiva obligatoria si sale de rango.',
      'Archivo para el Observatorio de precios y expediente listo para imprimir.',
    ],
  },
  {
    id: 'compras',
    img: 'compras',
    tema: 'Compras y droguerías',
    titulo: 'La factura de la droguería entra sola.',
    puntos: [
      'Importa el XML: productos, cantidades y costos sin volver a escribirlos.',
      'Lo que no se reconoce queda en revisión. Nada se carga a ciegas.',
      'Sugerencia de compra con lo que falta y con los encargos de tus clientes.',
      'Facturas y letras por pagar, con su vencimiento.',
    ],
  },
  {
    id: 'panel',
    img: 'panel',
    tema: 'Panel del dueño',
    titulo: 'Lo que pasa en tu botica cuando no estás.',
    puntos: [
      'Venta y margen por sede y por producto.',
      'Diferencias de caja acumuladas por persona.',
      'Anulaciones y ajustes de inventario que se repiten.',
      'Todas tus sedes en una sola pantalla.',
    ],
  },
];

export const PLANES = [
  {
    id: 'botica',
    nombre: 'Botica',
    precio: 79,
    unidad: 'al mes',
    para: 'Para vender y controlar el inventario.',
    recomendado: false,
    incluye: [
      '1 sede, hasta 4 usuarios',
      'Punto de venta y boletas electrónicas',
      'Inventario por lote',
      'Caja con arqueo a ciegas',
      'Compras, proveedores y encargos',
    ],
  },
  {
    id: 'cumplimiento',
    nombre: 'Botica + Cumplimiento',
    precio: 129,
    unidad: 'al mes',
    para: 'Para estar en regla ante DIGEMID todo el año.',
    recomendado: true,
    incluye: [
      'Todo lo del plan Botica',
      '1 sede, hasta 8 usuarios',
      'Controlados: receta especial, libro y balance',
      '30 % de genéricos, temperatura y prohibidos',
      'Observatorio y expediente de inspección',
      'Panel del dueño y reportes',
    ],
  },
  {
    id: 'cadena',
    nombre: 'Cadena',
    precio: 99,
    unidad: 'por sede al mes',
    para: 'Para tres locales o más.',
    recomendado: false,
    incluye: [
      'Todo lo de Cumplimiento',
      'Sedes y usuarios sin tope',
      'Traslados entre sedes',
      'Panel de todas las sedes',
      'Clientes y campañas con su permiso',
    ],
  },
];

/** Módulo y si lo trae cada plan, en el orden de PLANES. Es lo que la API deja usar (doc 08). */
export const COMPARACION: [string, boolean, boolean, boolean][] = [
  ['Punto de venta y comprobantes electrónicos', true, true, true],
  ['Inventario por lote', true, true, true],
  ['Caja, turnos y arqueo', true, true, true],
  ['Compras, XML de droguerías y encargos', true, true, true],
  ['Cuentas por pagar', false, true, true],
  ['Controlados: libro y balance', false, true, true],
  ['Medición del 30 % de genéricos', false, true, true],
  ['Temperatura y humedad', false, true, true],
  ['Observatorio de precios', false, true, true],
  ['Expediente de inspección', false, true, true],
  ['Panel del dueño y reportes', false, true, true],
  ['Traslados entre sedes', false, false, true],
  ['Campañas a clientes', false, false, true],
];

export const PREGUNTAS: [string, string][] = [
  [
    '¿Necesito instalar algo?',
    'No. BoticaPro funciona en el navegador. Para el mostrador basta una computadora, un lector de código de barras y una impresora térmica de 80 mm.',
  ],
  [
    '¿Qué pasa con la información de mi sistema anterior?',
    'Traes tu inventario desde Excel o CSV: productos, lotes con vencimiento, cantidades y precios. El sistema te muestra qué reconoció y qué falta corregir antes de guardar.',
  ],
  [
    '¿Emite boletas y facturas electrónicas?',
    'Sí: boletas, facturas y notas de crédito, con una serie por cada local.',
  ],
  [
    '¿Quién ve los datos de mis pacientes?',
    'Solo el químico farmacéutico y el director técnico. Para los demás aparecen reservados, y cada consulta queda registrada.',
  ],
  [
    '¿Hay permanencia?',
    'No. Cambias de plan o cancelas cuando quieras. Tus datos no se borran y puedes exportarlos.',
  ],
  [
    '¿Qué pasa si se va el internet?',
    'BoticaPro necesita conexión. Conviene tener a mano los datos de un celular. Lo que ya registraste no se pierde.',
  ],
];
