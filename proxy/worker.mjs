import { handleScan } from './scan-proxy.js';

/** One counter per key and day. Durable Objects handle requests one at a time. */
export class ScanCounter {
    constructor(state) {
        this.storage = state.storage;
    }

    async fetch(request) {
        const { action, limit } = await request.json();
        const used = (await this.storage.get('used')) || 0;
        if (action === 'refund') {
            await this.storage.put('used', Math.max(0, used - 1));
            return Response.json({ ok: true });
        }
        if (used >= limit) return Response.json({ ok: false });
        await this.storage.put('used', used + 1);
        await this.storage.setAlarm(Date.now() + 48 * 60 * 60 * 1000);
        return Response.json({ ok: true });
    }

    async alarm() {
        await this.storage.deleteAll();
    }
}

function quotaFor(env) {
    const call = async (name, body) => {
        const stub = env.SCANS.get(env.SCANS.idFromName(name));
        const response = await stub.fetch('https://counter/', { method: 'POST', body: JSON.stringify(body) });
        return (await response.json()).ok;
    };
    return {
        take: (name, limit) => call(name, { action: 'take', limit }),
        refund: name => call(name, { action: 'refund' })
    };
}

export default {
    fetch: (request, env) => handleScan(request, env, { quota: quotaFor(env) })
};
