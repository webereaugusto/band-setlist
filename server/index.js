require('dotenv').config();
const app = require('./app');

const PORT = Number(process.env.PORT) || 3456;

app.listen(PORT, () => {
  console.log(`Band Setlist → http://localhost:${PORT}`);
  console.log('  Crie uma banda ou entre com o código de convite');
});
