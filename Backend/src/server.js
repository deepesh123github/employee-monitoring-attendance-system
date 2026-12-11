const http = require('http');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { connectDB, getDbStatus } = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const workSessionRoutes = require('./routes/workSessionRoutes');
const breakTypeRoutes = require('./routes/breakTypeRoutes');
const breakRoutes = require('./routes/breakRoutes');
const leaveRoutes = require('./routes/leaveRoutes');
const taskRoutes = require('./routes/taskRoutes');
const workLogRoutes = require('./routes/workLogRoutes');
const taskTimerRoutes = require('./routes/taskTimerRoutes');
const reportRoutes = require('./routes/reportRoutes');
const holidayRoutes = require('./routes/holidayRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const testRoutes = require('./routes/testRoutes');
const { initRealtimeServer } = require('./services/realtimeMonitoring');
const { migrateAssignedTaskStatuses } = require('./services/taskStatusMigration');

const app = express();

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(cookieParser());

/**
 * GET /api/health
 * Report backend server status and MongoDB connection status.
 */
app.get('/api/health', (_req, res) => {
  const db = getDbStatus();
  const isDbConnected = db.readyState === 1;

  res.status(isDbConnected ? 200 : 503).json({
    status: isDbConnected ? 'ok' : 'degraded',
    backend: 'running',
    database: {
      status: db.status,
      name: db.name,
    },
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/work-sessions', workSessionRoutes);
app.use('/api/break-types', breakTypeRoutes);
app.use('/api/breaks', breakRoutes);
app.use('/api/leaves', leaveRoutes);
app.use('/api/tasks', taskRoutes);
app.use('/api/work-logs', workLogRoutes);
app.use('/api/task-timers', taskTimerRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/holidays', holidayRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/test', testRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400 && 'body' in err)) {
    return res.status(400).json({ message: 'Invalid JSON request body' });
  }

  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ message: 'CORS policy: Origin not allowed' });
  }

  console.error('Unexpected server error:', err);
  return res.status(500).json({ message: 'Internal server error' });
});

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
      throw new Error('JWT_SECRET is missing in Backend/.env.');
    }
    await connectDB();
    await migrateAssignedTaskStatuses();
    const httpServer = http.createServer(app);
    initRealtimeServer(httpServer, allowedOrigins);
    httpServer.listen(PORT, () => {
      console.log(`Backend server running on ${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start backend server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
