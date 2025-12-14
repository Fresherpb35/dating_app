const { db } = require('../config/firebase');
const { generateAgoraToken, generateNumericUid, AGORA_APP_ID } = require('../utils/agoraToken');

class CallController {
  static async initiateCall(data, socket, activeUsers, io) {
    try {
      const { callerId, callerName, callerPhoto, receiverId, receiverName, receiverPhoto } = data;

      const callId = `call_${Date.now()}_${callerId}_${receiverId}`;
      const channelName = `channel_${callId}`;

      const callerUid = generateNumericUid(callerId);
      const receiverUid = generateNumericUid(receiverId);

      const callerToken = generateAgoraToken(channelName, callerUid);
      const receiverToken = generateAgoraToken(channelName, receiverUid);

      if (!callerToken || !receiverToken) {
        socket.emit('call:error', { error: 'Failed to generate tokens' });
        return;
      }

      const callData = {
        callId,
        callType: 'audio',
        callerId,
        callerName,
        callerPhoto: callerPhoto || null,
        callerUid,
        callerToken,
        receiverId,
        receiverName,
        receiverPhoto: receiverPhoto || null,
        receiverUid,
        receiverToken,
        channelName,
        appId: AGORA_APP_ID,
        status: 'calling',
        createdAt: new Date(),
        timestamp: new Date()
      };

      await db.collection('calls').doc(callId).set(callData);

      socket.emit('call:initiated', {
        callId,
        channelName,
        token: callerToken,
        uid: callerUid,
        appId: AGORA_APP_ID,
        callData
      });

      const receiverSocketId = activeUsers.get(receiverId);
      if (receiverSocketId) {
        io.to(receiverSocketId).emit('call:incoming', {
          callId,
          callerId,
          callerName,
          callerPhoto,
          channelName,
          token: receiverToken,
          uid: receiverUid,
          appId: AGORA_APP_ID
        });
        console.log(`📞 Call sent to ${receiverName}`);
      } else {
        socket.emit('call:error', { error: 'User is offline', callId });
        await db.collection('calls').doc(callId).update({
          status: 'failed',
          endedAt: new Date(),
          reason: 'receiver_offline'
        });
      }
    } catch (error) {
      console.error('Error initiating call:', error);
      socket.emit('call:error', { error: error.message });
    }
  }

  static async acceptCall(data, socket, activeUsers, io) {
    try {
      const { callId, receiverId } = data;

      await db.collection('calls').doc(callId).update({
        status: 'accepted',
        acceptedAt: new Date()
      });

      const callDoc = await db.collection('calls').doc(callId).get();
      const callData = callDoc.data();

      const callerSocketId = activeUsers.get(callData.callerId);
      if (callerSocketId) {
        io.to(callerSocketId).emit('call:accepted', { callId, receiverId });
      }

      socket.emit('call:accept:success', { callId });
      console.log(`✅ Call accepted: ${callId}`);
    } catch (error) {
      console.error('Error accepting call:', error);
    }
  }

  static async rejectCall(data, socket, activeUsers, io) {
    try {
      const { callId, receiverId, reason } = data;

      await db.collection('calls').doc(callId).update({
        status: 'rejected',
        rejectedAt: new Date(),
        reason: reason || 'user_declined'
      });

      const callDoc = await db.collection('calls').doc(callId).get();
      const callData = callDoc.data();

      const callerSocketId = activeUsers.get(callData.callerId);
      if (callerSocketId) {
        io.to(callerSocketId).emit('call:rejected', { callId, reason });
      }

      console.log(`❌ Call rejected: ${callId}`);
    } catch (error) {
      console.error('Error rejecting call:', error);
    }
  }

  static async endCall(data, socket, activeUsers, io) {
    try {
      const { callId, userId } = data;

      await db.collection('calls').doc(callId).update({
        status: 'ended',
        endedAt: new Date(),
        endedBy: userId
      });

      const callDoc = await db.collection('calls').doc(callId).get();
      const callData = callDoc.data();

      const otherUserId = callData.callerId === userId ? callData.receiverId : callData.callerId;
      const otherUserSocketId = activeUsers.get(otherUserId);
      
      if (otherUserSocketId) {
        io.to(otherUserSocketId).emit('call:ended', { callId });
      }

      setTimeout(async () => {
        await db.collection('calls').doc(callId).delete();
      }, 30000);

      console.log(`📴 Call ended: ${callId}`);
    } catch (error) {
      console.error('Error ending call:', error);
    }
  }
}

module.exports = CallController;