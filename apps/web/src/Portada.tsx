import type { ReactNode } from 'react';
import logoBlanco from './img/logo-blanco.png';
import logo from './img/logo.png';

/** Lo que se ve antes de entrar a trabajar: la marca a un lado y el paso actual al otro. */
export function Portada({ children }: { children: ReactNode }) {
  return (
    <div className="portada">
      <aside className="portada-marca">
        <img src={logoBlanco} alt="BoticaPro" />
        <div>
          <p className="lema">Tu botica, en regla y al día.</p>
          <p>Venta, lotes y vencimientos de cada sede en un solo lugar.</p>
        </div>
        <svg className="portada-cruz" viewBox="0 0 200 200" aria-hidden="true">
          <path d="M70 10h60a12 12 0 0 1 12 12v36h36a12 12 0 0 1 12 12v60a12 12 0 0 1-12 12h-36v36a12 12 0 0 1-12 12H70a12 12 0 0 1-12-12v-36H22a12 12 0 0 1-12-12V70a12 12 0 0 1 12-12h36V22a12 12 0 0 1 12-12z" />
        </svg>
      </aside>
      <main className="portada-paso">
        <div className="portada-caja">
          <img className="portada-logo para-claro" src={logo} alt="" />
          <img className="portada-logo para-oscuro" src={logoBlanco} alt="" />
          {children}
        </div>
      </main>
    </div>
  );
}
