const express = require('express');
const compression = require('compression');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 5050;
app.use(compression());

// CORS middleware
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    
    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

// The security headers of security-headers.conf, so that tests run under them.
const POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; " +
    "connect-src 'self' https://llm.endemicmedia.com; img-src 'self' data: blob:; media-src 'self' blob:; " +
    "object-src 'none'; base-uri 'none'; worker-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'";
app.use((req, res, next) => {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // next/index.html leads to the app with an inline script; GitHub Pages sends no policy.
    if (!/^\/next\/(index\.html)?$/.test(req.path)) res.setHeader('Content-Security-Policy', POLICY);

    next();
});

// Project root is one level up from this file (tools/), independent of CWD
const ROOT = path.join(__dirname, '..');

// Serve static files
app.use(express.static(ROOT, {
    setHeaders: (res, path, stat) => {
        if (path.endsWith('.js')) {
            res.set('Content-Type', 'application/javascript');
        }
    }
}));

// SPA fallback - serve index.html for all routes
app.get('*', (req, res) => {
    res.sendFile(path.join(ROOT, 'index.html'));
});

if (require.main === module) app.listen(PORT, () => {
    console.log(`🚀 EasyBin server running at http://localhost:${PORT}`);
    console.log('✅ CORS enabled for external scripts');
    console.log('🔒 Security headers configured');
});

module.exports = app;