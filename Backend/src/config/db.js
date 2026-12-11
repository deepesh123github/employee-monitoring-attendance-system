const mongoose = require('mongoose');

const DB_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Return current Mongoose connection state and database name for health checks.
 */
function getDbStatus() {
  const { readyState, name } = mongoose.connection;
  return {
    status: DB_STATES[readyState] || 'unknown',
    readyState,
    name: name || null,
  };
}

/**
 * Connect to MongoDB Atlas using MONGO_URI from Backend/.env.
 */
async function connectDB() {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri || !mongoUri.trim()) {
    throw new Error('MONGO_URI is missing in Backend/.env.');
  }

  if (
    mongoUri.includes('<username>') ||
    mongoUri.includes('<password>') ||
    mongoUri.includes('<cluster-url>')
  ) {
    throw new Error(
      'MONGO_URI in Backend/.env still contains placeholder values. Replace it with your MongoDB Atlas connection string.'
    );
  }

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB runtime connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected.');
  });

  const conn = await mongoose.connect(mongoUri, {
    serverSelectionTimeoutMS: 10000,
  });

  console.log(`MongoDB Atlas connected: ${conn.connection.host} (db: ${conn.connection.name})`);
  return conn;
}

module.exports = {
  connectDB,
  getDbStatus,
};

 