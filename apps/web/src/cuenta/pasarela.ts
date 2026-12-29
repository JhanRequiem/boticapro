export interface TarjetaTokenizada {
  token: string;
  marca: string;
  ultimos4: string;
  venceMes: number;
  venceAnio: number;
}

/**
 * RN-PLA-04: el número se queda en el navegador. Esta es la pasarela de prueba; al contratar la
 * de verdad (D-06), su propio formulario devuelve el mismo resultado y este archivo cambia.
 */
export function tokenizar(numero: string, vence: string): TarjetaTokenizada {
  const digitos = numero.replace(/\D/g, '');
  if (digitos.length < 13 || digitos.length > 19 || !pasaLuhn(digitos)) {
    throw new Error('Revisa el número de la tarjeta');
  }
  const fecha = /^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/.exec(vence.trim());
  if (!fecha || Number(fecha[1]) < 1 || Number(fecha[1]) > 12) {
    throw new Error('Escribe el vencimiento como MM/AA');
  }
  const ultimos4 = digitos.slice(-4);
  const letras = crypto.randomUUID().replace(/\d/g, (d) => 'ghijklmnop'[Number(d)]!);
  return {
    token: `tok_prueba_${letras}${ultimos4 === '0002' ? '_rechaza' : ''}`,
    marca: digitos.startsWith('4')
      ? 'Visa'
      : digitos.startsWith('5')
        ? 'Mastercard'
        : digitos.startsWith('3')
          ? 'American Express'
          : 'Tarjeta',
    ultimos4,
    venceMes: Number(fecha[1]),
    venceAnio: Number(fecha[2]!.length === 2 ? `20${fecha[2]}` : fecha[2]),
  };
}

function pasaLuhn(digitos: string): boolean {
  const suma = [...digitos].reverse().reduce((total, d, i) => {
    const n = Number(d) * (i % 2 ? 2 : 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return suma % 10 === 0;
}
