// iCloud 연결 설정 예시.
// 이 파일을 복사해 config.js를 만들고 apiToken에 CloudKit 콘솔에서 만든 API 토큰을 넣으세요. (docs/WEB_GUIDE.md)
// API 토큰은 웹페이지에 넣도록 만들어진 값이에요. 토큰을 만들 때 정한 웹 주소에서만 쓸 수 있고,
// 가족 기록은 Apple ID로 로그인한 가족만 볼 수 있어요.
export const CONFIG = {
  containerIdentifier: 'iCloud.com.jk.FamilyBookworm',
  apiToken: 'e35beb450b6b217d079c9d067f4ec7938ce1e7fe1047bf2a1ac41f9614b8b3f0',
  environment: 'production',
  // (선택) 새 책 찾기용 Google Books API 키. 웹 주소(https://dlwnsrl07.github.io/*)로 제한한 키만 넣으세요.
  // 비워 두면 키 없이 찾는데, 키 없는 사용량이 자주 막혀서 그때는 Open Library로 찾아요.
  googleBooksApiKey: 'AIzaSyCzjz22uz-OF4nygjhMPIPSu7rCsMbkSj0',
};
