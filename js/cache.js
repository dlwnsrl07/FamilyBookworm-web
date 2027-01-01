// 받은 가족 기록을 이 브라우저 안(IndexedDB)에 두고, 다음부터는 바뀐 것만 받게 합니다.
// 로그아웃하거나 로그인이 풀리면 지웁니다. 저장하지 못해도 괜찮습니다 (다음에 처음부터 다시 받음).

const DB_NAME = 'family-bookworm';
const STORE = 'family';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** @returns {Promise<{ key, syncToken, recordType, items: Array } | null>} */
export async function load(key) {
  try {
    const saved = await run('readonly', (store) => store.get('zone'));
    return saved?.key === key ? saved : null;
  } catch (error) {
    console.warn('저장해 둔 기록을 읽지 못함', error);
    return null;
  }
}

export async function save(value) {
  try {
    await run('readwrite', (store) => store.put(value, 'zone'));
  } catch (error) {
    console.warn('받은 기록을 저장하지 못함', error);
  }
}

export async function clear() {
  try {
    await run('readwrite', (store) => store.clear());
  } catch (error) {
    console.warn('저장해 둔 기록을 지우지 못함', error);
  }
}
