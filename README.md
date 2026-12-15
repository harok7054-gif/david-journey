# 다윗의 여정 v1

세계로교회 대학부 크리스마스 부스 〈영적 황제, 다윗〉의 원래 Windows 실행본입니다. 이 브랜치에는 게임 소스, 삽화, 로컬 추론 모델과 실행 라이브러리가 포함되어 있습니다.

1. [v1 전체 다운로드](https://github.com/harok7054-gif/david-journey/archive/refs/heads/v1.zip)를 풀고 **게임 시작.cmd**를 엽니다.
2. 열린 브라우저에서 **웹캠으로 시작**을 누릅니다. 혼자 중앙에 서서 두 손을 1초간 내리면 시작합니다. 키보드로도 체험할 수 있습니다.
3. **F**는 전체 화면, **P**는 일시정지입니다. 콘솔 창을 닫으면 서버가 종료됩니다.

[조작 및 실행 안내](게임%20사용%20안내.md) · [v1 기획과 구현](docs/v1.md) · [최신 실행본](https://github.com/harok7054-gif/david-journey/tree/main)

기존 단일 HTML 데모 생성 코드는 `tools/build-offline.py`에 있습니다. Python과 Pillow가 있는 환경에서 저장소 루트를 기준으로 `python tools/build-offline.py . journey-v1.html`을 실행합니다.
