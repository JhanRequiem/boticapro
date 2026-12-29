/** De dónde llegó la persona: la primera página, el referente y los UTM con los que entró. */
export interface Origen {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  paginaEntrada: string;
  referente?: string;
}

/**
 * Se conserva el primero, salvo que la persona vuelva a entrar por una campaña. El referente solo
 * vale si es de otro sitio, y sin lo que lleve después de la dirección.
 */
export function origenDe(url: URL, referente: string, anterior: Origen | null): Origen {
  const utmSource = url.searchParams.get('utm_source') ?? undefined;
  if (anterior && !utmSource) return anterior;
  const de = URL.canParse(referente) ? new URL(referente) : null;
  return {
    utmSource,
    utmMedium: url.searchParams.get('utm_medium') ?? undefined,
    utmCampaign: url.searchParams.get('utm_campaign') ?? undefined,
    paginaEntrada: url.pathname,
    referente: de && de.host !== url.host ? de.origin + de.pathname : undefined,
  };
}

/** El mensaje lleva la página: quien atiende sabe de qué estaba leyendo (CS-07). */
export const enlaceDeWhatsapp = (numero: string, pagina: string) =>
  `https://wa.me/${numero}?text=${encodeURIComponent(
    `Hola, estoy viendo ${pagina === '/' ? 'la página de inicio' : pagina} de BoticaPro y quiero información.`,
  )}`;
