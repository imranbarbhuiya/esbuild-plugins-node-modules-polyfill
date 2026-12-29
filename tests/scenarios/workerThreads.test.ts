import { on } from 'node:events';
import { builtinModules } from 'node:module';
import { Worker } from 'node:worker_threads';

import esbuild, { type BuildOptions, type Format } from 'esbuild';

import { buildAbsolutePath, createEsbuildConfig } from '../util';

const formats = ['esm', 'cjs', 'iife'] as const;

const withFormats = (names: string[]) => names.flatMap((name) => formats.map((format) => [name, format] as const));

// The parts of a browser's global scope that the polyfill relies on, connected to the test
const pageScope = `
globalThis.postMessage = (data) => testPort.postMessage(data);
globalThis.Worker = class extends EventTarget {
	postMessage(data) { testPort.postMessage(data); }
};
`;

const workerScope = `
globalThis.WorkerGlobalScope = EventTarget;
globalThis.self = new EventTarget();
self.postMessage = (data) => testPort.postMessage(data);
testPort.on('message', (data) => self.dispatchEvent(new MessageEvent('message', { data })));
`;

// What the polyfilled Worker sends to a new worker before anything else
const bootstrap = { environmentData: new Map([['key', 'value']]), threadId: 1, workerData: { id: 1 } };

async function build(name: string, format: Format, buildOptions: BuildOptions = {}) {
	const outfile = buildAbsolutePath(
		`./fixtures/output/workerThreads-${name}-${format}.${format === 'esm' ? 'mjs' : 'cjs'}`,
	);

	await esbuild.build(
		createEsbuildConfig({
			format,
			platform: 'browser',
			entryPoints: [buildAbsolutePath(`./fixtures/input/workerThreads/${name}`)],
			outdir: undefined,
			outfile,
			logLevel: 'silent',
			...buildOptions,
		}),
	);

	return outfile;
}

interface RunOptions {
	messages?: unknown[];
	replies?: number;
	scope: string;
}

async function run(name: string, format: Format, { messages = [], replies = 1, scope }: RunOptions) {
	const importTestPort =
		format === 'esm'
			? `import { parentPort as testPort } from 'node:worker_threads';`
			: `const { parentPort: testPort } = require('node:worker_threads');`;
	const worker = new Worker(await build(name, format, { banner: { js: importTestPort + scope } }));

	try {
		for (const message of messages) worker.postMessage(message);

		const received: unknown[] = [];
		for await (const [reply] of on(worker, 'message', { signal: AbortSignal.timeout(4_000) })) {
			received.push(reply);
			if (received.length === replies) break;
		}

		return received;
	} finally {
		await worker.terminate();
	}
}

describe('Worker Threads Test', () => {
	test.each(withFormats(['mainImport.ts', 'mainRequire.js']))(
		'GIVEN %s bundled as %s THEN it can start a worker from the main thread',
		async (name, format) => {
			const received = await run(name, format, { replies: 2, scope: pageScope });

			expect(received).toEqual([
				bootstrap,
				{ isMainThread: true, messagePort: 'function', parentPort: null, workerData: null },
			]);
		},
	);

	test.each(withFormats(['workerImport.ts', 'workerRequire.js']))(
		'GIVEN %s bundled as %s THEN it gets its data and only the messages meant for it in a worker',
		async (name, format) => {
			const [reply] = await run(name, format, { messages: [bootstrap, 'hello'], scope: workerScope });

			// Only an import in an esm bundle can wait for the data before running the worker's code
			const isAwaited = name === 'workerImport.ts' && format === 'esm';

			expect(reply).toEqual({
				message: 'hello',
				isMainThread: false,
				messagePort: 'function',
				initialWorkerData: isAwaited ? { id: 1 } : null,
				workerData: { id: 1 },
				threadId: 1,
				environmentData: 'value',
			});
		},
	);

	test.each(formats)(
		'GIVEN a file bundled as %s that both imports and requires worker_threads THEN they share one instance',
		async (format) => {
			const [reply] = await run('workerMixed.js', format, { messages: [bootstrap, 'hello'], scope: workerScope });

			expect(reply).toEqual({ workerData: [{ id: 1 }, { id: 1 }, { id: 1 }], sameInstance: true });
		},
	);

	test.each(formats)(
		'GIVEN a %s bundle in a worker that was not started by the polyfill THEN its first message is not lost',
		async (format) => {
			const [reply] = await run('workerRequire.js', format, { messages: ['hello'], scope: workerScope });

			expect(reply).toMatchObject({ message: 'hello', workerData: null });
		},
	);
});

describe('Output Format Test', () => {
	test.each(formats)(
		'GIVEN every node builtin THEN it can be bundled as %s',
		async (format) => {
			const contents = builtinModules
				.flatMap((name, index) => [
					`import * as module${index} from '${name}';`,
					`console.log(module${index}, require('${name}'));`,
				])
				.join('\n');

			const { errors } = await esbuild.build(
				createEsbuildConfig(
					{
						format,
						platform: 'browser',
						stdin: { contents, resolveDir: buildAbsolutePath('./fixtures/input') },
						write: false,
						logLevel: 'silent',
					},
					{ fallback: 'empty' },
				),
			);

			expect(errors).toEqual([]);
		},
		30_000,
	);
});
