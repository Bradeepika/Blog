const express = require('express');
const slugify = require('slugify');
const db = require('../config/db');
const { authenticateToken, isAdmin } = require('../middleware/auth');
const router = express.Router();

// Get all categories (public)
router.get('/', async (req, res) => {
    try {
        const [categories] = await db.query(
            `SELECT c.*, COUNT(p.id) as post_count
             FROM categories c
             LEFT JOIN posts p ON c.id = p.category_id AND p.status = 'published'
             GROUP BY c.id
             ORDER BY c.name ASC`
        );
        
        res.json(categories);
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Get single category
router.get('/:slug', async (req, res) => {
    try {
        const [categories] = await db.query('SELECT * FROM categories WHERE slug = ?', [req.params.slug]);
        if (categories.length === 0) {
            return res.status(404).json({ message: 'Category not found' });
        }
        
        const [posts] = await db.query(
            `SELECT p.*, u.username, u.full_name
             FROM posts p
             JOIN users u ON p.author_id = u.id
             WHERE p.category_id = ? AND p.status = 'published'
             ORDER BY p.created_at DESC`,
            [categories[0].id]
        );
        
        res.json({ category: categories[0], posts });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Create category (admin only)
router.post('/', authenticateToken, isAdmin, async (req, res) => {
    try {
        const { name, description } = req.body;
        const slug = slugify(name, { lower: true, strict: true });
        
        const [result] = await db.query(
            'INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)',
            [name, slug, description]
        );
        
        res.status(201).json({ id: result.insertId, name, slug, description });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Update category (admin only)
router.put('/:id', authenticateToken, isAdmin, async (req, res) => {
    try {
        const { name, description } = req.body;
        const slug = slugify(name, { lower: true, strict: true });
        
        await db.query(
            'UPDATE categories SET name = ?, slug = ?, description = ? WHERE id = ?',
            [name, slug, description, req.params.id]
        );
        
        res.json({ message: 'Category updated successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

// Delete category (admin only)
router.delete('/:id', authenticateToken, isAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM categories WHERE id = ?', [req.params.id]);
        res.json({ message: 'Category deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;