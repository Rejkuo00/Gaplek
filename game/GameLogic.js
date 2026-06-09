class GameLogic {
  constructor() {
    this.DOMINOES = [];
    for (let i = 0; i <= 6; i++) {
      for (let j = i; j <= 6; j++) {
        this.DOMINOES.push([i, j]);
      }
    }
  }

  // Acak kartu menggunakan Fisher-Yates
  shuffle() {
    let deck = [...this.DOMINOES];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  // Bagikan kartu ke 4 pemain
  dealCards() {
    const deck = this.shuffle();
    return {
      player1: deck.slice(0, 7),
      player2: deck.slice(7, 14),
      player3: deck.slice(14, 21),
      player4: deck.slice(21, 28)
    };
  }

  // Validasi apakah kartu bisa dipasang di ujung kiri atau kanan papan
  isValidMove(card, boardEdges) {
    if (!boardEdges || (boardEdges.left === null && boardEdges.right === null)) {
      return true; // Kartu pertama bebas
    }
    return card.includes(boardEdges.left) || card.includes(boardEdges.right);
  }

  // Hitung total poin (bulatan) kartu di tangan
  calculatePoints(hand) {
    return hand.reduce((total, card) => total + card[0] + card[1], 0);
  }
}

module.exports = new GameLogic();
