import { readFile } from 'node:fs/promises';

import type { Plugin } from 'esbuild';

export const WORKER_THREADS = 'worker_threads';

const READY_EXPORT = '__workerReady';

const upstreamBootstrap = `([{ threadId, workerData, environmentData }] = await once(parentPort, 'message'));`;

// Only the polyfill's own Worker posts an `environmentData` Map. Any other first message belongs to the user.
const syncBootstrap = `${READY_EXPORT} = new Promise((resolve) => {
	parentPort.addEventListener('message', (event) => {
		if (event.data?.environmentData instanceof Map) {
			event.stopImmediatePropagation();
			({ threadId, workerData, environmentData } = event.data);
			Object.assign(worker_threads, { threadId, workerData });
		}
		resolve();
	}, { once: true });
});`;

/**
 * Inside a worker, the jspm polyfill uses a top-level await to receive `workerData` from the parent. That can't be
 * bundled as cjs or iife, nor reached by `require`, so receive it in a listener and export a promise to wait for it.
 */
export const syncWorkerThreadsPlugin: Plugin = {
	name: 'sync-worker-threads',
	setup: ({ onLoad }) => {
		onLoad({ filter: /[/\\]nodelibs[/\\]browser[/\\]worker_threads\.js$/ }, async ({ path }) => {
			const source = await readFile(path, 'utf8');
			if (!source.includes(upstreamBootstrap)) return;

			return {
				loader: 'js',
				contents: `export let ${READY_EXPORT};\n${source.replace(upstreamBootstrap, () => syncBootstrap)}`,
			};
		});
	},
};

/**
 * Keeps `workerData` available as soon as an ES module imports it. The bindings are declared here instead of using
 * `export *`, otherwise esbuild links importers straight to the polyfill and drops the await.
 */
export const awaitedWorkerThreadsTemplate = (exportNames: string[]) => {
	const names = exportNames.filter((name) => name !== READY_EXPORT && name !== 'default');

	return `import * as workerThreads from '${WORKER_THREADS}';
await workerThreads.${READY_EXPORT};
export const { ${names.join(', ')} } = workerThreads;
export default workerThreads.default;`;
};

export const needsAwait = (exportNames: string[]) => exportNames.includes(READY_EXPORT);
