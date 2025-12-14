const { admin } = require('../config/firebase');

/**
 * Middleware to verify Firebase ID Token
 * Use this to protect routes that require authentication
 */
async function verifyToken(req, res, next) {
  try {
    // Extract token from Authorization header
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split('Bearer ')[1];

    // Verify the token with Firebase Admin
    const decodedToken = await admin.auth().verifyIdToken(token);
    
    // Attach user info to request
    req.user = decodedToken;
    
    // Continue to next middleware/route
    next();
  } catch (error) {
    console.error('❌ Auth error:', error);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Optional: Middleware to check if user is admin
 */
async function verifyAdmin(req, res, next) {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const userDoc = await admin.firestore()
      .collection('users')
      .doc(req.user.uid)
      .get();

    if (!userDoc.exists || !userDoc.data().isAdmin) {
      return res.status(403).json({ error: 'Access denied. Admin only.' });
    }

    next();
  } catch (error) {
    console.error('❌ Admin verification error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { verifyToken, verifyAdmin };