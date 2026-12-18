// 새 책 등록할 때 책 찾기: Google Books → Open Library.
// 웹은 누구나 코드를 볼 수 있어서 카카오·도서관 API 키는 넣지 않습니다.
// Google Books는 키 없이 쓰면 하루 사용량이 금방 차서, 웹 주소로 제한한 키(config.js의 googleBooksApiKey)를 쓸 수 있어요.
import { normalizeISBN, guessLanguage } from './edit.js';

const https = (url) => (url ? url.replace(/^http:\/\//, 'https://') : '');

async function searchGoogle(q, apiKey) {
  const key = apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=10&printType=books${key}`;
  const response = await fetch(url, { referrerPolicy: 'strict-origin-when-cross-origin' });
  if (!response.ok) throw new Error(`Google Books ${response.status}`);
  const json = await response.json();
  return (json.items ?? []).map((item) => {
    const info = item.volumeInfo ?? {};
    const ids = info.industryIdentifiers ?? [];
    const isbn13 = ids.find((i) => i.type === 'ISBN_13')?.identifier ?? '';
    const isbn10 = ids.find((i) => i.type === 'ISBN_10')?.identifier ?? '';
    const title = [info.title, info.subtitle].filter(Boolean).join(': ');
    const lang = info.language === 'ko' ? 'korean' : info.language === 'en' ? 'english' : guessLanguage(title);
    return {
      title: title || '(제목 없음)',
      author: (info.authors ?? []).join(', '),
      publisher: info.publisher ?? '',
      pageCount: info.pageCount ?? 0,
      isbn: normalizeISBN(isbn13) ?? normalizeISBN(isbn10) ?? '',
      language: lang,
      thumbnail: https(info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? ''),
    };
  });
}

/** Open Library: 키 없이 되는 공개 검색 (한국 책은 정보가 적어요) */
async function searchOpenLibrary(text, isbn) {
  const fields = 'title,subtitle,author_name,publisher,number_of_pages_median,isbn,language,cover_i';
  const q = isbn ? `isbn=${isbn}` : `q=${encodeURIComponent(text)}`;
  const response = await fetch(`https://openlibrary.org/search.json?${q}&limit=10&fields=${fields}`);
  if (!response.ok) throw new Error(`Open Library ${response.status}`);
  const json = await response.json();
  return (json.docs ?? []).map((doc) => {
    const title = [doc.title, doc.subtitle].filter(Boolean).join(': ');
    const langs = doc.language ?? [];
    const codes = (doc.isbn ?? []).map(normalizeISBN).filter(Boolean);
    return {
      title: title || '(제목 없음)',
      author: (doc.author_name ?? []).slice(0, 3).join(', '),
      publisher: (doc.publisher ?? [])[0] ?? '',
      pageCount: doc.number_of_pages_median ?? 0,
      isbn: (isbn && codes.includes(isbn) ? isbn : codes[0]) ?? '',
      language: langs.includes('kor') ? 'korean' : langs.includes('eng') ? 'english' : guessLanguage(title),
      thumbnail: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : '',
    };
  });
}

/**
 * 제목 또는 ISBN으로 찾기 → [{ title, author, publisher, pageCount, isbn, language, thumbnail }]
 * Google Books(웹용 키가 있으면 키로) → 결과가 없거나 안 되면 Open Library
 */
export async function searchBooks(query, apiKey = '') {
  const text = String(query ?? '').trim();
  if (!text) return [];
  const isbn = normalizeISBN(text);
  let results = [];
  let failed = false;
  try {
    results = await searchGoogle(isbn ? `isbn:${isbn}` : text, apiKey);
  } catch (error) {
    console.warn(error);
    failed = true;
  }
  if (results.length === 0) {
    try {
      results = await searchOpenLibrary(text, isbn);
    } catch (error) {
      console.warn(error);
      if (failed) throw new Error('책 찾기가 지금 안 돼요. 잠시 뒤 다시 해 보거나 아래에 직접 입력해 주세요.');
    }
  }
  return results;
}

/** 표지 이미지 받기 (안 되면 null) */
export async function fetchCover(url) {
  if (!url) return null;
  try {
    const response = await fetch(url, { referrerPolicy: 'no-referrer' });
    if (!response.ok) return null;
    const blob = await response.blob();
    return blob.type.startsWith('image/') && blob.size > 1000 ? blob : null;
  } catch {
    return null;
  }
}
