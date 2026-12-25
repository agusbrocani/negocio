import { z } from 'zod';

// Mensajes en castellano para los errores que no tienen uno propio.
z.config(z.locales.es());

// Error con el mensaje que ve la persona y el código HTTP que corresponde.
export class ErrorApp extends Error {
  constructor(
    public status: number,
    mensaje: string,
    public extra?: Record<string, unknown>,
  ) {
    super(mensaje);
  }
}

export const falla = (status: number, mensaje: string, extra?: Record<string, unknown>) =>
  new ErrorApp(status, mensaje, extra);

export function leer<T extends z.ZodType>(esquema: T, datos: unknown): z.infer<T> {
  const r = esquema.safeParse(datos);
  if (!r.success) throw falla(400, r.error.issues[0]?.message ?? 'Los datos no son válidos.');
  return r.data;
}

export const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
export const textoONulo = (v: unknown): string | null => texto(v) || null;

export function idParam(v: unknown): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw falla(404, 'No existe.');
  return n;
}

export const redondear2 = (n: number) => Math.round(n * 100) / 100;

export function plata(n: number | null | undefined): string {
  if (n == null) return '';
  const abs = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-$' : '$') + abs;
}

export const MEDIOS = ['Efectivo', 'Transferencia', 'Tarjeta'] as const;
export const esquemaPagos = z
  .array(
    z.object({
      medio: z.enum(MEDIOS, { error: 'El medio de pago no es válido.' }),
      monto: z.number().positive('Los montos tienen que ser mayores que cero.'),
    }),
  )
  .min(1, 'Elegí cómo paga.');

// Además del formato, la fecha tiene que existir: el 31 de febrero haría fallar la consulta.
export const fechaISO = z
  .string({ error: 'La fecha no es válida.' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha no es válida.')
  .refine((f) => !Number.isNaN(Date.parse(f)) && new Date(f).toISOString().startsWith(f), 'La fecha no es válida.');

export function escaparLike(t: string): string {
  return t.replace(/[\\%_]/g, '\\$&');
}

export function esDuplicado(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === '23505';
}
