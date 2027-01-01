// iCloud(CloudKit JS) 로그인, 가족 기록 받기·저장하기.
//
// 앱과 같은 구조:
// - 만든 사람: 개인 저장소(private)의 'Family' 영역
// - 참여한 가족: 공유 저장소(shared)의 'Family' 영역
// - 레코드 종류 Item 하나: 이름 '모델종류.uuid', payload(JSON 바이트), image(사진·표지)
//
// 사진·파일(image 칸)은 웹에서 올릴 수 없습니다. Apple의 파일 서버(cws.icloud-content.com)가
// icloud.com이 아닌 웹 주소의 올리기를 막아서(CORS) 언제나 NETWORK_ERROR가 납니다. 받기·보기는 됩니다.

import * as cache from './cache.js';

const CLOUDKIT_SCRIPT = 'https://cdn.apple-cloudkit.com/ck/2/cloudkit.js';
const ZONE_NAME = 'Family';

let container = null;
/** 받은 가족 영역 (저장할 때 씀) */
let familyZone = null;
/** 서버의 레코드 종류 이름 (Item 또는 item). 받은 레코드에서 그대로 씁니다. */
let itemRecordType = 'Item';
/** 저장해 둔 기록이 누구의 것인지 구분하는 값 */
let environment = '';
let userName = '';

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
  environment = config.environment;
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
  const user = (await container.setUpAuth()) ?? null;
  if (user) userName = user.userRecordName ?? '';
  else await cache.clear();
  return user;
}

/** 로그인 버튼을 누를 때까지 기다립니다 */
export async function whenSignedIn() {
  const user = await container.whenUserSignsIn();
  userName = user?.userRecordName ?? '';
  return user;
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

/** 한 번에 받는 수와, 받는 동안 브라우저에 저장해 두는 간격(쪽) */
const PAGE_SIZE = 200;
const SAVE_EVERY = 40;

/**
 * 가족 기록을 받습니다. 이 브라우저에 저장해 둔 것이 있으면 그 뒤에 바뀐 것만 받습니다.
 * @returns {{ role: 'owner'|'participant', items: Array }} 공유 영역이 없으면 null
 */
export async function fetchFamily(onProgress = () => {}) {
  const zone = await findZone();
  familyZone = zone;
  if (!zone) {
    await cache.clear();
    return null;
  }

  const key = [environment, userName, zone.role, zone.zoneID.ownerRecordName ?? ''].join('|');
  const saved = await cache.load(key);
  let items = null;
  if (saved) {
    try {
      items = await fetchChanges(zone, key, saved, onProgress);
    } catch (error) {
      // 이어받기 표시가 오래됐거나 영역이 새로 만들어졌으면 처음부터 다시 받음
      console.warn('바뀐 것만 받지 못해서 처음부터 받음', error);
    }
  }
  items ??= await fetchChanges(zone, key, null, onProgress);
  return { role: zone.role, items: [...items.values()] };
}

/** saved 뒤에 바뀐 것(없으면 전체)을 받아 합친 목록 */
async function fetchChanges(zone, key, saved, onProgress) {
  const items = new Map((saved?.items ?? []).map((item) => [`${item.type}.${item.uuid}`, { ...item, imageURL: null }]));
  /** 이번에 받아서 사진 주소가 새것인 것 */
  const fresh = new Set();
  let syncToken = saved?.syncToken;
  if (saved?.recordType) itemRecordType = saved.recordType;
  let changed = false;
  const store = () => cache.save({
    key, syncToken, recordType: itemRecordType,
    // 사진 주소는 몇 시간 뒤에 막히므로 저장하지 않고, 사진이 있다는 것만 적음
    items: [...items.values()].map(({ imageURL, ...item }) => ({ ...item, hasImage: !!imageURL || !!item.hasImage })),
  });

  for (let page = 1; page <= 5000; page++) {
    const request = { zoneID: zone.zoneID, resultsLimit: PAGE_SIZE };
    if (syncToken) request.syncToken = syncToken;
    const response = await zone.database.fetchRecordZoneChanges(request);
    check(response, '가족 기록 받기');
    const result = (response.zones ?? [])[0];
    if (!result) break;
    if (result.serverErrorCode) throw cloudError(result, '가족 기록 받기');

    for (const record of result.records ?? []) {
      changed = true;
      if (record.deleted) {
        items.delete(record.recordName);
        continue;
      }
      if ((record.recordType ?? '').toLowerCase() !== 'item') continue;
      itemRecordType = record.recordType;
      const item = toItem(record);
      if (item) {
        items.set(record.recordName, { ...item, hasImage: !!item.imageURL });
        fresh.add(record.recordName);
      }
    }
    onProgress(items.size);
    syncToken = result.syncToken;
    if (!result.moreComing) break;
    // 처음 받을 때는 오래 걸리므로, 중간에 닫아도 이어서 받게 조금씩 저장
    if (page % SAVE_EVERY === 0) await store();
  }

  if (changed || !saved) store();
  await refreshImages(zone, items, [...items].filter(([name, item]) => item.hasImage && !fresh.has(name)).map(([name]) => name));
  return items;
}

/** 저장해 둔 항목의 사진·파일 주소만 새로 받음 (실패하면 사진 자리에 그림만 보임) */
async function refreshImages(zone, items, names) {
  const groups = [];
  for (let i = 0; i < names.length; i += PAGE_SIZE) groups.push(names.slice(i, i + PAGE_SIZE));
  await Promise.all(groups.map(async (group) => {
    try {
      const response = await zone.database.fetchRecords(group, { zoneID: zone.zoneID, desiredKeys: ['image'] });
      for (const record of response.records ?? []) {
        const item = items.get(record.recordName);
        if (item) item.imageURL = record.fields?.image?.value?.downloadURL ?? null;
      }
    } catch (error) {
      console.warn('사진 주소를 받지 못함', error);
    }
  }));
}

/** 이 브라우저에 저장해 둔 가족 기록 지우기 (로그아웃할 때) */
export const clearSaved = () => cache.clear();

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
 * @param saves [{ type, uuid, payload, isNew }]  isNew면 새로 만들고, 아니면 고침 (나중에 저장한 쪽이 남음).
 * @param deletes ['종류.uuid', ...]
 */
export async function saveItems(saves, deletes = []) {
  if (!familyZone) throw new Error('가족 기록 영역을 찾지 못했어요. 새로 받기를 눌러 주세요.');
  const zoneID = familyZone.zoneID;
  const toRecord = (item) => ({
    recordType: itemRecordType,
    recordName: `${item.type}.${item.uuid}`,
    zoneID,
    fields: {
      payload: { value: textToBase64(JSON.stringify(item.payload)), type: 'BYTES' },
    },
  });
  const creates = saves.filter((s) => s.isNew).map(toRecord);
  const updates = saves.filter((s) => !s.isNew).map(toRecord);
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
}
