const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const publicDir = path.join(__dirname, 'public');
const dataFilePath = path.join(__dirname, 'accounts.json');

app.use(express.static(publicDir));

app.get('/', (req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

const defaultAdmin = {
  user: 'RaY',
  pass: 'ben',
  money: 1e308,
  power: 1e308,
  speed: 22,
  capacity: 100,
  inventory: [],
  creatures: [],
  day: 100
};

function loadAccounts() {
  try {
    if (fs.existsSync(dataFilePath)) {
      const raw = fs.readFileSync(dataFilePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed.RaY) {
        parsed.RaY = { ...defaultAdmin };
      } else {
        parsed.RaY.money = 1e308;
        parsed.RaY.power = 1e308;
      }
      return parsed;
    }
  } catch (err) {
    console.error('Error cargando accounts.json:', err);
  }
  return { RaY: { ...defaultAdmin } };
}

function persistAccounts() {
  try {
    fs.writeFileSync(dataFilePath, JSON.stringify(accounts, null, 2), 'utf8');
  } catch (err) {
    console.error('Error guardando accounts.json:', err);
  }
}

const accounts = loadAccounts();
persistAccounts();

const players = {};
let droppedEggs = [];

io.on('connection', (socket) => {
  socket.emit('syncDroppedEggs', droppedEggs);

  socket.on('dropEgg', (eggData) => {
    if (!eggData || !eggData.id) return;
    droppedEggs = droppedEggs.filter((item) => item.id !== eggData.id);
    droppedEggs.push({
      id: eggData.id,
      zone: eggData.zone,
      x: eggData.x,
      y: eggData.y,
      special: Boolean(eggData.special),
      stolen: false,
      carried: false,
      timer: eggData.timer,
      opened: false
    });
    io.emit('syncDroppedEggs', droppedEggs);
  });

  socket.on('takeDroppedEgg', (eggId) => {
    const beforeLen = droppedEggs.length;
    droppedEggs = droppedEggs.filter((item) => item.id !== eggId);
    if (droppedEggs.length !== beforeLen) {
      io.emit('syncDroppedEggs', droppedEggs);
    }
  });

  socket.on('loginRequest', (data) => {
    const acc = accounts[data.user];
    if (!acc) {
      socket.emit('loginResponse', { success: false, message: 'La cuenta no existe.' });
      return;
    }
    if (acc.pass !== data.pass) {
      socket.emit('loginResponse', { success: false, message: 'Contraseña incorrecta.' });
      return;
    }
    if (data.user === 'RaY') {
      acc.money = 1e308;
      acc.power = 1e308;
    }
    socket.emit('loginResponse', { success: true, data: acc });
  });

  socket.on('registerRequest', (data) => {
    if (accounts[data.user]) {
      socket.emit('registerResponse', { success: false, message: 'El usuario ya existe.' });
      return;
    }
    const newAcc = {
      user: data.user,
      pass: data.pass,
      money: 100,
      power: 10,
      speed: 10,
      capacity: 5,
      inventory: [],
      creatures: [],
      day: 1
    };
    accounts[data.user] = newAcc;
    persistAccounts();
    socket.emit('registerResponse', { success: true, data: newAcc });
  });

  socket.on('saveGameData', (packet) => {
    if (packet && packet.user && accounts[packet.user] && packet.data) {
      const target = accounts[packet.user];
      const isAdminAcc = packet.user === 'RaY';
      target.money = isAdminAcc ? 1e308 : (typeof packet.data.money === 'number' ? packet.data.money : target.money);
      target.power = isAdminAcc ? 1e308 : (typeof packet.data.power === 'number' ? packet.data.power : target.power);
      target.speed = typeof packet.data.speed === 'number' ? packet.data.speed : target.speed;
      target.capacity = typeof packet.data.capacity === 'number' ? packet.data.capacity : target.capacity;
      target.inventory = Array.isArray(packet.data.inventory) ? packet.data.inventory : target.inventory;
      target.creatures = Array.isArray(packet.data.creatures) ? packet.data.creatures : target.creatures;
      target.day = typeof packet.data.day === 'number' ? packet.data.day : target.day;
      persistAccounts();
    }
  });

  players[socket.id] = { id: socket.id, x: 250, z: 700 };
  socket.emit('currentPlayers', players);
  socket.broadcast.emit('newPlayer', players[socket.id]);

  socket.on('playerMovement', (movementData) => {
    if (players[socket.id]) {
      players[socket.id].x = movementData.x;
      players[socket.id].z = movementData.z;
      socket.broadcast.emit('playerMoved', players[socket.id]);
    }
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
    io.emit('disconnectPlayer', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor corriendo en puerto ${PORT}`);
});
