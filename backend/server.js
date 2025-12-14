const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const cors = require('cors');
const { db } = require('./config/firebase');
const MessageController = require('./controllers/messageController'); // Only this controller now
require('dotenv').config();

const app = express();
const server = http.createServer(app);

// CORS configuration
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));

app.use(express.json());

// Socket.IO configuration
const io = socketIO(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// Store active users (for real-time delivery)
const activeUsers = new Map();

// ==================== SOCKET.IO CONNECTION ====================
io.on('connection', (socket) => {
  console.log('New client connected:', socket.id);

  // User joins and goes online
  socket.on('user:join', async (userId) => {
    try {
      activeUsers.set(userId, socket.id);
      socket.userId = userId;

      await db.collection('users').doc(userId).update({
        online: true,
        lastSeen: new Date(),
        socketId: socket.id
      });

      io.emit('user:online', { userId, online: true });
      console.log(`User ${userId} is now online`);
    } catch (error) {
      console.error('Error in user:join:', error);
    }
  });

  // ===== MESSAGING =====
  socket.on('message:send', (data) => 
    MessageController.sendMessage(data, socket, activeUsers, io)
  );

  // Typing indicators
  socket.on('typing:start', (data) => {
    const { receiverId, senderId } = data;
    const receiverSocketId = activeUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('typing:indicator', { 
        userId: senderId, 
        typing: true 
      });
    }
  });

  socket.on('typing:stop', (data) => {
    const { receiverId, senderId } = data;
    const receiverSocketId = activeUsers.get(receiverId);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('typing:indicator', { 
        userId: senderId, 
        typing: false 
      });
    }
  });

  // Mark messages as read
  socket.on('messages:read', (data) => 
    MessageController.markAsRead(data, socket)
  );

  // User disconnects
  socket.on('disconnect', async () => {
    if (socket.userId) {
      activeUsers.delete(socket.userId);

      try {
        await db.collection('users').doc(socket.userId).update({
          online: false,
          lastSeen: new Date()
        });

        io.emit('user:offline', { userId: socket.userId, online: false });
        console.log(`User ${socket.userId} went offline`);
      } catch (error) {
        console.error('Error updating user status on disconnect:', error);
      }
    }
  });
});

// ==================== REST API ENDPOINTS (CHAT ONLY) ====================

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date(),
    activeUsers: activeUsers.size
  });
});

// Get conversations for a user
app.get('/api/conversations/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const conversationsSnapshot = await db.collection('conversations')
      .where('participants', 'array-contains', userId)
      .orderBy('updatedAt', 'desc')
      .get();

    const conversations = conversationsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    res.json(conversations);
  } catch (error) {
    console.error('Error fetching conversations:', error);
    res.status(500).json({ error: error.message });
  }
});

// Get messages for a conversation
app.get('/api/messages/:conversationId', async (req, res) => {
  try {
    const { conversationId } = req.params;
    const { limit = 50 } = req.query;

    const messagesSnapshot = await db.collection('messages')
      .where('conversationId', '==', conversationId)
      .orderBy('timestamp', 'desc')
      .limit(parseInt(limit))
      .get();

    const messages = messagesSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })).reverse(); // Oldest first

    res.json(messages);
  } catch (error) {
    console.error('Error fetching messages:', error);
    res.status(500).json({ error: error.message });
  }
});

// Create or get existing 1-on-1 conversation
app.post('/api/conversations', async (req, res) => {
  try {
    const { userId1, userId2 } = req.body;

    if (!userId1 || !userId2) {
      return res.status(400).json({ error: 'Both user IDs are required' });
    }

    // Find existing conversation
    const existingSnapshot = await db.collection('conversations')
      .where('participants', 'array-contains', userId1)
      .get();

    const existingConversation = existingSnapshot.docs.find(doc => {
      const participants = doc.data().participants || [];
      return participants.includes(userId2);
    });

    if (existingConversation) {
      return res.json({ id: existingConversation.id, ...existingConversation.data() });
    }

    // Create new conversation
    const newConversation = {
      participants: [userId1, userId2],
      createdAt: new Date(),
      updatedAt: new Date(),
      lastMessage: '',
      lastMessageTime: null
    };

    const conversationRef = await db.collection('conversations').add(newConversation);
    res.json({ id: conversationRef.id, ...newConversation });
  } catch (error) {
    console.error('Error creating/finding conversation:', error);
    res.status(500).json({ error: error.message });
  }
});

// ==================== SERVER STARTUP ====================
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Socket.IO server ready for chat`);
  console.log(`Frontend URL: ${process.env.FRONTEND_URL || 'http://localhost:5173'}`);
});