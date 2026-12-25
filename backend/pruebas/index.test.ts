import { describe, expect, it, vi } from 'vitest';
import { ADMIN, idUsuario, sql, unaFila, vaciarBase } from './ayuda/api.js';

type Manejador = () => void;

// Arranca la API como en el contenedor (src/index.ts) y devuelve lo que registró para apagarse.
async function arrancar(sembrar: boolean) {
  vi.stubEnv('PORT', '0');
  vi.stubEnv('SEED_DEMO', String(sembrar));
  const senales: Record<string, Manejador> = {};
  const enOriginal = process.on.bind(process);
  vi.spyOn(process, 'on').mockImplementation(((evento: string, fn: Manejador) => {
    if (evento === 'SIGTERM' || evento === 'SIGINT') senales[evento] = fn;
    else enOriginal(evento, fn);
    return process;
  }) as typeof process.on);
  const salir = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  vi.resetModules();
  await import('../src/index.js');
  const db = await import('../src/db.js');
  return { senales, salir, log, pool: db.pool };
}

describe('arranque de la API', () => {
  it('migra, carga los datos de ejemplo, limpia lo vencido, escucha y se apaga prolijo con SIGTERM', async () => {
    await vaciarBase();
    vi.useFakeTimers({ toFake: ['setInterval'] });
    try {
      const { senales, salir, log, pool } = await arrancar(true);
      await vi.waitFor(() => expect(log).toHaveBeenCalledWith('API de Cerrajería Oscar escuchando en el puerto 0'));
      // Con SEED_DEMO=true y la base vacía se cargaron las cuentas de ejemplo.
      expect(await idUsuario(ADMIN)).toBeGreaterThan(0);

      // La limpieza diaria borra las sesiones vencidas y los enlaces de recuperación viejos.
      const id = await idUsuario(ADMIN);
      await sql(
        "INSERT INTO sesiones (token_hash, usuario_id, expira_en) VALUES ('vencida', $1, now() - interval '1 day'), ('vigente', $1, now() + interval '1 day')",
        [id],
      );
      await sql(
        "INSERT INTO recuperaciones (token_hash, usuario_id, expira_en) VALUES ('vieja', $1, now() - interval '8 days'), ('reciente', $1, now() - interval '1 day')",
        [id],
      );
      await vi.advanceTimersByTimeAsync(24 * 3_600_000);
      await vi.waitFor(async () => {
        expect((await sql('SELECT token_hash FROM sesiones ORDER BY 1')).map((s) => s.token_hash)).toEqual(['vigente']);
        expect((await sql('SELECT token_hash FROM recuperaciones ORDER BY 1')).map((s) => s.token_hash)).toEqual(['reciente']);
      });

      // Si la limpieza falla, lo anota y la API sigue andando.
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const caida = new Error('se cortó la base');
      vi.spyOn(pool, 'query').mockRejectedValueOnce(caida);
      await vi.advanceTimersByTimeAsync(24 * 3_600_000);
      await vi.waitFor(() => expect(error).toHaveBeenCalledWith('No se pudo limpiar sesiones vencidas:', caida));

      senales.SIGTERM!();
      await vi.waitFor(() => expect(salir).toHaveBeenCalledWith(0));
    } finally {
      vi.useRealTimers();
    }
  });

  it('sin SEED_DEMO no carga datos de ejemplo, y también se apaga con SIGINT (Ctrl+C)', async () => {
    await vaciarBase();
    const { senales, salir } = await arrancar(false);
    expect((await unaFila<{ n: number }>('SELECT COUNT(*) AS n FROM usuarios')).n).toBe(0);
    senales.SIGINT!();
    await vi.waitFor(() => expect(salir).toHaveBeenCalledWith(0));
  });
});
