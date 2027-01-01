// 글 묶음을 조금씩 나눠 올립니다. 인터넷이 잠깐 끊겨도 기다렸다가 다시 올려요.

/** 다시 해도 소용없는 오류 (저장 공간·로그인·권한). 바로 멈춥니다. */
const STOP_MESSAGES = {
  QUOTA_EXCEEDED: '가족 공유를 만든 사람의 iCloud 저장 공간이 부족해요.',
  AUTHENTICATION_REQUIRED: 'Apple ID 로그인이 풀렸어요. 새로고침해서 다시 로그인해 주세요.',
  AUTHENTICATION_FAILED: 'Apple ID 로그인이 풀렸어요. 새로고침해서 다시 로그인해 주세요.',
  NOT_AUTHENTICATED: 'Apple ID 로그인이 풀렸어요. 새로고침해서 다시 로그인해 주세요.',
  ACCESS_DENIED: '이 Apple ID는 가족 기록에 저장할 권한이 없어요.',
};
/** 다시 해 보기 전에 기다리는 시간(초) */
const WAITS = [2, 5, 15, 30];
const sleep = (seconds) => new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });

/**
 * @param batches [[항목…]…]
 * @param save (항목들, 덮어쓰기인지) → 저장 결과. 실패하면 오류(code, retryAfter)
 * @param onSaved (항목들, 저장 결과)
 * @param onProgress (올린 개수, 전체 개수, 다시 연결하는 중인지)
 * @returns 끝내 못 올린 항목들. 연결이 안 되면 오류를 던짐
 */
export async function uploadBatches(batches, save, { onSaved, onProgress = () => {}, wait = sleep }) {
  const total = batches.reduce((n, b) => n + b.length, 0);
  const failed = [];
  let done = 0;
  let failedInRow = 0;

  const attempt = async (batch, waits) => {
    for (let i = 0; ; i++) {
      onProgress(done, total, i > 0);
      try {
        // 답만 못 받고 실제로는 저장됐을 수 있어서, 새로 만들기와 덮어쓰기를 번갈아 해 봄
        return { result: await save(batch, i % 2 === 1) };
      } catch (error) {
        console.error(error);
        if (STOP_MESSAGES[error?.code]) throw new Error(STOP_MESSAGES[error.code]);
        if (i >= waits.length) return { error };
        await wait(Math.min(Math.max(waits[i], Number(error?.retryAfter) || 0), 120));
      }
    }
  };
  const saved = (batch, result) => {
    onSaved(batch, result);
    done += batch.length;
    failedInRow = 0;
  };

  for (const batch of batches) {
    const first = await attempt(batch, WAITS);
    if (!first.error) { saved(batch, first.result); continue; }
    // 계속 안 되면 하나씩 올려서 문제가 있는 것만 빼고 계속
    for (const item of batch) {
      const one = await attempt([item], WAITS.slice(0, 2));
      if (!one.error) { saved([item], one.result); continue; }
      failed.push(item);
      failedInRow += 1;
      if (failedInRow >= 3) throw one.error;
    }
  }
  return failed;
}

/** 화면에 보일 짧은 오류 문구 */
export function shortError(error) {
  const text = String(error?.message ?? error).split('[CKError')[0].replace(/[:\s]+$/, '');
  return /NETWORK_ERROR|UNEXPECTED_SERVER_RESPONSE/.test(`${error?.code} ${error?.message}`)
    ? 'iCloud와 연결이 끊겼어요.' : text;
}
