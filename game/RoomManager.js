const crypto = require('crypto');
const GameLogic = require('./GameLogic');

class RoomManager {
  constructor() {
    this.rooms = {}; // state kamar aktif
    this.queue = []; // antrean pemain
  }

  generateRoomId() {
    return crypto.randomBytes(3).toString('hex'); // 6 chars
  }

  joinQueue(player, options = {}) {
    // player = { id, name, socketId }
    if (!this.queue.find(p => p.id === player.id)) {
      player.options = options;
      this.queue.push(player);
      
      // --- DUMMY BOTS INJECTION UNTUK TESTING ---
      if (this.queue.length === 1) {
        this.queue.push({ id: 'bot1', name: 'Lady_Luck', socketId: 'dummy_bot_1' });
        this.queue.push({ id: 'bot2', name: 'V_Ricky', socketId: 'dummy_bot_2' });
        this.queue.push({ id: 'bot3', name: 'Shark_01', socketId: 'dummy_bot_3' });
      }
      // ------------------------------------------
    }

    if (this.queue.length >= 4) {
      // Dapatkan options dari player manusia yang ada di antrean
      const humanPlayer = this.queue.find(p => p.options);
      const roomOptions = humanPlayer ? humanPlayer.options : { rounds: 1, stake: 50 };
      
      const players = this.queue.splice(0, 4);
      return this.createRoom(players, roomOptions);
    }
    return null;
  }

  createRoom(players, options = {}) {
    const roomId = this.generateRoomId();
    const hands = GameLogic.dealCards();
    
    const playersWithHands = players.map((p, index) => ({
      ...p,
      hand: hands[`player${index + 1}`],
      isTurn: false,
      totalPoints: 0 // Inisialisasi poin akumulasi ronde
    }));

    // Tentukan giliran pertama (Balak 6-6)
    let turnIndex = 0;
    playersWithHands.forEach((p, i) => {
      const hasBalak6 = p.hand.some(card => card[0] === 6 && card[1] === 6);
      if (hasBalak6) turnIndex = i;
    });
    playersWithHands[turnIndex].isTurn = true;

    const newRoom = {
      id: roomId,
      players: playersWithHands,
      board: [],
      edges: { left: null, right: null },
      status: 'PLAYING',
      turnIndex: turnIndex,
      consecutivePasses: 0,
      rounds: options.rounds || 1,
      currentRound: 1,
      stake: options.stake || 50
    };

    this.rooms[roomId] = newRoom;
    return newRoom;
  }

  createPrivateRoom(hostPlayer, options = {}) {
    const roomId = this.generateRoomId();
    const newRoom = {
      id: roomId,
      players: [{
        ...hostPlayer,
        isHost: true,
        hand: [],
        isTurn: false,
        totalPoints: 0
      }],
      board: [],
      edges: { left: null, right: null },
      status: 'LOBBY',
      turnIndex: 0,
      consecutivePasses: 0,
      rounds: options.rounds || 1,
      currentRound: 1,
      stake: options.stake || 50,
      maxPlayers: options.maxPlayers || 4
    };
    this.rooms[roomId] = newRoom;
    return newRoom;
  }

  joinPrivateRoom(roomId, player) {
    const room = this.rooms[roomId.toLowerCase()];
    if (!room) {
      return { error: 'Ruangan tidak ditemukan.' };
    }
    if (room.status !== 'LOBBY') {
      return { error: 'Permainan di ruangan ini sudah dimulai.' };
    }
    if (room.players.length >= room.maxPlayers) {
      return { error: 'Ruangan sudah penuh.' };
    }
    
    // Check if player is already in the room
    const existingIndex = room.players.findIndex(p => p.id === player.id);
    if (existingIndex !== -1) {
      room.players[existingIndex].socketId = player.socketId;
      return { room };
    }

    room.players.push({
      ...player,
      isHost: false,
      hand: [],
      isTurn: false,
      totalPoints: 0
    });
    return { room };
  }

  leavePrivateRoom(roomId, playerId) {
    const room = this.rooms[roomId.toLowerCase()];
    if (!room) return null;

    const playerIndex = room.players.findIndex(p => p.id === playerId);
    if (playerIndex === -1) return null;

    const leaver = room.players[playerIndex];
    room.players.splice(playerIndex, 1);

    if (room.players.length === 0 || leaver.isHost) {
      delete this.rooms[room.id];
      return { dissolved: true };
    }
    return { room };
  }

  startPrivateGame(roomId) {
    const room = this.rooms[roomId.toLowerCase()];
    if (!room) return null;

    // Fill remaining slots with bots
    let botCounter = 1;
    const botNames = ['Lady_Luck', 'V_Ricky', 'Shark_01', 'King_Domino', 'Papi_Chulo'];
    while (room.players.length < 4) {
      const botName = botNames[botCounter - 1] || `Bot_${botCounter}`;
      room.players.push({
        id: `bot_${botCounter}_${room.id}`,
        name: botName,
        socketId: `dummy_bot_${botCounter}_${room.id}`,
        isHost: false,
        totalPoints: 0
      });
      botCounter++;
    }

    const hands = GameLogic.dealCards();
    room.players.forEach((p, index) => {
      p.hand = hands[`player${index + 1}`] || [];
      p.isTurn = false;
    });

    let turnIndex = 0;
    room.players.forEach((p, i) => {
      const hasBalak6 = p.hand.some(card => card[0] === 6 && card[1] === 6);
      if (hasBalak6) turnIndex = i;
    });
    room.players[turnIndex].isTurn = true;
    
    room.turnIndex = turnIndex;
    room.status = 'PLAYING';
    room.countdownStarted = false;
    room.countdownActive = false;

    return room;
  }

  getRoom(roomId) {
    return this.rooms[roomId];
  }
}

module.exports = new RoomManager();
