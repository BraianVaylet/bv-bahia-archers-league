/**
 * Comandos de base de datos: `db:indexes`, `db:seed`, `db:reset`, `db:reconcile`, `db:migrate`,
 * `db:podios-anillos` (sólo lectura).
 *
 * Uso: `pnpm --filter @bal/api db:<comando>`. Ver `docs/CONFIG.md` §4.
 */

import * as publishService from '../services/publishService.js';
import { connect, disconnect } from './client.js';
import { ensureIndexes } from './indexes.js';
import { migrarAnillos, migrarCategoriaRazoARaso } from './migraciones.js';
import { podiosQueCambian } from './podiosAnillos.js';
import { reconcile } from './reconcile.js';
import { reset } from './reset.js';
import { seed } from './seed.js';

const COMANDOS = ['indexes', 'seed', 'reset', 'reconcile', 'migrate', 'podios-anillos'] as const;
type Comando = (typeof COMANDOS)[number];

function esComando(valor: string | undefined): valor is Comando {
  return COMANDOS.includes(valor as Comando);
}

async function main(): Promise<void> {
  const comando = process.argv[2];

  if (!esComando(comando)) {
    console.error(`Comando desconocido: ${comando ?? '(ninguno)'}`);
    console.error(`Disponibles: ${COMANDOS.join(', ')}`);
    process.exitCode = 1;
    return;
  }

  const db = await connect();

  try {
    switch (comando) {
      case 'indexes': {
        await ensureIndexes(db);
        console.info('Índices creados.');
        break;
      }
      case 'seed': {
        const resultado = await seed(db);
        console.info(
          resultado.adminCreated
            ? `Administrador "${resultado.adminUsername}" creado. Al primer login se le va a exigir cambiar el password.`
            : `El administrador "${resultado.adminUsername}" ya existía. Sin cambios.`,
        );
        break;
      }
      case 'migrate': {
        // También corre sola al arrancar el servidor; esto es para correrla a
        // mano y ver qué tocó.
        const r = await migrarCategoriaRazoARaso(db);
        console.info(
          `Categoría razo → raso. Arqueros: ${r.archers}. Participantes: ${r.participants}. Standings: ${r.standings}. Torneos: ${r.tournaments}.`,
        );
        const a = await migrarAnillos(db);
        console.info(
          `Anillos. Puntajes: ${a.scores}. Participantes: ${a.participants}. Acumulados de la liga sin anillos: ${a.standingsSinAnillos}.`,
        );
        if (a.standingsSinAnillos > 0) {
          const liga = await publishService.reconcileStandings();
          console.info(`Temporadas recalculadas: ${liga.seasons}.`);
        }
        break;
      }
      case 'podios-anillos': {
        // Sólo lectura: se corre contra producción antes de deployar la Fase 11.
        const cambios = await podiosQueCambian(db);
        if (cambios.length === 0) {
          console.info('Ningún podio publicado cambia con el desempate por anillos.');
          break;
        }
        console.info(
          `Podios que cambian con el desempate por anillos: ${cambios.length} arqueros.`,
        );
        for (const c of cambios) {
          console.info(
            `  ${c.fecha.toISOString().slice(0, 10)} · ${c.torneo} · ${c.categoria} · ${c.arquero}: ${c.antes}º → ${c.despues}º`,
          );
        }
        break;
      }
      case 'reset': {
        await reset(db);
        console.info('Base vaciada.');
        break;
      }
      case 'reconcile': {
        const resultado = await reconcile(db);
        console.info(
          `Participantes revisados: ${resultado.participantsChecked}. Corregidos: ${resultado.participantsFixed}.`,
        );
        for (const d of resultado.details) {
          console.info(`  ${d.participantId} ${d.campo}: ${d.antes} → ${d.despues}`);
        }

        // Los rollups se recalculan desde `scores`; el acumulado de la liga,
        // desde los torneos publicados. Van juntos: corregir un puntaje sin
        // rehacer el ranking deja la landing mostrando el número viejo.
        const liga = await publishService.reconcileStandings();
        console.info(
          `Temporadas recalculadas: ${liga.seasons}. Acumulados escritos: ${liga.standings}.`,
        );
        break;
      }
    }
  } finally {
    await disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
