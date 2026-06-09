const dotenv = require('dotenv');
dotenv.config();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { connectDB } = require('./config/db');

connectDB();

const app = express();
const server = http.createServer(app);

const path = require('path');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const authRouter = require('./controllers/authController');
app.use('/api/auth', authRouter);

const userRouter = require('./controllers/userController');
app.use('/api/users', userRouter);

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    methods: ['GET', 'POST']
  }
});

// Redirect route utama ke login
app.get('/', (req, res) => {
  res.redirect('/login.html');
});

const gameSockets = require('./sockets/gameSockets');
gameSockets(io);

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
