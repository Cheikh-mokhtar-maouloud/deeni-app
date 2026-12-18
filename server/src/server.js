const mongoose = require('mongoose');
const config = require('./config');
const app = require('./app');

(async () => {
  await mongoose.connect(config.mongoUri);
  await mongoose.syncIndexes();
  app.listen(config.port, () => console.log(`Kredi API on :${config.port}`));
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
