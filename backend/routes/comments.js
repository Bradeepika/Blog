const express = require('express');
const db = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const router = express.Router();

// Get comments for a post (public)
router.get('/post/:postId', async (req, res) => {
    try {
        const [comments] = await db.query(
            `SELECT c.*, u.username, u.full_name, u.avatar
             FROM comments c
             JOIN users u ON c.user_id = u.id
             WHERE c.post_id = ? AND c.status = 'approved' AND c.parent_id IS NULL
             ORDER BY c.created_at ASC`,
            [req.params.postId]
        );
        
        // Get replies for each comment
        for (let comment of comments) {
            const [replies] = await db.query(
                `SELECT c.*, u.username, u.full_name, u.avatar
                 FROM comments c
                 JOIN users u ON c.user_id = u.id
                 WHERE c.parent_id = ? AND c.status = 'approved'
                 ORDER BY c.created_at ASC`,
                [comment.id]
            );
            comment.replies = replies;
        }
        
        res.json(comments);
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Add comment (authenticated)
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { content, post_id, parent_id } = req.body;
        
        if (!content || !post_id) {
            return res.status(400).json({ message: 'Content and post ID are required' });
        }
        
        const [result] = await db.query(
            'INSERT INTO comments (content, post_id, user_id, parent_id, status) VALUES (?, ?, ?, ?, ?)',
            [content, post_id, req.user.id, parent_id || null, 'approved']
        );
        
        // Get the created comment with user info
        const [newComment] = await db.query(
            `SELECT c.*, u.username, u.full_name, u.avatar
             FROM comments c
             JOIN users u ON c.user_id = u.id
             WHERE c.id = ?`,
            [result.insertId]
        );
        
        res.status(201).json(newComment[0]);
    } catch (error) {
        console.error('Error adding comment:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Update comment
router.put('/:id', authenticateToken, async (req, res) => {
    try {
        const { content } = req.body;
        
        const [comment] = await db.query('SELECT user_id FROM comments WHERE id = ?', [req.params.id]);
        if (comment.length === 0) {
            return res.status(404).json({ message: 'Comment not found' });
        }
        
        if (comment[0].user_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }
        
        await db.query('UPDATE comments SET content = ?, updated_at = NOW() WHERE id = ?', [content, req.params.id]);
        
        res.json({ message: 'Comment updated successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Delete comment
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const [comment] = await db.query('SELECT user_id FROM comments WHERE id = ?', [req.params.id]);
        if (comment.length === 0) {
            return res.status(404).json({ message: 'Comment not found' });
        }
        
        if (comment[0].user_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }
        
        await db.query('DELETE FROM comments WHERE id = ?', [req.params.id]);
        
        res.json({ message: 'Comment deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;