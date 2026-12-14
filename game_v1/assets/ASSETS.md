# 에셋 목록

모두 potato-gpu(로컬 RTX 3070)에서 생성했다. 원본은 서버 `~/claude-gpu-mcp/out/20261212/`에 `g_*.png`, `bgm_*.wav`, `sfx_*.wav`로 있다.

## 이미지 (`img/`)
| 폴더 | 원본 | 도구 | 후처리 |
|---|---|---|---|
| `spr/` 캐릭터 25종 | `g_chr_*.png` | FLUX.2 klein (자세·뒷모습·둔기·무릎 꿇기는 `ref_images` 편집) | bria-rmbg로 배경 제거 → 알파 기준 크롭 → BOX 축소(높이 16~36px) → 32색 MEDIANCUT → 1px 외곽선 |
| `prop/` 소품 30종 | `g_prop_*.png` | FLUX.2 klein | 위와 같음(너비 10~104px) |
| `tile/` 바닥 6종 + 시든 바닥 3종, 벽 3종 | `g_tex_*.png` | FLUX.2 klein (512² 텍스처) | 64²로 줄이고 20색 → 32×16 쿼터뷰 마름모 4종 / 32×40 벽 블록 3종으로 굽기 |
| `cg/` 컷신 6장 + 벽화 | `g_cg_*.png` | FLUX.2 klein 1024×768 | 340×255, 48색 (벽화는 96×96) |

- 캐릭터 프롬프트 접미사: `, mid 1990s isometric action RPG pixel art character sprite, three-quarter view facing down-left toward the camera, full body, standing, centered, dark desaturated medieval palette, crisp dark outline, plain solid white background, no shadow, no text`
- 소품 프롬프트 접미사: `, isometric view from above at 30 degrees, single object, centered, mid 1990s pixel art game prop, dark desaturated medieval palette, crisp dark outline, plain solid white background, no shadow, no text`
- 처리 스크립트: `tools/process_assets.py` (서버 venv `/fast/ai-models/triposr/venv`에서 실행)

## 음악 (`bgm/`, ACE-Step 1.5, 128kbps mp3, loudnorm -18 LUFS)
title(첼로·허디거디·전쟁 북), village(류트·리코더), dungeon(드론·합창 허밍), forest(뜯는 현·나무 피리), tomb(남성 합창·오르간), boss(전쟁 북·현 오스티나토), truth(여성 합창·첼레스타), end_a(피아노·바람), end_b(합창·금관·드론), end_c(현·하프·합창)

## 효과음 (`sfx/`, MOSS-SoundEffect v2, 96kbps mp3, 앞뒤 무음 제거)
swing, hit, clang, die, hurt, levelup(낮은 종), heal(숨소리·심장), pickup, bolt, roar, whistle, kneel, door, ui

## 추가: 강가의 어부 (2026-12-12)
| 파일 | 원본(seed) | 후처리 |
|---|---|---|
| `spr/fisher.png` (H25) | `g_chr_fisher.png` (601) | `tools/pixelate.ps1` (흰 배경 제거·크롭·축소·12단계 포스터화) |
| `spr/fisher_drown.png` (W22) | `g_chr_fisher_drown.png` (602) | 같음 |
| `prop/reeds.png` (W24) | `g_prop_reeds.png` (603) | 같음 |
| `tile/water.png` (32×16 마름모 4종) | `g_tex_water.png` (604) | 64²로 줄인 텍스처에서 마름모 4종을 잘라 굽기 (scratchpad `bakewater.ps1`) |
| `prop/menhir.png` (H46) | `g_prop_menhir.png` (611) | `tools/pixelate.ps1` |
| `cg/wake.png` | V3의 `v3_cg_wake2.png` (516, dpxl LoRA) | 340×255로 줄임. 이전 그림은 scratchpad `v1_wake_old.png` |

## 추가: 주인공 걷기 2프레임 (2026-12-12)
| 파일 | 원본(seed) | 후처리 |
|---|---|---|
| `spr/hero_{gs,mace,none}{,_back}_walk{L,R}.png` (H32, 12장) | `g_chr_hero_*_walk{L,R}.png` (701–724). 기존 주인공 원본을 `ref_images`로 넣어 "LEFT/RIGHT foot stepping forward" 편집. 둔기 앞모습 R은 대검 R 자세 + 둔기 원본 두 장 참조(718), 맨손은 대검 걷기 그림에서 검을 지워 만들었다 | `tools/pixelate.ps1` |
- 확인용 GIF: `docs/walk/walk_gs_preview.gif`(원본), `docs/walk/walk_all_px.gif`(게임용 픽셀, 6종 L/R) — 서버 PIL로 합성.

## 2026-12-12: 픽셀아트 제거, 원본 해상도 그림으로 교체
픽셀 처리 전 판은 `game_v1_pixel/`에 그대로 있다.

- **처리:** `tools/hires_assets.py` (서버 `/fast/ai-models/triposr/venv`에서 실행). FLUX 원본의 흰 배경을 가장자리부터 채워 지우고(소품은 안쪽의 큰 흰 구멍도 지움) 2px 부드러운 가장자리를 남긴 뒤, 논리 크기의 **4배** 해상도로 LANCZOS 축소한다. manifest의 `w/h`는 논리 크기, `k`는 배율이다. 엔진이 `k`를 읽어 고해상도 그림을 논리 크기로 그린다(`markHires`).
- **바닥·벽:** 같은 텍스처에서 4배 크기(마름모 128×64, 벽 128×160)로 다시 구웠다.
- **컷신:** 원본 1024×768을 1020×765(k=3)로 줄였다. 벽화는 384²이다.
- **주인공 (새 디자인):** 오리지널 다이쇼 시대풍 애니메이션 검사. 재가 갈라진 회색 코트에 불씨 무늬, 새끼줄 허리띠, 흰 각반, 짚신 차림이다.
  - 특정 작품의 캐릭터나 무늬는 따라 하지 않았다. 처음 뽑은 불꽃 밑단 하오리는 기존 작품과 닮아서 버렸다.
  - 5방향(s, se, e, ne, n) × 서기/걷기 L/R. sw, w, nw는 좌우를 뒤집어 쓴다.
  - 원본 이름은 `v1a_hero_*` (seed 818–843). 방향별 기준 그림은 글 프롬프트만으로 같은 seed 818을 써서 만들었다. 걷기 프레임은 그 그림을 `ref_images`로 넣어 편집했다.
  - 옆모습은 걷기 L/R 자세가 거의 같게 나와서, 걷기 R에 서 있는 그림을 쓴다.
- **무기:** `wpn_gs`(대검, seed 851), `wpn_mace`(둔기, seed 852). 위를 향한 그림이다. 잿더미에 꽂힌 검은 `wpn_gs`를 뒤집어 만든다.
- **확인용 GIF:** `docs/walk/hero_8dir_walk.gif`

## 2026-12-12: 숲 나무문, 흰 늑대, 도끼 산적 두목, 창병
처리: FLUX 원본 → `tools/hires_assets.py`의 `cut()`(흰 배경 제거) → 논리 크기의 4배로 LANCZOS 축소 (scratchpad `spr_proc.py`/`gate_proc.py`, 서버 venv에서 실행).
| 파일 | 원본(seed) | 비고 |
|---|---|---|
| `prop/forestgate.png` (72×70) | `g_prop_forestgate.png` (901) | 잠긴 나무 양문, 사슬과 자물쇠. 좌우 반전해서 갈림길 오른쪽 위 출구에 맞췄다 |
| `prop/forestgate_open.png` (72×70) | `g_prop_forestgate_open.png` (902) | 위 그림을 `ref_images`로 넣어 문을 연 그림 |
| `spr/wolf.png` (58×52) | `g_chr_wolf.png` (911) | 흰 전설의 늑대. `g_chr_bear.png`를 참조해 같은 옆모습·화풍 |
| `spr/axechief.png` | `g_chr_axechief2.png` (914) | 양날도끼 산적 두목. `g_chr_bandit.png` 참조. 자루 위 한 머리에 양쪽 초승달 날(사용자 참고 사진대로). 첫 판(912)은 자루 양 끝에 날이 달려 버렸다 |
| `spr/spearman.png` (15×31) | `g_chr_spearman.png` (913) | 교단 창병. `g_chr_cultist.png` 참조 |

## 2026-12-12: 주인공 공격 자세
| 파일 | 원본(seed) | 비고 |
|---|---|---|
| `spr/hero_{s,se,e,ne,n}_raise.png` | `v1a_hero_<dir>_raise` (s 1001, se 1003, e `_raise_1` 1015, ne 1007, n 1009) | 두 팔을 머리 위로 든 내려치기 준비 자세. 방향별 서기 원본을 `ref_images`로 넣고 맨손(무기 없음)으로 편집했다. 검은 게임이 따로 그린다 |
| `spr/hero_{s,se,e,ne,n}_strike.png` | `v1a_hero_<dir>_strike` (s 1002, se `_strike_2` 1024, e `_strike_1` 1016, ne 1008, n `_strike_1` 1030) | 휘두른 뒤 두 주먹을 앞으로 모은 자세 |
처리: `cut()` → 머리끝~발끝 높이를 서기 그림에 맞춰 4배 크기로 축소 (scratchpad `atk_proc.py`). 손 위치는 `actors.js`의 `HAND_PX.raise/strike`에 적었다.
| `spr/hero_{s,se,e,ne,n}_wind{A,B}.png` | 어깨 옆으로 당긴 준비 자세 (A: 오른쪽 어깨, B: 왼쪽 어깨). 원본 `v1a_hero_<dir>_wind*_sw`(seed 1101, 1131–1147, 1152)로 칼을 든 자세를 먼저 뽑고, 같은 그림을 `ref_images`로 넣어 칼만 지웠다(`*_ns`, seed 1121, 1161–1177). s_windA는 s_windB를, n_windB는 n_windA를 좌우 반전했다 | 액션 감독이 다시 설계한 가로베기 준비·마무리 자세. 처리는 scratchpad `wind_proc.py`, 손 위치는 `HAND_PX.windA/windB` |

## 2026-12-12: 땅속 무덤, 마녀 보스, 광화문 앞
처리: 서버 `~/claude-gpu-mcp/in/v1f_proc.py` (`/fast/ai-models/triposr/venv`). 흰 배경을 가장자리부터 지우는 `cut()`에 밝기 기준을 넣었다(밝은 화강암이 많은 광화문·해태·가로등·산은 `thr=226, sat=10`로 흰 배경만 지움). 논리 크기의 4배(산은 2배)로 LANCZOS 축소. 바닥·벽은 `tools/hires_assets.py`와 같은 방식으로 4배 마름모(128×64×4종)·벽 블록(128×160×3종)으로 구웠다. 원본은 서버 `~/claude-gpu-mcp/out/20261212/`.
| 파일 | 원본(seed) | 비고 |
|---|---|---|
| `spr/witch.png` (21×36) | `v1f_witch.png` (1201) | 무덤의 마녀. `g_chr_cultist.png` 참조. 해골 지팡이, 보랏빛 눈 |
| `spr/witch_kneel.png` (17×24) | `v1f_witch_kneel.png` (1202) | 위 그림을 `ref_images`로 넣어 무릎 꿇은 자세 |
| `spr/skeleton.png` (19.5×29) | `v1f_skeleton2.png` (1204) | 해골 병사. 첫 판(1203)은 뼈가 너무 누래서 버렸다 |
| `prop/stairs_down.png` (70×64) | `v1f_stairs_down.png` (1211) | 땅 위의 유일한 무덤 흔적: 풀 덮인 흙더미 속 내려가는 돌계단 |
| `prop/stairs_up.png` (58×61.5) | `v1f_stairs_up.png` (1212) | 흙벽을 깎은 오르막 계단, 위로 희미한 빛 |
| `prop/roots.png` (34×36.5) | `v1f_roots2.png` (1215) | 바닥을 뚫고 나온 뿌리. 첫 판(1213)은 돌판 받침이 붙어 버렸다 |
| `prop/roots_hang.png` (25.5×40) | `v1f_roots_hang.png` (1216) | 천장에서 늘어진 뿌리 (뒷벽 블록 앞면에 걸쳐 그림) |
| `prop/torch.png` (13.25×44) | `v1f_torch.png` (1214) | 쇠 횃대. 불꽃은 게임이 그린다 |
| `tile/crypt.png` | `g_tex_crypt2.png` (1223) | 땅속 바닥(다진 흙·자갈). 첫 판 `g_tex_crypt`(1221)은 뼈·돌판이 반복돼 보여서 버렸다 |
| `tile/wall_earth.png` | `g_tex_wall_earth.png` (1222) | 흙과 바위, 뿌리가 지나는 벽 |
| ~~`prop/gwanghwamun.png` (230×124.5)~~ (아래 조선 판으로 교체) | `v1f_gwanghwamun.png` (1231) | 오리지널 그림: 화강암 석축에 무지개문 셋, 두 겹 기와지붕과 단청. 열린 가운데 문의 흰 배경은 어두운 통로 색으로 채웠다. 두 번째 판(1232)은 지붕이 한 겹이라 버렸다 |
| ~~`prop/haetae.png` (25.5×34)~~ | `v1f_haetae.png` (1233) | 해태 석상 (교체됨) |
| ~~`prop/lamppost.png`~~ (14.75×62) | `v1f_lamppost.png` (1234) | 전통 지붕 모양 등이 달린 쇠 가로등. 불빛은 게임이 덧그린다 (현대풍이라 삭제) |
| ~~`prop/mountains.png`~~ (520×193, k=2) | `v1f_mountains.png` (1235) | 문 뒤의 바위산 배경 (삭제, bugaksan으로 교체) |
| ~~`tile/plaza.png`~~ | `g_tex_plaza2.png` (1238, 밝기 ×0.82) | 광장 화강암 박석. 첫 판(1236)은 원근이 들어가서 버렸다 (현대 광장 느낌이라 삭제) |
| ~~`tile/wall_palace.png`~~ | `g_tex_wall_palace.png` (1237, 밝기 ×0.8) | 궁궐 담장 석축 (삭제, wall_gungjang으로 교체) |

## 2026-12-12 (추가): 광화문 앞을 조선 시대로 다시 그림
사용자 의견("조선시대야")에 따라 `gw` 방의 그림을 모두 새로 만들었다. 가로등·화강암 박석 광장(현대 느낌)은 지웠다. 바꾸기 전 파일: `backup_trap2/v1_followup2/`.
처리: 서버 `~/claude-gpu-mcp/in/v1g_proc.py` (v1f_proc.py의 `cut()`을 그대로 씀, 밝은 화강암이라 thr 226–230). 생성 원본은 `~/claude-gpu-mcp/out/20261212/`.
참고 사진: 아래 위키미디어 공용 사진을 `ref_images`로 넣고 "게임의 손그림 화풍으로 다시 그려라"고 시켰다(사진을 베낀 것이 아님). 받은 파일: scratchpad `refs_v1/`, 서버 `~/claude-gpu-mcp/in/ref_*.jpg`, 잘라 쓴 것 `ref_c_*.png`.

| 참고 사진 | 라이선스 | 쓴 곳 |
|---|---|---|
| https://commons.wikimedia.org/wiki/File:Gwanghwamun_December_2023.jpg | CC0 | 문 모양(석축, 무지개문 셋, 문루), 북악산 윤곽 |
| https://commons.wikimedia.org/wiki/File:Entree_du_Palais_Imperial_Coreen_ca_1900.jpg (1900년경 엽서) | Public domain | 대한제국기 광화문·해치·흙길 확인용(직접 입력은 안 함) |
| https://commons.wikimedia.org/wiki/File:Haetae_statue_in_front_of_Gwanghwamun_in_2026.jpg | CC BY-SA 4.0 | 해치 석상 |
| https://commons.wikimedia.org/wiki/File:Stone_dog,_guardian_of_palace_against_fire,_Korea_c.1900.jpg | Public domain | 해치 확인용(직접 입력은 안 함) |
| https://commons.wikimedia.org/wiki/File:Royal_Guard_at_Gwanghwamun_Gate,_Gyeongbokgung,_Seoul.jpg | CC BY-SA 4.0 | 수문장 옷차림(전립, 철릭) |
| https://commons.wikimedia.org/wiki/File:Bugaksan_and_National_Folk_Museum_of_Korea.jpg | CC BY-SA 4.0 | 받아서 봤지만 쓰지 않음 |
| https://commons.wikimedia.org/wiki/File:Gwanghwamun_is_the_main_gate_to_the_south_of_Gyeongbokgung_Palace.jpg | CC BY-SA 4.0 | 받아서 봤지만 쓰지 않음(현대 빌딩) |

| 파일 (논리 크기) | 원본 (seed) | 내용 |
|---|---|---|
| `prop/gwanghwamun.png` (250×138.25) | `v1g_gate_ref2.png` (1322, 참고 2023 사진) | 다듬은 돌 석축, 홍예문 셋, 두 층 문루, 우진각 기와지붕·흰 용마루·잡상, 붉은 기둥과 단청, 글씨 없는 어두운 현판, 앞의 월대(난간석, 가운데 계단). 참고 없이 만든 1301–1303판은 덜 닮아서 버렸다 |
| `prop/haetae.png`, `prop/haetae_l.png` (34×32.5) | `v1g_haechi_ref4.png` (1334, 참고 2026 해치 사진) | 앉은 해치, 곱슬 갈기, 비늘, 뿔 하나, 연꽃 새김 대좌. `_l`은 좌우 뒤집은 것(양쪽 모두 바깥을 봄). 1311(서양 사자 느낌)·1331(너무 어두움)·1333(코뿔소 뿔)은 버렸다 |
| `prop/gwana.png`, `prop/gwana_l.png` (124×104.75) | `v1g_gwana.png` (1351, 참고 `g_prop_house_a`) | 육조거리 관아: 석축 위 회벽 담장과 기와 담장지붕, 나무 대문, 기와지붕 청사. `_l`은 뒤집은 것 |
| `prop/torchstand.png` (13.75×46) | `v1g_torchstand.png` (1371) | 돌 받침의 나무 장대 횃불(관솔). 불꽃은 게임이 덧그린다 |
| `prop/bugaksan.png` (520×195, k=2) | `v1g_bugak.png` (1361, 참고 2023 사진 윗부분) | 소나무가 박힌 화강암 봉우리 북악산과 저녁 하늘. 위·양옆·아래를 투명하게 흐려 게임 하늘과 섞음 |
| `spr/sumunjang.png`, `spr/sumunjang_r.png` (16.25×36) | `v1g_guard.png` (1341, 참고 수문장 사진 + `g_chr_cultist`) | 수문장: 붉은 전립과 깃털, 철릭, 창. 모자 표식은 글씨 없음 |
| `tile/wall_gungjang.png` | `v1g_tex_gungjang.png` (1381) + `v1g_tex_giwa.png` (1382) | 궁장: 옆면은 아래 화강암, 위 회벽, 맨 위 기와 처마(정면 그림을 옆면에 세로로 펴 붙임), 윗면은 기와 |
| 바닥 | 기존 `tile/dirt` | 다진 흙길(육조거리) |

## 2026-12-12: 분위기·연출 (V1)
| 파일 | 원본 | 내용 |
|---|---|---|
| `sfx/sting.mp3` (3초) | potato-gpu sfx `v1_boss_sting_1.wav` (seed 1, MOSS-SoundEffect; 서버 `~/claude-gpu-mcp/out/20261212/`), 끝 0.8초 페이드, mp3 96k 모노 | 보스 이름판이 뜰 때의 낮은 쿵 소리와 긴 잔향. 보스가 쓰러질 때는 조금 높은 피치로 작게 쓴다. 프롬프트: "single deep cinematic boom impact with low brass stab and long dark reverb tail, dark fantasy boss reveal sting". seed 2는 소리가 얇아 버렸다 |

## 2026-12-13: AU-1 1회차 — 깨진 bolt·pickup 교체 (복구 에이전트 오디오, S2 D-28)
원본은 서버 `~/claude-gpu-mcp/out/20261213/`, 작업 폴더 `~/gwwork/au1/`. 정규화 스크립트 `docs/council/wp/AU-1/r1/sndnorm.py`(20Hz 고역 통과로 DC 제거 → 앞 무음 −45dB 자르고 2ms 남김 → 꼬리 −60dB까지 + 30ms 페이드 → 최대 순간 라우드니스(M, 뒤 0.5초 무음 붙여 잼) 목표로 게인 → 트루 피크 넘으면 소프트 리미트) 후 mp3 VBR q0. V1·V2·V3 세 사본 MD5 같음. 이전 332바이트 파일은 `backup_trap2/council_AU-1/pre/`.

| 파일 | 원본(seed) | 프롬프트 | 분류·목표 | 측정 | 고른 이유 |
|---|---|---|---|---|---|
| `sfx/bolt.mp3` 0.625초 | `au1_bolt_3.wav` (sfx steps 100, seed 3) | a crossbow fires: sharp string twang and wooden stock thunk, then a short arrow bolt whoosh flying away, close, dry outdoor, no reverb | 타격·무기 maxM −14±2 | maxM −14.2 LUFS, TP −1.2 dBTP, DC −0.0003, 앞 무음 3.6ms, 111kb/s | CLAP 「crossbow string twang and arrow whoosh」 0.577(seed 2 0.382, seed 1 0.305). seed 2는 −41 LUFS로 거의 무음 |
| `sfx/pickup.mp3` 0.808초 | `au1_pickup_3.wav` (seed 3) | a hand picks up a steel sword from dirt ground: short metal scrape on soil, a light metallic clink and leather grip grasp, close, quiet, dry | 줍기 maxM −24±2 | maxM −24.0 LUFS, TP −4.8 dBTP, DC 0.0000, 144kb/s | CLAP 「picking up a metal sword from the ground, metal scrape and clink」 0.548(seed 2 0.463, seed 1 0.374) |

## AU-1 2회차 — 본편 효과음 나머지·배경음 3곡 (오디오 담당, 2026-12-13, PASS)
세 버전 같은 파일(MD5 같음). 바꾸기 전 원본: `backup_trap2/council_AU-1/r2/game_v{1,2,3}/`. 새 파일(hit_2·hit_3·swing_2·swing_mace·curse_bolt)은 코드 레인이 SFX 목록·돌려 쓰기에 연결해야 소리가 난다.

| 파일 | 전: 최대 M / TP / DC / 앞 무음 / 꼬리 / kb/s | 후: 최대 M / TP / DC / 앞 무음 / 꼬리 / kb/s | 바뀐 것 |
|---|---|---|---|
| `sfx/hit.mp3` | -23.5 / -1.5 / -0.0016 / 0.0ms / -50 / 110 | -14.3 / -1.4 / -0.0004 / 0.0ms / -78 / 142 | 새 소리: au1_hit_4(대검 금속 타격+살 둔탁), 앞 3ms 페이드 |
| `sfx/hit_2.mp3` | 새 파일 | -15.4 / -1.2 / -0.0001 / 0.1ms / -78 / 153 | au1_hit_1 (돌려 쓰기) |
| `sfx/hit_3.mp3` | 새 파일 | -14.5 / -1.2 / +0.0004 / 2.0ms / -75 / 148 | au1_hit_3 (돌려 쓰기) |
| `sfx/swing.mp3` | -25.5 / -1.9 / -0.0009 / 5.6ms / -45 / 116 | -16.2 / -1.4 / +0.0001 / 2.7ms / -93 / 157 | 새 소리: au1_swing_1 (대검 바람) |
| `sfx/swing_2.mp3` | 새 파일 | -16.4 / -1.6 / +0.0004 / 4.4ms / -100 / 149 | au1_swing_3 (돌려 쓰기) |
| `sfx/swing_mace.mp3` | 새 파일 | -16.5 / -2.0 / +0.0010 / 20.8ms / -81 / 149 | au1_swingmace_1 (철퇴 낮은 바람), 60Hz 고역 통과 |
| `sfx/ui.mp3` | -31.2 / -1.9 / +0.0017 / 0.0ms / -18 / 732 | -26.4 / -5.4 / +0.0000 / 0.0ms / -94 / 182 | 새 소리: au1_ui_3 첫 0.12초(나무 톡 + 작은 쇠 울림), 지수 감쇠 (예전 파일 0.01초) |
| `sfx/curse_bolt.mp3` | 새 파일 | -14.3 / -1.9 / +0.0000 / 2.0ms / -87 / 137 | 새 소리: au1_cursebolt_3 (마녀 저주탄: 끈적한 지글 + 섬뜩한 띠, 150Hz 고역 통과) — bolt(석궁)와 구별(AD-I 조건) |
| `sfx/clang.mp3` | -14.3 / -6.6 / +0.0011 / 55.4ms / -38 / 101 | -14.3 / -6.9 / +0.0000 / 2.8ms / -101 / 136 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `sfx/die.mp3` | -13.0 / -2.1 / +0.0003 / 0.0ms / -13 / 101 | -14.4 / -3.3 / +0.0000 / 0.1ms / -82 / 135 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `sfx/door.mp3` | -13.1 / -5.3 / -0.0010 / 51.0ms / -18 / 99 | -14.5 / -6.7 / +0.0000 / 39.4ms / -91 / 131 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `sfx/heal.mp3` | -19.3 / -1.9 / -0.0033 / 104.2ms / -10 / 107 | -20.5 / -3.1 / -0.0001 / 2.5ms / -74 / 142 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `sfx/kneel.mp3` | -12.9 / -4.2 / -0.0003 / 0.0ms / -43 / 101 | -14.3 / -5.4 / -0.0000 / 0.1ms / -90 / 134 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `sfx/levelup.mp3` | -15.5 / -5.9 / -0.0012 / 5.7ms / -17 / 98 | -16.4 / -6.9 / +0.0000 / 5.7ms / -90 / 131 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `sfx/whistle.mp3` | -15.2 / -12.1 / -0.0003 / 67.5ms / -18 / 101 | -16.4 / -12.3 / -0.0000 / 13.1ms / -89 / 136 | 다시 정규화, DC 제거, 앞 무음 자름, 잘린 꼬리에 지수 페이드 |
| `bgm/title.mp3` | -12.5 / -2.5 / +0.0013 / 38.6ms / -51 / 128 | -11.5 / -1.5 / -0.0000 / 39.5ms / -63 / 192 | I −18.2~−18.3 LUFS로 이득, 4배 오버샘플 리미터, 192k 스테레오 |
| `bgm/end_a.mp3` | -9.9 / -1.9 / +0.0017 / 52.6ms / -51 / 128 | -9.6 / -1.6 / +0.0000 / 53.6ms / -56 / 192 | I −18.2~−18.3 LUFS로 이득, 4배 오버샘플 리미터, 192k 스테레오 |
| `bgm/end_c.mp3` | -11.6 / -2.3 / +0.0010 / 90.7ms / -53 / 128 | -13.2 / -3.6 / +0.0000 / 92.7ms / -67 / 192 | I −18.2~−18.3 LUFS로 이득, 4배 오버샘플 리미터, 192k 스테레오 |
- 생성 seed·프롬프트: 서버 `logs/server.log` 2026-12-13 01:33~01:55(au1_*), cursebolt seed 1101~1103. 스크립트 `docs/council/wp/AU-1/r2/au1r2.sh`, 시트 `au1_r2_sheet.png`.

## WP-01 V1 프레임 생성 방식 실험 (이미지 담당, 2026-12-13) — 스테이징만, 게임에 연결 안 함
- 승인(D-102, D-97): `docs/council/wp/WP-01/stage/r3/hero_e_walk0-5.png` (HL3c_hero c1 d1 p1 c2 d2 p2, x4, 138×169, 바닥 행 168), `villager_f_f_walk0-3.png` (NL_vilf c1 p1 c2 p2, x4, 124×149, 바닥 행 148). 시험용(연결 금지): `hero_e_runtest0-1.png`.
- 원본(FLUX.2 klein 4B, 512×768, steps 4, cfg 1, 참조 = 앵커 + 색 퍼펫): 주인공 c1 s333(퍼펫 `pose3/cpose_hero_e_c1w.png`), d1 s312, c2 s314, d2 s315(`pose2/`), p1 s103, p2 s106(방식 B, 1회차). 마을 여자 c1 s501, p1 s502(방식 B), c2·p2 = 다리 색조 맞바꿈 합성(생성 0).
- 후처리: `tools/proc_r2.py` — 흰 배경 제거, 600 공간 정규화, 색 잠금(부위 바탕·그늘을 앵커 Lab로, 2회; 잠금 전 ΔE >15면 다시 뽑기), 다리 맞바꿈(`leg_swap`).
- 위상표·지지 발 표: `stage/r3/phase_table.tsv` (D-104). seed·프롬프트 전부: `stage/seeds.tsv`, `stage/prompts_r2.jsonl`, `stage/prompts_r3.txt`. 판정 `review_r1~r3.md`.

## AU-3 1회차 — 종별 울음·사람 숨/기합·발소리 (오디오 담당, 2026-12-13, PASS)
새 파일 48개 + `step.mp3`(=step_dirt_1, V1·V3 SFX 목록의 404 해결) + `hurt.mp3` 교체(주인공 짧은 아픔 「Ngh」, 원본 `backup_trap2/council_AU-3/`). 세 버전 `assets/sfx/` MD5 같음. 연결은 코드 레인(WP-03 주인공·WP-04 NPC·WP-05 짐승·WP-06 마녀·WP-08 익수자). 모노 CBR 128k, 끝 지수 페이드.
- 짐승·사람(두목·마녀·익수자)·쓰러짐: MOSS-SoundEffect v2, 후보 3~4개, CLAP(`clap_r1.tsv`)+시트로 고름. 주인공 숨·기합 13개는 **한 목소리**: Qwen3-TTS 목소리 설계(20대 초 남자, 낮고 지친 거친 숨소리, seed 2601) 한 번 호출로 전부 — 같은 사람(D-29 연기 지도, BD-08 비명 없음). MOSS 주인공 후보는 비어 있거나 말처럼 들려 버림(`whisper_r1.tsv`).
- 발소리: MOSS 1초 후보에서 한 걸음씩 잘라냄(`stepcut.py`, 앞 5ms·뒤 0.12초 페이드). 풀·흙은 다시 뽑은 stepB 후보 사용.

| 파일 | 길이 | 최대 M | TP | DC | 앞 무음 | 꼬리 | 출처 |
|---|---|---|---|---|---|---|---|
| `sfx/pickup_herb.mp3` | 0.97초 | -24.5 | -1.0 | +0.0000 | 2.0ms | -100 | cand/pickup_herb_1.wav (시작 0초) |
| `sfx/bear_huff.mp3` | 1.43초 | -16.5 | -2.3 | +0.0000 | 19.1ms | -91 | cand/bear_huff_3.wav (시작 0초) |
| `sfx/bear_jawpop.mp3` | 0.87초 | -17.2 | -1.2 | -0.0000 | 0.3ms | -90 | cand/bear_jawpop_3.wav (시작 0초) |
| `sfx/bear_bellow.mp3` | 2.29초 | -12.4 | -4.0 | -0.0000 | 0.6ms | -90 | cand/bear_bellow_1.wav (시작 0초) |
| `sfx/bear_moan.mp3` | 2.06초 | -16.4 | -10.7 | -0.0000 | 30.6ms | -240 | cand/bear_moan_1.wav (시작 0초) |
| `sfx/wolf_growl.mp3` | 1.99초 | -16.5 | -4.8 | -0.0000 | 17.2ms | -240 | cand/wolf_growl_3.wav (시작 0초) |
| `sfx/wolf_snarl.mp3` | 0.70초 | -14.4 | -1.6 | +0.0000 | 4.7ms | -84 | cand/wolf_snarl_2.wav (시작 0.78초) |
| `sfx/wolf_yelp.mp3` | 0.29초 | -16.2 | -4.8 | +0.0000 | 7.8ms | -70 | cand/wolf_yelp_3.wav (시작 0초) |
| `sfx/wolf_howl.mp3` | 3.96초 | -18.5 | -13.7 | +0.0000 | 100.1ms | -240 | cand/wolf_howl_2.wav (시작 0초) |
| `sfx/dog_bark.mp3` | 0.99초 | -14.4 | -3.3 | -0.0000 | 4.0ms | -240 | cand/dog_bark_1.wav (시작 0초) |
| `sfx/dog_snarl.mp3` | 1.48초 | -14.3 | -3.5 | -0.0000 | 15.4ms | -86 | cand/dog_snarl_2.wav (시작 0초) |
| `sfx/dog_whine.mp3` | 1.38초 | -18.4 | -10.3 | -0.0000 | 11.8ms | -87 | cand/dog_whine_3.wav (시작 0초) |
| `sfx/chief_war_cry.mp3` | 1.26초 | -14.4 | -5.4 | -0.0000 | 11.2ms | -240 | cand/chief_war_cry_2.wav (시작 0초) |
| `sfx/chief_grunt.mp3` | 0.47초 | -16.5 | -2.2 | -0.0001 | 2.0ms | -90 | cand/chief_grunt_3.wav (시작 0초) |
| `sfx/witch_shriek.mp3` | 1.95초 | -14.4 | -7.7 | +0.0000 | 55.4ms | -91 | cand/witch_shriek_1.wav (시작 0초) |
| `sfx/witch_chant.mp3` | 3.79초 | -20.4 | -11.1 | +0.0000 | 158.2ms | -240 | cand/witch_chant_1.wav (시작 0초) |
| `sfx/human_fall.mp3` | 1.26초 | -14.7 | -1.8 | +0.0007 | 3.9ms | -76 | cand/human_fall_2.wav (시작 0.2초) |
| `sfx/beast_fall.mp3` | 2.44초 | -12.4 | -5.0 | +0.0000 | 37.2ms | -240 | cand/beast_fall_3.wav (시작 0초) |
| `sfx/fisher_struggle.mp3` | 2.93초 | -16.4 | -3.7 | +0.0000 | 2.2ms | -108 | cand/fisher_struggle_3.wav (시작 0초) |
| `sfx/hero_eff_atk.mp3` | 0.32초 | -16.6 | -1.9 | -0.0003 | 2.0ms | -101 | tts/t1.wav (시작 0초) |
| `sfx/hero_eff_atk_2.mp3` | 0.41초 | -16.5 | -2.3 | +0.0000 | 5.1ms | -240 | tts/t2.wav (시작 0초) |
| `sfx/hero_eff_atk_3.mp3` | 0.60초 | -14.4 | -1.8 | -0.0002 | 2.0ms | -101 | tts/t3.wav (시작 0초) |
| `sfx/hero_eff_roll.mp3` | 0.63초 | -20.2 | -6.6 | -0.0000 | 13.0ms | -116 | tts/t4.wav (시작 0초) |
| `sfx/hero_eff_hurt.mp3` | 0.46초 | -18.3 | -6.1 | -0.0000 | 8.4ms | -114 | tts/t5.wav (시작 0초) |
| `sfx/hero_eff_hurt_2.mp3` | 0.60초 | -18.4 | -5.3 | +0.0000 | 2.0ms | -97 | tts/t6.wav (시작 0초) |
| `sfx/hero_eff_hurt_big.mp3` | 1.73초 | -16.4 | -4.2 | -0.0000 | 2.5ms | -240 | tts/t7.wav (시작 0초) |
| `sfx/hero_eff_cast.mp3` | 2.16초 | -16.3 | -5.9 | -0.0000 | 34.2ms | -240 | tts/t8.wav (시작 0초) |
| `sfx/hero_pickup_breath.mp3` | 0.60초 | -22.5 | -11.1 | -0.0000 | 20.2ms | -99 | tts/t9.wav (시작 0초) |
| `sfx/hero_wake.mp3` | 4.11초 | -18.4 | -7.3 | -0.0000 | 26.8ms | -240 | tts/t10.wav (시작 0초) |
| `sfx/hero_down.mp3` | 2.52초 | -16.5 | -5.1 | +0.0000 | 22.1ms | -240 | tts/t11.wav (시작 0초) |
| `sfx/hero_breath_low.mp3` | 2.85초 | -22.4 | -14.4 | -0.0000 | 62.7ms | -240 | tts/t12.wav (시작 0초) |
| `sfx/hero_breath_post.mp3` | 5.01초 | -22.5 | -9.5 | +0.0000 | 33.7ms | -240 | tts/t13.wav (시작 0초) |
| `sfx/hurt.mp3` | 0.46초 | -18.3 | -6.1 | -0.0000 | 8.4ms | -114 | tts/t5.wav (시작 0초) |
| `sfx/step_dirt_1.mp3` | 0.31초 | -24.5 | -2.0 | +0.0001 | 0.0ms | -89 | stepB_dirt_3.wav t=0.000 |
| `sfx/step_dirt_2.mp3` | 0.29초 | -24.4 | -2.1 | +0.0002 | 2.0ms | -91 | stepB_dirt_3.wav t=0.405 |
| `sfx/step_dirt_3.mp3` | 0.31초 | -24.6 | -1.7 | +0.0001 | 0.3ms | -72 | step_dirt_1.wav t=0.195 |
| `sfx/step_grass_1.mp3` | 0.33초 | -24.6 | -2.2 | +0.0000 | 2.0ms | -90 | stepB_grass_1.wav t=0.060 |
| `sfx/step_grass_2.mp3` | 0.23초 | -24.5 | -2.2 | -0.0006 | 2.4ms | -83 | stepB_grass_2.wav t=0.015 |
| `sfx/step_grass_3.mp3` | 0.37초 | -24.5 | -2.4 | -0.0001 | 2.1ms | -92 | stepB_grass_4.wav t=0.460 |
| `sfx/step_stone_1.mp3` | 0.23초 | -24.6 | -1.9 | -0.0017 | 0.0ms | -75 | step_stone_3.wav t=0.060 |
| `sfx/step_stone_2.mp3` | 0.29초 | -24.4 | -3.0 | -0.0002 | 2.9ms | -87 | step_stone_1.wav t=0.590 |
| `sfx/step_stone_3.mp3` | 0.29초 | -24.6 | -2.6 | -0.0000 | 2.0ms | -87 | step_stone_2.wav t=0.475 |
| `sfx/step_water_1.mp3` | 0.55초 | -24.3 | -8.9 | +0.0000 | 18.4ms | -96 | step_water_2.wav t=0.005 |
| `sfx/step_water_2.mp3` | 0.55초 | -24.4 | -6.4 | -0.0000 | 5.6ms | -96 | step_water_3.wav t=0.000 |
| `sfx/step_water_3.mp3` | 0.55초 | -24.4 | -10.2 | -0.0000 | 20.9ms | -92 | step_water_1.wav t=0.145 |
| `sfx/step_wood_1.mp3` | 0.27초 | -24.4 | -4.2 | +0.0001 | 1.0ms | -94 | step_wood_1.wav t=0.510 |
| `sfx/step_wood_2.mp3` | 0.26초 | -24.5 | -2.7 | -0.0001 | 2.0ms | -90 | step_wood_2.wav t=0.260 |
| `sfx/step_wood_3.mp3` | 0.35초 | -24.6 | -2.4 | +0.0000 | 2.1ms | -80 | step_wood_3.wav t=0.140 |
| `sfx/step.mp3` | step_dirt_1과 같은 파일 | | | | | | V1·V3 `step` 404 해결 |
| `sfx/hurt.mp3` (교체) | 전: 0.32초 M −20.0, TP −1.9, DC −0.0018, 앞 21ms, 꼬리 −41, 117k → 후: hero_eff_hurt와 같은 파일 | | | | | | |
- 증거 `docs/council/wp/AU-3/r1/`: au3_r1_sheetA.png·au3_r1_sheetB.png, meas_r1.tsv, clap_r1.tsv, feat_r1.tsv, whisper_r1.tsv·whisper_final.tsv, picks.tsv·targets.tsv·stepcut.py·build3.py·norm3.sh.

## WP-03 1회차 (2026-12-13, 이미지 담당) — 스테이징만, 게임에 아직 안 넣음
- 위치: `docs/council/wp/WP-03/stage/r1/{new,cand,recut,test}/` (x4 138x180, markHires k=4, 발 = 아래 가운데)
- 도구: potato-gpu FLUX.2 klein 4B (steps 4, cfg 1), ref = 방향 기준 그림(out/20261212 v1a_hero_<dir>_stand/base) + 색 퍼펫. 공격 그림은 칼 쥔 채 생성 → 칼 지우기 편집.
- seed·크기·원본 경로: `docs/council/wp/WP-03/stage/seeds_r1.tsv` (3101~3124, 3131~3155), 프롬프트: `stage/prompts_r1.txt`
- 후처리: `docs/council/wp/WP-03/tools/proc3.py` (색 잠금 2회, ΔE 15 넘으면 잠그지 않음, 서 있는 그림 belt / 굽힌 그림 hair 크기 맞춤)

## 오디오 담당 — 이야기 대사 영어 음성 40줄 (AU-5, 2회차 PASS, 2026-12-13, D-127)
`assets/voice/story_*.mp3` 새 파일 40개, game_v1·v2·v3 MD5 같음(파일만 — 연결은 코드 레인). 모두 Qwen3-TTS 목소리 디자인/복제, 실존 인물·배우 흉내 없음. −19 LUFS-I ±1(실측 −18.8~−20.0), TP ≤ −3.4, CBR 128k, Whisper large-v3-turbo 받아쓰기 WER 0(예외: 「rite→right」 같은 소리, 「beast keeper」 띄어쓰기, 나그네 줄 더듬기 — D-127). 인물: 우두머리=나그네(seed 41 디자인 참조 → 복제), 문지기 기사(42), 짐승지기(43 참조 → 복제), 해설(44), 마녀(seed 4 디자인 참조 → 복제), 교단원(1 → 복제), 대장장이(6, 촌장과 구별되게 다시 디자인 → 복제), 촌장(1 → 복제), 계집아이(2), 사내아이(1). 목소리 묘사·seed는 `docs/council/wp/AU-5/r2/picks.tsv`·서버 로그.

| 파일 | 영어 | 한국어 자막(원문) | 길이 | I | TP |
|---|---|---|---|---|---|
| `story_wanderer_awakens` | The— the Demon King... awakens! | 나그네: 대마왕이 깨어난다…! | 3.17초 | -19.8 | -6.5 |
| `story_gate_wasyou` | ...The one He spoke of... was you. | 문지기 기사: …그분이 말씀하신 자가… / …너였나. | 3.18초 | -19.4 | -4.5 |
| `story_owner_please` | Stop...! Not this one... please. | 짐승지기: 그만…! 이 아이만은… 제발. | 4.45초 | -19.6 | -4.8 |
| `story_leader_wasyou` | ...So it was you, after all. | 우두머리: …역시, 너였구나. | 2.76초 | -19.3 | -7.2 |
| `story_endc_sprout` | Beneath the ashes, a small green sprout pushed through. | 잿더미 아래에서 작은 싹이 돋았다. | 4.17초 | -19.4 | -5.0 |
| `story_wanderer_demonking` | ...The Demon King... | 나그네: …대마왕이… | 1.47초 | -20.0 | -9.1 |
| `story_leader_arrived` | ...So you've come. You who woke beside me at the Altar of Ash. | 우두머리: …왔구나. 재의 제단에서 함께 깨어난 자여. | 4.94초 | -19.5 | -6.9 |
| `story_leader_almost` | Just a little longer... a little longer, and the rite is done. | 우두머리: 조금만, 조금만 더 있으면 의식이 끝난다. | 4.93초 | -19.5 | -6.7 |
| `story_leader_cannot` | I cannot let you in! | 우두머리: 너를 들일 수는 없다! | 1.64초 | -20.0 | -7.9 |
| `story_leader_envoy` | I am an envoy, sent by the Archangel. | 우두머리: 나는 대천사께서 보낸 사자다. | 2.94초 | -19.4 | -7.3 |
| `story_leader_wakehim` | I came down to this land to wake Him once more. | 우두머리: 그분을 다시 깨우러 이 땅에 내려왔지. | 3.01초 | -19.5 | -8.3 |
| `story_leader_knew` | When I opened my eyes beside you at the Altar of Ash... I knew. | 우두머리: 재의 제단에서 너와 함께 눈을 떴을 때… 알았다. | 4.51초 | -19.6 | -6.7 |
| `story_leader_isyou` | The Demon King... is you. | 우두머리: 대마왕은… 너다. | 2.40초 | -19.5 | -9.6 |
| `story_leader_withered` | Every time you swung that blade, the world withered. You saw it. | 우두머리: 네가 칼을 휘두를 때마다 세상이 시들었다. 보았을 테지. | 4.40초 | -19.4 | -5.8 |
| `story_leader_sword` | That sword in your hand... the one that waited for you, thrust into the Altar of Ash. | 우두머리: 네 손의 그 검… 재의 제단에 꽂혀 너를 기다리던 그것. | 6.44초 | -19.5 | -4.3 |
| `story_leader_ruin` | The cursed blade that ruined the world with you, long ago. | 우두머리: 옛날, 너와 함께 세상을 멸망시킨 마검이다. | 3.86초 | -19.6 | -7.3 |
| `story_leader_remembers` | You forgot. The sword did not. That is why it came back to your hand. | 우두머리: 네가 잊어도 검은 잊지 않았다. 그래서 다시 네 손에 돌아온 것이다. | 6.44초 | -19.4 | -6.2 |
| `story_leader_cult` | The cultists were only trying to stop you. | 우두머리: 교단원들은 너를 막으려 했던 것뿐이다. | 3.00초 | -19.4 | -7.8 |
| `story_leader_river_left` | You turned away from a man the river was sweeping off. That is your nature. | 우두머리: 강물에 휩쓸리던 자를 외면했지. 그게 네 본성이다. | 4.87초 | -19.4 | -6.4 |
| `story_leader_river_saved` | You pulled the fisherman out, I hear. ...So even a demon king knows how to reach out a hand. | 우두머리: 어부를 건져 냈다지. …마왕도 손을 뻗을 줄은 아는군. | 5.95초 | -19.5 | -6.1 |
| `story_leader_spare` | Let me live, and I can finish the rite. | 우두머리: 나를 살려 두면, 의식을 마칠 수 있다. | 2.96초 | -19.4 | -8.4 |
| `story_leader_seal` | He will wake... and He will seal you away. | 우두머리: 그분이 깨어나… 너를 봉인할 것이다. | 3.54초 | -19.4 | -8.8 |
| `story_leader_choose` | ...Choose, you who rose from the Altar of Ash. | 우두머리: …선택해라, 재의 제단에서 일어난 자여. | 3.63초 | -19.5 | -7.9 |
| `story_echo_raider` | The raider you spared crawled all the way here, coughing blood, to tell me. That you were coming. | SPARED_ECHO.raider | 6.31초 | -19.5 | -4.5 |
| `story_echo_gate` | The gate knight kept the monastery door to the very end... regretting that he let you pass. | SPARED_ECHO.gate | 5.81초 | -19.5 | -5.0 |
| `story_echo_owner` | The beastkeeper took his bear and hid deep in the forest. Away from the path you walked. | SPARED_ECHO.owner | 5.81초 | -19.4 | -4.4 |
| `story_echo_guard` | The witch of the tomb told me... your eyes are still the eyes of a man. | SPARED_ECHO.guard | 4.97초 | -19.5 | -6.6 |
| `story_owner_innocent` | This one has done nothing wrong... | 짐승지기: 이 아이는 아무 죄도 없어… | 2.04초 | -19.7 | -5.3 |
| `story_owner_thanks` | ...Thank you. Thank you... | 짐승지기: …고마워. 고마워… | 3.35초 | -19.7 | -5.5 |
| `story_owner_dayyouwoke` | The first day this one ever cried in fear... was the day you woke on the Altar of Ash. | 짐승지기: 이 아이가 처음으로 겁에 질려 울었던 날… 네가 재의 제단에서 깨어난 날이었어. | 5.77초 | -19.5 | -4.7 |
| `story_witch_dontgo` | ...Don't go to the Master. Not him... I'm begging you... | 마녀: …우두머리님께는… 가지 마라. 그분만은… 부탁이다… | 5.76초 | -19.4 | -5.3 |
| `story_witch_sleep` | The Master doesn't want to kill you. He wants to put you to sleep. Learn the difference. | 마녀: 우두머리님은 너를 죽이려는 게 아니다. 잠재우려는 거다. 그 차이를 알아 둬라. | 4.94초 | -19.5 | -4.3 |
| `story_cult_withering` | Our order calls that sword the Withering Blade. Where it passes, not a blade of grass is left. | 교단원: 우리 교단은 그 검을 '시드는 칼'이라 부른다. 그것이 지나간 자리엔 풀 한 포기 안 남지. | 5.81초 | -18.8 | -3.4 |
| `story_cult_knownothing` | You who rose from the Altar of Ash. You still know nothing. | 교단원: 재의 제단에서 일어난 자여. 너는… 아직 아무것도 모르는구나. | 3.90초 | -19.7 | -3.9 |
| `story_smith_breathes` | Strike iron with a hammer and it rings. But this one... it breathes. | 대장장이: 망치를 대면 쇠는 울리는 법인데, 이놈은… 숨을 쉬어. | 5.87초 | -19.5 | -3.8 |
| `story_smith_grandfather` | My grandfather used to say... the one who ended the old world carried a black sword. | 대장장이: 우리 할아비가 그랬소. 옛날 세상을 끝장낸 놈은 검은 검 한 자루를 들고 다녔다고. | 5.57초 | -19.6 | -4.0 |
| `story_chief_fields` | ...Ever since you came through, the fields have been drying up. | 촌장: …그대가 다녀간 뒤로 밭이 말라 가오. | 3.78초 | -19.5 | -4.0 |
| `story_chief_coincidence` | Just a coincidence, surely. Yes... surely a coincidence. | 촌장: 우연이겠지요. 암, 우연이고말고. | 4.70초 | -19.5 | -3.5 |
| `story_girl_flowers` | ...They say wherever the monster walks, all the flowers wither. | 계집아이: …괴물이 지나간 자리는 꽃이 다 시든대. | 4.47초 | -19.4 | -6.3 |
| `story_boy_monster` | I'm not playing savior anymore. I'm playing monster. | 사내아이: 이제 구세주 놀이 안 해. 괴물 놀이 해. | 3.95초 | -19.5 | -5.5 |

- SPARED_ECHO 4줄(`story_echo_*`)과 강 분기 2줄(`story_leader_river_left/saved`)은 조건이 맞을 때만. V3 핵심 11줄은 D-127 ③.
- 증거 `docs/council/wp/AU-5/r2/`: final_asr.tsv(+c6_asr.tsv 교단원 다시 정규화분), final_meas.tsv, final_audit.tsv, final_charsim.tsv(인물 일관성: 화자 임베딩), w_sheet.png(나그네 판정), au5_r2_sheetA/B.png, spkemb.py, sndnorm.py. 서버 `~/claude-gpu-mcp/in/council/AU-5/`.

## 오디오 담당 — AU-3 남은 흠: 발소리 두 번 소리 고침 (2026-12-13)
`sfx/step_stone_2`·`step_stone_3`·`step_wood_3`: 뒤꿈치-앞꿈치 두 번 소리 중 센 쪽 하나만 남기고 뒤따르는 소리를 14dB 눌렀다(두 번째 소리가 주 소리보다 16~19dB 작음). 최대 M −24.5~−24.7, TP ≤ −2.1, 앞 무음 ≤ 2.1ms. 세 버전 MD5 같음, 원본 `backup_trap2/council_AU-3/r2/`. 스크립트·파일 `docs/council/wp/AU-3/r2/`(stepfix2.py). 새 후보 선별(stepfix.py)은 MOSS 후보 대부분이 두 번 소리라 쓰지 않음.

## 이미지 담당 — WP-07 V1 컷신 6장 다시 그림 (2026-12-13, 협의회 4회차 PASS, D-138~D-142·D-150·D-154~D-156)
- 납품(스테이징, 아직 연결 전): `docs/council/wp/WP-07/stage/final/{title,wake,reveal,end_a,end_b,end_c}.png` 1020×765 RGB → 같은 이름으로 `game_v1/assets/img/cg/`에 덮어씀(manifest 그대로 w340 h255 k3). 1024×768 원본 `stage/final/src1024/`. mural은 그대로.
- 방법: 레이아웃 꼭두각시(`tools/guide.py`) 참조로 배경 판 생성 → 인물 흰 바탕 셀 생성(주인공 ref = WP-03 key art, 우두머리 ref = `stage/final/lead_a4_final.png`) → remove_bg → D-97 색 잠금(key art 실측 앵커) → 코트 두 단 정리·자리·장면 빛·접지 그림자(`tools/compose_r4.py`, 판 고침 `tools/plates_r4.py`).
- 모델 FLUX.2 klein 4B, 생성 36장. seed·이름·쓰임 전체: `docs/council/wp/WP-07/stage/seeds_r1.tsv`, 프롬프트: `stage/prompts_r1.md`. 채택: 판 s7003(wake)·s7202 편집(title)·s7304(reveal)·s7305(end_a)·s7401(end_b)·s7502(end_c) / 인물 s7601·s7605·s7602·s7604·s7701·s7703·s7802·s7901+s7903·s8101·빛의 손 s8002 / 우두머리 기준 s7104.
- 우두머리 기준 그림(D-139·D-142, WP-04로 넘김): `docs/council/wp/WP-07/stage/final/lead_a4_final.png`(= `r2/lead_a4_final.png`).

## WP-04 V1 마을 사람·이야기 인물 (이미지 담당, 2026-12-13) — 스테이징만, 연결 전
- 확정 73장(D-167): `docs/council/wp/WP-04/stage/r2/` → 넘김 표 `docs/council/wp/WP-04/handoff/files_r2_confirmed.tsv`(게임 이름·매니페스트 w·h·k 4). 인물: villager_m, villager_f, elder, smith, innkeeper, fisher(+fisher_drown), kid_boy(+play_gs·play_mace), kid_girl, messenger(+kneel·dead·cast·zap·beam·staff·hurt). 새 그림은 모두 오른쪽을 봄(B1, 코드 레인이 `FRAMES.faceRight`).
- 도구: FLUX.2 klein 4B(potato-gpu generate_image, 512x768, steps 4, cfg 1) + bria-rmbg 매트 + `docs/council/wp/WP-04/tools/wp04b.py`(잘라내기·색 고정·배율·한 캔버스) + `headpatch.py`(blink/talk/look = f_idle + 머리 상자) + `fixhair.py`.
- 씨앗·프롬프트: `docs/council/wp/WP-04/stage/seeds_r1.tsv`, `seeds_r2.tsv`, `seeds_r3.tsv`, `prompts_r1.txt`, `prompts_r2.txt`. 서버 원본 `out/20261213/wp04_*`, 작업 `in/council/WP-04/`.
- 걷기·달리기(우두머리·아이 둘·어부): 아래 D-175 줄로 바뀜(3회차 진행 중 표시는 지난 기록).
- 걷기·달리기 48장 PASS(D-175, 4회차): `docs/council/wp/WP-04/stage/r4/` (kid_boy·kid_girl·messenger walk0–3, kid_boy·kid_girl·fisher run0–3, f·b 같은 e 옆모습 파일). 넘김 표 `docs/council/wp/WP-04/handoff/files_r4_walkrun.tsv`(64줄 = 48장 + 다시 깐 확정 16장 `stage/r3/repad/`, kid_boy 매니페스트 19→21×33, fisher 26→28×40; fisher_drown은 r2판 그대로). 방식: 옆모습 E 색 꼭두각시 원본 + P-b 「발 모은」 지나감(4551–4553) + 먼 다리 그늘 ×0.80(`tools/legtone3.py`) + 다리 색 idle 맞춤(`tools/fix_r4.py`, 생성 0). 순서: 걷기 c1·p·c2·p, 달리기 c1·f2o·c2o·f1(D-169). 보폭 제안 `FRAMES.cycle` kid_boy 0.70·kid_girl 0.77·messenger 1.26(`review_r4.md`). 생성 누계 177/230. 게임 안 1배속 검수(멈칫·팔 방향·미끄러짐·전령 옷 밝기 번갈음)는 코드 레인 연결 뒤.

## WP-08 + WP-10 V1 미장센 소품 (2026-12-13, 이미지 담당 2, 협의회 D-184·D-185 PASS) — 스테이징만, 게임 연결은 코드 레인
| 파일 | 원본 | 후처리 |
|---|---|---|
| `prop/ms_*.png` 66장 (k=4, 논리 크기 `docs/council/wp/WP-08/handoff/manifest_props.json`) | 서버 `out/20261213/ms08_*.png` (FLUX.2 klein, 768×512·512×512·512×768·1024×512, 4 step). seed·원본 이름 한 줄씩: `docs/council/wp/WP-08/handoff/files.tsv` (8101–8160, 다시 뽑은 것 82xx·83xx, 바닥 그림 8401–8406) | `docs/council/wp/WP-08/tools/process_props.py`: `hires_assets.py`와 같은 `cut()` → 논리 크기×4 LANCZOS → 색 잠금(채도 ≤ 0.42, 붉은 계열 ×0.7, 명도 ≤ 0.86; 상징 색 예외 금빛·연두·등불) → 빛 방향 6장 좌→우 밝기 기울기(D-184). `ms_footprints`·`ms_beast_tracks`는 코드로 그림, `ms_marked_tree`는 `g_prop_tree_dead` + 코드 칼자국(세 줄 + 가로 한 줄). `ms_slab`·`ms_slab_gold_b`는 D-08 거울 짝이라 좌우 반전 |
| `tile/slab_worn.png` (32×16, n=4, k=4) | `tile/slab.png` | 코드: 회색 쪽 0.7·밝기 ×0.80·(+4,+3,0) (D-185) |
- 프롬프트 접미사: `, isometric view from above at 30 degrees, single object, centered, mid 1990s pixel art game prop, dark desaturated medieval palette, soft light from the upper left with shading on the right side, crisp dark outline, plain solid white background, no shadow, no text` (소품별 앞부분은 `docs/council/wp/WP-08/tools/props_r1.tsv`)
- 배치 데이터: `docs/council/wp/WP-08/handoff/placements.json`(188 배치, 21방), 설명 `handoff/README.md`(7절 우선).

## WP-05 V1 일반 적 (이미지 담당, 2026-12-13, D-178·D-183·D-187·D-189 — 그림 조건부 PASS, 코드 레인 연결 대기)
| 파일 | 출처 | 후처리 |
|---|---|---|
| `spr/{bandit,xbow,spearman,cultist,skeleton,owner,cultist_kneel,cultist_bound,owner_kneel}_*.png` 84장 (k=4, 논리 크기 `docs/council/wp/WP-05/handoff/files.tsv`) | 서버 `out/20261213/wp05_*.png` (FLUX.2 klein, 512×768, 4 step, ref = 그 인물 f_idle/c1; 교단원 기준 `out/20261212/wp00r2_cult_a6`). seeds 5101–5624와 프롬프트 `docs/council/wp/WP-05/stage/seeds_r1.tsv`·`prompts_r1.txt` | `tools/wp04b.py`+`wp05lock.py`(자르기·색 잠금 ΔE ≤ 15→≤ 3·배율·캔버스), 걷기 c2 = `legtone3`(먼 다리 ×0.80), 머리 조각 `headpatch.py`, 밝기 손질 `lift.py`·`lift3.py`·`robematch.py`(D-183/187/189), rise 땅 자름 `post2.sh` |
- 생성 161장. bandit_f_wind는 2회차 파일(5609, CA-06 예외 D-189). 넘김 설명 `docs/council/wp/WP-05/handoff/README.md`(faceRight 9 base, cycle, spearHand, 코드 몫 ①–⑦, speaker).

## WP-06 묶음 A 짐승 (이미지 담당, 2026-12-13, D-192·D-200·D-204 — 조건부 PASS, 코드 레인 연결 대기)
| 파일 | 출처 | 후처리 |
|---|---|---|
| `spr/{bear,bear_down,wolf,dog}_*.png` 55장 (k=4, 논리 크기 `docs/council/wp/WP-06/handoff/files_A.tsv`) | 서버 `out/20261213/wp06_{BEAR,WOLF,DOG}_*.png` (FLUX.2 klein, 768×512 등, 4 step, 앵커는 주인공 key art 참조 편집, 프레임은 앵커 참조 + 색 퍼펫). seeds 6001–6413과 프롬프트 `docs/council/wp/WP-06/stage/seeds_A_r1.tsv`·`prompts_A.txt` | `tools/proc6.py`(자르기·색 잠금·배율·캔버스), `leak6.py`·`leakfix6.py`(퍼펫 색 새어 나옴), `topl6.py`(위 빛 ±6), remove_bg 마스크 3장 |
- 생성 83장. 넘김 설명은 `docs/council/wp/WP-06/handoff/README.md`.
