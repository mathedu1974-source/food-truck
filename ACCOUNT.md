# 공통 계정 모듈 사용법

`account.js` 하나로 모든 게임이 같은 아이디를 씁니다. 저장소는 Firebase(인증 + Firestore)이고 게임 서버에는 아무것도 저장하지 않습니다.

- 서버 주소(CONFIG)는 `account.js` 맨 위 한 곳에만 있습니다. 비어 있으면 `BGAccount.on`이 `false`이고 계정 기능만 꺼집니다. 이때 로그인 단추를 숨기세요.
- 같은 도메인 안에서는 한 번 로그인하면 모든 게임에서 통합니다. 도메인이 다르면(github.io와 onrender.com) 같은 아이디로 각각 로그인합니다.
- 아이디·비밀번호 방식을 REST로 호출하므로 Firebase의 승인된 도메인 목록에 주소를 추가하지 않아도 됩니다. API 키에 웹사이트 제한을 걸었다면 그 목록에는 추가해야 합니다.

## 게임에서 쓰기

```html
<script src="../account.js"></script>
<script>
const ACC = BGAccount.open({
  game: 'saboteur',            // food-truck, gang-of-dice, saboteur, fog-harbour-night, minivilles, poker, blackjack, yutnori, catan, seotda, gostop, cake-cut
  notify: s => toast(s),       // 짧은 안내 문구
  onchange: () => drawHome(),  // 로그인, 로그아웃, 전적 변경 때. 여기서 화면을 다시 그림
  guest: () => null,           // 로그인 없이 기기에 쌓은 기록 {games, wins, money, hist}. 이 게임을 계정으로 처음 열 때 옮김 (생략 가능)
  onsignup: () => {},          // 기기 기록을 계정으로 옮긴 뒤. 여기서 기기 기록을 비움 (생략 가능)
  onhall: () => {}             // 명예의 전당 기록이 올라가거나 갱신된 때 (생략 가능)
});
</script>
```

| 호출 | 하는 일 |
|---|---|
| `ACC.user` | `{uid, id}` 또는 `null` |
| `ACC.data` | `{name, look, games, wins, money, hist, pending, inHall}` 또는 `null` |
| `ACC.wait` | 아직 저장하지 못한 기록이 있을 때 보여 줄 문구. 없으면 빈 문자열 |
| `ACC.dialog('up' \| 'in' \| 'me')` | 계정 만들기, 로그인, 내 계정 창 |
| `ACC.record({gid, win, rank, players, humans})` | 끝난 판 한 번 기록. `gid`는 판마다 다른 문자열(40자 이하)이며 방의 모든 사람이 같은 값을 써도 됨 |
| `ACC.setProfile({name, look})` | 이름과 꾸미기 저장. `look`은 게임이 정하는 작은 객체(JSON 300자 이하) |
| `ACC.profile` | `{nick, photo}` 또는 `null`. `photo`는 160×160 JPEG data URL이나 빈 문자열 |
| `ACC.saveProfile({nick, photo})` | 별명과 사진 저장. 바꿀 것만 넘김. `photo`에는 고른 `File`을 그대로 넘기고, `''`는 사진 지우기 |
| `ACC.profileOf(uid)` | 다른 사람의 `{nick, photo}` 또는 `null` |
| `BGAccount.badges(game, 기록)` | 뱃지 목록 `[{id, title, desc, got, now, goal}]`. 기록이 없으면 `null`을 넘김 |
| `ACC.ranking()` | `{games, points, me}`. 판 수 순위와 승점 순위를 각각 100명까지. 한 줄은 `{uid, me, nick, photo, games, wins, points, by}` (로그인 없이 가능) |
| `BGAccount.weights` | 게임별 1승당 승점 |
| `ACC.hall()` | 명예의 전당 목록 `[{uid, me, name, wins, money, look}]` (로그인 없이 가능) |
| `ACC.inHall(uid)` | 그 사람이 명예의 전당에 있으면 기록, 아니면 `null` |
| `ACC.errText(e)` | 오류를 한국어 문구로 |

- 별명은 20자까지이며 모든 게임의 기본 이름이 됩니다. 이모지는 보통 2자로 셉니다(자바스크립트의 `length`와 같음). 이름을 자를 때는 `BGAccount.cutName(이름)`을 쓰세요. 게임 안에서 이름을 바꾸면 그 게임에만 적용되고, 별명을 바꾸면 다시 별명을 따릅니다.
- 승점은 가중치 × (사람 상대 수 × 4 + AI 상대 수) ÷ 4이고, 사람 상대가 없으면 0입니다. `humans`는 나와 중간에 나간 사람을 포함한 사람 수입니다. 넘기지 않으면 `window.hubHumans()`를 쓰고, 그것도 없으면 사람 한 명을 이긴 것으로 봅니다.
- `money`는 푸드트럭 전용입니다. 다른 게임은 넘겨도 0으로 저장됩니다.
- 명예의 전당 조건은 1등 10회 이상이며, 푸드트럭은 누적 1000원 이상도 인정합니다. 바꾸려면 `account.js`와 `firestore.rules`의 `qual`을 함께 고칩니다.
- `name`과 `look`은 다른 이용자가 쓴 값이므로 화면에 넣을 때 이스케이프하고 값을 검사하세요.
- 로그인하지 않은 사람의 판은 `record`가 기록하지 않습니다.

## 허브 첫 화면에서 쓰기

`game` 없이 `BGAccount.open({notify, onchange})`로 열고 `await ACC.allRecords()`를 부르면 `{ 'food-truck': {title, name, games, wins, money, hist, inHall, badges}, ... }`가 옵니다. 해 본 적 없는 게임은 빠집니다. 한 게임의 명예의 전당은 `ACC.hall('saboteur')`입니다.

## 알아 둘 한계

- 결과는 각자의 브라우저가 올립니다. 규칙이 한 판에 1승, 300원, 1분에 한 판까지로 막지만 조작을 완전히 막지는 못합니다.
- 1분 안에 연달아 끝난 판은 기기에 보관했다가 차례로 올립니다.
- 게임을 새로 추가하면 `account.js`의 `GAMES`에 이름을, `WEIGHTS`에 1승당 승점(1~10)을 넣습니다. 이름이 영문 소문자·숫자·하이픈 2~30자면 규칙은 다시 게시하지 않아도 됩니다.
