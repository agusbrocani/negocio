import { Router } from 'express';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { anotar, anotarPrecio } from '../auditoria.js';
import { quien } from '../auth.js';
import { pool, todos, tx, uno, type Cliente } from '../db.js';
import { falla, idParam, redondear2 } from '../util.js';

// Importar Lista de Precios (sólo Administrador).
export const rutasImportaciones = Router();

const subir = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

const NO_SE_LEE = 'No se pudo leer el archivo. Tiene que ser un Excel.';

// Lee la primera hoja. El encabezado es la primera fila que tiene al menos dos celdas con algo escrito.
function leerPlanilla(archivo: Express.Multer.File | undefined) {
  if (!archivo) throw falla(400, 'Elegí el archivo Excel.');
  let libro: XLSX.WorkBook;
  try {
    libro = XLSX.read(archivo.buffer, { type: 'buffer' });
  } catch {
    throw falla(400, NO_SE_LEE);
  }
  // La librería siempre devuelve al menos una hoja, aunque el archivo esté vacío.
  const hoja = libro.Sheets[libro.SheetNames[0]!]!;
  const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: '' });
  const lleno = (c: unknown) => String(c ?? '').trim() !== '';
  const iEncabezado = filas.findIndex((f) => Array.isArray(f) && f.filter(lleno).length >= 2);
  if (iEncabezado < 0) throw falla(400, NO_SE_LEE);
  const ancho = Math.max(...filas.slice(iEncabezado, iEncabezado + 50).map((f) => f.length));
  const usados = new Map<string, number>();
  const columnas = Array.from({ length: ancho }, (_, i) => {
    let nombre = String(filas[iEncabezado]![i] ?? '').trim() || `Columna ${i + 1}`;
    const n = (usados.get(nombre) ?? 0) + 1;
    usados.set(nombre, n);
    if (n > 1) nombre = `${nombre} (${n})`;
    return nombre;
  });
  const datos = filas
    .slice(iEncabezado + 1)
    .map((f, i) => ({ fila: iEncabezado + i + 2, celdas: f }))
    .filter((f) => f.celdas.some(lleno));
  return { columnas, datos };
}

// Entiende números como 4750, "4.750", "4.750,50", "$ 4750.5" o "4,750.50".
export function numeroDe(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '')
    .trim()
    .replace(/^ARS/i, '')
    .replace(/[$\s]/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

rutasImportaciones.post('/columnas', subir.single('archivo'), (req, res) => {
  const { columnas, datos } = leerPlanilla(req.file);
  res.json({ columnas, filas: datos.length, muestra: datos.slice(0, 5).map((d) => columnas.map((_, i) => String(d.celdas[i] ?? ''))) });
});

interface Cambio {
  articulo_id: number;
  nombre: string;
  codigo: string;
  costo_antes: number | null;
  costo_despues: number;
  precio_antes: number | null;
  precio_despues: number | null;
}

// Los cambios de una importación, en el orden de la lista: cada uno es una fila del historial de precios.
// El nombre del artículo y su código en el proveedor se leen de donde se guardan.
function cambiosDe(c: Cliente, importacionId: number): Promise<Cambio[]> {
  return todos<Cambio>(
    c,
    `SELECT h.articulo_id, a.nombre, ap.codigo, h.costo_antes, h.costo_despues, h.precio_antes, h.precio_despues
       FROM importacion_cambios ic
       JOIN importaciones i ON i.id = ic.importacion_id
       JOIN historial_precios h ON h.id = ic.historial_id
       JOIN articulos a ON a.id = h.articulo_id
       LEFT JOIN articulo_proveedor ap ON ap.articulo_id = h.articulo_id AND ap.proveedor_id = i.proveedor_id
      WHERE ic.importacion_id = $1
      ORDER BY ic.historial_id`,
    [importacionId],
  );
}

rutasImportaciones.post('/', subir.single('archivo'), async (req, res) => {
  const yo = quien(req);
  const proveedorId = idParam(req.body?.proveedor_id);
  const { columnas, datos } = leerPlanilla(req.file);
  const indice = (campo: string) => {
    const i = Number(req.body?.[campo]);
    if (!Number.isInteger(i) || i < 0 || i >= columnas.length) throw falla(400, 'Elegí las columnas del código, la descripción y el costo.');
    return i;
  };
  const cCodigo = indice('col_codigo');
  const cDescripcion = indice('col_descripcion');
  const cCosto = indice('col_costo');

  const prov = await uno(pool, 'SELECT id, nombre, ganancia FROM proveedores WHERE id = $1 AND activo', [proveedorId]);
  if (!prov) throw falla(404, 'Ese proveedor no existe o está dado de baja.');
  const catalogo = new Map(
    (
      await todos(
        pool,
        `SELECT lower(ap.codigo) AS clave, ap.codigo, a.id, a.nombre, a.costo, a.precio, a.ganancia
           FROM articulo_proveedor ap JOIN articulos a ON a.id = ap.articulo_id
          WHERE ap.proveedor_id = $1 AND a.activo`,
        [proveedorId],
      )
    ).map((a) => [a.clave as string, a]),
  );

  const cambios: Cambio[] = [];
  const noUsados: { fila: number; codigo: string; descripcion: string; motivo: string }[] = [];
  const vistos = new Set<number>();
  let coincidencias = 0;
  for (const { fila, celdas } of datos) {
    const codigo = String(celdas[cCodigo] ?? '').trim();
    if (!codigo) continue;
    const descripcion = String(celdas[cDescripcion] ?? '').trim();
    const art = catalogo.get(codigo.toLowerCase());
    if (!art) {
      noUsados.push({ fila, codigo, descripcion, motivo: 'No está en el catálogo' });
      continue;
    }
    const costoLeido = numeroDe(celdas[cCosto]);
    if (costoLeido == null || costoLeido <= 0) {
      noUsados.push({ fila, codigo, descripcion, motivo: 'El costo no es válido' });
      continue;
    }
    coincidencias++;
    if (vistos.has(art.id)) continue;
    vistos.add(art.id);
    // El precio se recalcula con la ganancia del artículo; si no tiene, con la del proveedor.
    const costo = redondear2(costoLeido);
    const ganancia: number | null = art.ganancia ?? prov.ganancia;
    const precio = art.precio == null || ganancia == null ? art.precio : Math.round(costo * (1 + ganancia / 100));
    if (costo === art.costo && precio === art.precio) continue;
    cambios.push({ articulo_id: art.id, nombre: art.nombre, codigo: art.codigo, costo_antes: art.costo, costo_despues: costo, precio_antes: art.precio, precio_despues: precio });
  }
  if (coincidencias === 0) throw falla(400, 'Ningún código coincide. Revisá las columnas.', { noUsados: noUsados.slice(0, 50) });

  const id = await tx(async (c) => {
    const imp = await uno(c, 'INSERT INTO importaciones (proveedor_id, usuario_id, archivo) VALUES ($1, $2, $3) RETURNING id', [
      proveedorId,
      yo.id,
      req.file!.originalname,
    ]);
    for (const cb of cambios) {
      await c.query('UPDATE articulos SET costo = $2, precio = $3 WHERE id = $1', [cb.articulo_id, cb.costo_despues, cb.precio_despues]);
      // Cada cambio de la lista cambia el costo o el precio, así que siempre deja su fila en el historial.
      const historialId = await anotarPrecio(c, yo.id, cb.articulo_id, 'por Excel', { costo: cb.costo_antes, precio: cb.precio_antes }, { costo: cb.costo_despues, precio: cb.precio_despues });
      await c.query('INSERT INTO importacion_cambios (historial_id, importacion_id) VALUES ($1, $2)', [historialId, imp!.id]);
    }
    const guardados = noUsados.slice(0, 1000);
    await c.query(
      `INSERT INTO importacion_no_usados (importacion_id, fila, codigo, descripcion, motivo)
       SELECT $1, x.fila, x.codigo, x.descripcion, x.motivo FROM unnest($2::int[], $3::text[], $4::text[], $5::text[]) AS x (fila, codigo, descripcion, motivo)`,
      [imp!.id, guardados.map((n) => n.fila), guardados.map((n) => n.codigo), guardados.map((n) => n.descripcion), guardados.map((n) => n.motivo)],
    );
    await c.query('UPDATE proveedores SET columna_codigo = $2, columna_descripcion = $3, columna_costo = $4 WHERE id = $1', [
      proveedorId,
      columnas[cCodigo],
      columnas[cDescripcion],
      columnas[cCosto],
    ]);
    await anotar(c, yo.id, {
      tipo: 'Precios',
      descripcion: `Importó la lista de ${prov.nombre}`,
      despues: `${cambios.length} ${cambios.length === 1 ? 'precio' : 'precios'}`,
      entidad: 'importacion',
      entidadId: imp!.id,
    });
    return imp!.id as number;
  });
  res.status(201).json({ id, cambios, noUsados, mensaje: 'Lista importada' });
});

rutasImportaciones.get('/ultima', async (_req, res) => {
  const imp = await uno(
    pool,
    `SELECT i.id, i.fecha, i.archivo, (SELECT COUNT(*) FROM importacion_no_usados n WHERE n.importacion_id = i.id) AS no_usados,
            p.nombre AS proveedor, u.nombre AS quien
       FROM importaciones i JOIN proveedores p ON p.id = i.proveedor_id JOIN usuarios u ON u.id = i.usuario_id
      WHERE i.deshecha_en IS NULL ORDER BY i.id DESC LIMIT 1`,
  );
  res.json(imp ? { ...imp, cambios: await cambiosDe(pool, imp.id) } : null);
});

// Deshacer importación: sólo la última, y cada artículo vuelve a su costo y precio anteriores.
rutasImportaciones.post('/:id/deshacer', async (req, res) => {
  const id = idParam(req.params.id);
  const yo = quien(req);
  await tx(async (c) => {
    await c.query('LOCK TABLE importaciones IN SHARE ROW EXCLUSIVE MODE');
    const ultima = await uno(
      c,
      `SELECT i.id, p.nombre AS proveedor FROM importaciones i JOIN proveedores p ON p.id = i.proveedor_id
        WHERE i.deshecha_en IS NULL ORDER BY i.id DESC LIMIT 1`,
    );
    if (!ultima || ultima.id !== id) throw falla(409, 'Sólo se puede deshacer la última importación.');
    const cambios = await cambiosDe(c, id);
    for (const cb of cambios) {
      // El artículo existe: si se borra, se borran con él su historial y sus cambios de importación.
      const a = (await uno(c, 'SELECT costo, precio FROM articulos WHERE id = $1 FOR UPDATE', [cb.articulo_id]))!;
      await c.query('UPDATE articulos SET costo = $2, precio = $3 WHERE id = $1', [cb.articulo_id, cb.costo_antes, cb.precio_antes]);
      await anotarPrecio(c, yo.id, cb.articulo_id, 'al deshacer una importación', { costo: a.costo, precio: a.precio }, { costo: cb.costo_antes, precio: cb.precio_antes });
    }
    await c.query('UPDATE importaciones SET deshecha_en = now(), deshecha_por = $2 WHERE id = $1', [id, yo.id]);
    await anotar(c, yo.id, {
      tipo: 'Precios',
      descripcion: `Deshizo la importación de la lista de ${ultima.proveedor}`,
      antes: `${cambios.length} precios`,
      despues: 'Precios anteriores',
      entidad: 'importacion',
      entidadId: id,
    });
  });
  res.json({ mensaje: 'Importación deshecha' });
});
