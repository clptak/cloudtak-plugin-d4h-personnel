// What D4H reads from CloudTAK that the Plugin API does not offer. A runtime
// bundle cannot import the app's source, so this goes through the REST API and,
// for live screen state, the app's Pinia stores.

import type { PluginAPI } from '../../../plugin.ts';
import { hostStore, std } from './host.ts';

export interface MissionRef {
    guid: string;
    name: string;
    token?: string;
}

/** A saved map overlay. Missions are overlays with mode 'mission'. */
export interface HostOverlay {
    id: number;
    name: string;
    type: string;
    mode: string;
    mode_id: string | null;
    token?: string | null;
    visible?: boolean;
    styles: Array<{ id: string; type: string }>;
}

export interface MissionDetail {
    guid?: string;
    name?: string;
    token?: string;
    createTime?: string;
    contents?: Array<{
        timestamp?: string;
        data: { hash?: string; name?: string; submissionTime?: string };
    }>;
}

export interface MissionLog {
    created?: string;
    dtg?: string;
    keywords?: string[];
}

export interface MissionFeature {
    id: string;
    geometry?: { type: string; coordinates: unknown };
    properties?: Record<string, unknown>;
}

const PAGE_SIZE = 100;

let api: PluginAPI | null = null;

export function bindCloudTak(pluginApi: PluginAPI): void {
    api = pluginApi;
}

function requireApi(): PluginAPI {
    if (!api) throw new Error('D4H plugin is not bound to CloudTAK');
    return api;
}

export function hostMap(): PluginAPI['map'] | undefined {
    try {
        return requireApi().map;
    } catch {
        return undefined;
    }
}

export function isMobileLayout(): boolean {
    return hostStore<{ isMobileDetected: boolean }>(requireApi(), 'cloudtak-app').isMobileDetected;
}

export async function isSystemAdministrator(): Promise<boolean> {
    try {
        return !!(await requireApi().profile.get('system_admin'));
    } catch {
        return false;
    }
}

/** The mission the user has made active on the map. */
export function activeMission(): MissionRef | undefined {
    try {
        const { mission } = hostStore<{
            mission?: { meta: { guid: string; name: string }; missiontoken?: string };
        }>(requireApi(), 'cloudtak');
        if (!mission) return undefined;
        return { guid: mission.meta.guid, name: mission.meta.name, token: mission.missiontoken || undefined };
    } catch {
        return undefined;
    }
}

export async function listOverlays(): Promise<HostOverlay[]> {
    const res = await std(`/api/profile/overlay?limit=${PAGE_SIZE}&page=0&order=asc&sort=pos`) as {
        items?: HostOverlay[];
    };
    return res.items ?? [];
}

/** The missions on the user's map, plus the active one. */
export async function listMissions(): Promise<MissionRef[]> {
    const missions = new Map<string, MissionRef>();

    try {
        for (const o of await listOverlays()) {
            if (o.mode !== 'mission' || !o.mode_id) continue;
            missions.set(o.mode_id, { guid: o.mode_id, name: o.name, token: o.token?.trim() || undefined });
        }
    } catch (err) {
        console.warn('[d4h] mission list failed:', (err as Error).message);
    }

    const active = activeMission();
    if (active) {
        missions.set(active.guid, { ...active, token: active.token ?? missions.get(active.guid)?.token });
    }

    return [...missions.values()];
}

function missionHeaders(token?: string): Record<string, string> {
    const headers: Record<string, string> = {};
    if (token) headers.MissionAuthorization = token;
    return headers;
}

function missionPath(guidOrName: string): string {
    return `/api/marti/missions/${encodeURIComponent(guidOrName)}`;
}

export async function fetchMission(guidOrName: string, token?: string): Promise<MissionDetail> {
    return await std(`${missionPath(guidOrName)}?changes=false&logs=false`, {
        headers: missionHeaders(token),
    }) as MissionDetail;
}

/** Oldest first. */
export async function fetchMissionLogs(guid: string, token?: string): Promise<MissionLog[]> {
    const res = await std(`${missionPath(guid)}/log?format=json&download=false`, {
        headers: missionHeaders(token),
    }) as { items?: MissionLog[] };
    return [...(res.items ?? [])].sort((a, b) => Date.parse(a.created ?? '') - Date.parse(b.created ?? ''));
}

export async function fetchMissionFeatures(guid: string, token?: string): Promise<MissionFeature[]> {
    const res = await std(`${missionPath(guid)}/cot`, {
        headers: missionHeaders(token),
    }) as { features?: MissionFeature[] };
    return res.features ?? [];
}
