/**
 * Quota proxy in front of Relay. It holds the Relay key, enforces a free daily
 * limit per client address and for all free users together, lets subscribers
 * through without a limit, and builds the upstream request itself, so it cannot
 * be used as a general-purpose model endpoint.
 */
const appConfig = require('../src/js/config');
const { buildScanRequest } = require('../src/js/relay-client');

const UPSTREAM = 'https://llm.endemicmedia.com/v1/messages';
const MAX_BODY_BYTES = 1_500_000;

function nextUtcMidnight(now) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

// Membership states Whop treats as paid up. past_due is its payment grace period.
const PAID_STATUSES = ['active', 'trialing', 'completed', 'past_due'];

/**
 * Asks Whop whether a license key belongs to a paid membership of our product.
 * A cancelled subscription stays active until the paid period ends.
 * @returns {Promise<'active'|'invalid'|'unknown'>}
 */
async function licenseStatus(key, env, fetchImpl) {
    if (!env.WHOP_API_KEY || !env.WHOP_PRODUCT_ID) return 'unknown';
    if (key.length > 200) return 'invalid';
    try {
        const response = await fetchImpl(`${env.WHOP_API || 'https://api.whop.com/api/v1'}/memberships/${encodeURIComponent(key)}`, {
            headers: { Authorization: `Bearer ${env.WHOP_API_KEY}` }
        });
        if (response.status === 404) return 'invalid';
        if (!response.ok) return 'unknown';
        const membership = await response.json();
        // Whop also looks memberships up by id; only the license key itself counts.
        const ours = membership.license_key === key &&
            (membership.product_id || membership.product?.id) === env.WHOP_PRODUCT_ID;
        return ours && PAID_STATUSES.includes(membership.status) ? 'active' : 'invalid';
    } catch (_) {
        return 'unknown';
    }
}

function reply(status, body, cors, extra = {}) {
    return new Response(body === null ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', ...cors, ...extra }
    });
}

const fail = (status, code, message, cors, extra) =>
    reply(status, { error: { code, message } }, cors, extra);

/**
 * @param {Request} request
 * @param {object} env  RELAY_API_KEY, ALLOWED_ORIGINS,
 *   FREE_SCANS_PER_DAY, TOTAL_SCANS_PER_DAY, WHOP_API_KEY, WHOP_PRODUCT_ID
 * @param {object} deps quota.take(name, limit) -> bool, quota.refund(name)
 */
async function handleScan(request, env, { quota, fetchImpl = fetch, now = new Date() }) {
    const origin = request.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean);
    if (!allowed.includes(origin)) return fail(403, 'origin_not_allowed', 'Origin not allowed', {});

    const cors = {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'content-type, anthropic-version, x-license-key',
        'Access-Control-Expose-Headers': 'X-RateLimit-Reset, X-License-Status',
        Vary: 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return fail(405, 'method_not_allowed', 'Use POST', cors);

    const key = (request.headers.get('X-License-Key') || '').trim();
    const license = key ? await licenseStatus(key, env, fetchImpl) : null;
    if (new URL(request.url).pathname.endsWith('/license')) {
        return reply(200, { status: license || 'invalid' }, cors);
    }

    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return fail(413, 'too_large', 'Image too large', cors);

    let upstreamBody;
    try {
        const body = JSON.parse(text);
        const image = body.messages[0].content.find(block => block.type === 'image').source;
        upstreamBody = buildScanRequest(
            appConfig.AI_VISION_PROMPT,
            `data:${image.media_type};base64,${image.data}`,
            { model: appConfig.SCAN_MODEL, maxTokens: 3000, language: body.metadata?.language }
        );
    } catch (_) {
        return fail(400, 'invalid_request', 'Expected one image', cors);
    }

    // Subscribers have no limit. Everyone else, including a lapsed or
    // unverifiable key, uses the free allowance.
    const charged = [];
    if (license !== 'active') {
        const reset = { 'X-RateLimit-Reset': nextUtcMidnight(now) };
        const day = now.toISOString().slice(0, 10);
        const client = `${day}:${request.headers.get('CF-Connecting-IP') || 'unknown'}`;
        const total = `${day}:total`;

        if (!await quota.take(client, Number(env.FREE_SCANS_PER_DAY || 50))) {
            return fail(429, 'daily_cap_exceeded', 'Free daily limit reached', cors, reset);
        }
        if (!await quota.take(total, Number(env.TOTAL_SCANS_PER_DAY || 1000))) {
            await quota.refund(client);
            return fail(429, 'daily_cap_exceeded', 'Daily limit for all free users reached', cors, reset);
        }
        charged.push(client, total);
    }

    let upstream;
    try {
        upstream = await fetchImpl(UPSTREAM, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'anthropic-version': '2023-06-01',
                Authorization: `Bearer ${env.RELAY_API_KEY}`
            },
            body: JSON.stringify(upstreamBody)
        });
    } catch (_) {
        upstream = null;
    }

    // Failed scans are not charged to the user or the total.
    if (!upstream || !upstream.ok) {
        for (const name of charged) await quota.refund(name);
        return fail(503, 'upstream_unavailable', 'The service is busy', cors);
    }
    return new Response(await upstream.text(), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...cors, ...(license ? { 'X-License-Status': license } : {}) }
    });
}

module.exports = { handleScan, nextUtcMidnight };
