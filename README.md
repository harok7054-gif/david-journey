# 다윗의 여정 v2

세계로교회 대학부 크리스마스 부스 〈영적 황제, 다윗〉의 1인용 동작 게임입니다. 화면 앞에 여러 사람이 있을 때 오른손을 든 참가자 한 명을 골라 세 장면을 진행합니다.

## 바로 실행하기

**행사 Windows PC**에서 [v2 전체 ZIP](https://github.com/harok7054-gif/david-journey/archive/refs/heads/v2.zip)을 모두 풀고 **게임 시작.cmd**를 두 번 클릭하세요. 콘솔을 켜 둔 상태로 Edge 또는 Chrome에서 **웹캠으로 시작**을 누릅니다. 카메라와 17개 관절을 처리하는 YOLOv8n-pose 모델, ONNX Runtime Web, 그림과 효과음 코드가 모두 들어 있습니다. 설치나 모델 훈련 없이 PC 안에서 실행합니다.

**파일 하나로 시연**할 때는 [바로 실행 HTML](portable/david-journey-v2.html)을 내려받아 Edge 또는 Chrome으로 여세요. GitHub에서는 해당 파일의 다운로드 버튼을 사용합니다. 카메라 권한이 제한된 PC에서는 위의 Windows 실행 방식이나 키보드 모드를 사용하세요.

## 부스 진행

1. 참가자 한 명만 오른손을 어깨 위로 들고 왼손은 내립니다. 손목에 금색 원이 보이는 상태를 3초간 유지합니다. 다른 사람도 오른손을 들면 선택을 기다립니다.
2. **말씀 대결**에서 양손을 먼저 내리고 정답 쪽 손을 0.6초 듭니다. 5문제 중 3개 이상을 맞히면 다음 장면으로 넘어갑니다.
3. **사울의 창 피하기**에서 30초 동안 줄무늬 밖으로 움직이고 요나단의 하트를 손으로 받습니다. 10초마다 더 자주, 더 빠르게 날아옵니다.
4. **언약궤 축제**에서 오른편 다윗의 시범을 따라 왼쪽과 오른쪽으로 골반, 무릎, 옆걸음, 디스코 동작을 합니다. 8박을 채우면 완주합니다.

**F**는 전체 화면, **P**는 진행자 메뉴입니다. 다른 사람이 끼어들어 추적이 불분명하면 시간을 멈춥니다. 원래 참가자가 자기 자리에 돌아와 안내에 따라 오른손을 다시 듭니다. 필요하면 진행자 메뉴에서 **참가자 다시 선택**이나 **키보드로 이어가기**를 누릅니다.

## 버전과 개발

| 버전 | 소스와 실행본 | 설명 |
| --- | --- | --- |
| v1 | [원본 브랜치](https://github.com/harok7054-gif/david-journey/tree/v1) · [ZIP](https://github.com/harok7054-gif/david-journey/archive/refs/heads/v1.zip) | 중앙 1인 보정, 기존 3단계와 HTML 생성 도구 |
| v2 | [v2 브랜치](https://github.com/harok7054-gif/david-journey/tree/v2) · [ZIP](https://github.com/harok7054-gif/david-journey/archive/refs/heads/v2.zip) | 3초 참가자 고정, 단계별 난이도, 시범 안무와 앉은 모드 |

- [실행 안내와 조작법](게임%20사용%20안내.md) · [v1 기획과 구현](docs/v1.md) · [v2 구현과 시험 기록](docs/v2.md)
- 루트의 `index.html`과 ES 모듈이 게임 원본입니다. 로컬 서버는 `127.0.0.1:8766`에 열립니다. 종료하려면 콘솔 창을 닫습니다. 표준 정적 서버에서 실행할 때 웹캠은 localhost 또는 HTTPS에서 허용합니다.
- Node.js 22.7 이상에서 `node --test tests/game.test.mjs`로 규칙과 추적을 검사합니다. 개발용 의존성 설치는 필요 없습니다.
- 단일 파일을 다시 만들 때는 Python 3와 Pillow를 준비하고 저장소 루트에서 `python tools/build-offline.py . portable/david-journey-v2.html`을 실행합니다. 웹캠 처리와 모델을 모두 내장합니다.
- `vendor/`에 YOLO와 ONNX Runtime 실행 파일, 라이선스, 제3자 고지를 보관합니다. 웹캠 영상과 참가자 특징은 게임 실행 중 메모리에서만 처리합니다.
