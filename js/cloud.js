// iCloud(CloudKit JS) 로그인과 가족 기록 받기. 웹은 읽기만 합니다 (6-1단계).
//
// 앱과 같은 구조:
// - 만든 사람: 개인 저장소(private)의 'Family' 영역
// - 참여한 가족: 공유 저장소(shared)의 'Family' 영역
// - 레코드 종류 Item 하나: 이름 '모델종류.uuid', payload(JSON 바이트), image(사진·표지)

const CLOUDKIT_SCRIPT = 'https://cdn.apple-cloudkit.com/ck/2/cloudkit.js';
const ZONE_NAME = 'Family';

let container = null;

function loadScript() {
  if (window.CloudKit) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CLOUDKIT_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Apple CloudKit 스크립트를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'));
    document.head.appendChild(script);
  });
}

/** CloudKit을 준비하고 로그인 상태를 확인합니다. 로그인했으면 사용자 정보, 아니면 null */
export async function setUp(config) {
  await loadScript();
  window.CloudKit.configure({
    locale: 'ko-kr',
    containers: [{
      containerIdentifier: config.containerIdentifier,
      apiTokenAuth: {
        apiToken: config.apiToken,
        persist: true,
        signInButton: { id: 'apple-sign-in-button', theme: 'black' },
        signOutButton: { id: 'apple-sign-out-button', theme: 'white' },
      },
      environment: config.environment,
    }],
  });
  container = window.CloudKit.getDefaultContainer();
  return (await container.setUpAuth()) ?? null;
}

/** 로그인 버튼을 누를 때까지 기다립니다 */
export function whenSignedIn() {
  return container.whenUserSignsIn();
}

export function whenSignedOut() {
  return container.whenUserSignsOut();
}

export function signOut() {
  container?.signOut?.();
}

function check(response, what) {
  if (response?.hasErrors) {
    const error = response.errors[0];
    throw cloudError(error, what);
  }
}

function cloudError(error, what) {
  const code = error?.ckErrorCode ?? error?.serverErrorCode ?? '';
  const reason = error?.reason ?? error?.message ?? String(error);
  const e = new Error(`${what}: ${reason}${code ? ` (${code})` : ''}`);
  e.code = code;
  return e;
}

/** 가족 기록 영역 찾기: 내가 만든 것(개인) → 참여한 것(공유) */
async function findZone() {
  const privateDB = container.privateCloudDatabase;
  const privateZones = await privateDB.fetchAllRecordZones();
  check(privateZones, '개인 저장소 확인');
  const own = (privateZones.zones ?? []).find((z) => z.zoneID?.zoneName === ZONE_NAME);
  if (own) return { database: privateDB, zoneID: own.zoneID, role: 'owner' };

  const sharedDB = container.sharedCloudDatabase;
  const sharedZones = await sharedDB.fetchAllRecordZones();
  check(sharedZones, '공유 저장소 확인');
  const shared = (sharedZones.zones ?? []).find((z) => z.zoneID?.zoneName === ZONE_NAME);
  if (shared) return { database: sharedDB, zoneID: shared.zoneID, role: 'participant' };
  return null;
}

function bytesToText(value) {
  if (typeof value === 'string') {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  if (value instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(value));
  if (ArrayBuffer.isView(value)) return new TextDecoder().decode(value);
  return '';
}

function toItem(record) {
  const name = record.recordName ?? '';
  const dot = name.indexOf('.');
  if (dot < 0) return null;
  const payloadValue = record.fields?.payload?.value;
  if (payloadValue === undefined) return null;
  let payload;
  try {
    payload = JSON.parse(bytesToText(payloadValue));
  } catch {
    return null;
  }
  return {
    type: name.slice(0, dot),
    uuid: name.slice(dot + 1),
    payload,
    imageURL: record.fields?.image?.value?.downloadURL ?? null,
  };
}

/**
 * 가족 기록 전체를 받습니다.
 * @returns {{ role: 'owner'|'participant', items: Array }} 공유 영역이 없으면 null
 */
export async function fetchFamily(onProgress = () => {}) {
  const zone = await findZone();
  if (!zone) return null;

  const items = new Map();
  let syncToken;
  for (let page = 0; page < 500; page++) {
    const request = { zoneID: zone.zoneID, resultsLimit: 200 };
    if (syncToken) request.syncToken = syncToken;
    const response = await zone.database.fetchRecordZoneChanges(request);
    check(response, '가족 기록 받기');
    const result = (response.zones ?? [])[0];
    if (!result) break;
    if (result.serverErrorCode) throw cloudError(result, '가족 기록 받기');

    for (const record of result.records ?? []) {
      const type = (record.recordType ?? '').toLowerCase();
      if (record.deleted) {
        items.delete(record.recordName);
        continue;
      }
      if (type !== 'item') continue;
      const item = toItem(record);
      if (item) items.set(record.recordName, item);
    }
    onProgress(items.size);
    syncToken = result.syncToken;
    if (!result.moreComing) break;
  }
  return { role: zone.role, items: [...items.values()] };
}
