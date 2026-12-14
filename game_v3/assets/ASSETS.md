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

## 추가: 흰 늑대·도끼 산적 두목·창병 (2026-12-12)
| 파일 | 원본(seed) | 후처리 |
|---|---|---|
| `spr/wolf.png` (29×42), `spr/wolf_side.png` (58×46) | `v3_wolf_front.png` (921), `v3_wolf_side.png` (922). `ref_images`: V3 곰 원본(`v3_bear_front`/`v3_bear`) + V1 `g_chr_wolf.png` | 흰 털이라 bria-rmbg(`*_nobg`)로 배경 제거 → `tools/pixelate.ps1` (H42 / W58) |
| `spr/axechief.png` (28×38), `spr/axechief_side.png` (25×38) | `v3_axechief2.png` (927), `v3_axechief2_side.png` (928). `ref_images`: `v3_bandit`/`v3_bandit_side` + V1 `g_chr_axechief2.png` (손잡이 하나 위에 좌우 대칭 초승달 날이 달린 양날도끼) | `tools/pixelate.ps1` (H38). 처음 뽑은 923/924는 양 끝에 날이 달린 잘못된 도끼라 버렸다 |
| `spr/spearman.png` (17×35), `spr/spearman_side.png` (36×32) | `v3_spearman.png` (925), `v3_spearman_side.png` (926). `ref_images`: `v3_bandit`/`v3_bandit_side` + V1 `g_chr_spearman.png` | `tools/pixelate.ps1` (H35 / H32) |
- 옆모습은 다른 `_side` 그림처럼 오른쪽을 본다.

## 추가: 땅속 무덤·마녀·해골·광화문 (2026-12-12)
모두 potato-gpu FLUX.2 klein → `pixelize`(지정 너비·색 수, 필요하면 `remove_bg`) → 로컬에서 투명 여백 크롭. 소품은 `<lora:dpxl:0.6>`(계단·산·타일 제외). 원본은 서버 `~/claude-gpu-mcp/out/20261212/`.

| 파일 (크기) | 원본 (seed) | 후처리 |
|---|---|---|
| `spr/witch.png` (37×39) | `v3_witch` (1101), ref `v3_cultist` | pixelize 44w 24색 remove_bg |
| `spr/witch_side.png` (37×39) | `v3_witch_side` (1102) | pixelize 44w |
| `spr/witch_kneel.png` (33×34) | `v3_witch_kneel` (1103) | pixelize 40w |
| `spr/skeleton.png` (27×32) | `v3_skeleton2` (1105), ref `v3_bandit` — 1104는 너무 누래서 버림 | pixelize 39w |
| `spr/skeleton_side.png` (30×32) | `v3_skeleton_side` (1106), ref skeleton2 | pixelize 39w |
| `tile/crypt.png`, `tile/wall_earth.png` (48×48) | `v3t_crypt` (1110), `v3t_wall_earth` (1111) | pixelize 48w 16색 |
| `prop/stairdown.png` (68×70) | `v3p_stairdown2` (1121) — 1120은 계단이 안 보여 버림 | pixelize 92w 24색 remove_bg |
| `prop/torch.png` (8×23), `prop/roots.png` (30×30), `prop/rock.png` (31×38) | `v3p_torch` (1122), `v3p_roots` (1123), `v3p_rock` (1124) | pixelize 28w/34w/46w 16색 |
| `prop/gwanghwamun.png` (191×107) | `v3p_gwh_ref1` (1160), ref 사진 `gwh_1900` + `gwh_today` (아래) | pixelize 200w 48색 remove_bg. 배경 제거가 왼쪽 담장 회벽을 지워서 오른쪽 담장을 좌우 반전해 덮음 |
| `prop/haechi.png` (34×48) | `v3p_haechi_ref` (1161) → `_ref2` (1162, 귀가 뾰족해 개처럼 보임) → `_ref3` (1163, 귀를 지우고 뿔 하나로 편집), ref 사진 `haechi_1900` | pixelize 44w 16색 remove_bg |
| `prop/gwana.png` (87×38) | `v3p_gwana_ref` (1164), ref 사진 `gimje_dongheon` → 회벽이 배경과 함께 지워져 초록 배경으로 다시 칠한 `v3p_gwana_ref_g` (1165) | pixelize 96w 24색 remove_bg |
| `prop/torchstand.png` (9×35) | `v3p_torchstand` (1166) | pixelize 20w 16색 remove_bg |
| `prop/gw_bugaksan.png` (240×105) | `v3p_bugaksan` (1167) | pixelize 240w 32색 (배경 유지) |

- 버린 광화문 시안: 1130~1135(아치 수·지붕 겹·석축 오류, 가로등·현대 광장 포함), 1150~1152(참조 사진 없이 만든 조선식 시안). 첫 버전에 쓰던 `haetae`/`lamppost`/`gw_mountains`/`tile/plaza`는 현대 요소라 빼고 `backup_trap2/v3_followup/retired_assets/`로 옮겼다.
- 참조 사진(그대로 쓰지 않고 `ref_images`로만 줘서 게임 그림체로 다시 그림). 로컬 사본은 scratchpad `refs_v3/`, 서버 `claude-gpu-mcp/in/v3ref_*`:
  - `gwh_1900.jpg` — https://commons.wikimedia.org/wiki/File:Entree_du_Palais_Imperial_Coreen_ca_1900.jpg (Public domain)
  - `gwh_today.jpg` — https://commons.wikimedia.org/wiki/File:Gwanghwamun_is_the_main_gate_to_the_south_of_Gyeongbokgung_Palace_Cropped.jpg (CC BY-SA 4.0)
  - `haechi_1900.jpg` — https://commons.wikimedia.org/wiki/File:Stone_dog,_guardian_of_palace_against_fire,_Korea_c.1900.jpg (Public domain)
  - `gimje_dongheon.jpg` — https://commons.wikimedia.org/wiki/File:Gimje_Dongheon_and_Nae-a.jpg (CC BY-SA 3.0)

## 분위기 연출 (2026-12-12)
- 새 그림·소리 파일 없음. 조명(디더링 계단식 빛 웅덩이), 색보정, 비네트, 재·비·낙엽·반딧불·불티·포자·꽃잎 입자는 모두 `src/mood.js` 코드로 그린다. 보스 등장 효과음은 기존 `door`·`clang`을 낮은 속도로 겹쳐 쓴다.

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

## D-218 결말 B 배경음 타악기 제거 (2026-12-14, 오디오 담당)
- `bgm/end_b.mp3`만 교체(V3 전용. V1·V2는 D-211 동결이라 그대로). 원본은 `backup_trap2/D-218/end_b.orig.mp3`.
- 분리 우선 시도: 서버에 demucs 등 음원 분리 모델이 없어 librosa HPSS(중앙값 필터)로 시험 → 넓은 대역 타격음은 빠졌지만 30~150Hz 저음 북(음정 있는 쿵 소리)이 33회 남아 탈락.
- 다시 생성: ACE-Step 1.5, seed 21802, C minor, bpm 50, 60초. caption `requiem lament, sustained choir aahs, soft french horns and trombones holding long chords, low drone, desolate and grieving, very slow, ambient, free time, no percussion, no drums, no beat`. 후보 3개 중 과도음이 가장 적은 2번 채택(서버 `~/claude-gpu-mcp/out/20261214/d218_endb_regen2.wav`).
- 후처리: 20Hz 고역 통과·DC 제거, 마지막 소리 뒤 0.5초 남기고 자름(끝 0.5초 페이드), -2.6dB, 리미터, 44.1kHz 192kbps(end_a·end_c와 같음).
- 측정(전→후): I -18.2→-18.2 LUFS(end_a·end_c -18.2), TP -3.4→-4.0 dBTP, LRA 5.9→7.1, DC 0.0017→0.000004, 앞 무음 0초, 길이 60.0→55.7초. 과도음(30-150/150-800/800-4000Hz) 37/55/46 → 24/3/5, 박 주기성 0.33@1.07초 → 0.09~0.17(박 없음).
- 반복: 엔진이 -50dB 이하 꼬리를 건너뛰고 마지막 1.5초를 시작과 등전력 교차. 교차 직전 -25.4dB → 시작 -22.4dB, 시작·끝 화성 유사도 0.90.

## D-222 제작 로고 「Genius 숯」 (이미지 담당, 2026-12-14)
- 파일: `img/ui/logo_genius_sut.png` 176x105 (V3 논리 화면 320x240에 1배로 놓음; 한지 쪽지 + 1px 짙은 외곽선 `#100a0d`, 색 7개). 원본·변형: `docs/council/wp/D-221/out/` (`logo_large.png` 2204x1251 한지 바탕 README용, `logo_transparent.png` 투명, `logo_v3_pixel.png`, 쪽지 없는 먹만 `logo_v3_pixel_ink.png` 164x93 — 밝은 바탕 전용, 검은 화면에선 안 보임).
- 글자는 전부 글꼴로 그림(AI 생성 글자 없음): 「숯」 **East Sea Dokdo** (YoonDesign, SIL OFL 1.1), 「Genius」 **Kaushan Script** (Pablo Impallari·Igino Marini, SIL OFL 1.1), 낙관 시안의 새김 글자 **Nanum Brush Script** (NHN, SIL OFL 1.1). 모두 Google Fonts 공식 저장소(github.com/google/fonts `ofl/`)에서 받음. 글꼴·OFL 원문: `docs/council/wp/D-221/fonts/`.
- 효과(절차적, seed 2214): 거친 가장자리(노이즈 임계), 획 방향 마른 붓 틈(가장자리만), 옅은 먹 번짐 후광; 먹색 `#1c1b1c`/마른 먹 `#4d4f4f`, 「숯」 마지막 획 끝 불씨 점 `#ff8a2a`+심 `#ffd27a`(게임 코드의 불씨색). 픽셀판은 박스 축소 후 색 분류(마스터 팔레트 `#1c1b1c #4d4f4f #d0c3b3 #c8c2b4 #100a0d` + 게임 불씨 2색).
- 스크립트: `docs/council/wp/D-221/make_logo.py`, `make_pixel.py` (서버 `~/claude-gpu-mcp/in/council/D-221/`, `~/audio-gen/tts-venv/bin/python`).
- 협의회 선택: 시안 C(한 줄, 낙관 없음). 근거: 작은 크기(28px 높이)에서 글자가 가장 크게 읽힘, 따뜻한 색은 불씨 하나만(낙관은 작게 하면 붉은 네모로 뭉쳐 불씨와 다툼). 검은 V3 화면에서 먹이 사라지므로 픽셀판은 한지 쪽지 위. 콘택트 시트 `docs/council/wp/D-221/out/contact_r3.png`.

## D-219 오프닝·결말 내레이션 음성 (2026-12-14, 오디오 담당)
- 새 파일 32개 `voice/story_open_*`(9) `story_enda_*`(9) `story_endb_*`(6) `story_endc_*`(8, 기존 `story_endc_sprout`는 그대로). V3만. 나그네 줄은 기존 `story_wanderer_demonking`·`story_wanderer_awakens`를 그대로 씀(다시 깨어남 때도 같은 파일).
- 목소리(협의회 SND·LORE 기준으로 캐스팅): 주인공 내레이터. Qwen3-TTS 디자인 후보 3개(seed 71·72·73) 중 `d219_cast_a`(seed 71) 채택 — voice "A young man in his late twenties, smooth deep baritone, quiet and introspective first-person narrator, close to the microphone, slightly dazed and distant, slow unhurried pace, clear articulation, neutral English accent". F0 중앙 107Hz(우두머리·나그네 93Hz, 숯 157~183Hz, 해설=40대 여성과 구별), 실존 인물 흉내 없음. 모든 줄은 이 테이크를 ref로 복제(seed 1) — 장면별 톤 ref는 화자가 흔들려 쓰지 않고 한 목소리로 통일.
- 후처리: AU-5 `sndnorm.py` I −19, HP 80Hz, 끝 여백 0.1초, mono CBR 128k. 실측 I −19.2~−19.6, TP −2.7~−7.1 dBTP, DC < 0.0001.
- 받아쓰기(Whisper large-v3-turbo): 32/32 통과(WER 0, grey→gray 2줄만). 화자 유사도: 내레이터 평균 0.455 / 우두머리 평균 0.045(1초짜리 `endb_nolight`만 근소하게 역전, 짧아서 생긴 측정 잡음으로 봄).
- 대응표(한국어 줄 → 파일, 영어 대사): `docs/council/wp/D-219/map.tsv`. 증거 `docs/council/wp/D-219/r1/`(asr_n, meas, norm, sim_*, d219_sheet.png). 원본 테이크 서버 `~/claude-gpu-mcp/out/20261214/d219_n_<1..32>.wav`.
- 협의회 결정(일관성): 결말 C 마지막 줄도 내레이터 A로 `story_endc_sprout_n.mp3` 추가(같은 영어 대사, 복제 seed 1). 기존 `story_endc_sprout.mp3`는 남겨 둠. map.tsv에 같은 한국어 줄로 새 행 추가 — 코드 레인은 _n 쪽을 연결.

## D-224 ④ 스튜디오 아이콘·소셜 카드 (이미지 담당, 2026-12-14)
- 글자는 글꼴(OFL East Sea Dokdo 「숯」, Kaushan Script 영문)로만, AI 생성 없음. 스크립트 `docs/council/wp/D-224/make_icons.py`(`make_logo.py` D-222 재사용), seed 2241, 서버 `~/claude-gpu-mcp/in/council/D-224/`.
- 협의회(ART) 선택: **먹 타일 + 한지색 글자 + 불씨 점**(#ff8a2a / 심 #ffd27a). 한지 타일은 16px에서 불씨가 묻혀 탈락. 먹 타일은 어두운 탭에서도 보이게 은은한 테두리(#4a403a).
- 16/32/48은 512에서 굵게(팽창) 그린 뒤 축소, 16·32는 마른 붓 틈 없음. 앱 아이콘은 붓 질감 유지. maskable-512는 글자 72% 축소, 안전 원(반지름 40%) 밖 내용 0px.
- 소셜 1280x640: ashen = V3 `cg/title.png` 정수 x2 nearest(680x510); amigos = test_02 `남미_분위기.png` 게임 화면 일부(HUD·안내 글 영역 잘라냄, 원본 안 바꿈); studio = 로고(한지색 재채색) + 불씨 빛.
- 놓은 곳: `C:/Users/USER/Desktop/games/publish/icons/`(전체), `game_v3/`(favicon-32.png·favicon.ico·apple-touch-icon-180.png; index.html 연결은 오케스트레이터). 근거 `wp/D-224/stage/compare_r2.png`·`proof_r4.png`·`social_r4.png`.

## D-225 스튜디오 로고 「Gamjas」 (이미지 담당, 2026-12-14)
- 글자는 글꼴만: Kaushan Script(OFL) 「Gamjas」, 비교안 C의 「감자」는 East Sea Dokdo(OFL). AI 글자 없음. OFL 사본을 `publish/icons/gamjas/`에 같이 둠.
- 감자 표시: 붓 감자 덩어리(극좌표 노이즈 윤곽 + D-222 `brushify` 가장자리), 빛 왼쪽 위. 색: 몸 #d29648, 밝은 면 #f2c976, 그늘 #935c2e, 눈 #5a371c. 불씨(#ff8a2a) 대신 금빛 흙색이라 Genius 숯과 같은 계열이면서 구별됨.
- 비교 3안(`wp/D-225/stage/logo_compare_r1·r2.png`): A 감자가 j의 점, B 감자가 s 끝 마침점(숯 불씨 자리), C B + 작은 「감자」. 협의회(ART/LORE 자리, 응답 없어 이미지 담당 대리 판단) **A 선택**: 감자가 글자의 일부라 위트가 있고 140px 폭에서도 보임, B는 Genius 숯 로고와 너무 같은 구조, C는 작은 크기에서 한글이 뭉개짐.
- 아이콘 3안(`icon_compare_r1·r2.png`, `icon_big_r*.png`): G+감자 / 감자 안에 먹색 G / 감+감자. **P(감자 타일 + 먹색 G) 선택**: 16px에서 유일하게 형태가 읽힘. 16/32는 굵게, 눈·마른 붓 틈 없음.
- 스크립트 `docs/council/wp/D-225/make_gamjas.py` (`compare`/`build`, D-221 `make_logo.py`·D-224 `make_icons.py` 재사용), seed 2251, 서버 `~/claude-gpu-mcp/in/council/D-225/`. maskable 안전 원 밖 내용 0px. 파비콘 색 수 16:202 / 32:511 / 48:719(반투명 가장자리 포함).
- 놓은 곳 `C:/Users/USER/Desktop/games/publish/icons/gamjas/`: logo_gamjas.png(먹 바탕 2502x1154), logo_gamjas_paper.png(한지 바탕), logo_gamjas_transparent.png(한지색 글자, 어두운 사이트용), logo_gamjas_transparent_ink.png(먹 글자, 밝은 바탕용), favicon-16/32/48.png, favicon.ico, apple-touch-icon-180.png, icon-192.png, icon-512.png, maskable-512.png, social_gamjas.png(1280x640). 근거 `wp/D-225/stage/proof_final.png`.

## D-226 크레딧 음악 (오디오 담당, 2026-12-14)
- `bgm/credits.mp3` (새 파일, V3만): ACE-Step 1.5, seed 226, 72초 생성 → 69.80초, 66 BPM, D 단조 → 끝 D 장 화음. 첼로·현·무언 합창, 타악기 없음(결말 B도 0초부터). −18.3 LUFS-I, TP −6.0 dBTP, DC 0, 44.1 kHz 2ch 192k. MD5 a6d865b7480a947e14f494113ba34988. 후보 5개 비교·측정은 `docs/council/wp/D-226/music.md`. 스테이징 `gw_event/assets/bgm/credits*.{wav,mp3}`.

## D-227 사운드 로고 (오디오 담당, 2026-12-14)
- `sfx/logo_gamjas.mp3` 2.00 s: Qwen3-TTS 여성 밝은 노래 「Gaaam-jas!」(voice 디자인, seed 227) + MOSS 차임(gamjas_chime_2, seed 228) 0.85 s부터. 단기 최대 −16.3 LUFS, TP −2.8. MD5 dc6ee8e9…
- `sfx/logo_genius_sut.mp3` 1.05 s: MOSS 붓 휙(brush_swish_b_2, seed 301) + 불씨 톡(ember_pop_2, seed 228) 0.43 s. 순간 최대 −15.9 LUFS, TP −1.4. MD5 17bc1cad…
- 둘 다 44.1 kHz 2ch 192k, publish/sounds/에도 같은 파일. 후보·측정 `docs/council/wp/D-227/sound.md`.
- `sfx/intro_gamjas.mp3` (D-228) 3.35 s: 150 BPM 금관·합창 베드(ACE-Step seed 228) + 팀파니 8분·16분 가속(MOSS) + 롤 + 2800 ms 히트(금관·합창 + D-227 「Gam-jas!」 목소리 2.4배속) + 2900 ms 차임. −16.2 LUFS-I, TP −4.0. MD5 c3c7e07e…. 기록 `docs/council/wp/D-228/intro_audio.md`.
- D-233 (2026-12-14): `sfx/logo_gamjas.mp3`·`sfx/intro_gamjas.mp3` 낮은 남성 합창으로 교체(Qwen3-TTS deep bass seed 2331 겹 4개, F0 86–128 Hz, 홀 잔향; 히트 2800 ms 그대로). 새 `sfx/swing_3.mp3`(MOSS seed 235, M −16.6), `sfx/hero_eff_hurt_3.mp3`(AU-3 주인공 목소리 설계 seed 2601 「Agh!」, M −18.2). 원본 `backup_trap2/council_D-233/`. 기록 `docs/council/wp/D-233/audio.md`.
