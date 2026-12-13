/**
 * Build the runtime plugin bundle CloudTAK 14.2+ accepts:
 * <repo>/dist/bundle/<name>-<version>.tar.gz holding manifest.json and index.js.
 *
 *   npm run bundle
 *   node scripts/build-bundle.mjs [plugin repo] [entry]
 *
 * Name and version come from package.json (`cloudtak.name` sets the display name).
 * Vite and the Vue compiler come from a CloudTAK checkout with `app` dependencies
 * installed (CLOUDTAK_DIR, default ~/CloudTAK).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

let root = realpathSync(process.argv[2] || path.join(import.meta.dirname, '..'));
// Accept the plugin/ subdirectory some repos keep their web code in
if (!existsSync(path.join(root, 'package.json')) && path.basename(root) === 'plugin') root = path.dirname(root);
if (!existsSync(path.join(root, 'package.json'))) throw new Error(`${root} has no package.json: add one with name and version`);
const app = path.join(process.env.CLOUDTAK_DIR || path.join(homedir(), 'CloudTAK'), 'app');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const slug = pkg.name.replace(/^cloudtak-plugin-/, '');
const entry = (process.argv[3] ? [process.argv[3]] : ['plugin/index.ts', 'index.ts'])
    .map((p) => path.resolve(root, p)).find((p) => existsSync(p));
if (!entry) throw new Error('No plugin entry point found');
if (!pkg.version) throw new Error('package.json needs a version');

const require = createRequire(path.join(app, 'package.json'));
const load = (id) => import(pathToFileURL(require.resolve(id)).href);
const { build } = await load('vite');
const { default: vue } = await load('@vitejs/plugin-vue');

// Modules CloudTAK hands to plugins at runtime (app/src/plugin-loader.ts)
const HOST = ['vue', 'vue-router', '@tak-ps/vue-tabler'];

const work = path.join(root, 'dist', 'bundle');
const out = path.join(work, 'build');
rmSync(work, { recursive: true, force: true });

await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: 'warn',
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    plugins: [
        {
            // The host does not hand maplibre-gl to plugins, and a bundled second copy
            // could not reach its map. Value imports resolve to an empty module, so
            // plugin code has to cope without them.
            name: 'no-maplibre',
            enforce: 'pre',
            resolveId: (source) => source === 'maplibre-gl' ? '\0no-maplibre' : null,
            load: (id) => id === '\0no-maplibre' ? 'export default {};' : null
        },
        {
            // CloudTAK source, and packages that only work as the host's own copy
            name: 'refuse-host-code',
            enforce: 'pre',
            resolveId(source, importer) {
                if (!importer || importer.startsWith(app)) return null;
                const bare = source.split('?')[0];
                const outside = bare.startsWith('.') && !importer.includes('node_modules')
                    && path.relative(root, path.resolve(path.dirname(importer), bare)).startsWith('..');
                if (outside || bare.startsWith('@/') || bare === '@tak-ps/cloudtak') {
                    this.error(`CloudTAK source imported by ${path.relative(root, importer)}: ${source} (use "import type", or replace it)`);
                }
                if (bare === 'pinia' || bare === '@capacitor/preferences') {
                    this.error(`${bare} imported by ${path.relative(root, importer)}: a bundled copy is not the app's. Use lib/host.ts`);
                }
                return null;
            }
        },
        {
            // The plugin may have no node_modules of its own: resolve packages from the app
            name: 'resolve-from-cloudtak',
            enforce: 'pre',
            async resolveId(source, importer) {
                if (!importer || /^[./\0]/.test(source) || source.includes(':')) return null;
                if (HOST.includes(source) || importer.startsWith(app)) return null;
                return this.resolve(source, path.join(app, 'src', 'main.ts'), { skipSelf: true });
            }
        },
        vue()
    ],
    build: {
        outDir: out,
        target: 'esnext',
        lib: { entry, formats: ['iife'], name: '__plugin', fileName: () => 'index.js' },
        rolldownOptions: {
            external: HOST,
            output: {
                // CloudTAK takes the default export; entries may export other things too
                exports: 'named',
                globals: Object.fromEntries(HOST.map((id) => [id, `globalThis.__CLOUDTAK__[${JSON.stringify(id)}]`]))
            }
        }
    }
});

const css = readdirSync(out)
    .filter((file) => file.endsWith('.css'))
    .map((file) => readFileSync(path.join(out, file), 'utf8'))
    .join('\n');

const style = css && `{
const style = document.createElement('style');
style.dataset.plugin = ${JSON.stringify(slug)};
style.textContent = ${JSON.stringify(css)};
document.head.appendChild(style);
}
`;

const index = `${style}${readFileSync(path.join(out, 'index.js'), 'utf8')}\nexport default __plugin.default;\n`;

const repository = (pkg.repository?.url || pkg.repository)?.toString().replace(/^git\+/, '').replace(/\.git$/, '');
const name = pkg.cloudtak?.name || slug;
if (name.length > 64) throw new Error('Plugin name is over 64 characters');
const manifest = {
    name,
    version: pkg.version,
    description: pkg.description?.slice(0, 1024),
    author: pkg.author?.name || pkg.author || undefined,
    license: pkg.license,
    homepage: [pkg.homepage, repository].find((url) => /^https?:/.test(url || '')),
    sha256: createHash('sha256').update(index).digest('hex'),
    api_version: 1
};

writeFileSync(path.join(work, 'index.js'), index);
writeFileSync(path.join(work, 'manifest.json'), JSON.stringify(manifest, null, 4));
rmSync(out, { recursive: true });

const archive = path.join(work, `${slug}-${pkg.version}.tar.gz`);
execFileSync('tar', ['--no-xattrs', '-czf', archive, '-C', work, 'manifest.json', 'index.js'], {
    env: { ...process.env, COPYFILE_DISABLE: '1' }
});
// Leave only the archive: CloudTAK's lint walks symlinked plugin directories
rmSync(path.join(work, 'index.js'));
rmSync(path.join(work, 'manifest.json'));

console.log(`ok - ${manifest.name} ${manifest.version}: ${archive} (${Math.round(index.length / 1024)} KiB)`);

if (existsSync(path.join(path.dirname(entry), 'public'))) {
    console.warn('warn - public/ assets are not part of a bundle');
}
if (existsSync(path.join(root, 'server'))) {
    console.warn('warn - server/ routes are not part of a bundle: they must be built into the CloudTAK API image');
}
