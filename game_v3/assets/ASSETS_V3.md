# V3 에셋 (2D 탑다운 픽셀)

모든 이미지는 potato-gpu `generate_image` (FLUX.2 klein)로 생성했고, 상업 게임 그림은 참조하지 않았다.
원본(512px, 흰 배경)은 서버 `~/claude-gpu-mcp/out/20261212/` 에 `v3_*`, `v3p_*`, `v3t_*` 이름으로 있다.

## 후처리
`tools/pixelate.ps1 -Jobs <파일>` — 흰 배경을 가장자리부터 채워 지우고, 인물 범위로 자른 뒤,
지정한 폭(W) 또는 높이(H)로 박스 축소, 알파 50% 기준, 색 12단계 포스터화.
배경 지우기가 안 되는 그림(owner, xbow_side, gallows)은 먼저 `remove_bg`를 거쳤다.

## 공통 프롬프트 접미사
- 캐릭터: `chibi 16-bit top-down RPG sprite, ... somber dark fantasy, muted ashen palette, thick black outline, plain solid white background, centered, full body, no shadow, no text`
- 소품/건물: `classic 16-bit JRPG ... seen straight from the front and slightly above, orthographic, not isometric, not rotated, muted ashen palette, simple flat shading with clear highlights, thick black outline, plain solid white background, centered, no shadow, no text`
  (처음 뽑은 건물은 쿼터뷰로 기울어 나와서, 정면 시점으로 다시 뽑았다: `v3p_*2`, seed 451~470)
- 타일: `seamless tileable texture, top-down` (48px, 24px 타일 4칸으로 나눠 씀)

## 목록 (game_v3/assets/img)
| 폴더 | 파일 | 원본 | 크기 기준 |
|---|---|---|---|
| spr | hero_down / hero_up / hero_side | v3_hero_down_c / v3_hero_up / v3_hero_side | H32 |
| spr | bandit, cultist, xbow, messenger, owner, elder, villager_m, villager_f, innkeeper (+ `_side`) | v3_<이름>(_side) | H32 |
| spr | smith H33, gateknight(+_side) H38, kid_boy H23, kid_girl H22 | | |
| spr | cultist_kneel, gateknight_kneel, owner_kneel, messenger_kneel, messenger_dead | v3_<이름> | H24~28 / W36 |
| spr | dog(정면 H26) / dog_side W30, bear(정면 H38) / bear_side / bear_down W50 | | |
| prop | house_a, house_b, inn, smithy (W72), hut, gallows, ruinwall, kiln, cart, altar, sarcophagus, well | v3p_<이름>2 | |
| prop | tree_dead, pine, bush, rubble, grave, barrel, crate, campfire, pillar, angel, brazier, signpost, pedestal, herb, scroll, bones, shield, sword | v3p_<이름>(2) | |
| tile | dirt, cobble, grass, slab, forest, tomb, wall_stone, wall_tomb | v3t_<이름> | W48 |

CG(cg/), BGM(bgm/), 효과음(sfx/)은 v1 것을 그대로 쓴다. 대화 목소리는 WebAudio로 합성한 짧은 사각파 음(engine.js `blip`).

## 추가 (재의 제단·강)
| 폴더 | 파일 | 원본(seed) |
|---|---|---|
| spr | fisher (H30), fisher_drown (W30) | v3_fisher (501), v3_fisher_drown (502) |
| tile | water (W48) | v3t_water (503) |
| prop | reeds (H30), menhir (H40) | v3p_reeds (504), v3p_menhir2 (515) |
| cg | wake.png (340×255, 의식장에서 깨어나는 장면) | v3_cg_wake2 (516), dpxl LoRA |

## WP-12 캐릭터 프레임 (2026-12-13, 이미지 담당 2 — 스테이징만, 게임 연결은 WP-13)
- 파일: `docs/council/wp/WP-12/stage/spr/` 388장(30 캐릭터·이야기 자세, `<sprite>_<down|side|up>_<idle0|idle1|walk0-2|wind|strike|hit>`, `_dead`, `hero_roll0-2`, `hero_down_summon`), 옛 이름 사본 `stage/legacy/` 67장, 마스터 팔레트 `stage/master64.png`(60색 사용).
- 생성: FLUX.2 klein 512², ref = 이 파일 위 표의 V3 원본(`out/20261212/v3_*`), 서버 `out/20261213/g12_*`. seed 1201–1219(주인공), 1231–1241(뒷모습 대기), 1301–1417(사람 적·보스 117장), 1451–1455·1560·1601–1602(다시 뽑기), 1501–1553(짐승·NPC 옆·아이 걷기). 생성 196회. 전체 seed·프롬프트 `docs/council/wp/WP-12/handoff/files.tsv`.
- 후처리: `docs/council/wp/WP-12/tools/v3px.py`(배경 지움 → 자름 → pixelize와 같은 BOX·MEDIANCUT 23색 → 마스터 잠금 → 프레임 톤 잠금 → 1px 외곽선 #140f12 → 주인공 림), `capered.py`(주인공 망토 피빨강), `regionfix.py`(D-195 C1–C3), `assemble.py`(캐릭터별 같은 캔버스·발 기준점). 작업 목록 `tools/*_jobs.tsv`.
- 넘김: `docs/council/wp/WP-12/handoff/README.md`·`frames.json`. 검수 D-193(1회차 FAIL) → D-195(2회차 조건부 PASS, C1–C3).

## WP-22 마무리: 컷신 wake·reveal·end_a를 D-140판으로 (2026-12-13, 이미지 담당 2)
- V3 `cg/wake·reveal·end_a.png` = V1 D-140 최종 PNG(md5 wake 1eb5ad99·reveal 20e65464·end_a 656f428a, D-199) → BOX 1/3 축소 340×255, 48색(중앙값 분할 42 + 채도 높은 칸에서 강조색 6, 디더 없음), RGB. 스크립트 `backup_trap2/WP-22/v3cg.py`. 옛 파일 `backup_trap2/WP-22/cg_old_v3/`.
- V2 `assets/cg/wake·reveal·end_a.jpg` = 같은 V1 PNG를 16:9로 자름(y 103–677, 원 중심 54% 유지, 세 장 같은 창) → 1024×576 LANCZOS, JPEG 품질 90·4:2:0. 옛 파일 `backup_trap2/WP-22/cg_old/`.
