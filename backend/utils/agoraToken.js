const AgoraRTC = require('agora-access-token');

const {
  RtcTokenBuilder,
  RtcRole
} = AgoraRTC;

const AGORA_APP_ID = process.env.AGORA_APP_ID;
const AGORA_APP_CERTIFICATE = process.env.AGORA_APP_CERTIFICATE;

function generateAgoraToken(channelName, uid) {
  if (!AGORA_APP_ID || !AGORA_APP_CERTIFICATE) {
    throw new Error('Agora App ID or Certificate missing');
  }

  const role = RtcRole.PUBLISHER;
  const expirationTimeInSeconds = 3600; // 1 hour
  const currentTimestamp = Math.floor(Date.now() / 1000);
  const privilegeExpiredTs = currentTimestamp + expirationTimeInSeconds;

  const token = RtcTokenBuilder.buildTokenWithUid(
    AGORA_APP_ID,
    AGORA_APP_CERTIFICATE,
    channelName,
    Number(uid),
    role,
    privilegeExpiredTs
  );

  return {
    token,
    appId: AGORA_APP_ID,
    channelName,
    uid: Number(uid)
  };
}

module.exports = {
  generateAgoraToken
};
