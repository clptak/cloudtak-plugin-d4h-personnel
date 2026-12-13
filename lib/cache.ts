// The plugin's own browser cache for the roster. CloudTAK's key-value store is
// not reachable from a runtime bundle, and CloudTAK does not clear this database
// at sign-out, so every row records the server and user it was fetched for.

import Dexie, { type Table } from 'dexie';
import { getServerUrl, getToken } from './host.ts';

interface Row {
    key: string;
    value: string;
    owner: string;
}

const database = new Dexie('cloudtak-plugin-d4h');
database.version(1).stores({ kv: 'key' });

function rows(): Table<Row, string> {
    return database.table<Row, string>('kv');
}

/** Server and signed-in user, or undefined when signed out. */
async function currentOwner(): Promise<string | undefined> {
    // waitFor keeps a surrounding liveQuery transaction open across these reads.
    const token = await Dexie.waitFor(getToken());
    if (!token) return undefined;

    try {
        const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const claims = JSON.parse(atob(part)) as { email?: string; username?: string; sub?: string };
        const user = claims.email ?? claims.username ?? claims.sub;
        if (!user) return undefined;
        return `${await Dexie.waitFor(getServerUrl())}|${user}`;
    } catch {
        return undefined;
    }
}

/** The cached value, or undefined. Another account's rows are never returned. */
export async function value(key: string): Promise<string | undefined> {
    const row = await rows().get(key);
    if (!row) return undefined;
    return row.owner === await currentOwner() ? row.value : undefined;
}

export async function update(key: string, data: string): Promise<void> {
    const owner = await currentOwner();
    if (!owner) throw new Error('Sign in to CloudTAK to cache the roster');
    await rows().put({ key, value: data, owner });
}

async function remove(key: string): Promise<void> {
    await rows().delete(key);
}

export { remove as delete };
