import { parentPort, Worker, workerData } from 'node:worker_threads';
import * as unprefixed from 'worker_threads';

const required = require('node:worker_threads');

parentPort.on('message', () => {
	parentPort.postMessage({
		workerData: [workerData, unprefixed.workerData, required.workerData],
		sameInstance: Worker === unprefixed.Worker && Worker === required.Worker,
	});
});
