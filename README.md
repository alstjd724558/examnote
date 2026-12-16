# 시험노트 AI

대학교 시험기간 정리본·문제은행 앱입니다. 과목을 고르고 수업 자료를 올리면 정리본(PDF 받기, 개념별 모아보기, 헷갈리는 포인트)과 퀴즈 문제은행(객관식 즉시 채점, 서술형 AI 채점)이 한꺼번에 만들어집니다. 화면은 자료·정리본·문제은행 세 개입니다.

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
- `docs/mockup.html` — 처음 고른 UI 목업 (A안+B안)
- `docs/mockup-v2.html` — 단순화 목업 (탭 세 개 + 정리본 PDF + 퀴즈)
- `static/css/palette.css` — 색표. 이 밖의 색은 쓰지 않습니다.

## 테스트

```bash
python -m unittest discover -s tests
node tests/js/local_backend.test.mjs
```
