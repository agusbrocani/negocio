import { Router } from 'express';
import { TIPOS_CAMBIO } from '../auditoria.js';
import { esAdmin } from '../auth.js';
import { pool, todos, uno } from '../db.js';
import { falla, fechaISO, leer, MEDIOS, redondear2, texto } from '../util.js';

export const rutasReportes = Router();

// Consultar Reportes (sólo Administrador). Lo cobrado en trabajos se suma a las ventas.
rutasReportes.get('/', async (req, res) => {
  const desde = leer(fechaISO, req.query.desde);
  const hasta = leer(fechaISO, req.query.hasta);
  if (desde > hasta) throw falla(400, 'La fecha desde tiene que ser anterior a la fecha hasta.');
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000;
  if (dias > 366) throw falla(400, 'Elegí un período de un año como máximo.');
  const p = [desde, hasta];
  const enRango = (col: string) => `${col} >= $1::date AND ${col} < $2::date + 1`;

  const v = await uno(
    pool,
    `SELECT COALESCE(SUM(vi.cantidad * vi.precio), 0) AS ventas,
            COALESCE(SUM(CASE WHEN vi.costo IS NOT NULL THEN vi.cantidad * (vi.precio - vi.costo) END), 0) AS ganancia,
            COALESCE(SUM(CASE WHEN vi.costo IS NULL THEN vi.cantidad * vi.precio END), 0) AS sin_costo
       FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
      WHERE v.anulada_en IS NULL AND ${enRango('v.fecha')}`,
    p,
  );
  const cobros = await uno(pool, `SELECT COALESCE(SUM(monto), 0) AS total FROM pagos WHERE trabajo_id IS NOT NULL AND ${enRango('fecha')}`, p);
  const costoTrabajos = await uno(
    pool,
    `SELECT COALESCE(SUM(tp.cantidad * COALESCE(a.costo, d.costo, 0)), 0) AS total
       FROM trabajos t JOIN trabajo_productos tp ON tp.trabajo_id = t.id JOIN articulos a ON a.id = tp.articulo_id
       LEFT JOIN articulos d ON d.id = a.descuenta_de_id
      WHERE t.estado = 'Entregado' AND ${enRango('t.entregado_en')}`,
    p,
  );
  const porDia = await todos(
    pool,
    `SELECT to_char(d, 'YYYY-MM-DD') AS dia, COALESCE(v.total, 0) + COALESCE(c.total, 0) AS total
       FROM generate_series($1::date, $2::date, interval '1 day') d
       LEFT JOIN (SELECT fecha::date AS dia, SUM(total) AS total FROM ventas
                   WHERE anulada_en IS NULL AND ${enRango('fecha')} GROUP BY 1) v ON v.dia = d::date
       LEFT JOIN (SELECT fecha::date AS dia, SUM(monto) AS total FROM pagos
                   WHERE trabajo_id IS NOT NULL AND ${enRango('fecha')} GROUP BY 1) c ON c.dia = d::date
      ORDER BY d`,
    p,
  );
  const medios = await todos(
    pool,
    `SELECT p.medio, SUM(p.monto) AS total FROM pagos p LEFT JOIN ventas v ON v.id = p.venta_id
      WHERE (p.venta_id IS NULL OR v.anulada_en IS NULL) AND ${enRango('p.fecha')} GROUP BY p.medio`,
    p,
  );
  const masVendidos = await todos(
    pool,
    `SELECT COALESCE(a.nombre, vi.descripcion) AS nombre, bool_or(vi.articulo_id IS NULL) AS no_cargado,
            SUM(vi.cantidad) AS cantidad, SUM(vi.cantidad * vi.precio) AS ventas,
            SUM(CASE WHEN vi.costo IS NOT NULL THEN vi.cantidad * (vi.precio - vi.costo) END) AS ganancia
       FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id LEFT JOIN articulos a ON a.id = vi.articulo_id
      WHERE v.anulada_en IS NULL AND ${enRango('v.fecha')}
      GROUP BY COALESCE(vi.articulo_id::text, 'nc:' || lower(vi.descripcion)), COALESCE(a.nombre, vi.descripcion)
      ORDER BY cantidad DESC, ventas DESC
      LIMIT 10`,
    p,
  );
  const porMedio = Object.fromEntries(MEDIOS.map((m) => [m, medios.find((x) => x.medio === m)?.total ?? 0]));
  res.json({
    desde,
    hasta,
    ventas: redondear2(v!.ventas + cobros!.total),
    ganancia: redondear2(v!.ganancia + cobros!.total - costoTrabajos!.total),
    sinCosto: v!.sin_costo,
    cobrosTrabajos: cobros!.total,
    porDia,
    porMedio,
    masVendidos,
  });
});

// Consultar Registro de Cambios (sólo Administrador).
export const rutasRegistro = Router();

rutasRegistro.get('/filtros', async (_req, res) => {
  const usuarios = await todos(pool, 'SELECT id, nombre FROM usuarios ORDER BY nombre');
  res.json({ usuarios, tipos: TIPOS_CAMBIO });
});

rutasRegistro.get('/', async (req, res) => {
  const params: unknown[] = [];
  const condiciones: string[] = [];
  const usuarioId = Number(req.query.usuario_id);
  if (Number.isInteger(usuarioId) && usuarioId > 0) {
    params.push(usuarioId);
    condiciones.push(`r.usuario_id = $${params.length}`);
  }
  const tipo = texto(req.query.tipo);
  if (tipo) {
    params.push(tipo);
    condiciones.push(`r.tipo = $${params.length}`);
  }
  if (req.query.desde) {
    params.push(leer(fechaISO, req.query.desde));
    condiciones.push(`r.fecha >= $${params.length}::date`);
  }
  if (req.query.hasta) {
    params.push(leer(fechaISO, req.query.hasta));
    condiciones.push(`r.fecha < $${params.length}::date + 1`);
  }
  const filas = await todos(
    pool,
    `SELECT r.id, r.fecha, r.tipo, r.descripcion, r.antes, r.despues, u.nombre AS quien
       FROM registro r LEFT JOIN usuarios u ON u.id = r.usuario_id
      ${condiciones.length ? 'WHERE ' + condiciones.join(' AND ') : ''}
      ORDER BY r.fecha DESC, r.id DESC LIMIT 500`,
    params,
  );
  res.json(filas);
});

// Números para los avisos del menú.
export const rutasResumen = Router();

rutasResumen.get('/', async (req, res) => {
  if (!esAdmin(req)) {
    res.json({});
    return;
  }
  const r = await uno(
    pool,
    `SELECT (SELECT COUNT(*) FROM venta_items vi JOIN ventas v ON v.id = vi.venta_id
              WHERE vi.no_cargado AND vi.regularizado_en IS NULL AND v.anulada_en IS NULL) AS no_cargados,
            (SELECT COUNT(*) FROM usuarios WHERE rol IS NULL AND activo AND mail_confirmado_en IS NOT NULL) AS usuarios_sin_rol`,
  );
  res.json({ noCargados: r!.no_cargados, usuariosSinRol: r!.usuarios_sin_rol });
});
