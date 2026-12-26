/**
 * Many customers at once, in front of the real program: `node tools/crowd.ts 1000`. It opens a server with an empty database and
 * a false company of messages, writes from each phone as fast as it can, and measures until each one has its answer.
 */
import { gateway, machine } from '../apps/server/test/machine.ts';

const many = Number(process.argv[2] ?? 1_000);
const phone = await gateway();
const server = await machine({ messages: phone.url });
await server.on();
const begun = performance.now();
const times: number[] = [];
let next = 0;
const write = async (): Promise<void> => {
  for (let n = next++; n < many; n = next++) {
    const start = performance.now();
    await server.hears(`+1555${String(1_000_000 + n)}`, 'Can you paint 1 bedroom? No ceilings. Dana Whitfield, 48 Alder Street', `m-${n}`);
    times.push(performance.now() - start);
  }
};
await Promise.all(Array.from({ length: 50 }, write));
const taken = performance.now() - begun;
while (phone.phones.size < many) await new Promise((resolve) => setTimeout(resolve, 20));
const all = performance.now() - begun;
times.sort((a, b) => a - b);
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
console.log(`${many} customers wrote. The server took all the messages in ${seconds(taken)} (half of them in less than ${times[Math.floor(many / 2)]?.toFixed(0)} ms, 95% in less than ${times[Math.floor(many * 0.95)]?.toFixed(0)} ms), and every one had a quote after ${seconds(all)}.`);
console.log(`Messages sent: ${phone.asked.length}. Repeated: ${phone.asked.length - new Set(phone.asked).size}.`);
await server.leave();
server.stop();
phone.stop();
