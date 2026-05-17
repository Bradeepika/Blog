const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Import routes
const authRoutes = require('./routes/auth');
const postRoutes = require('./routes/posts');
const commentRoutes = require('./routes/comments');
const categoryRoutes = require('./routes/categories');

// Use routes
app.use('/api/auth', authRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/categories', categoryRoutes);

// Test route
app.get('/', (req, res) => {
    res.json({
        message: 'Blog Platform API is running!',
        endpoints: {
            auth: '/api/auth',
            posts: '/api/posts',
            comments: '/api/comments',
            categories: '/api/categories'
        }
    });
});

// Database test route
app.get('/api/test-db', async (req, res) => {
    try {
        const db = require('./config/db');
        const [result] = await db.query('SELECT 1 as test');
        res.json({ success: true, message: 'Database connected!' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📋 Blog Platform API ready`);
});