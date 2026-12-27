// Per API process. Keep capacity occupied until the underlying work has settled,
// even when the HTTP deadline wins the race.
function searchLimit(max = 6, timeout = 12000) {
  let active = 0;
  return async function run(work) {
    if (active >= max) throw Error('Discovery busy');
    active++;
    const controller = new AbortController();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(Error('Discovery timeout'));
      }, timeout);
    });
    const pending = Promise.resolve().then(() => work(controller.signal)).finally(() => {
      active--;
      clearTimeout(timer);
    });
    return Promise.race([pending, deadline]);
  };
}

// Only the directed road matrix is shared. Never retain resolved results,
// customer identities, eligibility decisions or failures.
function shareRoutes(route) {
  if (!route) return null;
  const pending = new Map();
  return (from, to) => {
    const key = JSON.stringify([from, to]);
    if (!pending.has(key)) {
      pending.set(key, Promise.resolve().then(() => route(from, to))
        .finally(() => pending.delete(key)));
    }
    return pending.get(key);
  };
}

module.exports = { searchLimit, shareRoutes };
