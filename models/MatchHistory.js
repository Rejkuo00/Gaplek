const { pool } = require('../config/db');

class MatchHistory {
  async create({ userId, mode, isWin, pointsChange, reason }) {
    try {
      const res = await pool.query(
        'INSERT INTO match_history (user_id, mode, is_win, points_change, reason) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [userId, mode, isWin, pointsChange, reason]
      );
      return res.rows[0];
    } catch (err) {
      console.error('Error in MatchHistory.create:', err.message);
      throw err;
    }
  }

  async findByUserId(userId) {
    try {
      const res = await pool.query(
        'SELECT * FROM match_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
        [userId]
      );
      return res.rows;
    } catch (err) {
      console.error('Error in MatchHistory.findByUserId:', err.message);
      return [];
    }
  }
}

module.exports = new MatchHistory();
