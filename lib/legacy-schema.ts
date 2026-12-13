// DEPRECATED fallback: read incident-manager's mission_schema.json /
// *_DataSync.json from a DataSync's contents. Used only for incidents that
// have not moved to TAK Server 5.9 Mission Properties (no `meta.schema` key).
// Remove once every server and incident is on Mission Properties.

import { std } from './host.ts';
import { fetchMission } from './cloudtak.ts';
import type { MissionRef } from './mgmt-mission.ts';

const MISSION_SCHEMA_FILENAME = 'mission_schema.json';
const MISSION_SCHEMA_SUFFIX = '_DataSync.json';

interface ContentLike {
    hash?: string;
    name?: string;
    submissionTime?: string;
}

export interface LegacySchema {
    assignments_org_chart?: unknown;
    incident_response?: { subjects?: unknown };
}

function isMissionSchemaContentName(name: string | undefined): boolean {
    if (!name) return false;
    return name.endsWith(MISSION_SCHEMA_SUFFIX) || name.endsWith(MISSION_SCHEMA_FILENAME);
}

function findLatestSchemaContent(contents: ContentLike[]): ContentLike | null {
    const matches = contents.filter((c) => isMissionSchemaContentName(c.name) && c.hash);
    if (!matches.length) return null;
    matches.sort(
        (a, b) => Date.parse(b.submissionTime || '') - Date.parse(a.submissionTime || ''),
    );
    return matches[0];
}

async function fetchMissionFile(hash: string, name: string): Promise<LegacySchema> {
    const res = await std(`/api/marti/api/files/${encodeURIComponent(hash)}?name=${encodeURIComponent(name)}`);
    // std() parses a JSON response and hands back anything else unread.
    return (res instanceof Response ? JSON.parse(await res.text()) : res) as LegacySchema;
}

/** The latest schema file on the mission, or null when there is none. */
export async function loadLegacySchemaFile(
    mission: MissionRef,
): Promise<{ schema: LegacySchema; fileName: string } | null> {
    const { contents = [] } = await fetchMission(mission.guid, mission.token);

    const content = findLatestSchemaContent(contents.map((c) => ({
        hash:           c.data.hash,
        name:           c.data.name,
        submissionTime: c.data.submissionTime || c.timestamp,
    })));
    if (!content?.hash) return null;

    const fileName = content.name || MISSION_SCHEMA_FILENAME;
    return { schema: await fetchMissionFile(content.hash, fileName), fileName };
}
