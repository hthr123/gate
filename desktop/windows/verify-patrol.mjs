import assert from 'node:assert/strict';

const port = process.argv[2];
let tab;
for (let attempt = 0; attempt < 40 && !tab; attempt++) {
  try {
    tab = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json())
      .find(entry => entry.type === 'page' && entry.url.includes(':47831'));
  } catch {}
  if (!tab) await new Promise(resolve => setTimeout(resolve, 250));
}
assert.ok(tab, 'Windows Edge did not open the packaged control room');
const socket = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true });
  socket.addEventListener('error', reject, { once: true });
});
try {
  const evaluate = (id, expression) => new Promise(resolve => {
    const receive = event => {
      const message = JSON.parse(event.data);
      if (message.id !== id) return;
      socket.removeEventListener('message', receive);
      resolve(message);
    };
    socket.addEventListener('message', receive);
    socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: {
      awaitPromise: true,
      returnByValue: true,
      expression,
    } }));
  });
  const flow = '(' + (async () => {
        const pause = () => new Promise(resolve => setTimeout(resolve, 80));
        const waitFor = async (find, description) => {
          for (let i = 0; i < 85; i++) {
            const value = find();
            if (value) return value;
            await pause();
          }
          throw new Error(description);
        };
        const control = text => [...document.querySelectorAll('label')]
          .find(label => label.childNodes[0]?.textContent?.trim() === text)?.querySelector('input, select');
        const button = text => [...document.querySelectorAll('button')].find(item => item.textContent.trim() === text && !item.disabled);
        const click = async text => (await waitFor(() => button(text), 'Missing enabled button: ' + text)).click();
        const set = async (name, value) => {
          const field = await waitFor(() => control(name), 'Missing field: ' + name);
          const prototype = field.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, value);
          field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
          await pause();
        };
        const text = phrase => waitFor(() => document.body.innerText.includes(phrase), 'Missing text: ' + phrase);
        const localTime = at => {
          const date = new Date(at);
          return new Date(at - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        };
        await text('Wand patrol control room');
        await click('Manage patrol areas');
        await set('New area name', 'Test workshop');
        await click('Add area');
        await click('Save Location Changes');
        await click('Done');
        const guard = await waitFor(() => control('Guard')?.options[1], 'Missing sample guard');
        await set('Guard', guard.value);
        await click('Record sample clock-in');
        await text('Sample clock-in recorded.');
        await set('Route name', 'Workshop rounds');
        await set('Patrol starts', localTime(Date.now() - 300000));
        await set('Patrol area', 'Test workshop');
        await set('Checkpoint name to add', 'Workshop door');
        await click('Add checkpoint to area');
        await set('Checkpoint due by', localTime(Date.now() + 3600000));
        await click('Add stop to route');
        await click('Assign route');
        const tap = await waitFor(() => [...control('Sample tap checkpoint').options].find(option => option.text.startsWith('Workshop door')), 'Missing created checkpoint');
        await set('Sample tap checkpoint', tap.value);
        await click('Record sample wand tap');
        await text('Visited on time');
        await click('Record sample clock-out');
        await text('Sample clock-out recorded.');
        return true;
      }).toString() + ')()';
  let result;
  for (let attempt = 1; attempt <= 5; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 1800));
    result = await evaluate(attempt, flow);
    if (!result.error?.message?.match(/context.*destroyed|Cannot find context/i)) break;
  }
  assert.equal(result.result?.result?.value, true, JSON.stringify(result));
  console.log('Verified area creation, route assignment, clock-in, tap and clock-out.');
} finally {
  socket.close();
}
