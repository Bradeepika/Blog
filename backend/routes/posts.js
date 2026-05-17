const express = require('express');
const slugify = require('slugify');
const db = require('../config/db');
const { authenticateToken, isAdmin, isAuthorOrAdmin } = require('../middleware/auth');
const router = express.Router();

// Get all published posts (public)
router.get('/', async (req, res) => {
    try {
        const { page = 1, limit = 10, category, search } = req.query;
        const offset = (page - 1) * limit;
        
        let query = `
            SELECT p.*, u.username, u.full_name, u.avatar, c.name as category_name,
                   (SELECT COUNT(*) FROM comments WHERE post_id = p.id AND status = 'approved') as comment_count
            FROM posts p
            JOIN users u ON p.author_id = u.id
            LEFT JOIN categories c ON p.category_id = c.id
            WHERE p.status = 'published'
        `;
        let countQuery = 'SELECT COUNT(*) as total FROM posts WHERE status = "published"';
        let params = [];
        
        if (category) {
            query += ' AND c.slug = ?';
            countQuery += ' AND category_id = (SELECT id FROM categories WHERE slug = ?)';
            params.push(category);
        }
        
        if (search) {
            query += ' AND (p.title LIKE ? OR p.content LIKE ?)';
            countQuery += ' AND (title LIKE ? OR content LIKE ?)';
            params.push(`%${search}%`, `%${search}%`);
        }
        
        query += ' ORDER BY p.created_at DESC LIMIT ? OFFSET ?';
        params.push(parseInt(limit), offset);
        
        const [posts] = await db.query(query, params);
        const [total] = await db.query(countQuery, params.slice(0, params.length - 2));
        
        res.json({
            posts,
            total: total[0].total,
            page: parseInt(page),
            totalPages: Math.ceil(total[0].total / limit)
        });
    } catch (error) {
        console.error('Error fetching posts:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Get single post by slug (public)
router.get('/:slug', async (req, res) => {
    try {
        // Increment view count
        await db.query('UPDATE posts SET views = views + 1 WHERE slug = ?', [req.params.slug]);
        
        const [posts] = await db.query(
            `SELECT p.*, u.username, u.full_name, u.avatar, u.bio as author_bio,
                    c.id as category_id, c.name as category_name, c.slug as category_slug
             FROM posts p
             JOIN users u ON p.author_id = u.id
             LEFT JOIN categories c ON p.category_id = c.id
             WHERE p.slug = ? AND p.status = 'published'`,
            [req.params.slug]
        );
        
        if (posts.length === 0) {
            return res.status(404).json({ message: 'Post not found' });
        }
        
        // Get post tags
        const [tags] = await db.query(
            `SELECT t.id, t.name, t.slug
             FROM tags t
             JOIN post_tags pt ON t.id = pt.tag_id
             WHERE pt.post_id = ?`,
            [posts[0].id]
        );
        
        // Get comments
        const [comments] = await db.query(
            `SELECT c.*, u.username, u.full_name, u.avatar
             FROM comments c
             JOIN users u ON c.user_id = u.id
             WHERE c.post_id = ? AND c.status = 'approved' AND c.parent_id IS NULL
             ORDER BY c.created_at ASC`,
            [posts[0].id]
        );
        
        // Get replies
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
        
        res.json({ ...posts[0], tags, comments });
    } catch (error) {
        console.error('Error fetching post:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Create new post (authenticated)
router.post('/', authenticateToken, async (req, res) => {
    try {
        const { title, content, excerpt, category_id, tags, featured_image, status } = req.body;
        
        if (!title || !content) {
            return res.status(400).json({ message: 'Title and content are required' });
        }
        
        const slug = slugify(title, { lower: true, strict: true });
        
        const [result] = await db.query(
            `INSERT INTO posts (title, slug, content, excerpt, category_id, featured_image, status, author_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [title, slug, content, excerpt, category_id, featured_image, status || 'draft', req.user.id]
        );
        
        // Add tags if provided
        if (tags && tags.length > 0) {
            for (const tagName of tags) {
                let tagSlug = slugify(tagName, { lower: true, strict: true });
                let [tag] = await db.query('SELECT id FROM tags WHERE slug = ?', [tagSlug]);
                
                if (tag.length === 0) {
                    const [newTag] = await db.query('INSERT INTO tags (name, slug) VALUES (?, ?)', [tagName, tagSlug]);
                    tag = [{ id: newTag.insertId }];
                }
                
                await db.query('INSERT INTO post_tags (post_id, tag_id) VALUES (?, ?)', [result.insertId, tag[0].id]);
            }
        }
        
        res.status(201).json({ 
            message: 'Post created successfully',
            post: { id: result.insertId, slug }
        });
    } catch (error) {
        console.error('Error creating post:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Update post
router.put('/:id', authenticateToken, async (req, res) => {
    try {
        const { title, content, excerpt, category_id, tags, featured_image, status } = req.body;
        
        // Check authorization
        const [post] = await db.query('SELECT author_id FROM posts WHERE id = ?', [req.params.id]);
        if (post.length === 0) {
            return res.status(404).json({ message: 'Post not found' });
        }
        
        if (post[0].author_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }
        
        const slug = title ? slugify(title, { lower: true, strict: true }) : undefined;
        
        let query = 'UPDATE posts SET ';
        const updates = [];
        const params = [];
        
        if (title) { updates.push('title = ?'); params.push(title); }
        if (slug) { updates.push('slug = ?'); params.push(slug); }
        if (content) { updates.push('content = ?'); params.push(content); }
        if (excerpt !== undefined) { updates.push('excerpt = ?'); params.push(excerpt); }
        if (category_id !== undefined) { updates.push('category_id = ?'); params.push(category_id); }
        if (featured_image !== undefined) { updates.push('featured_image = ?'); params.push(featured_image); }
        if (status) { updates.push('status = ?'); params.push(status); }
        
        updates.push('updated_at = NOW()');
        params.push(req.params.id);
        
        await db.query(query + updates.join(', ') + ' WHERE id = ?', params);
        
        res.json({ message: 'Post updated successfully' });
    } catch (error) {
        console.error('Error updating post:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Delete post
router.delete('/:id', authenticateToken, async (req, res) => {
    try {
        const [post] = await db.query('SELECT author_id FROM posts WHERE id = ?', [req.params.id]);
        if (post.length === 0) {
            return res.status(404).json({ message: 'Post not found' });
        }
        
        if (post[0].author_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Not authorized' });
        }
        
        await db.query('DELETE FROM posts WHERE id = ?', [req.params.id]);
        
        res.json({ message: 'Post deleted successfully' });
    } catch (error) {
        console.error('Error deleting post:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

// Get user's posts
router.get('/user/:userId', async (req, res) => {
    try {
        const [posts] = await db.query(
            `SELECT p.*, 
                    (SELECT COUNT(*) FROM comments WHERE post_id = p.id AND status = 'approved') as comment_count
             FROM posts p
             WHERE p.author_id = ? AND p.status = 'published'
             ORDER BY p.created_at DESC`,
            [req.params.userId]
        );
        
        res.json(posts);
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;