const { db } = require('../config/firebase');

class MessageController {
  /**
   * Send a message
   * Saves message to Firestore and notifies receiver via Socket.IO
   */
  static async sendMessage(data, socket, activeUsers, io) {
    try {
      const { senderId, receiverId, text, conversationId } = data;
      
      const messageData = {
        senderId,
        receiverId,
        text,
        timestamp: new Date(),
        read: false,
        conversationId
      };

      // Save message to Firestore
      const messageRef = await db.collection('messages').add(messageData);
      const messageWithId = { id: messageRef.id, ...messageData };

      // Update conversation's last message
      await db.collection('conversations').doc(conversationId).update({
        lastMessage: text,
        lastMessageTime: new Date(),
        updatedAt: new Date()
      });

      // Emit confirmation to sender
      socket.emit('message:sent', messageWithId);

      // Send to receiver if they're online
      const receiverSocketId = activeUsers.get(receiverId);
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('message:receive', messageWithId);
      }

      console.log('✅ Message sent:', messageWithId.id);
    } catch (error) {
      console.error('❌ Error sending message:', error);
      socket.emit('message:error', { error: error.message });
    }
  }

  /**
   * Mark messages as read
   * Updates all unread messages in a conversation
   */
  static async markAsRead(data, socket) {
    try {
      const { conversationId, userId } = data;
      
      // Find all unread messages for this user in this conversation
      const messagesSnapshot = await db.collection('messages')
        .where('conversationId', '==', conversationId)
        .where('receiverId', '==', userId)
        .where('read', '==', false)
        .get();

      // Batch update all messages
      const batch = db.batch();
      messagesSnapshot.docs.forEach(doc => {
        batch.update(doc.ref, { read: true });
      });
      await batch.commit();

      socket.emit('messages:read:success', { conversationId });
      console.log(`✅ Messages marked as read: ${conversationId}`);
    } catch (error) {
      console.error('❌ Error marking messages as read:', error);
    }
  }
}

module.exports = MessageController;