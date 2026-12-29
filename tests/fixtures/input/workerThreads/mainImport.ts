import { isMainThread, MessagePort, parentPort, setEnvironmentData, Worker, workerData } from 'node:worker_threads';

setEnvironmentData('key', 'value');
new Worker('worker.js', { workerData: { id: 1 } });

postMessage({ isMainThread, messagePort: typeof MessagePort, parentPort, workerData });
