# GitHub Pages 배포

현재 앱은 브라우저 저장 방식이므로 GitHub Pages만으로 동작합니다. Render 서비스, 디스크, 환경 변수, 비밀키를 설정하지 않아도 됩니다.

## 저장소 설정

1. https://github.com/sxyeonn/advent-calendar/settings/pages 를 엽니다.
2. **Build and deployment → Source → Deploy from a branch**를 선택합니다.
3. Branch는 **main**, 폴더는 **/(root)**를 선택하고 저장합니다.
4. Actions 탭에서 **pages build and deployment** 실행이 완료될 때까지 기다립니다.
5. https://sxyeonn.github.io/advent-calendar/ 를 엽니다.

이미 main 루트로 Pages를 켜둔 경우 새 커밋을 푸시하면 자동으로 다시 배포됩니다. 변경이 안 보이면 배포 완료 후 새로고침하세요.

## 변경 사항 업로드

```sh
git push origin main
```

서버가 필요 없으므로 CSS·JavaScript·이미지 경로는 모두 저장소 하위 주소에서 작동하는 상대 경로를 사용합니다. 선물 링크도 같은 주소의 `#gift/…/calendar`로 열리므로 별도 `/gift` 서버 경로나 404 리디렉션이 필요 없습니다.

## 배포 후 확인

1. 인트로가 기본 글자만 보이는 화면이 아닌 실제 디자인으로 나타나는지 확인합니다.
2. 두 사람 이름만 입력해서 25개의 쿠폰을 만듭니다.
3. 쿠폰이나 편지를 편집하고 새로고침해 내용이 유지되는지 확인합니다.
4. 미리보기가 열리는지 확인한 뒤 작성 화면으로 돌아와 선물 보내기를 누릅니다. 링크와 복사 버튼이 보이는지 확인하고, 복사한 링크를 시크릿 창 또는 다른 기기에서 엽니다.
5. 오늘까지 열린 쿠폰을 열고 사용 표시를 한 뒤 같은 브라우저에서 새로고침해 기록이 유지되는지 확인합니다.
6. 쿠폰 PNG 다운로드를 확인합니다.

브라우저 저장을 차단했거나 저장 공간이 부족하면 오류를 표시합니다. 시크릿 창의 기록은 창을 닫으면 사라질 수 있습니다.

참고: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
