# CloudTAK D4H PLUGIN

[CloudTAK](https://github.com/dfpc-coe/CloudTAK/) plugin — [D4H](https://www.d4h.com/) [Team Manager](https://help.d4h.com/category/701-d4h-team-manager-a-beginners-guide) roster, incidents, and cross-plugin personnel/equipment source.

## Features

- Sync operational personnel, equipment, external resources, and incidents from D4H
- **Hybrid persistence:** server-side Postgres sync on a schedule + local `db.kv` cache for instant UI
- Group-filtered `/api/d4h/*` reads for other plugins
- Submit incidents, rosters, and involved persons from DataSync missions

## Install

The plugin is **two parts, installed separately**. You need both to share a roster with your users.

| Part | What it does | How it is installed |
|---|---|---|
| Web plugin (bundle) | The D4H panel | Upload a `.tar.gz` in CloudTAK. No rebuild. |
| Server routes (`server/*.ts`) | Shared roster, admin settings, channel access, roster for other plugins | Built into the CloudTAK API image. **Rebuild and restart required.** |

Uploading the bundle alone works for people who enter their own D4H token, but the settings
show **Server route not installed**, nothing is shared, and other plugins (such as Incident
Manager) cannot read the roster.

Requires CloudTAK 14.2 or newer.

### 1. Server routes (server operator)

On the CloudTAK server, from a checkout of this repo:

```bash
./scripts/install.sh /path/to/CloudTAK
```

It only copies `plugin-d4h.ts` and `d4h-sync.ts` into `api/stateless/routes/`. Then rebuild
and restart the CloudTAK API **the way you normally do for your deployment**. A generic
`docker compose build` can drop other plugins from a customized install. Nothing changes
until the restarted API is running.

### 2. Web plugin (CloudTAK administrator)

Download `d4h-<version>.tar.gz` from the
[latest release](https://github.com/clptak/cloudtak-plugin-d4h-personnel/releases/latest),
upload it on the CloudTAK admin **Plugins** page and turn on
**Enabled** (off by default).

If an older D4H folder is in `app/plugins/` or `api/web/plugins/`, remove it and rebuild,
or D4H loads twice.

### 3. Each user

Open **Settings > Plugins**, select **D4H** and load it. This is once per device.

## Set up the shared roster (system administrator)

Open D4H, choose **Edit config**, and fill in **Server sync (shared)**:

| Field | Value |
|---|---|
| Region, Context, Context ID | Your D4H team or organisation |
| D4H token | Held on the server; users never see it |
| Default TAK groups | Channels allowed to see the data. **Empty means administrators only.** |
| Sync interval | 15 to 1440 minutes |

Click **Save server config**, then **Sync now**.

The separate local connection settings apply only to your own browser. They are **not**
shared with other users.

## Who can see the data

- A user needs at least one of the Default TAK groups switched on. System and agency
  administrators see everything.
- Channels are applied at sync time, so **click Sync now after changing them**.
- Without a matching channel, D4H still appears but its lists are empty.
- Submitting incidents, rosters or subjects uses each person's own D4H personal access
  token, and D4H's permissions decide what it may do.

## Troubleshooting

| You see | Meaning and fix |
|---|---|
| **Your D4H token is needed to submit** | Server sync only reads. Add your own token under **Edit config > Local D4H Connection**, then **Save local**. |
| **Server route not installed** | The API is running without the server routes. Do step 1, including the restart. |
| Sync fails with **409** | A sync is already running. Wait a few minutes without clicking again, then reopen D4H. |
| Last sync **12/31/1969**, 0 members | No sync has finished yet. |
| Members here, none in another plugin | Refresh that plugin. Check that the user has a matching channel on. |
| Still 0 members after waiting | Check the API log: `docker compose logs --since 30m <api-service> \| grep -i d4h` |

## Updating

- New release: upload the newer `.tar.gz` from the release page.
- Your own web changes: raise `version` in `package.json` (CloudTAK rejects a repeated version),
  `npm run bundle` (needs a CloudTAK checkout with
  `app/` dependencies installed, `~/CloudTAK` or `CLOUDTAK_DIR`), and upload
  `dist/bundle/d4h-<version>.tar.gz`.
- Changes under `server/`: run `install.sh` again, then rebuild and restart the API.

## Cross-plugin consumption

```ts
import { std } from '../../src/std.ts';
const { members } = await std('/api/d4h/members') as { members: import('./lib/d4h-types.ts').D4HMember[] };
```

See [STATUS.md](STATUS.md) for tables, endpoints, and filters.

## Security

See [SECURITY.md](SECURITY.md) for the no-secrets policy, token handling, and a pre-publish checklist.

## License

GNU Affero General Public License v3 — see [LICENSE](LICENSE).
