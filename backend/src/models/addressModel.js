export async function insertAddress(database, address) {
  const result = await database.query(`
    INSERT INTO addresses (full_name, phone, line1, city, postal_code)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING id, full_name, phone, line1, city, postal_code, created_at
  `, [address.fullName, address.phone, address.line1, address.city, address.postalCode]);
  return result.rows[0];
}
