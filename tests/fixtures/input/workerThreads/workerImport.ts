import * as workerThreads from 'node:worker_threads';

const { isMainThread, MessagePort, parentPort, workerData } = workerThreads;

parentPort!.on('message', (message) => {
	parentPort!.postMessage({
		message,
		isMainThread,
		messagePort: typeof MessagePort,
		initialWorkerData: workerData,
		workerData: workerThreads.workerData,
		threadId: workerThreads.threadId,
		environmentData: workerThreads.getEnvironmentData('key'),
	});
});
