#!/usr/bin/env node
/**
 * scripts/update-sw-version.js
 *
 * Generates a cache-busting version string for the Service Worker by hashing
 * the sizes and modification times of the key application files.  Run via
 * `npm run version:sw` after any deploy to ensure browser caches are
 * invalidated.
 *
 * Usage:  node scripts/update-sw-version.js
 */

'use strict';

const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');

// Files whose content changes should bust the SW cache
const KEY_FILES = [
    'index.html',
    'src/js/app.js',
    'src/js/config.js',
    'src/js/translations.js',
    'src/js/ai-vision-client.js',
    'src/js/modern-features.js',
    'src/css/styles.css',
    'sw.js',
];

// Build a short hash from file sizes + mtime (fast, good enough for cache busting)
const hash = crypto.createHash('sha1');
for (const rel of KEY_FILES) {
    const full = path.join(ROOT, rel);
    if (fs.existsSync(full)) {
        const st = fs.statSync(full);
        hash.update(`${rel}:${st.size}:${st.mtimeMs}\n`);
    }
}
const shortHash = hash.digest('hex').slice(0, 6);
const date      = new Date().toISOString().split('T')[0];
const version   = `${date}-${shortHash}`;

const swPath = path.join(ROOT, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');

// Replace the version header comment line
sw = sw.replace(
    /^\/\/ Service Worker version:.*$/m,
    `// Service Worker version: ${version} (auto-generated — run \`npm run version:sw\` to update)`
);

// Replace the SW_VERSION constant value
sw = sw.replace(
    /^const SW_VERSION = '.*?';$/m,
    `const SW_VERSION = '${version}';`
);

fs.writeFileSync(swPath, sw);
console.log(`\u2705 Service Worker version updated to: ${version}`);
