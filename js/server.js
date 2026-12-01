// js/server.js
const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();

app.use(cors());
app.use(express.json());

// Servir archivos estáticos del proyecto
const rootDir = path.join(__dirname, '..');
app.use(express.static(rootDir));

app.get('/', (req, res) => {
  res.redirect('/login.html');
});

// Configuración para PostgreSQL en la nube (Neon)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false
  }
});

pool.connect()
  .then(client => {
    console.log('✅ Conectado exitosamente a PostgreSQL (Neon)');
    client.release();
  })
  .catch(err => {
    console.error('❌ Error al conectar a la base de datos:', err);
  });

// ==========================================
// 1. AUTENTICACIÓN
// ==========================================
app.post('/api/register', async (req, res) => {
  try {
    const { name, email, pass } = req.body;

    const check = await pool.query(
      'SELECT id FROM usuarios WHERE email = $1',
      [email]
    );

    if (check.rows.length > 0) {
      return res.status(400).json({ error: 'Este correo ya está registrado.' });
    }

    await pool.query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol, activo)
       VALUES ($1, $2, $3, 'Cajero', 1)`,
      [name, email, pass]
    );

    res.json({ success: true, message: 'Cuenta creada exitosamente.' });
  } catch (err) {
    console.error('Error en /api/register:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, pass } = req.body;

    const result = await pool.query(
      `SELECT id, nombre, email, rol
       FROM usuarios
       WHERE email = $1 AND password_hash = $2 AND activo = 1`,
      [email, pass]
    );

    if (result.rows.length > 0) {
      res.json({ success: true, user: result.rows[0] });
    } else {
      res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    }
  } catch (err) {
    console.error('Error en /api/login:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
  }
});

// ==========================================
// 2. INVENTARIO / PRODUCTOS
// ==========================================
app.get('/api/productos', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id,
        codigo_barras,
        codigo_barras AS codigo,
        clave,
        nombre,
        COALESCE(color, 'N/A') AS color,
        COALESCE(altura, 'N/A') AS altura,
        COALESCE(descripcion, '') AS descripcion,
        CAST(precio_publico AS DOUBLE PRECISION) AS precio_publico,
        stock
      FROM productos
      ORDER BY id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener productos:', err);
    res.status(500).json({ error: 'Error al consultar inventario' });
  }
});

app.post('/api/productos', async (req, res) => {
  try {
    const { codigo_barras, clave, nombre, color, altura, descripcion, precio_publico, stock } = req.body;

    const result = await pool.query(
      `INSERT INTO productos (codigo_barras, clave, nombre, color, altura, descripcion, precio_publico, stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        codigo_barras,
        clave || codigo_barras,
        nombre,
        color || 'N/A',
        altura || 'N/A',
        descripcion || nombre,
        precio_publico,
        stock ?? 0
      ]
    );

    res.json({ success: true, id: result.rows[0].id });
  } catch (err) {
    console.error('Error al crear producto:', err);
    res.status(500).json({ error: 'No se pudo crear el producto (revisa código o clave duplicada).' });
  }
});

app.put('/api/productos/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { codigo_barras, clave, nombre, color, altura, descripcion, precio_publico, stock } = req.body;

    await pool.query(
      `UPDATE productos
       SET codigo_barras = $1,
           clave = $2,
           nombre = $3,
           color = $4,
           altura = $5,
           descripcion = $6,
           precio_publico = $7,
           stock = $8
       WHERE id = $9`,
      [
        codigo_barras,
        clave,
        nombre,
        color || 'N/A',
        altura || 'N/A',
        descripcion || nombre,
        precio_publico,
        stock,
        id
      ]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Error al actualizar producto:', err);
    res.status(500).json({ error: 'No se pudo actualizar el producto.' });
  }
});

app.patch('/api/productos/:id/stock', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { stock } = req.body;

    await pool.query(
      'UPDATE productos SET stock = $1 WHERE id = $2',
      [Math.max(0, parseInt(stock, 10) || 0), id]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Error al ajustar stock:', err);
    res.status(500).json({ error: 'Error al actualizar stock.' });
  }
});

// ==========================================
// 3. VENTAS (POS)
// ==========================================
app.get('/api/ventas/resumen', async (req, res) => {
  try {
    const todayRes = await pool.query(`
      SELECT
        COALESCE(SUM(CASE WHEN metodo_pago = 'Efectivo' THEN total ELSE 0 END), 0)::DOUBLE PRECISION AS cash,
        COALESCE(SUM(CASE WHEN metodo_pago = 'Tarjeta' THEN total ELSE 0 END), 0)::DOUBLE PRECISION AS card,
        COALESCE(SUM(CASE WHEN metodo_pago = 'Transferencia' THEN total ELSE 0 END), 0)::DOUBLE PRECISION AS transfer,
        COALESCE(SUM(total), 0)::DOUBLE PRECISION AS "todayTotal"
      FROM ventas
      WHERE DATE(fecha) = CURRENT_DATE
    `);

    const monthRes = await pool.query(`
      SELECT COALESCE(SUM(total), 0)::DOUBLE PRECISION AS "monthTotal"
      FROM ventas
      WHERE EXTRACT(YEAR FROM fecha) = EXTRACT(YEAR FROM CURRENT_DATE)
        AND EXTRACT(MONTH FROM fecha) = EXTRACT(MONTH FROM CURRENT_DATE)
    `);

    res.json({
      ...todayRes.rows[0],
      monthTotal: monthRes.rows[0].monthTotal
    });
  } catch (err) {
    console.error('Error en resumen de ventas:', err);
    res.status(500).json({ error: 'Error al obtener resumen de ventas' });
  }
});

app.post('/api/ventas', async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { usuario_id, cliente_id, subtotal, descuento, iva, total, metodo_pago, items } = req.body;
    const folio = `VTA-${Date.now().toString().slice(-8)}`;

    const ventaRes = await client.query(
      `INSERT INTO ventas (folio, usuario_id, cliente_id, subtotal, descuento, iva, total, metodo_pago)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        folio,
        usuario_id || 1,
        cliente_id && cliente_id > 0 ? cliente_id : null,
        subtotal,
        descuento,
        iva,
        total,
        metodo_pago
      ]
    );

    const ventaId = ventaRes.rows[0].id;

    for (const item of items) {
      await client.query(
        `INSERT INTO ventas_detalle (venta_id, producto_id, cantidad, precio_unitario, subtotal)
         VALUES ($1, $2, $3, $4, $5)`,
        [ventaId, item.id, item.qty, item.precio, item.precio * item.qty]
      );

      await client.query(
        `UPDATE productos
         SET stock = CASE WHEN stock - $1 < 0 THEN 0 ELSE stock - $1 END
         WHERE id = $2`,
        [item.qty, item.id]
      );
    }

    if (cliente_id && cliente_id > 0) {
      await client.query(
        `UPDATE clientes
         SET compras_mes = compras_mes + 1,
             total_acumulado = total_acumulado + $1
         WHERE id = $2`,
        [total, cliente_id]
      );
    }

    await client.query('COMMIT');
    res.json({ success: true, folio, ventaId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al registrar venta:', err);
    res.status(500).json({ error: 'No se pudo completar la venta.' });
  } finally {
    client.release();
  }
});

// ==========================================
// 4. COTIZACIONES
// ==========================================
app.get('/api/cotizaciones', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, folio, nombre_cliente, vigencia_dias,
             CAST(total AS DOUBLE PRECISION) AS total, estado, fecha
      FROM cotizaciones
      ORDER BY id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al listar cotizaciones:', err);
    res.status(500).json({ error: 'Error al consultar cotizaciones' });
  }
});

app.post('/api/cotizaciones', async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { nombre_cliente, vigencia_dias, total, items } = req.body;
    const folio = `COT-${Date.now().toString().slice(-7)}`;

    const cotRes = await client.query(
      `INSERT INTO cotizaciones (folio, nombre_cliente, vigencia_dias, total)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [folio, nombre_cliente, vigencia_dias || 15, total]
    );

    const cotId = cotRes.rows[0].id;
    for (const item of items) {
      await client.query(
        `INSERT INTO cotizaciones_detalle (cotizacion_id, producto_id, cantidad, precio_unitario)
         VALUES ($1, $2, $3, $4)`,
        [cotId, item.id, item.qty, item.precio]
      );
    }

    await client.query('COMMIT');
    res.json({ success: true, folio, id: cotId });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error al guardar cotización:', err);
    res.status(500).json({ error: 'Error al guardar cotización' });
  } finally {
    client.release();
  }
});

// ==========================================
// 5. PEDIDOS / LOGÍSTICA
// ==========================================
app.get('/api/pedidos', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT p.id, p.folio, p.distancia_km, p.tiempo_estimado, p.origen, p.estatus, p.nota_cliente, p.fecha,
             COALESCE(v.total, 0)::DOUBLE PRECISION AS monto
      FROM pedidos p
      LEFT JOIN ventas v ON p.venta_id = v.id
      ORDER BY p.id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener pedidos:', err);
    res.status(500).json({ error: 'Error al consultar pedidos' });
  }
});

app.post('/api/pedidos', async (req, res) => {
  try {
    const { distancia_km, tiempo_estimado, origen, nota_cliente } = req.body;
    const folio = `PED-${Date.now().toString().slice(-6)}`;

    await pool.query(
      `INSERT INTO pedidos (folio, distancia_km, tiempo_estimado, origen, estatus, nota_cliente)
       VALUES ($1, $2, $3, $4, 'Pendiente', $5)`,
      [folio, distancia_km || 5.0, tiempo_estimado || '35 min', origen || 'Sucursal Central', nota_cliente || '']
    );

    res.json({ success: true, folio });
  } catch (err) {
    console.error('Error al crear pedido:', err);
    res.status(500).json({ error: 'Error al crear pedido' });
  }
});

app.patch('/api/pedidos/:id/estatus', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { estatus } = req.body;

    await pool.query(
      'UPDATE pedidos SET estatus = $1 WHERE id = $2',
      [estatus, id]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Error al actualizar pedido:', err);
    res.status(500).json({ error: 'Error al actualizar estatus del pedido' });
  }
});

// ==========================================
// 6. CORTES DE CAJA
// ==========================================
app.get('/api/cortes', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id,
             CAST(efectivo_esperado AS DOUBLE PRECISION) AS esperado,
             CAST(efectivo_real AS DOUBLE PRECISION) AS real_efectivo,
             CAST(diferencia AS DOUBLE PRECISION) AS dif,
             estado,
             fecha
      FROM cortes_caja
      ORDER BY id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener cortes:', err);
    res.status(500).json({ error: 'Error al consultar cortes de caja' });
  }
});

app.post('/api/cortes', async (req, res) => {
  try {
    const { usuario_id, efectivo_esperado, efectivo_real, diferencia, estado } = req.body;

    await pool.query(
      `INSERT INTO cortes_caja (usuario_id, efectivo_esperado, efectivo_real, diferencia, estado)
       VALUES ($1, $2, $3, $4, $5)`,
      [usuario_id || 1, efectivo_esperado, efectivo_real, diferencia, estado]
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Error al guardar corte:', err);
    res.status(500).json({ error: 'Error al registrar corte de caja' });
  }
});

// ==========================================
// 7. CLIENTES FRECUENTES
// ==========================================
app.get('/api/clientes', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, nombre_razon_social, contacto, compras_mes,
             CAST(total_acumulado AS DOUBLE PRECISION) AS total_acumulado
      FROM clientes
      ORDER BY id DESC
    `);
    res.json(result.rows);
  } catch (err) {
    console.error('Error al obtener clientes:', err);
    res.status(500).json({ error: 'Error al consultar clientes' });
  }
});

app.post('/api/clientes', async (req, res) => {
  try {
    const { nombre_razon_social, contacto } = req.body;

    await pool.query(
      `INSERT INTO clientes (nombre_razon_social, contacto)
       VALUES ($1, $2)`,
      [nombre_razon_social, contacto || 'Sin registro']
    );

    res.json({ success: true });
  } catch (err) {
    console.error('Error al crear cliente:', err);
    res.status(500).json({ error: 'Error al registrar cliente' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Servidor CODIVEN ERP corriendo en el puerto ${PORT}`);
});