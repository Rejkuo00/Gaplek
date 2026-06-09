const RoomManager = require('../game/RoomManager');
const HeuristicAI = require('../game/HeuristicAI');
const User = require('../models/User');
const MatchHistory = require('../models/MatchHistory');

module.exports = (io) => {
  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.id}`);
    io.emit('online_count', io.engine.clientsCount);

    // User meminta masuk antrean (Lobby)
    socket.on('join_queue', (userData) => {
      console.log(`User ${userData.name} (ID: ${userData.playerId}) joining queue with options:`, userData.rounds, userData.stake);
      const player = {
        id: userData.playerId || socket.id,
        name: userData.name || 'Guest',
        socketId: socket.id
      };
      
      const newRoom = RoomManager.joinQueue(player, {
        rounds: userData.rounds || 1,
        stake: userData.stake || 50
      });
      
      if (newRoom) {
        // Jika kamar berhasil dibuat, gabungkan socket ke room
        newRoom.countdownStarted = false;
        newRoom.countdownActive = false;

        newRoom.players.forEach(p => {
          const pSocket = io.sockets.sockets.get(p.socketId);
          if (pSocket) {
            pSocket.join(newRoom.id);
             // Berikan state private (hanya tangan dia)
             pSocket.emit('game_started', {
               roomId: newRoom.id,
               hand: p.hand,
               players: newRoom.players.map(pl => ({ id: pl.id, name: pl.name, cardCount: pl.hand.length })), // Sembunyikan kartu lawan
               board: newRoom.board,
               turnIndex: newRoom.turnIndex,
               edges: newRoom.edges,
               countdownActive: newRoom.countdownActive
             });
          }
        });
        io.to(newRoom.id).emit('room_message', `Permainan dimulai! Giliran ${newRoom.players[newRoom.turnIndex].name}`);
      } else {
        socket.emit('queue_status', { message: 'Menunggu pemain lain...', currentQueue: RoomManager.queue.length });
      }
    });

    // User membatalkan antrean (Lobby)
    socket.on('leave_queue', () => {
      console.log(`User left queue: ${socket.id}`);
      RoomManager.queue = RoomManager.queue.filter(p => p.socketId !== socket.id);
    });

    // --- PRIVATE ROOM HANDLERS (MABAR) ---
    socket.on('create_private_room', (data) => {
      console.log(`User ${data.name} creating private room:`, data.stake, data.rounds, data.maxPlayers);
      const player = {
        id: data.playerId || socket.id,
        name: data.name || 'Guest',
        socketId: socket.id
      };
      const room = RoomManager.createPrivateRoom(player, {
        stake: data.stake,
        rounds: data.rounds,
        maxPlayers: data.maxPlayers
      });
      socket.join(room.id);
      socket.emit('private_room_created', room);
    });

    socket.on('join_private_room', (data) => {
      console.log(`User ${data.name} joining private room:`, data.roomId);
      const player = {
        id: data.playerId || socket.id,
        name: data.name || 'Guest',
        socketId: socket.id
      };
      const result = RoomManager.joinPrivateRoom(data.roomId, player);
      if (result.error) {
        socket.emit('private_room_error', result.error);
      } else {
        socket.join(result.room.id);
        io.to(result.room.id).emit('private_room_update', result.room);
      }
    });

    socket.on('leave_private_room', (data) => {
      console.log(`User ${data.playerId} leaving private room:`, data.roomId);
      if (!data.roomId) return;
      const result = RoomManager.leavePrivateRoom(data.roomId, data.playerId);
      if (result) {
        if (result.dissolved) {
          io.to(data.roomId.toLowerCase()).emit('private_room_dissolved');
        } else {
          io.to(result.room.id).emit('private_room_update', result.room);
        }
      }
      socket.leave(data.roomId.toLowerCase());
    });

    socket.on('start_private_game', (data) => {
      console.log(`Host starting private game for room:`, data.roomId);
      if (!data.roomId) return;
      const room = RoomManager.getRoom(data.roomId.toLowerCase());
      if (!room) return socket.emit('private_room_error', 'Ruangan tidak ditemukan.');
      
      const player = room.players.find(p => p.socketId === socket.id);
      if (!player || !player.isHost) {
        return socket.emit('private_room_error', 'Hanya Host yang bisa memulai game.');
      }

      const updatedRoom = RoomManager.startPrivateGame(data.roomId);
      if (updatedRoom) {
        updatedRoom.players.forEach(p => {
          const pSocket = io.sockets.sockets.get(p.socketId);
          if (pSocket) {
            pSocket.emit('game_started', {
              roomId: updatedRoom.id,
              hand: p.hand,
              players: updatedRoom.players.map(pl => ({ id: pl.id, name: pl.name, cardCount: pl.hand.length })),
              board: updatedRoom.board,
              turnIndex: updatedRoom.turnIndex,
              edges: updatedRoom.edges,
              countdownActive: false
            });
          }
        });
      }
    });
    // -------------------------------------

    // Event reconnect / rejoin saat memuat halaman game.html
    socket.on('rejoin_room', ({ roomId, playerId }) => {
      console.log(`User rejoining room: ${roomId}, player: ${playerId}`);
      const room = RoomManager.getRoom(roomId);
      if (room) {
        const player = room.players.find(p => p.id.toString() === playerId.toString());
        if (player) {
          // Update socket ID baru
          player.socketId = socket.id;
          socket.join(room.id);

          // Pemicu hitung mundur saat pertama kali pemain masuk dan terkoneksi
          if (room.countdownStarted === false || room.countdownStarted === undefined) {
            room.countdownStarted = true;
            room.countdownActive = true;
            setTimeout(() => {
              if (room.countdownActive) {
                console.log(`[COUNTDOWN] Safety fallback triggered for room ${room.id}`);
                room.countdownActive = false;
                broadcastGameState(io, room);
              }
            }, 12000);
          }

          // Kirim data state game terbaru
          socket.emit('game_started', {
            roomId: room.id,
            hand: player.hand,
            players: room.players.map(pl => ({ id: pl.id, name: pl.name, cardCount: pl.hand.length })),
            board: room.board,
            turnIndex: room.turnIndex,
            edges: room.edges,
            countdownActive: room.countdownActive
          });

          // Pemicu sync update state game dan bot turn
          broadcastGameState(io, room);
        } else {
          socket.emit('error', 'Pemain tidak ditemukan di ruangan ini.');
        }
      } else {
        socket.emit('error', 'Ruangan permainan tidak ditemukan.');
      }
    });

    socket.on('play_card', ({ roomId, card, placement }) => {
      const room = RoomManager.getRoom(roomId);
      if (!room || room.status !== 'PLAYING') return;
      if (room.countdownActive) {
        socket.emit('error', 'Tunggu countdown selesai!');
        return;
      }

      const playerIndex = room.players.findIndex(p => p.socketId === socket.id);
      if (playerIndex !== room.turnIndex) {
        socket.emit('error', 'Bukan giliran Anda!');
        return;
      }

      const player = room.players[playerIndex];
      const hasCard = player.hand.some(c => c[0] === card[0] && c[1] === card[1]);
      if (!hasCard) return socket.emit('error', 'Anda tidak memiliki kartu tersebut!');

      // Evaluasi langkah dengan AI (sebelum dimainkan untuk cek blunder)
      const scoredMoves = HeuristicAI.evaluateMoves(player.hand, room.edges);
      const blunderMessage = HeuristicAI.detectBlunder(card, scoredMoves);
      if (blunderMessage) {
        socket.emit('blunder_alert', blunderMessage);
      }

      // Validasi penempatan kartu
      if (placement !== 'left' && placement !== 'right' && placement !== 'any') {
        return socket.emit('error', 'Penempatan kartu tidak valid!');
      }

      // Update state board
      if (room.board.length === 0) {
        room.board.push(card);
        room.edges = { left: card[0], right: card[1] };
      } else {
        if (placement === 'left') {
          if (card[0] === room.edges.left) {
            room.board.unshift([card[1], card[0]]);
            room.edges.left = card[1];
          } else if (card[1] === room.edges.left) {
            room.board.unshift(card);
            room.edges.left = card[0];
          } else return socket.emit('error', 'Kartu tidak cocok di kiri');
        } else if (placement === 'right') {
          if (card[0] === room.edges.right) {
            room.board.push(card);
            room.edges.right = card[1];
          } else if (card[1] === room.edges.right) {
            room.board.push([card[1], card[0]]);
            room.edges.right = card[0];
          } else return socket.emit('error', 'Kartu tidak cocok di kanan');
        }
      }

      // Hapus kartu dari tangan pemain
      player.hand = player.hand.filter(c => !(c[0] === card[0] && c[1] === card[1]));
      room.consecutivePasses = 0;

      // Cek Menang Normal
      if (player.hand.length === 0) {
        checkAndHandleRoundEnd(io, room, player, 'Kartu Habis');
        return;
      }

      // Pindah giliran
      room.turnIndex = (room.turnIndex + 1) % 4;
      broadcastGameState(io, room);
    });

    socket.on('pass_turn', ({ roomId }) => {
      const room = RoomManager.getRoom(roomId);
      if (!room || room.status !== 'PLAYING') return;
      if (room.countdownActive) {
        socket.emit('error', 'Tunggu countdown selesai!');
        return;
      }

      const playerIndex = room.players.findIndex(p => p.socketId === socket.id);
      if (playerIndex !== room.turnIndex) return socket.emit('error', 'Bukan giliran Anda!');

      // Validasi: Pastikan memang tidak ada kartu yang bisa dimainkan
      const player = room.players[playerIndex];
      const validMoves = HeuristicAI.evaluateMoves(player.hand, room.edges);
      if (validMoves.length > 0) {
        return socket.emit('error', 'Anda masih memiliki kartu yang bisa dimainkan!');
      }

      room.consecutivePasses++;
      
      // Cek Geplek (Block)
      if (room.consecutivePasses >= 4) {
        const roundScores = room.players.map(p => ({
          player: p,
          points: require('../game/GameLogic').calculatePoints(p.hand)
        }));
        roundScores.sort((a, b) => a.points - b.points);
        checkAndHandleRoundEnd(io, room, roundScores[0].player, 'Geplek (Block)');
        return;
      }

      room.turnIndex = (room.turnIndex + 1) % 4;
      broadcastGameState(io, room);
    });

    socket.on('countdown_finished', ({ roomId }) => {
      const room = RoomManager.getRoom(roomId);
      if (room && room.status === 'PLAYING') {
        if (room.countdownActive) {
          console.log(`[COUNTDOWN] Client finished countdown for room ${room.id}. Releasing server lock.`);
          room.countdownActive = false;
          broadcastGameState(io, room);
        }
      }
    });

    socket.on('disconnect', () => {
      console.log(`User disconnected: ${socket.id}`);
      // Hapus dari antrean
      RoomManager.queue = RoomManager.queue.filter(p => p.socketId !== socket.id);
      
      // Update online count untuk semua player setelah jeda pendek
      setTimeout(() => {
        io.emit('online_count', io.engine.clientsCount);
      }, 100);
      
      // Penanganan terputus saat game (grace period 5 detik untuk reconnect saat reload/redirect)
      for (const roomId in RoomManager.rooms) {
        const room = RoomManager.rooms[roomId];
        if (room.status === 'PLAYING') {
          const player = room.players.find(p => p.socketId === socket.id);
          if (player) {
            console.log(`Player ${player.name} disconnected from room ${roomId}. Waiting 5s for reconnect...`);
            const targetPlayerId = player.id;
            player.socketId = 'dummy_bot_ai_' + player.id; 
            
            setTimeout(() => {
              const currentRoom = RoomManager.getRoom(roomId);
              if (!currentRoom || currentRoom.status !== 'PLAYING') return;
              const checkPlayer = currentRoom.players.find(p => p.id === targetPlayerId);
              if (checkPlayer && checkPlayer.socketId === 'dummy_bot_ai_' + targetPlayerId) {
                console.log(`Player ${checkPlayer.name} failed to reconnect within 5s. AI taking over.`);
                io.to(currentRoom.id).emit('room_message', `${checkPlayer.name} terputus. AI mengambil alih.`);
                
                // Jika giliran dia, jalankan bot turn
                const currentPlayer = currentRoom.players[currentRoom.turnIndex];
                if (currentPlayer && currentPlayer.id === checkPlayer.id && !currentRoom.countdownActive) {
                  processBotTurn(io, currentRoom);
                }
              }
            }, 5000);
          }
        }
      }
    });
  });
};

function broadcastGameState(io, room) {
  const TURN_DURATION = 15000; // 15 detik batas waktu berpikir

  // [TURN TIMER LOGIC]
  if (room.status === 'PLAYING' && !room.countdownActive) {
    if (room.currentTurnIndexTimer !== room.turnIndex) {
      room.currentTurnIndexTimer = room.turnIndex;
      if (room.turnTimeout) clearTimeout(room.turnTimeout);
      
      room.turnStartTime = Date.now();
      room.turnTimeout = setTimeout(() => {
        handleTurnTimeout(io, room);
      }, TURN_DURATION);
    }
  } else {
    if (room.turnTimeout) {
      clearTimeout(room.turnTimeout);
      room.turnTimeout = null;
    }
    room.currentTurnIndexTimer = null;
    room.turnStartTime = null;
  }

  // Broadcast public info ke semua dalam room
  const publicState = {
    turnIndex: room.turnIndex,
    board: room.board,
    edges: room.edges,
    players: room.players.map(pl => ({ id: pl.id, name: pl.name, cardCount: pl.hand.length })),
    currentRound: room.currentRound,
    rounds: room.rounds,
    turnStartTime: room.turnStartTime || null,
    turnDuration: TURN_DURATION
  };

  room.players.forEach(p => {
    const pSocket = io.sockets.sockets.get(p.socketId);
    if (pSocket) {
      // Kirim state baru (dengan hand private update)
      pSocket.emit('state_update', {
        ...publicState,
        hand: p.hand,
        hint: HeuristicAI.evaluateMoves(p.hand, room.edges)[0] || null // Rekomendasi langkah terbaik
      });
    }
  });

  // [AUTO-PLAY BOT LOGIC]
  // Cek apakah giliran saat ini adalah milik bot dummy dan countdown tidak aktif
  const currentPlayer = room.players[room.turnIndex];
  if (currentPlayer && currentPlayer.socketId && currentPlayer.socketId.startsWith('dummy_bot_') && !room.countdownActive) {
    processBotTurn(io, room);
  }
}

function processBotTurn(io, room) {
  if (room.status !== 'PLAYING') return;
  if (room.countdownActive) {
    console.log(`[BOT] Guarded bot turn during countdown in room ${room.id}`);
    return;
  }
  const player = room.players[room.turnIndex];
  
  // Ambil langkah terbaik menggunakan AI
  const HeuristicAI = require('../game/HeuristicAI');
  const validMoves = HeuristicAI.evaluateMoves(player.hand, room.edges);
  
  if (validMoves.length > 0) {
    const bestMove = validMoves[0];
    const card = bestMove.card;
    const placement = bestMove.placement;
    
    // Simulasikan delay berpikir bot 1.5 detik
    setTimeout(() => {
      if (room.status !== 'PLAYING' || room.players[room.turnIndex].id !== player.id) return;
      
      if (room.board.length === 0) {
        room.board.push(card);
        room.edges = { left: card[0], right: card[1] };
      } else {
        if (placement === 'left') {
          if (card[0] === room.edges.left) {
            room.board.unshift([card[1], card[0]]);
            room.edges.left = card[1];
          } else if (card[1] === room.edges.left) {
            room.board.unshift(card);
            room.edges.left = card[0];
          }
        } else if (placement === 'right') {
          if (card[0] === room.edges.right) {
            room.board.push(card);
            room.edges.right = card[1];
          } else if (card[1] === room.edges.right) {
            room.board.push([card[1], card[0]]);
            room.edges.right = card[0];
          }
        }
      }
      
      player.hand = player.hand.filter(c => !(c[0] === card[0] && c[1] === card[1]));
      room.consecutivePasses = 0;

      if (player.hand.length === 0) {
        checkAndHandleRoundEnd(io, room, player, 'Kartu Habis');
        return;
      }

      room.turnIndex = (room.turnIndex + 1) % 4;
      broadcastGameState(io, room);
    }, 1500);
  } else {
    // Pass Turn
    setTimeout(() => {
      if (room.status !== 'PLAYING' || room.players[room.turnIndex].id !== player.id) return;
      
      room.consecutivePasses++;
      if (room.consecutivePasses >= 4) {
        const roundScores = room.players.map(p => ({
          player: p,
          points: require('../game/GameLogic').calculatePoints(p.hand)
        }));
        roundScores.sort((a, b) => a.points - b.points);
        checkAndHandleRoundEnd(io, room, roundScores[0].player, 'Geplek (Block)');
        return;
      }
      
      room.turnIndex = (room.turnIndex + 1) % 4;
      broadcastGameState(io, room);
    }, 1500);
  }
}

function handleTurnTimeout(io, room) {
  if (room.status !== 'PLAYING') return;
  const player = room.players[room.turnIndex];
  if (!player) return;

  console.log(`[TIMEOUT] Player ${player.name} timed out in room ${room.id}.`);

  // Clear current timer reference
  room.currentTurnIndexTimer = null;
  if (room.turnTimeout) {
    clearTimeout(room.turnTimeout);
    room.turnTimeout = null;
  }

  const HeuristicAI = require('../game/HeuristicAI');
  const validMoves = HeuristicAI.evaluateMoves(player.hand, room.edges);

  if (validMoves.length > 0) {
    const bestMove = validMoves[0];
    const card = bestMove.card;
    const placement = bestMove.placement;

    if (room.board.length === 0) {
      room.board.push(card);
      room.edges = { left: card[0], right: card[1] };
    } else {
      if (placement === 'left') {
        if (card[0] === room.edges.left) {
          room.board.unshift([card[1], card[0]]);
          room.edges.left = card[1];
        } else if (card[1] === room.edges.left) {
          room.board.unshift(card);
          room.edges.left = card[0];
        }
      } else if (placement === 'right') {
        if (card[0] === room.edges.right) {
          room.board.push(card);
          room.edges.right = card[1];
        } else if (card[1] === room.edges.right) {
          room.board.push([card[1], card[0]]);
          room.edges.right = card[0];
        }
      }
    }

    player.hand = player.hand.filter(c => !(c[0] === card[0] && c[1] === card[1]));
    room.consecutivePasses = 0;

    io.to(room.id).emit('room_message', `Sistem: Waktu habis, kartu [${card[0]}-${card[1]}] milik ${player.name} otomatis diturunkan.`);

    if (player.hand.length === 0) {
      checkAndHandleRoundEnd(io, room, player, 'Kartu Habis');
      return;
    }

    room.turnIndex = (room.turnIndex + 1) % 4;
    broadcastGameState(io, room);
  } else {
    room.consecutivePasses++;
    io.to(room.id).emit('room_message', `Sistem: Waktu habis, ${player.name} otomatis PASS.`);

    if (room.consecutivePasses >= 4) {
      const roundScores = room.players.map(p => ({
        player: p,
        points: require('../game/GameLogic').calculatePoints(p.hand)
      }));
      roundScores.sort((a, b) => a.points - b.points);
      checkAndHandleRoundEnd(io, room, roundScores[0].player, 'Geplek (Block)');
      return;
    }

    room.turnIndex = (room.turnIndex + 1) % 4;
    broadcastGameState(io, room);
  }
}

async function checkAndHandleRoundEnd(io, room, winnerPlayer, reason) {
  if (room.turnTimeout) {
    clearTimeout(room.turnTimeout);
    room.turnTimeout = null;
  }
  room.currentTurnIndexTimer = null;

  // 1. Akumulasi poin untuk ronde ini
  // Pemenang ronde ini mendapatkan 0 poin ronde.
  // Pecundang mendapatkan total bulatan kartu di tangan mereka.
  room.players.forEach(p => {
    const GameLogic = require('../game/GameLogic');
    if (p.id === winnerPlayer.id) {
      // Pemenang mendapatkan 0 poin ronde
    } else {
      const roundPts = GameLogic.calculatePoints(p.hand);
      p.totalPoints += roundPts;
    }
  });

  const scoresList = room.players.map(p => ({
    name: p.name,
    points: p.totalPoints,
    handPoints: require('../game/GameLogic').calculatePoints(p.hand)
  }));

  // Cek apakah ada ronde berikutnya
  if (room.currentRound < room.rounds) {
    const finishedRound = room.currentRound;
    room.currentRound++;
    
    // Kirim event round_over ke semua pemain
    io.to(room.id).emit('round_over', {
      roundWinner: winnerPlayer.name,
      reason: reason,
      currentRound: finishedRound,
      totalRounds: room.rounds,
      scores: scoresList
    });

    // Reset board & edges untuk ronde berikutnya
    room.board = [];
    room.edges = { left: null, right: null };
    room.consecutivePasses = 0;
    room.countdownStarted = false;

    // Bagikan kartu baru
    const GameLogic = require('../game/GameLogic');
    const hands = GameLogic.dealCards();
    room.players.forEach((p, index) => {
      p.hand = hands[`player${index + 1}`];
      p.isTurn = false;
    });

    // Pemenang ronde sebelumnya mendapat giliran pertama
    let turnIndex = room.players.findIndex(p => p.id === winnerPlayer.id);
    if (turnIndex === -1) turnIndex = 0;
    room.turnIndex = turnIndex;
    room.players[turnIndex].isTurn = true;

    // Tunggu 5 detik untuk memberi jeda tampilan hasil ronde di client, lalu mulai ronde berikutnya
    setTimeout(() => {
      if (room.status !== 'PLAYING') return;
      
      room.countdownActive = true;
      setTimeout(() => {
        if (room.countdownActive) {
          console.log(`[COUNTDOWN] Next round safety fallback triggered for room ${room.id}`);
          room.countdownActive = false;
          const currentPlayer = room.players[room.turnIndex];
          if (currentPlayer && currentPlayer.socketId && currentPlayer.socketId.startsWith('dummy_bot_')) {
            processBotTurn(io, room);
          }
        }
      }, 12000);

      // Beri tahu client untuk memulai ronde baru
      io.to(room.id).emit('next_round_start', {
        currentRound: room.currentRound,
        totalRounds: room.rounds
      });

      // Update state ke setiap client dengan hand private yang baru
      room.players.forEach(p => {
        const pSocket = io.sockets.sockets.get(p.socketId);
        if (pSocket) {
          pSocket.emit('game_started', {
            roomId: room.id,
            hand: p.hand,
            players: room.players.map(pl => ({ id: pl.id, name: pl.name, cardCount: pl.hand.length })),
            board: room.board,
            turnIndex: room.turnIndex,
            edges: room.edges,
            showShuffle: true,
            countdownActive: room.countdownActive
          });
        }
      });

      broadcastGameState(io, room);
    }, 5000);

  } else {
    // Game benar-benar selesai!
    room.status = 'GAME_OVER';
    
    // Cari pemenang utama: yang memiliki totalPoints terkecil!
    const sortedStandings = [...room.players].sort((a, b) => a.totalPoints - b.totalPoints);
    const ultimateWinner = sortedStandings[0];

    // Lakukan pembaruan chip di database!
    for (const p of room.players) {
      if (p.id && !p.id.toString().startsWith('bot') && !p.id.toString().startsWith('player_') && !p.socketId.startsWith('dummy_bot_')) {
        const isUserWinner = (p.id === ultimateWinner.id);
        const chipChange = isUserWinner ? (room.stake * 3) : -room.stake;
        try {
          await User.updateChips(p.id, chipChange);
          console.log(`Updated chips for player ${p.name} (${p.id}): ${chipChange}`);

          // Simpan ke riwayat pertandingan di database
          await MatchHistory.create({
            userId: p.id,
            mode: `Classical Mode • ${room.players.length} Players`,
            isWin: isUserWinner,
            pointsChange: chipChange,
            reason: reason
          });
          console.log(`Saved match history for player ${p.name} (${p.id})`);
        } catch (err) {
          console.error(`Failed to update chips/history for user ${p.name}:`, err.message);
        }
      }
    }

    io.to(room.id).emit('game_over', {
      winner: ultimateWinner.name,
      reason: `Selesai ${room.rounds} Ronde`,
      scores: room.players.map(p => ({ name: p.name, points: p.totalPoints }))
    });
  }
}
