const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

const initDB = async () => {
  const queryText = `
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      chips INTEGER DEFAULT 1000,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS match_history (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      mode VARCHAR(100) NOT NULL,
      is_win BOOLEAN NOT NULL,
      points_change INTEGER NOT NULL,
      reason VARCHAR(100),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
  await pool.query(queryText);
  console.log('PostgreSQL Tables Initialized (users, match_history).');
};

const connectDB = async () => {
  try {
    const res = await pool.query('SELECT NOW()');
    console.log(`PostgreSQL Connected. Server Time: ${res.rows[0].now}`);
    await initDB();
  } catch (error) {
    console.error(`PostgreSQL Connection Error: ${error.message}`);
    console.log('Server will continue running in memory-only mode.');
  }
};

module.exports = { pool, connectDB };
