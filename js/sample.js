// 둘러보기용 샘플 데이터. iCloud 레코드와 같은 모양(종류·uuid·payload)으로 만들어 같은 길로 읽습니다.

let seed = 7;
function rand() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}
const pick = (list) => list[Math.floor(rand() * list.length)];
let counter = 0;
const uuid = () => {
  counter += 1;
  const hex = counter.toString(16).padStart(12, '0').toUpperCase();
  return `00000000-0000-4000-8000-${hex}`;
};
const swift = (date) => date.getTime() / 1000 - 978307200;
const day = (offset) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset, 20, 0);
};

export function sampleItems() {
  seed = 7;
  counter = 0;
  const items = [];
  const add = (type, payload, id = uuid()) => { items.push({ type, uuid: id, payload, imageURL: null }); return id; };

  const levels = {};
  ['JK3', 'JK5', 'JK7', 'JK8', 'JK9', 'JK10'].forEach((name, i) => {
    levels[name] = add('BookLevel', { name, languageRaw: 'korean', sortOrder: i + 3 });
  });
  levels.AR1 = add('BookLevel', { name: 'AR 1점대', languageRaw: 'english', sortOrder: 0 });
  levels.AR2 = add('BookLevel', { name: 'AR 2점대', languageRaw: 'english', sortOrder: 1 });

  const genres = {};
  ['창작/전래/명작', '국어/한자', '사회/역사/철학', '과학', '수학'].forEach((name, i) => {
    genres[name] = add('Genre', { name, sortOrder: i });
  });

  const categories = [];
  ['영어 흘려듣기', '영어 집중듣기', '영어책 읽기', '한글책 읽기', '수학', '학원', '기타 활동'].forEach((name, i) => {
    categories.push({ id: add('StudyCategory', { name, icon: 'star', sortOrder: i, isDefault: true, isHidden: false, linkRaw: 'none' }), name });
  });

  const created = swift(day(500));
  const rian = add('Member', { name: '리안', grade: '초5', colorRaw: 'teal', sortOrder: 0, createdAt: created });
  const suan = add('Member', { name: '수안', grade: '초1', colorRaw: 'pink', sortOrder: 1, createdAt: created });

  const pageCounts = {};
  const book = (title, lang, pages, level, genre, extra = {}) => add('Book', {
    isbn: '', languageRaw: lang, title, series: extra.series ?? '', volume: extra.volume ?? '',
    author: extra.author ?? '', publisher: extra.publisher ?? '', pageCount: pages, audioMinutes: extra.audio ?? 0,
    levelID: levels[level] ?? null, genreID: genres[genre] ?? null, sourceRaw: extra.media ? 'media' : 'manual', createdAt: created,
  }, (() => { const id = uuid(); pageCounts[id] = pages; return id; })());
  const koreanBooks = [
    book('밤하늘 여행', 'korean', 144, 'JK8', '창작/전래/명작', { series: '달빛문고', volume: '12', author: '김하늘', publisher: '하늘출판' }),
    book('우주 이야기', 'korean', 320, 'JK10', '과학', { author: '이별빛', publisher: '별빛사' }),
    book('숲속 친구들', 'korean', 212, 'JK7', '창작/전래/명작', { series: '초록 동화', volume: '4' }),
    book('옛날 옛적 마을', 'korean', 180, 'JK9', '사회/역사/철학'),
    book('구름 과자', 'korean', 40, 'JK3', '창작/전래/명작'),
    book('숫자 나라 모험', 'korean', 96, 'JK5', '수학'),
  ];
  const englishBooks = [
    book('The Little Fox', 'english', 64, 'AR1', '창작/전래/명작', { series: 'Forest Tales', volume: '1', audio: 40 }),
    book('Rainy Day', 'english', 32, 'AR1', '창작/전래/명작', { audio: 20 }),
    book('Space Kids', 'english', 80, 'AR2', '과학', { series: 'Space Kids', volume: '2', audio: 60 }),
  ];
  const media = [book('영어 만화 영상', 'english', 0, null, null, { media: true })];

  const sessions = (recordID, startOffset, count, perDay, kind, limit = 0) => {
    let page = 1;
    for (let k = 0; k < count; k++) {
      const date = swift(day(startOffset - k * Math.max(1, Math.floor(rand() * 4))));
      if (kind === 'reading') {
        let pages = perDay + Math.floor(rand() * perDay);
        if (limit > 0) pages = Math.min(pages, Math.max(0, limit - page + 1));
        if (pages <= 0) break;
        add('ReadingSession', { recordID, date, startPage: page, endPage: page + pages - 1, pages, minutes: 0 });
        page += pages;
      } else {
        add('ReadingSession', { recordID, date, startPage: 0, endPage: 0, pages: 0, minutes: perDay + Math.floor(rand() * 20) });
      }
    }
  };

  for (const memberID of [rian, suan]) {
    for (let n = 0; n < 26; n++) {
      const isKorean = rand() < 0.65;
      const bookID = pick(isKorean ? koreanBooks : englishBooks);
      const start = Math.floor(rand() * 420) + 5;
      const finished = rand() < 0.8;
      const recordID = add('ReadingRecord', {
        memberID, bookID, kindRaw: 'reading', statusRaw: finished ? 'finished' : pick(['reading', 'paused', 'cancelled']),
        rating: finished ? 2 + Math.floor(rand() * 4) : 0, review: finished && rand() < 0.3 ? '재미있었어요!' : '',
        startDate: swift(day(start)), finishedDate: finished ? swift(day(start - 8)) : null, round: 1,
      });
      sessions(recordID, start, 4, memberID === rian ? 20 : 8, 'reading', pageCounts[bookID] ?? 0);
    }
    // 읽는 중인 책
    const nowID = add('ReadingRecord', {
      memberID, bookID: koreanBooks[1], kindRaw: 'reading', statusRaw: 'reading', rating: 0, review: '',
      startDate: swift(day(6)), finishedDate: null, round: memberID === rian ? 2 : 1,
    });
    sessions(nowID, 6, 3, 25, 'reading', 320);

    for (const bookID of englishBooks) {
      const start = Math.floor(rand() * 200) + 3;
      const recordID = add('ReadingRecord', {
        memberID, bookID, kindRaw: 'focusedListening', statusRaw: rand() < 0.5 ? 'finished' : 'reading', rating: 4, review: '',
        startDate: swift(day(start)), finishedDate: null, round: 1,
      });
      sessions(recordID, start, 4, 15, 'listen');
    }
    const bgID = add('ReadingRecord', {
      memberID, bookID: media[0], kindRaw: 'backgroundListening', statusRaw: 'reading', rating: 0, review: '',
      startDate: swift(day(300)), finishedDate: null, round: 1,
    });
    sessions(bgID, 300, 40, 30, 'listen');

    // 학습노트 (최근 70일 중 며칠)
    for (let d = 0; d < 70; d++) {
      if (rand() < 0.35) continue;
      const date = day(d);
      const noteID = add('StudyNote', {
        memberID, date: swift(new Date(date.getFullYear(), date.getMonth(), date.getDate())), memo: rand() < 0.15 ? '오늘은 열심히 했어요' : '', createdAt: swift(date),
      });
      for (const category of categories) {
        if (rand() < 0.45) continue;
        add('StudyEntry', { noteID, categoryID: category.id, categoryName: category.name, minutes: 10 + Math.floor(rand() * 5) * 10, comment: '' });
      }
    }

    // 도전
    const now = new Date();
    add('Goal', {
      memberID, title: '', startDate: swift(new Date(now.getFullYear(), now.getMonth(), 1)),
      endDate: swift(new Date(now.getFullYear(), now.getMonth() + 1, 0)), metricRaw: 'books', target: 5, scopeRaw: 'korean', createdAt: created,
    });
    add('Goal', {
      memberID, title: '겨울방학 학습 30시간', startDate: swift(day(20)), endDate: swift(day(-40)),
      metricRaw: 'studyMinutes', target: 1800, scopeRaw: 'all', createdAt: created,
    });
    add('Goal', {
      memberID, title: '', startDate: swift(day(120)), endDate: swift(day(60)),
      metricRaw: 'pages', target: memberID === rian ? 600 : 3000, scopeRaw: 'all', createdAt: created,
    });
  }
  // 입시자료
  const hours = (h) => swift(new Date(Date.now() - h * 3600000));
  const post = (memberID, authorName, categoryRaw, title, content, h, isPinned = false) => add('MaterialPost', {
    memberID, authorName, categoryRaw, title, content, isPinned, createdAt: hours(h),
  });
  const guide = post(rian, '리안', 'news', '중학교 입학 준비 정리', '꼭 챙길 것을 모아 두었어요. 자세한 내용은 첨부 파일에!', 3, true);
  const checklist = new Blob(['1. 원서 접수 날짜 확인\n2. 학교 설명회 신청\n3. 필요한 서류 준비'], { type: 'text/plain;charset=utf-8' });
  add('MaterialFile', { postID: guide, name: '입학 준비 체크리스트.txt', byteCount: checklist.size, sortOrder: 0, createdAt: hours(3) });
  items.at(-1).imageURL = URL.createObjectURL(checklist);
  add('MaterialComment', { postID: guide, memberID: suan, authorName: '수안', content: '저도 볼래요!', createdAt: hours(2) });
  post(suan, '수안', 'exam', '수학 연습 문제 모음', '하루에 한 장씩 풀기', 30);
  post(rian, '리안', 'school', '학교알리미 누리집', '학교 정보를 찾을 수 있어요: https://www.schoolinfo.go.kr', 50);
  // 책추천 (화면 확인용으로 지어낸 책. 실제 목록은 가족 iCloud에만 있음)
  const own = items.filter((x) => x.type === 'Book' && x.payload.languageRaw === 'korean').slice(0, 3).map((x) => x.payload);
  const samples = [...own.map((b) => ({ t: b.title, a: b.author, p: b.publisher })),
    { t: '달빛 도서관의 비밀: 첫 번째 열쇠', a: '김샘플', p: '예시출판' }, { t: '숫자 나라 탐험 시리즈', a: '이보기' }];
  const books = [];
  for (const m of [1, 6, 12]) for (const w of [1, 2]) samples.forEach((b) => books.push({ c: 'weekly', g: '5세', m, w, l: 'JK2', ...b }));
  for (const g of ['과학', '문학']) samples.forEach((b) => books.push({ c: 'scrap', g, l: 'JK7', ...b }));
  for (const g of ['초4', '중등']) samples.forEach((b) => books.push({ c: 'best', g, l: 'JK6', ...b }));
  add('Recommend', { books });
  return items;
}

/** 기록이 아주 많을 때도 빠른지 보는 가짜 기록 (?sample=many). 첫 멤버의 지난 7년치 */
export function manyItems(books = 8000, records = 13300, notes = 2400) {
  const items = [];
  const member = '00000000-0000-4000-8000-000000000015';
  let n = 0;
  const add = (type, payload) => {
    n += 1;
    const id = `00000000-0000-4000-9000-${n.toString(16).padStart(12, '0').toUpperCase()}`;
    items.push({ type, uuid: id, payload, imageURL: null });
    return id;
  };
  const level = add('BookLevel', { name: '시험', languageRaw: 'korean', sortOrder: 50 });
  const category = add('StudyCategory', { name: '수학 시험', icon: 'star', sortOrder: 50, isHidden: true, linkRaw: 'none' });
  const bookIDs = Array.from({ length: books }, (_, i) => add('Book', {
    isbn: '', languageRaw: i % 2 ? 'english' : 'korean', title: `시험 책 ${i}`, series: `시험 시리즈 ${Math.floor(i / 10)}`,
    volume: String((i % 10) + 1), author: `시험 작가 ${i % 300}`, publisher: '', pageCount: 0, audioMinutes: 0,
    levelID: level, genreID: null, sourceRaw: 'manual', createdAt: swift(day(3000)),
  }));
  for (let i = 0; i < records; i++) {
    const date = swift(day(520 + (i % 2100)));
    const kindRaw = i % 7 ? 'reading' : 'focusedListening';
    const record = add('ReadingRecord', {
      memberID: member, bookID: bookIDs[i % books], kindRaw, statusRaw: 'finished', rating: 0, review: '',
      startDate: date, finishedDate: date, round: 1 + Math.floor(i / books),
    });
    for (let part = 0; part < (i % 5 ? 1 : 2); part++) {
      add('ReadingSession', { recordID: record, date, startPage: 0, endPage: 0, pages: i % 7 ? 10 : 0, minutes: i % 7 ? 0 : 20 });
    }
  }
  for (let i = 0; i < notes; i++) {
    const note = add('StudyNote', { memberID: member, date: swift(day(520 + i)), memo: '가짜', createdAt: swift(day(520 + i)) });
    for (let part = 0; part < 4; part++) add('StudyEntry', { noteID: note, categoryID: category, categoryName: '', minutes: 30, comment: '' });
  }
  return items;
}
