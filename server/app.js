const express = require('express');
const path = require('path');
const catalogRouter = require('./routes/catalog');
const bandsRouter = require('./routes/bands');

const app = express();
const PUBLIC = path.join(__dirname, '..', 'public');

app.use(express.json({ limit: '2mb' }));

app.use('/api/catalog', catalogRouter);
app.use('/api/bands', bandsRouter);

app.use(express.static(PUBLIC));

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Rota não encontrada' });
  }
  res.sendFile(path.join(PUBLIC, 'index.html'));
});

module.exports = app;
