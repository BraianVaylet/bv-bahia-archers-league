/**
 * Sección «Arqueros» (`FE-52`, Fase 11).
 *
 * Todos los que tienen al menos un torneo publicado (decisión 3): el padrón del
 * club no sale para afuera, y un arquero que nunca compitió no tiene nada que
 * mostrar. Cada tarjeta lleva a su ficha histórica.
 *
 * El buscador no distingue tildes ni mayúsculas (`normalizeText`): «perez»
 * encuentra a «Pérez». Todo se filtra en el navegador: el padrón es chico.
 *
 * Ver `docs/FUNCTIONAL.md` §5.4.
 */

import {
  BOW_CATEGORIES,
  type BowCategory,
  CATEGORY_INFO,
  formatearFecha,
  normalizeText,
} from '@bal/shared';
import { ChipCategoria, esTexto, esUnoDe, useFiltroRecordado, useTituloDePagina } from '@bal/ui';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Cargando, clasesDeTarjeta, Fallo, Screen } from '../components/ui.js';
import { useRecurso } from '../lib/useRecurso.js';

interface ArqueroDelListado {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly category: BowCategory;
  readonly tournamentsPlayed: number;
  readonly lastTournamentDate: string;
}

const CAMPO =
  'min-h-[44px] px-3 text-base rounded-[var(--radius-md)] border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]';

const esCategoriaOVacia = esUnoDe<BowCategory | ''>(['', ...BOW_CATEGORIES]);

const torneos = (n: number) => `${n} ${n === 1 ? 'torneo' : 'torneos'}`;

export function ArchersPage() {
  useTituloDePagina('Arqueros');
  const listado = useRecurso<{ archers: readonly ArqueroDelListado[] }>('/archers');
  const [busqueda, setBusqueda] = useFiltroRecordado('landing:arqueros:busqueda', '', esTexto);
  const [categoriaRecordada, setCategoria] = useFiltroRecordado<BowCategory | ''>(
    'landing:arqueros:categoria',
    '',
    esCategoriaOVacia,
  );
  const idBusqueda = useId();
  const idCategoria = useId();

  if (listado.estado === 'cargando') {
    return (
      <Screen>
        <Cargando texto="Cargando los arqueros…" forma="tarjetas" filas={6} />
      </Screen>
    );
  }
  if (listado.estado === 'error') {
    return (
      <Screen>
        <Fallo mensaje={listado.mensaje} />
      </Screen>
    );
  }

  const todos = listado.datos.archers;
  const buscado = normalizeText(busqueda.trim());
  // Sólo las categorías que alguien tiene: un filtro que no puede dar nada es ruido.
  const categorias = BOW_CATEGORIES.filter((c) => todos.some((a) => a.category === c));
  // Una categoría recordada que ya no está en el listado no filtra ni se muestra.
  const categoria = categorias.some((c) => c === categoriaRecordada) ? categoriaRecordada : '';
  const visibles = todos.filter(
    (a) =>
      (categoria === '' || a.category === categoria) &&
      normalizeText(`${a.lastName} ${a.firstName} ${a.firstName} ${a.lastName}`).includes(buscado),
  );

  return (
    <Screen>
      <div className="pt-6">
        <h1 className="font-display text-display font-bold">Arqueros</h1>
        <p className="pt-1 text-[var(--ink-muted)]">
          Los arqueros con al menos un torneo publicado. Entrá a uno para ver su historia: torneos,
          podios, mejores marcas y cómo fue mejorando.
        </p>
      </div>

      {todos.length === 0 ? (
        <p className="text-[var(--ink-muted)]">Todavía no hay arqueros con torneos publicados.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
              <label htmlFor={idBusqueda} className="text-sm font-medium">
                Buscar arquero
              </label>
              <input
                id={idBusqueda}
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Apellido o nombre"
                autoComplete="off"
                className={CAMPO}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor={idCategoria} className="text-sm font-medium">
                Categoría
              </label>
              <select
                id={idCategoria}
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as BowCategory | '')}
                className={CAMPO}
              >
                <option value="">Todas</option>
                {categorias.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_INFO[c].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-sm text-[var(--ink-muted)]" aria-live="polite">
            {visibles.length === todos.length
              ? `${todos.length} arqueros`
              : `${visibles.length} de ${todos.length} arqueros`}
          </p>

          {visibles.length === 0 ? (
            <p className="text-[var(--ink-muted)]">Ningún arquero coincide con la búsqueda.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {visibles.map((a) => (
                <li key={a.id} className={clasesDeTarjeta()} data-testid={`arquero-${a.id}`}>
                  <Link
                    to={`/arqueros/${a.id}`}
                    className="flex min-h-[44px] items-center font-semibold underline underline-offset-2"
                  >
                    {a.lastName}, {a.firstName}
                  </Link>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-sm text-[var(--ink-muted)]">
                    <ChipCategoria category={a.category} />
                    <span>{torneos(a.tournamentsPlayed)}</span>
                  </div>
                  <p className="pt-1 text-sm text-[var(--ink-muted)]">
                    Último torneo: {formatearFecha(a.lastTournamentDate)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Screen>
  );
}
