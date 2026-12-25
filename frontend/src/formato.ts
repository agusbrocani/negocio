// Formatos argentinos: $1.234, 21/12, "Hoy, 15:00".

export function plata(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  const abs = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-$' : '$') + abs;
}

export const precioTexto = (n: number | null | undefined) => (n == null ? 'A definir' : plata(n));

export const redondear2 = (n: number) => Math.round(n * 100) / 100;

// Entiende 4750, "4.750", "4.750,50", "$ 4750.5" o "4,750.50". Devuelve null si no es un número.
export function leerNumero(texto: string): number | null {
  let s = texto.trim().replace(/[$\s]/g, '');
  if (!s) return null;
  if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.indexOf(',') >= 0) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  if (!/^-?\d*\.?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Para cargar un número en un campo de texto, con coma decimal.
export const numeroATexto = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));

export function leerEntero(texto: string): number | null {
  const t = texto.trim();
  if (!/^-?\d+$/.test(t)) return null;
  return Number(t);
}

const dos = (n: number) => (n < 10 ? '0' : '') + n;

export const isoLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const hoyISO = () => isoLocal(new Date());

export function desdeISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

// "2026-12-24" → "24/12/2026".
export function isoATexto(iso: string): string {
  const [a, m, d] = iso.split('-');
  return iso ? `${d}/${m}/${a}` : '';
}

// "24/12/2026" → "2026-12-24", o null si no está completa o no existe (como el 31/02).
export function leerFecha(texto: string): string | null {
  const p = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!p) return null;
  const iso = `${p[3]}-${p[2]}-${p[1]}`;
  return isoLocal(desdeISO(iso)) === iso ? iso : null;
}

// Mientras se escribe una fecha, la deja como DD/MM/AAAA: las barras se ponen solas y "1/" queda "01".
export function formatearFecha(entrada: string): string {
  let d = '';
  let m = '';
  let a = '';
  // El mes se empieza a llenar recién con el día completo, y el año con el mes completo.
  for (const c of entrada) {
    if (c >= '0' && c <= '9') {
      if (d.length < 2) d += c;
      else if (m.length < 2) m += c;
      else if (a.length < 4) a += c;
    } else if ('/-.'.includes(c)) {
      if (d.length === 1) d = '0' + d;
      else if (m.length === 1) m = '0' + m;
    }
  }
  return d + (m ? '/' + m : '') + (a ? '/' + a : '');
}

export function sumarDias(iso: string, n: number): string {
  const d = desdeISO(iso);
  d.setDate(d.getDate() + n);
  return isoLocal(d);
}

const diasEntre = (desde: string, hasta: string) => Math.round((desdeISO(hasta).getTime() - desdeISO(desde).getTime()) / 86_400_000);

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function hora(ts: string): string {
  const d = new Date(ts);
  return `${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

// "21/12", o "21/12/2025" si no es de este año.
export function fechaCorta(fecha: string | Date): string {
  const d = typeof fecha === 'string' ? (/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? desdeISO(fecha) : new Date(fecha)) : fecha;
  const base = `${dos(d.getDate())}/${dos(d.getMonth() + 1)}`;
  return d.getFullYear() === new Date().getFullYear() ? base : `${base}/${d.getFullYear()}`;
}

export function diaRelativo(iso: string): string {
  const n = diasEntre(hoyISO(), iso);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  if (n > 1 && n < 7) return `${DIAS[desdeISO(iso).getDay()]} ${fechaCorta(iso)}`;
  return fechaCorta(iso);
}

// Momento de un registro: "Hoy, 09:05", "Ayer, 18:30", "21/12, 10:42".
export function cuando(ts: string): string {
  return `${diaRelativo(isoLocal(new Date(ts)))}, ${hora(ts)}`;
}

// Día y hora de un trabajo: "Hoy, 15:00", "Mañana", "Jueves 24/12, 10:00".
export function diaTrabajo(dia: string | null, h: string | null): string {
  if (!dia) return h ? `Sin día, ${h}` : 'Sin día';
  return h ? `${diaRelativo(dia)}, ${h}` : diaRelativo(dia);
}

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// El portapapeles moderno exige https; en la red del local se usa http, así que hay que copiar a la antigua.
export function copiarTexto(texto: string): boolean {
  const area = document.createElement('textarea');
  area.value = texto;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(area);
  return ok;
}
