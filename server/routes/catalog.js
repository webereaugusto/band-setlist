const express = require('express');
const path = require('path');
const fs = require('fs');

const router = express.Router();
const catalogPath = path.join(__dirname, '..', '..', 'data', 'default.json');

router.get('/', (req, res) => {
  if (!fs.existsSync(catalogPath)) {
    return res.status(404).json({ error: 'Catálogo não encontrado. Execute extract-from-cifraclub.js' });
  }
  const data = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  res.json(data);
});

module.exports = router;
