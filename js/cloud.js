// iCloud(CloudKit JS) 로그인, 가족 기록 받기·저장하기.
//
// 앱과 같은 구조:
// - 만든 사람: 개인 저장소(private)의 'Family' 영역
// - 참여한 가족: 공유 저장소(shared)의 'Family' 영역
// - 레코드 종류 Item 하나: 이름 '모델종류.uuid', payload(JSON 바이트), image(사진·표지)

const CLOUDKIT_SCRIPT = 'https://cdn.apple-cloudkit.com/ck/2/cloudkit.js';
const ZONE_NAME = 'Family';

let container = null;
/** 받은 가족 영역 (저장할 때 씀) */
let familyZone = null;
/** 서버의 레코드 종류 이름 (Item 또는 item). 받은 레코드에서 그대로 씁니다. */
let itemRecordType = 'Item';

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
  e.retryAfter = error?.retryAfter;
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
  familyZone = zone;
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
      itemRecordType = record.recordType;
      const item = toItem(record);
      if (item) items.set(record.recordName, item);
    }
    onProgress(items.size);
    syncToken = result.syncToken;
    if (!result.moreComing) break;
  }
  return { role: zone.role, items: [...items.values()] };
}

function textToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * 기록을 저장·삭제합니다. 앱의 SyncCodec과 같은 모양(payload JSON)으로 올리면 아이폰 앱이 받아서 넣어요.
 * @param saves [{ type, uuid, payload, isNew, blob }]  isNew면 새로 만들고, 아니면 고침 (나중에 저장한 쪽이 남음).
 *   blob(첨부 파일)이 있으면 같은 레코드의 image 칸에 함께 올림
 * @param deletes ['종류.uuid', ...]
 * @param overwrite 새 항목이 이미 있어도 그대로 덮어씀 (끊긴 뒤 다시 올릴 때)
 * @returns {Map} 올린 파일의 주소 (레코드 이름 → 주소)
 */
export async function saveItems(saves, deletes = [], { overwrite = false } = {}) {
  if (!familyZone) throw new Error('가족 기록 영역을 찾지 못했어요. 새로 받기를 눌러 주세요.');
  const zoneID = familyZone.zoneID;
  const toRecord = (item) => ({
    recordType: itemRecordType,
    recordName: `${item.type}.${item.uuid}`,
    zoneID,
    fields: {
      payload: { value: textToBase64(JSON.stringify(item.payload)), type: 'BYTES' },
      ...(item.blob ? { image: { value: item.blob } } : {}),
    },
  });
  const creates = saves.filter((s) => s.isNew && !overwrite).map(toRecord);
  const updates = saves.filter((s) => !s.isNew || overwrite).map(toRecord);
  const removes = deletes.map((recordName) => ({ recordName, zoneID }));

  const batch = familyZone.database.newRecordsBatch({ zoneID });
  if (creates.length) batch.create(creates);
  if (updates.length) batch.forceUpdate(updates);
  if (removes.length) batch.forceDelete(removes);
  let response;
  try {
    response = await batch.commit();
  } catch (error) {
    throw cloudError(error, '저장하기');
  }
  check(response, '저장하기');
  const urls = new Map();
  for (const record of response.records ?? []) {
    const url = record?.fields?.image?.value?.downloadURL;
    if (url) urls.set(record.recordName, url);
  }
  return urls;
}

/** 책 표지(이미지 파일)를 올립니다. 실패해도 책 정보는 그대로 남아요. */
export async function saveImage(type, uuid, blob) {
  if (!familyZone) return;
  const zoneID = familyZone.zoneID;
  const response = await familyZone.database.newRecordsBatch({ zoneID }).forceUpdate([{
    recordType: itemRecordType,
    recordName: `${type}.${uuid}`,
    zoneID,
    fields: { image: { value: blob } },
  }]).commit();
  check(response, '표지 올리기');
  const record = response.records?.[0];
  return record?.fields?.image?.value?.downloadURL ?? null;
}
