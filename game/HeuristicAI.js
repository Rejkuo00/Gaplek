class HeuristicAI {
  // Evaluasi semua kartu di tangan yang valid, dan berikan skor rekomendasi
  evaluateMoves(hand, boardEdges) {
    let validMoves = [];
    
    // Jika papan kosong (langkah pertama)
    if (boardEdges.left === null && boardEdges.right === null) {
      validMoves = hand.map(card => ({ card, placement: 'any' }));
    } else {
      hand.forEach(card => {
        if (card.includes(boardEdges.left)) {
          validMoves.push({ card, placement: 'left' });
        }
        // Jika beda dan bisa dipasang di kanan juga
        if (card.includes(boardEdges.right) && boardEdges.left !== boardEdges.right) {
          validMoves.push({ card, placement: 'right' });
        }
      });
    }

    // Hitung densitas (jumlah frekuensi angka di tangan)
    const density = {};
    for (let i = 0; i <= 6; i++) density[i] = 0;
    hand.forEach(card => {
      density[card[0]]++;
      if (card[0] !== card[1]) density[card[1]]++;
    });

    // Beri skor pada setiap valid move
    const scoredMoves = validMoves.map(move => {
      let score = 0;
      const [a, b] = move.card;
      
      // 1. Prioritas Balak
      if (a === b) score += 50;
      
      // 2. Prioritas Densitas (Skor +10 per kemunculan angka di tangan)
      score += (density[a] * 10);
      score += (density[b] * 10);
      
      // 3. Prioritas Nilai Bulatan Besar (Mengurangi beban saat geplek)
      score += (a + b);
      
      return { ...move, score };
    });

    // Urutkan dari skor tertinggi
    scoredMoves.sort((x, y) => y.score - x.score);
    return scoredMoves;
  }

  // Deteksi blunder jika langkah yang dipilih skornya jauh lebih kecil dari rekomendasi terbaik
  detectBlunder(playedCard, scoredMoves) {
    if (scoredMoves.length === 0) return null;
    const bestMove = scoredMoves[0];
    
    const playedMove = scoredMoves.find(m => m.card[0] === playedCard[0] && m.card[1] === playedCard[1]);
    
    if (playedMove && (bestMove.score - playedMove.score > 40)) {
      const isBalakHeld = bestMove.card[0] === bestMove.card[1];
      if (isBalakHeld) {
        return `Blunder: Anda membuang kartu [${playedCard[0]}-${playedCard[1]}], padahal Anda memegang Balak [${bestMove.card[0]}-${bestMove.card[1]}]. Menahan kartu balak berisiko mati di akhir permainan.`;
      }
      return `Peringatan: Langkah [${playedCard[0]}-${playedCard[1]}] kurang optimal. Ada pilihan kartu dengan probabilitas kemenangan lebih tinggi.`;
    }
    return null;
  }
}

module.exports = new HeuristicAI();
