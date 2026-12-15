# Google 통계 및 수익 연결

현재 Google 계정 연결이 없으면 관리자에 미연결로 표시되며 조회수·수익 예시를 실제 데이터처럼 표시하지 않습니다. 자체 조회수 집계와 CSV 수익 가져오기는 계정 연결과 별도로 동작합니다.

## 서버 환경 변수

Cloudflare Pages의 프로덕션 변수 및 비밀에 아래 값을 설정한 뒤 다시 배포합니다. 비밀은 저장소·HTML·관리자 브라우저 저장소에 넣지 않습니다.

| 이름 | 내용 | 저장 유형 |
| --- | --- | --- |
| GOOGLE_CLIENT_ID | 소유자의 Google OAuth 웹 클라이언트 ID | 비밀 권장 |
| GOOGLE_CLIENT_SECRET | 같은 OAuth 클라이언트 비밀 | 비밀 |
| GOOGLE_REFRESH_TOKEN | 필요한 읽기 전용 범위로 소유자가 승인한 refresh token | 비밀 |
| GA4_PROPERTY_ID | GA4 숫자 속성 ID | 텍스트 |
| GSC_SITE_URL | sc-domain:youngskylark.com 또는 https://youngskylark.com/ | 텍스트 |
| ADSENSE_ACCOUNT_ID | pub-로 시작하는 16자리 게시자 계정 ID | 텍스트 |

서비스별 토큰을 분리하면 GA4_REFRESH_TOKEN, GSC_REFRESH_TOKEN, ADSENSE_REFRESH_TOKEN을 각각 설정할 수 있습니다. 서비스별 토큰이 공통 GOOGLE_REFRESH_TOKEN보다 우선합니다. 관리자 화면은 토큰을 읽거나 표시하지 않습니다. 이 코드에는 Google OAuth 클라이언트 생성이나 인증 코드 교환 화면이 포함되어 있지 않습니다.

## Google 측 준비

소유자의 Google Cloud 프로젝트에서 Analytics Data API, Search Console API, AdSense Management API를 활성화하고, OAuth 동의 화면 및 웹 클라이언트를 설정합니다. 소유자가 계정에 로그인하여 다음 읽기 전용 범위에 동의한 인증 흐름으로 refresh token을 발급해야 합니다. 비밀번호나 토큰을 채팅으로 보내지 마세요.

- https://www.googleapis.com/auth/analytics.readonly
- https://www.googleapis.com/auth/webmasters.readonly
- https://www.googleapis.com/auth/adsense.readonly

GA4는 해당 속성의 열람 권한과 실제 사이트 태그 설정이 별도로 필요합니다. Search Console은 도메인 소유권 확인과 사이트맵 제출이 필요하며, AdSense는 사이트 승인 및 실제 광고 단위 생성이 필요합니다. 보고서 API를 연결하는 것만으로 검색 색인·광고 승인·공개 분석 태그 설치가 완료되지는 않습니다.

## 관리자에서 확인

인증 정보가 준비되면 연결 상태는 준비됨으로 바뀝니다. 기간을 선택하고 실제 보고서를 조회했을 때만 연결 확인으로 표시합니다. 권한 부족·토큰 만료·API 오류는 한글 오류로 표시하고, 원격 응답의 인증 정보는 반환하지 않습니다.

보고서 조회 경로는 관리자 인증이 필요한 /api/admin/integrations/google/report 입니다. service는 ga4, search-console, adsense 중 하나이며 start와 end는 YYYY-MM-DD입니다. 최대 조회 기간은 양 끝 날짜를 포함해 401일입니다.

관리자의 통계·수익 → 검색·유입 분석에서 Google 검색어, 유입 페이지, 클릭, 노출, 클릭률과 평균 순위를 직접 조회합니다. 화면의 기간과 글 ID 필터를 적용하며, 검색어 표는 Search Console의 미국 태평양 날짜 기준을 표시합니다. 전체 등 긴 기간은 최대 401일로 조정하고 실제 조회 날짜를 안내합니다. 사이트에서 수집한 방문 통계는 한국 날짜 기준을 유지합니다.

검색어 조회는 `service=search-console&view=keywords`로 요청하며 Google에 query/page 차원으로 집계를 요청합니다. 선택적 `page`는 이 사이트의 HTTPS 페이지 주소만 허용하고 Google의 정확한 page 필터에 전달합니다. 검색어 또는 유입 페이지 검색과 50행 단위 페이지 이동을 지원합니다. 상위 25,000행 제한 도달 시 안내를 표시합니다. 검색어는 방문자 식별 정보와 연결하지 않습니다. Google 인증이 없으면 연결 안내를, Google이 행을 반환하지 않으면 데이터 없음 상태를 표시합니다.

GA4 사용자·세션 지표는 여러 차원의 행을 단순히 합산하면 중복될 수 있습니다. Search Console은 익명화된 검색어와 상위 행 제한 때문에 합계가 전체 실적과 다를 수 있습니다. AdSense는 youngskylark.com에 해당하는 추정 수익을 KRW로 요청하며 정산액과 다를 수 있습니다. 서비스별 시간대와 데이터 지연을 고려하세요.

## 광고 활성화

관리자 광고 설정에는 실제 게시자 ID와 상단·중간·하단·사이드바 광고 단위 ID를 사용합니다. 승인되지 않은 계정 ID나 예시 ID를 넣지 않습니다. 광고 승인과 해당 지역에 필요한 Google 인증 동의 메시지를 설정한 뒤 활성화합니다. 관리자와 비공개 미리보기에는 광고를 표시하지 않습니다.

공식 문서: [GA4 보고서](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport), [Search Console 실적](https://developers.google.com/webmaster-tools/v1/searchanalytics/query), [AdSense 보고서](https://developers.google.com/adsense/management/reference/rest/v2/accounts.reports/generate), [Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).


## YoungSkylark Search Console 구성

사이트 속성은 `sc-domain:youngskylark.com`입니다. 전용 Google Cloud 프로젝트는 `youngskylark-search`이며 Google Search Console API를 사용합니다. OAuth 앱은 `YoungSkylark Search Analytics`, 웹 클라이언트는 `YoungSkylark Search Console`이고 권한은 `webmasters.readonly`입니다. OAuth 앱의 프로덕션 게시 상태를 유지합니다.

Cloudflare Pages의 `youngskylark.com` 프로덕션에는 `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GSC_REFRESH_TOKEN`을 암호화된 비밀로, `GSC_SITE_URL`을 사이트 속성 텍스트로 설정합니다. 변수 변경은 다음 배포부터 적용됩니다. 실제 ID, 비밀, 토큰은 이 문서에 기록하지 않습니다.
