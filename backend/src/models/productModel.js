export async function listCategories(database) {
  const result = await database.query(`
    SELECT c.id, c.name, c.image_url, COUNT(p.id)::integer AS product_count
    FROM categories AS c
    LEFT JOIN products AS p ON p.category_id = c.id AND p.is_active = true
    GROUP BY c.id, c.name, c.image_url
    ORDER BY c.name
  `);
  return result.rows.map((row) => ({ id: row.id, name: row.name, image: row.image_url, productCount: row.product_count }));
}

export async function listProducts(database, { category, search }) {
  const values = [];
  const where = ['p.is_active = true'];
  if (category) {
    values.push(category);
    where.push(`p.category_id = $${values.length}`);
  }
  if (search) {
    values.push(search.toLowerCase());
    where.push(`strpos(lower(concat_ws(' ', p.name, c.name, p.note, p.description)), $${values.length}) > 0`);
  }
  const result = await database.query(`
    SELECT p.id, p.name, p.category_id, c.name AS category_name, p.size, p.note,
           p.description, p.image_url, p.price, p.stock_quantity
    FROM products AS p
    INNER JOIN categories AS c ON c.id = p.category_id
    WHERE ${where.join(' AND ')}
    ORDER BY p.name
  `, values);
  return result.rows.map(mapProduct);
}

export async function findProductById(database, id) {
  const result = await database.query(`
    SELECT p.id, p.name, p.category_id, c.name AS category_name, p.size, p.note,
           p.description, p.image_url, p.price, p.stock_quantity
    FROM products AS p
    INNER JOIN categories AS c ON c.id = p.category_id
    WHERE p.id = $1 AND p.is_active = true
  `, [id]);
  return result.rows[0] ? mapProduct(result.rows[0]) : null;
}

export function mapProduct(row) {
  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    category: row.category_name,
    size: row.size,
    note: row.note,
    description: row.description,
    price: Number(row.price),
    image: row.image_url,
    available: row.stock_quantity > 0,
    stockQuantity: row.stock_quantity,
  };
}
