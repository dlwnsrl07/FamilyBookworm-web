// iCloud 연결 설정 예시.
// 이 파일을 복사해 config.js를 만들고 apiToken에 CloudKit 콘솔에서 만든 API 토큰을 넣으세요. (docs/WEB_GUIDE.md)
// API 토큰은 웹페이지에 넣도록 만들어진 값이에요. 토큰을 만들 때 정한 웹 주소에서만 쓸 수 있고,
// 가족 기록은 Apple ID로 로그인한 가족만 볼 수 있어요.
export const CONFIG = {
  containerIdentifier: 'iCloud.com.jk.FamilyBookworm',
  apiToken: 'a793fc929c7e50a882a42fadf50849be03a9ba19aa68d9fc6ed9de8e3532a7b6',
  environment: 'production',
};
