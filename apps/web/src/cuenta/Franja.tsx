import { dia, hoyEnLima } from '@boticapro/ui';
import type { Sesion } from '../sesion';

const DIAS_DE_AVISO = 7;

/** Sobre toda la pantalla: que esto es una sesión de soporte, o que la cuenta necesita atención. */
export function Franja({ sesion, alPagar }: { sesion: Sesion; alPagar?: () => void }) {
  const { soporte, cuenta, pruebaHasta, empresa } = sesion;
  if (soporte) {
    return (
      <p className="franja" role="status">
        <b>Sesión de soporte en {empresa}.</b> Solo lectura, sin datos de pacientes. Todo queda en
        la bitácora de la botica.
      </p>
    );
  }
  const texto =
    cuenta === 'prueba' && pruebaHasta && pruebaHasta <= hoyEnLima(DIAS_DE_AVISO)
      ? `Tu prueba gratuita termina el ${dia(pruebaHasta)}.`
      : {
          vencida: 'Tu prueba gratuita terminó. Puedes ver y exportar todo, pero no registrar.',
          morosa: 'No se pudo cobrar tu suscripción. Lo volveremos a intentar.',
          suspendida:
            'Cuenta suspendida por falta de pago. Puedes ver y exportar todo, pero no registrar.',
          cancelada: 'Esta cuenta está cancelada. Puedes ver y exportar todo.',
        }[cuenta];
  if (!texto) return null;
  return (
    <p className="franja aviso" role="status">
      {texto}{' '}
      {alPagar && (
        <button className="boton chico" onClick={alPagar}>
          Ir a mi suscripción
        </button>
      )}
    </p>
  );
}
