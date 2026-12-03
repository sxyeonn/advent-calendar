# advent-calendar 배포하기

이 앱은 Node.js 서버와 SQLite를 사용합니다. **Render의 Node Web Service + 영구 디스크**로 배포할 수 있습니다. 영구 디스크는 유료 서비스에 연결해야 하므로 비용이 발생합니다. 무료 임시 디스크로 운영하면 재시작·재배포 때 쿠폰북과 사진을 잃을 수 있습니다.

## 1. GitHub 연결

1. https://dashboard.render.com 에 가입하거나 로그인합니다.
2. **New → Web Service**를 선택합니다.
3. GitHub를 연결하고 `sxyeonn/advent-calendar` 저장소를 선택합니다.

## 2. 서비스 설정

| 항목 | 값 |
| --- | --- |
| Name | `advent-calendar` (이미 사용 중이면 다른 이름 가능) |
| Branch | `main` |
| Language | `Node` |
| Root Directory | 비워 두기 |
| Build Command | `npm install --ignore-scripts` |
| Start Command | `npm start` |
| Instance Type | 영구 디스크를 연결할 수 있는 유료 인스턴스 |
| Health Check Path | `/api/config` |

Node.js 버전은 저장소의 `.node-version`에서 지정합니다. 프런트엔드 빌드나 별도 패키지 설치는 필요하지 않습니다.

## 3. 영구 디스크

서비스 생성 화면의 **Advanced → Add Disk** 또는 서비스의 **Disks**에서 다음과 같이 추가합니다.

- Mount Path: `/var/data`
- Size: 처음에는 1GB (사진 사용량에 따라 늘리기)

앱은 단일 서버로 운영합니다. 쿠폰북, 사진, 세션 데이터는 이 디스크에 저장됩니다. 소스 저장소에 데이터베이스를 올리지 않습니다.

## 4. 환경 변수

**Environment**에 아래 값을 설정합니다. `PORT`는 Render가 제공하므로 따로 지정하지 않습니다.

| Key | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `DATA_DIR` | `/var/data` |
| `APP_ORIGIN` | Render가 할당한 실제 HTTPS 주소. 예: `https://advent-calendar-xxxx.onrender.com` (끝 `/` 제외) |
| `SHARE_ENCRYPTION_KEY` | 아래 명령으로 생성한 64자리 16진수 |

컴퓨터 터미널에서 한 번 실행하세요.

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

출력된 값을 `SHARE_ENCRYPTION_KEY`에 넣고 안전하게 보관하세요. 이 값은 저장소나 작업 기록에 적지 않으며, 이후 재배포 때도 유지해야 기존 선물 링크를 계속 복원할 수 있습니다.

`APP_ORIGIN`은 서비스 생성 후 표시되는 실제 주소로 설정하세요. 주소를 생성 전에 알 수 없다면 서비스 생성 뒤 Environment에서 바로 수정하고 재배포합니다. HTTPS 주소와 암호화 키가 없으면 운영 서버는 시작하지 않습니다.

## 5. 배포하고 확인하기

1. **Deploy Web Service**를 누릅니다. 설정을 나중에 변경했다면 **Save, rebuild, and deploy** 또는 **Manual Deploy → Deploy latest commit**을 실행합니다.
2. 배포가 완료되면 Render 서비스 주소를 엽니다.
3. 이름만 입력해 새 쿠폰북을 만듭니다.
4. 쿠폰을 수정하고 새로고침해 내용이 유지되는지 확인합니다.
5. 선물을 확정하고 링크를 시크릿 창에서 열어 받는 화면을 확인합니다. 실제 선물은 한국 시간으로 해당 날짜가 되어야 열립니다.
6. 재배포 후에도 기존 쿠폰북과 선물 링크가 유지되는지 확인합니다.

연결된 `main` 브랜치로 코드를 푸시하면 Render 자동 배포를 사용할 수 있습니다. DB와 암호화 키는 함께 백업하세요. 디스크가 연결된 서비스는 재배포 중 잠시 중단될 수 있습니다.

카카오 공유는 별도 Kakao 개발자 설정이 필요합니다. 준비 전에는 선물 링크를 복사해서 전달하면 됩니다.

## 공식 참고 문서

- Node 서비스: https://render.com/docs/deploy-node-express-app
- 영구 디스크·유료 조건: https://render.com/docs/disks
- Node 버전 설정: https://render.com/docs/node-version
- 환경 변수: https://render.com/docs/configure-environment-variables

현재 배포 안내와 설정만 준비한 상태이며, Render 계정 연결·유료 인스턴스 생성·실제 배포는 수행하지 않았습니다.
