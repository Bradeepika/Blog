const jwt = require('jsonwebtoken');

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ message: 'Access token required' });
    }

    jwt.verify(token, process.env.JWT_SECRET || 'blog_super_secret_key_2026', (err, user) => {
        if (err) {
            return res.status(403).json({ message: 'Invalid or expired token' });
        }
        req.user = user;
        next();
    });
};

const isAdmin = (req, res, next) => {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Admin access required' });
    }
    next();
};

const isAuthorOrAdmin = (req, res, next) => {
    if (req.user.role === 'admin' || req.user.id === req.params.userId || req.user.id === req.body.author_id) {
        return next();
    }
    return res.status(403).json({ message: 'You are not authorized to perform this action' });
};

module.exports = { authenticateToken, isAdmin, isAuthorOrAdmin };