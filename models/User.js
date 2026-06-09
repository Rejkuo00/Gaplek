const { pool } = require('../config/db');

class User {
  async findByEmail(email) {
    try {
      const res = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      return res.rows[0] || null;
    } catch (err) {
      console.error('Error in User.findByEmail:', err.message);
      return null;
    }
  }

  async findById(id) {
    try {
      const res = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
      return res.rows[0] || null;
    } catch (err) {
      console.error('Error in User.findById:', err.message);
      return null;
    }
  }

  async create({ name, email, password }) {
    try {
      const res = await pool.query(
        'INSERT INTO users (name, email, password) VALUES ($1, $2, $3) RETURNING *',
        [name, email, password]
      );
      return res.rows[0];
    } catch (err) {
      console.error('Error in User.create:', err.message);
      throw err;
    }
  }

  async updateChips(id, amount) {
    try {
      const res = await pool.query(
        'UPDATE users SET chips = chips + $1 WHERE id = $2 RETURNING *',
        [amount, id]
      );
      return res.rows[0];
    } catch (err) {
      console.error('Error in User.updateChips:', err.message);
      return null;
    }
  }
}

module.exports = new User();
