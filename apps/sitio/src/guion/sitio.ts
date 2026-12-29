import { enlaceDeWhatsapp, origenDe, type Origen } from './origen';

const CLAVE = 'boticapro.origen';
const leerOrigen = (): Origen | null => {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null') as Origen | null;
  } catch {
    return null;
  }
};
const origen = origenDe(new URL(location.href), document.referrer, leerOrigen());
try {
  sessionStorage.setItem(CLAVE, JSON.stringify(origen));
} catch {
  // Sin almacenamiento se pierde la primera página, no el envío.
}

/** Cuenta que algo pasó. Sin nombre, sin cookie y sin identificador (doc 11 §5, Medición). */
function medir(tipo: string): void {
  void fetch('/api/publico/eventos', {
    method: 'POST',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tipo,
      pagina: location.pathname,
      utmSource: origen.utmSource,
      utmCampaign: origen.utmCampaign,
    }),
  }).catch(() => {});
}
medir('visita');
if (location.pathname.startsWith('/precios')) medir('precios');

// ---------------------------------------------------------------- menú y WhatsApp
const menu = document.querySelector<HTMLElement>('#menu')!;
const abrirMenu = document.querySelector<HTMLButtonElement>('#abrir-menu')!;
abrirMenu.addEventListener('click', () => {
  abrirMenu.setAttribute('aria-expanded', String(menu.classList.toggle('abierto')));
});
for (const enlace of document.querySelectorAll<HTMLAnchorElement>('[data-whatsapp]')) {
  enlace.href = enlaceDeWhatsapp(enlace.dataset.whatsapp!, location.pathname);
  enlace.addEventListener('click', () => medir('whatsapp'));
}

// ---------------------------------------------------------------- video: nada se baja hasta tocarlo
for (const boton of document.querySelectorAll<HTMLButtonElement>('[data-video]')) {
  boton.addEventListener('click', () => {
    const { video, subtitulos } = boton.dataset;
    const reproductor = document.createElement('video');
    Object.assign(reproductor, { src: video, controls: true, autoplay: true, playsInline: true });
    const pista = document.createElement('track');
    Object.assign(pista, {
      kind: 'captions',
      src: subtitulos,
      srclang: 'es',
      label: 'Español',
      default: true,
    });
    reproductor.append(pista);
    boton.replaceWith(reproductor);
    reproductor.focus();
    medir('video');
  });
}

// ---------------------------------------------------------------- blog
const lista = document.querySelector('[data-articulos]');
if (lista) {
  const articulos = [...lista.querySelectorAll<HTMLElement>('[data-categoria]')];
  const vacio = document.querySelector<HTMLElement>('[data-sin-articulos]')!;
  const buscar = document.querySelector<HTMLInputElement>('#buscar')!;
  const botones = [...document.querySelectorAll<HTMLButtonElement>('[data-filtro]')];
  const plano = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const pintar = () => {
    const categoria = botones.find((b) => b.ariaPressed === 'true')?.dataset.filtro;
    const texto = plano(buscar.value.trim());
    for (const a of articulos) {
      a.hidden =
        (!!categoria && a.dataset.categoria !== categoria) || !plano(a.textContent).includes(texto);
    }
    vacio.hidden = articulos.some((a) => !a.hidden);
  };
  buscar.addEventListener('input', pintar);
  for (const boton of botones) {
    boton.addEventListener('click', () => {
      for (const b of botones) b.ariaPressed = String(b === boton);
      pintar();
    });
  }
}

// ---------------------------------------------------------------- formularios
type Respuesta = Record<string, unknown>;
async function enviar(ruta: string, cuerpo: Respuesta): Promise<Respuesta> {
  const respuesta = await fetch(`/api/publico/${ruta}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  }).catch(() => null);
  if (!respuesta) throw new Error('No hay conexión. Revisa tu internet y vuelve a enviarlo.');
  const datos = (await respuesta.json().catch(() => ({}))) as Respuesta;
  if (!respuesta.ok) {
    throw new Error(
      typeof datos.message === 'string' && respuesta.status < 500
        ? datos.message
        : 'No pudimos recibirlo. Vuelve a intentarlo en unos minutos.',
    );
  }
  return datos;
}

for (const formulario of document.querySelectorAll<HTMLFormElement>('form[data-ruta]')) {
  const falla = formulario.querySelector<HTMLElement>('[role=alert]')!;
  const boton = formulario.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const listo = formulario.parentElement!.querySelector<HTMLElement>('[data-listo]')!;
  const ruta = formulario.dataset.ruta!;
  if (ruta === 'registro') {
    formulario.addEventListener('input', () => medir('registro_inicio'), { once: true });
    prepararRegistro(formulario);
  }
  formulario.addEventListener('submit', (evento) => {
    evento.preventDefault();
    falla.textContent = '';
    boton.disabled = true;
    const casillas = [...formulario.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
    const datos = {
      ...Object.fromEntries(new FormData(formulario)),
      ...Object.fromEntries(casillas.map(({ name, checked }) => [name, checked])),
      origen,
    };
    enviar(ruta, datos)
      .then((respuesta) => {
        if (ruta === 'registro') medir('registro_fin');
        if (ruta === 'reclamos') llenarConstancia(listo, respuesta, new FormData(formulario));
        formulario.hidden = true;
        listo.hidden = false;
        listo.focus();
      })
      .catch((error: Error) => {
        falla.textContent = error.message;
      })
      .finally(() => {
        boton.disabled = false;
      });
  });
}

/** Con el RUC completo se trae la razón social; si no hay padrón, la escribe la persona. */
function prepararRegistro(formulario: HTMLFormElement): void {
  const plan = new URLSearchParams(location.search).get('plan');
  const planes = formulario.elements.namedItem('plan') as HTMLSelectElement;
  if ([...planes.options].some(({ value }) => value === plan)) planes.value = plan!;
  const ruc = formulario.elements.namedItem('ruc') as HTMLInputElement;
  const razon = formulario.elements.namedItem('razonSocial') as HTMLInputElement;
  const nota = formulario.querySelector<HTMLElement>('#nota-ruc')!;
  ruc.addEventListener('input', () => {
    const numero = ruc.value.trim();
    nota.textContent = '';
    if (!/^\d{11}$/.test(numero)) return;
    void fetch(`/api/publico/ruc/${numero}`)
      .then(async (respuesta) => {
        const datos = (await respuesta.json()) as { razonSocial?: string; message?: string };
        if (ruc.value.trim() !== numero) return;
        if (!respuesta.ok) nota.textContent = datos.message ?? '';
        else if (datos.razonSocial) razon.value = datos.razonSocial;
      })
      .catch(() => {});
  });
}

/** La constancia con su número: es lo que la persona imprime o guarda (CS-08). */
function llenarConstancia(listo: HTMLElement, { numero, creadoEn }: Respuesta, datos: FormData) {
  const fecha = new Date(String(creadoEn));
  const valores: Record<string, string> = {
    hoja: `${String(numero).padStart(5, '0')}-${fecha.toLocaleDateString('es-PE', { year: 'numeric', timeZone: 'America/Lima' })}`,
    fecha: fecha.toLocaleString('es-PE', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'America/Lima',
    }),
  };
  for (const hueco of listo.querySelectorAll<HTMLElement>('[data-valor]')) {
    const campo = hueco.dataset.valor!;
    hueco.textContent = valores[campo] ?? (String(datos.get(campo) ?? '') || 'No indicó');
  }
  listo.querySelector('button')!.addEventListener('click', () => print());
}
