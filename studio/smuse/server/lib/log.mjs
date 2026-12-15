// Timestamped logger. Lines go to stdout and to subscribers (the SSE stream in the UI).
import { EventEmitter } from 'node:events';

const buffer = [];
const MAX = 300;
export const logBus = new EventEmitter();

export function log(...parts) {
  const line = [new Date().toTimeString().slice(0, 8), ...parts].join(' ');
  console.log(line);
  buffer.push(line);
  if (buffer.length > MAX) buffer.shift();
  logBus.emit('line', line);
  return line;
}

export const recentLogs = (n = 100) => buffer.slice(-n);
