# 시험노트 AI

대학교 시험기간 정리본·문제은행 앱입니다. 수업 PDF와 강의 녹음, 교수 강조 포인트를 넣으면 개념별 정리본과 난이도별 문제은행을 만듭니다.

## 쓰는 법

- **휴대폰**: 웹버전 링크를 열고 홈 화면에 추가하거나, 안드로이드 APK를 설치합니다.
- **컴퓨터**: `실행하기.bat`을 실행합니다. 휴대폰과 같이 쓰려면 `실행하기_모바일.bat`을 실행합니다.
- AI 생성에는 본인의 Google Gemini API 키가 필요합니다. 앱 설정 화면에 넣으십시오. 키는 채팅이나 코드에 적지 마십시오.

자세한 사용법은 `사용법.txt`, 출시와 배포 준비는 `출시준비.txt`를 보십시오.

## 구조

- `static/` — 화면 (모바일 단독 실행 포함)
- `examnote/` — 컴퓨터 서버판 백엔드 모듈
- `mobile/` — Capacitor 안드로이드·아이폰 앱 설정
- `tests/` — 자동 테스트
- `docs/mockup.html` — 고른 UI 목업 (A안+B안)
- `static/css/palette.css` — 색표. 이 밖의 색은 쓰지 않습니다.

## 테스트

```bash
python -m unittest discover -s tests
node tests/js/local_backend.test.mjs
```
