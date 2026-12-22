/**
 * Sitio público.
 *
 * **Sin service worker**: es una página de lectura que tiene que abrir rápido en
 * un celular con señal mala, y no debe arrastrar el bundle de administración.
 *
 * Ver `docs/ARCHITECTURE.md` §3.
 */

import { Footer, IndicadorDeAmbiente } from '@bal/ui';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { NavegacionAccesible } from './components/NavegacionAccesible.js';
import { A_LA_APP, Cargando, Encabezado, EnlaceInterno, Screen } from './components/ui.js';
import { ProveedorDeTemporadas, useTemporadaActiva } from './lib/temporada.js';
import { HomePage } from './pages/Home.js';
import { handicapActivo, RUTA_DE_HANDICAP } from './pages/handicap/activo.js';
import { RankingPage } from './pages/Ranking.js';
import { TournamentPage, TournamentsPage } from './pages/Tournaments.js';

/*
  **Bajo demanda, las páginas de un arquero** (`FE-51`, Fase 11). Antes no convenía: pesaban ≈4 KB
  entre tres y partirlas no bajaba el inicial (`TECHNICAL.md` §5). Con el resumen por modalidad y
  el gráfico del recorrido, la tarjeta sola dejó el inicial en 120,67 KB, arriba del tope de 120.
  Son las páginas a las que se llega desde otra: nadie entra a la landing por una tarjeta.
*/
const ScorecardPage = lazy(() =>
  import('./pages/Scorecard.js').then((m) => ({ default: m.ScorecardPage })),
);
// `FE-82`: Arena se carga bajo demanda; la portada no paga su peso.
const ArenaPage = lazy(() => import('./pages/Arena.js').then((m) => ({ default: m.ArenaPage })));
const ArcherPage = lazy(() => import('./pages/Archer.js').then((m) => ({ default: m.ArcherPage })));
const ArchersPage = lazy(() =>
  import('./pages/Archers.js').then((m) => ({ default: m.ArchersPage })),
);
/*
  El alta valida con el mismo schema que el servidor (`ArcherSelfRegisterSchema`), y con él viene
  Zod entero. Es la única página de la landing que lo usa: no tiene por qué bajar en la portada.
*/
const ArcherRegisterPage = lazy(() =>
  import('./pages/ArcherRegister.js').then((m) => ({ default: m.ArcherRegisterPage })),
);

// Módulo removible (Fase 16): si está apagado, este código no baja nunca.
const HandicapPage = lazy(() =>
  import('./pages/Handicap.js').then((m) => ({ default: m.HandicapPage })),
);

/** Mientras baja el código de la página: lo mismo que se ve mientras bajan sus datos. */
function CargandoPagina() {
  return (
    <Screen>
      <Cargando texto="Cargando la página…" forma="pantalla" />
    </Screen>
  );
}

/** El pie, con la temporada activa que comparte `ProveedorDeTemporadas`. */
function PieDelSitio() {
  const temporada = useTemporadaActiva();
  return (
    <Footer
      enlace={EnlaceInterno}
      hrefApp={A_LA_APP}
      temporada={temporada?.name ?? null}
      paginasExtra={handicapActivo() ? [{ texto: 'Hándicap', href: RUTA_DE_HANDICAP }] : []}
    />
  );
}

export function App() {
  return (
    <ProveedorDeTemporadas>
      <BrowserRouter>
        <NavegacionAccesible />

        {/*
        **Un documento, no una app** (`REF7-5` / `L-2`). Scrollea la página entera: el encabezado
        es sticky y el pie va al final, después del contenido.

        Hasta `REF7-5` era `h-dvh overflow-hidden` con el medio scrolleando entre un encabezado y
        un pie fijos, como la PWA. En una landing eso no tiene sentido y el pie se comía ~80px de
        alto útil. `min-h-dvh` + `flex-1` en el `main` sólo hace que, en una página corta, el pie
        quede abajo de la ventana en vez de flotar en el medio.

        Al navegar, `useAlCambiarDeRuta` lleva la ventana arriba: no hay contenedor de scroll.
      */}
        <div className="min-h-dvh flex flex-col">
          {/*
            El primer enlace salta al contenido (`REF7-12`): con el encabezado nuevo hay ocho
            paradas de Tab antes (marca, cinco secciones, tema, «Ingresar»). Visible sólo con foco.
          */}
          <a
            href="#contenido"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-30 focus:rounded-[var(--radius-md)] focus:bg-[var(--surface)] focus:px-4 focus:py-3 focus:font-semibold focus:text-[var(--ink)] focus:border focus:border-[var(--line-strong)]"
          >
            Saltar al contenido
          </a>

          {/* «Estás en modo desarrollo», sobre el encabezado. En producción no dibuja nada. */}
          <IndicadorDeAmbiente />
          <Encabezado />

          <main id="contenido" tabIndex={-1} className="flex-1">
            <Suspense fallback={<CargandoPagina />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/alta" element={<ArcherRegisterPage />} />
                <Route path="/ranking" element={<RankingPage />} />
                <Route path="/torneos" element={<TournamentsPage />} />
                <Route path="/torneos/:id" element={<TournamentPage />} />
                <Route path="/torneos/:id/arena" element={<ArenaPage />} />
                <Route
                  path="/torneos/:id/participantes/:participantId"
                  element={<ScorecardPage />}
                />
                <Route path="/arqueros" element={<ArchersPage />} />
                <Route path="/arqueros/:id" element={<ArcherPage />} />
                {handicapActivo() && <Route path={RUTA_DE_HANDICAP} element={<HandicapPage />} />}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </main>

          {/* Uno solo para todo el sitio, al final del documento. */}
          <PieDelSitio />
        </div>
      </BrowserRouter>
    </ProveedorDeTemporadas>
  );
}
