# 계약서 비교 & 법률 자문 앱

## 배포 방법 (코딩 없이 20분 완성)

---

### STEP 1 — GitHub에 올리기

1. https://github.com 접속 → 회원가입 (없으면)
2. 우측 상단 **+** → **New repository** 클릭
3. Repository name: `contract-analyzer` 입력
4. **Create repository** 클릭
5. **uploading an existing file** 링크 클릭
6. 이 폴더 안의 **모든 파일**을 드래그해서 업로드
   - 폴더 구조 그대로 유지해야 함:
     ```
     contract-analyzer/
     ├── index.html
     ├── package.json
     ├── vite.config.js
     └── src/
         ├── main.jsx
         └── App.jsx
     ```
7. **Commit changes** 클릭

---

### STEP 2 — Vercel에 배포하기

1. https://vercel.com 접속 → **Sign up with GitHub** 으로 가입
2. **Add New Project** 클릭
3. GitHub에서 `contract-analyzer` 저장소 선택 → **Import**
4. Framework Preset: **Vite** 선택 (자동 감지될 수 있음)
5. **Environment Variables** 섹션 클릭 후:
   - Name: `VITE_ANTHROPIC_API_KEY`
   - Value: `sk-ant-...` (본인의 Anthropic API 키 입력)
6. **Deploy** 클릭
7. 2~3분 후 `https://contract-analyzer-xxx.vercel.app` 주소 생성!

---

### STEP 3 — Anthropic API 키 발급 (없는 경우)

1. https://console.anthropic.com 접속
2. 회원가입 → **API Keys** 메뉴
3. **Create Key** → 키 복사
4. 위 STEP 2의 5번에 붙여넣기

---

### 팀원과 공유

- Vercel 주소를 팀원에게 공유하면 바로 사용 가능
- 별도 설치 불필요, 브라우저만 있으면 OK
- 무료 플랜으로 월 100GB 트래픽 제공 (팀 5명 이하 충분)

---

### 주의사항

- API 키는 절대 코드에 직접 넣지 말 것 (Vercel 환경변수로만 관리)
- Anthropic API는 사용량만큼 과금됨 (계약서 1건 분석 약 $0.01~0.03)
