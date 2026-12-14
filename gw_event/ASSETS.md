# 광화문 이벤트 에셋 기록

모두 potato-gpu(로컬 RTX 3070)에서 만들었다. 원본은 서버 `/home/potato/claude-gpu-mcp/out/20261212/`에 있고, 작업 파일은 `~/gwwork/`에 있다.
mp3 변환은 서버의 imageio-ffmpeg 바이너리(`/fast/ai-models/triposr/venv/.../ffmpeg-linux-x86_64-v9.0.2`, libmp3lame)로 했다(VBR, 음악 `-q:a 2`, 나머지 `-q:a 3`).
변환 스크립트는 `~/gwwork/conv.sh`, V1 그림 처리는 `~/gwwork/v1proc.py`, V3 정리와 컷 축소는 `~/gwwork/v3proc.py`(서버 venv의 PIL과 scipy).
외부 에셋, 사진, 상업 작품은 참고하지 않았다. 참조 이미지(`ref_images`)는 이 게임의 기존 그림(`game_v1` 주인공 `hero_se_idle`, 수문장 `sumunjang`, `gwanghwamun`)과 이번에 만든 그림만 썼다.

## 음악 (bgm/)

| 파일 | 원본 | 도구와 설정 | 후처리 | 고른 이유 |
|---|---|---|---|---|
| `gw_samulnori.mp3` | `gw_samulnori.wav` (미리 만들어 둔 것) | music, 75초 | mp3 q2 | 그대로 썼다. 75초 내내 고르게 −21dB, 끝 15초는 −17dB로 조금 고조된다 |
| `gw_metal.mp3` | `gw_metal_a.wav` (미리 만들어 둔 후보 A) | music, 90초 | mp3 q2 | **A를 골랐다.** 0~11초가 조용한(−29dB) 기타 리프 독주이고, 11초에 밴드 전체(−16dB)가 들어온다. 「디스토션 기타 리프로 시작」에 딱 맞고, 괴수가 다 솟는 순간을 밴드 진입에 맞출 수 있다. CLAP 검색 「solo distorted electric guitar riff, heavy metal intro」에서 A 0~10초가 1위(0.537)였다. B는 처음부터 꽉 찬 합주라 리프 도입이 없다 |
| `gw_transform.mp3` | `gw_transform_a.wav` | music, caption: *hot-blooded super robot anime transformation fanfare, instrumental, heroic brass section stabs and fanfare melody, overdriven electric guitar power chords, driving rock drum kit with snare fills, orchestral hits, timpani roll build-up, rising tension then triumphant climax, fast and energetic, 1990s anime soundtrack style*, 22초, 160 BPM, D major, seed 101 | 19.6초에서 자르고 19.0초부터 0.6초 페이드아웃, mp3 q2 | 3개 중 CLAP 「heroic brass fanfare with electric guitar and rock drums, triumphant anime theme」 1위(0.513, B 0.409, C 0.427). 18초에 가장 크다(−13dB, 절정) |
| (버림) `gw_transform_b.wav` | seed 202, 150 BPM, E major, 비슷한 설명 | | | 점수 낮음 |
| (버림) `gw_transform_c.wav` | seed 303, A와 같은 설명 | | | 16초에 끝남, 점수 낮음 |
| (안 씀) `gw_metal_b.wav` | | | | 리프 도입 없음 |

## 음성 (voice/)

공통 후처리: 앞뒤 무음 제거(−45dB) + 끝에 0.1초 여백, mp3 q3. 모든 줄을 Whisper로 받아쓰기해서 검수했다.

**주인공 외침**: tts 디자인 모드, English. voice: *A young man in his early 20s, hot-blooded heroic anime protagonist, shouting at the top of his lungs with burning passion and determination, powerful chest voice, slightly raspy from yelling, very intense and dramatic, long drawn-out final word*. seed 11과 27로 각 3문장, 모두 6테이크.

| 테이크 | 문장 | 받아쓰기 | 피크/RMS dB | 판정 |
|---|---|---|---|---|
| s1_1 | Burn to ash... rise as steel! ARMOR... IGNIIITE!!! | "Burn to ash! **Rise of steel!** Armor! Ignite!" (6.9초) | −2.1 / −21.0 | 발음 틀림 |
| s1_2 | Burn to ash, rise as steel! ARMOR, IGNITE!!! | 맞음, 한 덩어리로 이어 읽음(5.8초) | −2.7 / −18.8 | 끊어 외치는 맛 없음 |
| **s1_3 → `gw_hero_shout_alt.mp3`** | Ashes, become my steel! ARMOR... IGNITE!!! | "Ashes! Become my steel! Armor! Ignite!" (4.3초) | −1.8 / −18.5 | 예비로 채택 |
| s2_1 | Burn to ash... rise as steel! ARMOR... IGNIIITE!!! | "...armor ignites!" | −3.5 / −17.9 | 발음 틀림 |
| **s2_2 → `gw_hero_shout.mp3`** | Burn to ash, rise as steel! ARMOR, IGNITE!!! | "Burn to ash! Rise as steel! Armor! Ignite!" (3.9초, 두 구절 사이 0.4초 쉼) | −1.6 / −18.2 | **채택:** 정확, 가장 큰 피크, 구절마다 끊어 외침 |
| s2_3 | Ashes, become my steel! ARMOR... IGNITE!!! | 맞음, 이어 읽음 | −4.2 / −20.6 | 약함 |

**숯(SOOT) AI**: 1~8은 미리 만들어 둔 `gw_ai_1..8.wav`(영국식 건조한 남성 AI)를 검수해서 그대로 썼다. 9~15는 tts 복제 모드(ref_audio `gw_ai_1.wav`, ref_text = 1번 대사, English)로 만들었다.

| 파일 | 원본(seed) | 받아쓰기 결과 |
|---|---|---|
| `gw_ai_1.mp3` | gw_ai_1.wav | "Oh, wonderful. A three-headed, overgrown lizard. Suits online. Try not to die this time, genius." ✔ |
| `gw_ai_2.mp3` | gw_ai_2.wav | ✔ |
| `gw_ai_3.mp3` | gw_ai_3.wav | ✔ |
| `gw_ai_4.mp3` | gw_ai_4.wav | ✔ |
| `gw_ai_5.mp3` | gw_ai_5.wav | ✔ |
| `gw_ai_6.mp3` | gw_ai_6.wav | ✔ |
| `gw_ai_7.mp3` | gw_ai_7.wav | "Energy at 10%..." ✔ |
| `gw_ai_8.mp3` | gw_ai_8.wav | ✔ |
| `gw_ai_9.mp3` | gw_ai_x_1 (seed 1) "Missiles away. Aim for the heads, not the scenery." | ✔ |
| `gw_ai_10.mp3` | gw_ai_x_2 (seed 1) "Half the battery gone already. Fantastic pacing." | ✔ |
| `gw_ai_11.mp3` | gw_ai_y_1 (seed 2) "Big breath incoming! Move it, genius!" | "Big breath incoming. Move it! Genius!" ✔ (첫 시도 gw_ai_x_3은 "incoming move. Genius" 로 붙어 버려서 다시 뽑음) |
| `gw_ai_12.mp3` | gw_ai_x_4 (seed 1) "Are we fighting it, or writing it a poem?" | ✔ |
| `gw_ai_13.mp3` | gw_ai_x_5 (seed 1) "That one's coming out of your wages." | ✔ |
| `gw_ai_14.mp3` | gw_ai_x_6 (seed 1) "Back again? Fine. Try to keep up this time." | ✔ |
| `gw_ai_15.mp3` | gw_ai_y_2 (seed 2) "Hold still. Charging. Do try not to drop me." | ✔ |
| (안 씀) gw_ai_x_7 | "Hand on the wall. Something big. Wake me when it gets interesting." | 숯은 변신 전에는 깨어 있지 않으므로 뺐다 |

## 효과음 (sfx/)

sfx(MOSS-SoundEffect v2), steps 100, 후보마다 seed 1·2(갑주 잠금은 1·2·3). 고를 때는 후보마다 따로 폴더를 만들어 `search_assets`(audio, CLAP)로 설명과 가장 가까운 것을 골랐다. 후처리: 앞 무음 제거(−50dB), 끝 0.3초 페이드아웃, mp3 q3.

| 파일 | 프롬프트 | 길이 | 고른 것(점수) |
|---|---|---|---|
| `gw_handgrab` | a gigantic monster hand slams onto a massive stone wall and grips it, heavy stone cracking and crumbling, roof tiles shattering and falling, deep low boom, outdoor | 3.5 | seed 2 (0.666 vs 0.552) |
| `gw_rumble` | deep continuous earthquake rumble, ground shaking, low frequency roar of the earth, small debris rattling, outdoor | 6 | seed 1 (0.518) |
| `gw_roar_a` | colossal monster roar, very deep guttural bass bellow from a huge beast, long and menacing, echoing across a city | 3.5 | seed 1 (0.568) |
| `gw_roar_b` | giant reptile monster shriek, high piercing screeching roar with a raspy hiss, dragon-like, echoing outdoors | 3 | seed 1 (0.511) |
| `gw_roar_c` | huge monster growl, wet gurgling snarl with rattling throat, a beast snapping its jaws, menacing, outdoor | 3 | seed 2 (0.665) |
| `gw_armor_lock` / `gw_armor_lock2` | heavy steel armor plate slams into place on a body, loud metallic clank followed by a sharp mechanical lock click and short hydraulic hiss | 1.2 | seed 1 (0.375) / seed 2 (0.345) |
| `gw_jet` | jet thruster ignition and powerful continuous rocket boot thrust roar, flying armor suit taking off, whooshing flame | 3 | seed 2 (0.371) |
| `gw_beam` | sci-fi energy beam blast fired from a hand, charging whine then a powerful zapping laser burst, electric crackle | 1.5 | seed 1 (0.360) |
| `gw_missile` | small missile launched from a shoulder pod, quick ignition pop and fast rocket whoosh flying away | 1.5 | seed 1 (0.435) |
| `gw_explosion` | big explosion impact, powerful blast with deep boom and debris, outdoor, short tail | 2 | seed 2 (0.598) |
| `gw_singijeon` | volley of dozens of old gunpowder rocket arrows launching at once from a wooden cart, crackling fuses, hissing fizzing whooshes flying into the sky, fireworks-like | 3.5 | seed 2 (0.514) |
| `gw_singijeon_burst` | rapid series of many small firecracker-like explosions popping in the sky, crackling bursts one after another | 2.5 | seed 2 (0.505) |
| `gw_portal` | magical portal opening, swirling whoosh rising in pitch, shimmering hum and a deep resonant boom, otherworldly | 3 | seed 1 (0.473) |
| `gw_lowenergy` | electronic low energy warning alarm, two-tone urgent beeping from a cockpit computer, clean digital tones | 1.5 | seed 1 (0.502 vs 0.256) |
| `gw_flash` | dramatic transformation flash, bright metallic shing with a rising whoosh and sparkle, anime-style power-up stinger | 2 | seed 2 (0.423) |
| `gw_partfly` | fast whoosh of a heavy metal object flying past through the air, swoosh with metallic ring | 1 | seed 2 (0.269, 둘 다 낮음) |
| `gw_hit` | heavy metal hit, energy blast impact on thick armored scales, crunching thud with sizzle | 1 | seed 1 (0.384) |
| `gw_firebreath` | monster breathes a stream of fire, roaring flamethrower blast, crackling flames whooshing | 2.5 | seed 1 (0.663) |
| `gw_jing` | single deep resonant Korean jing gong strike, long shimmering decay | 3 | seed 2 (0.336) |

## 이미지

공통: generate_image(FLUX.2 klein 4B, steps 4, cfg 1). 스프라이트는 흰 배경으로 뽑고 `remove_bg`(bria) → V1은 알파 경계 상자로 잘라 **논리 크기의 4배**로 LANCZOS 축소(`v1proc.py`). V3는 `pixelize`(지정 너비, 색 수, 디더링 없음) → 작은 떨어진 조각(6px 미만) 지우고 여백을 잘라 냄(`v3proc.py`). 컷은 V1 1020×574(k=3), V3 pixelize 320 폭 48색.

### 확정 디자인
| 원본 | seed | 프롬프트 요점 | 비고 |
|---|---|---|---|
| `gw_armor_design_a` / `_b` | 5101 / 5102 | 조선 비늘 갑옷 + 구름무늬 어깨 + 조선 장수 투구(꼭지 창) + 불씨 눈 틈 + 가슴 불씨 + 무쇠·잿빛·청동·불씨색, 흰 배경 (640×896) | b의 둥근 가슴 발광체는 유명 히어로 갑옷을 떠올리게 해서 버렸다 |
| **`gw_armor_design_c`** | 5103 | b를 참조해 더 기계적인 슈퍼로봇 느낌으로 편집: 겹 어깨갑, 장딴지·등 추진구, 손바닥 분사구, **가슴을 세로 무쇠 화덕 창살(불 칸 4~5)로 교체** | **확정안.** 이후 모든 갑주 그림의 참조 |
| **`gw_monster_a`** | 5301 | colossal original three-headed monster, upper body rising, charred black obsidian scales with glowing molten ember cracks, two huge clawed arms raised, three horned dragon heads (middle largest with fangs, left curled ram horns, right bone-spike frill), pale ash-white eyes, ash smoke, painterly anime game art, white bg (1024×768) | **확정.** 머리 셋이 또렷하다. b(5302)는 머리가 작고 손이 위로 들려 문 뒤 배치에 덜 맞음 |

### V1 (img_v1/)
| 파일 | 원본(seed), 참조 | 처리 |
|---|---|---|
| `gw_armor_idle.png` 15.5×40 | `gw_v1_armor_idle` (5201), ref `hero_se_idle`(V1 주인공) + `gw_armor_design_c`. "drawn in the same painterly anime sprite style, proportions and camera angle as the first image… standing idle, three-quarter view" | remove_bg → 높이 40 |
| `gw_armor_fly.png` 27.5×40 | `gw_v1_armor_fly` (5202), ref idle. "flying in mid-air, body tilted forward, legs trailing, ember jet flames from boot soles and back thrusters" | remove_bg → 높이 40 |
| `gw_armor_beam.png` 34.75×40 | `gw_v1_armor_beam3` (5205), ref fly. "right arm thrust forward in armored gauntlet, palm open, small ember glow, left hand bracing the forearm" | remove_bg → 높이 40. 버린 시안: 5203(빔 섬광이 흰 배경에 번지고 팔이 주황으로 칠해짐), 5204(맨손, 자세 어색) |
| `gw_monster.png` 256×202 | `gw_monster_a` (5301) | remove_bg(연기 대부분이 지워짐) → 폭 256 (원본 해상도 그대로) |
| `gw_hand.png` 90×101 | `gw_hand_c` (5313), ref `gw_hand_a`(5311, 담장을 쥔 손, 괴수 참조). "same monster hand in exactly the same gripping pose… remove the wall" | remove_bg → 폭 90. 펼친 손 5312는 쥐는 동작이 아니라서 안 씀 |
| `gw_sm_kkwaenggwari.png` | `gw_v1_sm_kkwaenggwari` (5401), ref `sumunjang` | 높이 36 |
| `gw_sm_janggu.png` | `gw_v1_sm_janggu3` (5422), ref `sumunjang`. "hourglass-shaped drum, two large round drumheads joined by a thin narrow waist" | 높이 36. 5402(통북 모양), 5412(북을 그대로 베낌)는 장구가 아니라서 버림 |
| `gw_sm_buk.png` | `gw_v1_sm_buk` (5403), ref `sumunjang` | 높이 36 |
| `gw_sm_jing.png` | `gw_v1_sm_jing2` (5414), ref buk | 높이 36. 5404는 채가 줄에 매달려 이상함 |
| `gw_hwacha.png` 44×34 | `gw_v1_hwacha_c` (5503), ref `gw_v1_hwacha_b`(5502). "only TWO large wooden wheels… tilted launcher box full of rocket arrows" | remove_bg → 폭 44. 5501과 5502는 바퀴가 넷이라 버림 |
| `gw_ai_portrait.png` 32×32 | `gw_ai_portrait` (5801). round blackened-steel bronze riveted porthole, glowing ember mechanical eye, half-lidded, bored | remove_bg → 32 |
| `gw_tf1_call.png` | `gw_tf1_call` (5601), ref `hero_se_idle`. 1990s cel anime cut-in, low angle, fist to the sky, shouting, ember fire pillar, radial speed lines | 1024×576 → 1020×574 |
| `gw_tf2_parts.png` | `gw_tf2_parts` (5602), ref design_c. armor pieces flying in toward a glowing silhouette, speed lines | 투구가 가시 여러 개 달린 모양으로 나왔다(0.6초짜리 섬광 컷이라 그냥 씀) |
| `gw_tf2b_parts.png` | `gw_tf2_parts_b` (5612), ref design_c. 꼭지 창 하나 달린 투구를 명시 | 실루엣이 이미 반쯤 갑주. TF2 다음 컷으로 씀 |
| `gw_tf3_gauntlet.png` | `gw_tf3_gauntlet` (5603), ref design_c. gauntlet slamming shut, clamps, sparks | |
| `gw_tf4_eyes.png` | `gw_tf4_eyes` (5604), ref design_c. extreme close-up helmet, visor eyes blazing ember | 눈 위치는 그림 비율 (0.40,0.43), (0.61,0.43) |
| `gw_tf5_pose.png` | `gw_tf5_pose` (5605), ref design_c. heroic wide stance, fist forward, white-orange flash burst, ground cracking | |
| `gw_key1_hand.png` | `gw_key1_hand_b` (5711), ref hand_a. palace wall, hand hooked over the coping | 참고용 컷. 문루가 3층 탑처럼 나와 광화문과 다르다(측면 컷이라 허용). 5701은 손이 허공에 떠 있고 악사들이 기타를 들고 있어서 버림 |
| `gw_key2_monster.png` | `gw_key2_monster_b` (5712), ref `gw_key2_monster`(5702) + `gwanghwamun` | 참고용. 지붕이 한 겹으로 나왔다(두 겹을 요구했지만 실패). 게임 연출은 스프라이트로 하므로 컷으로 쓰려면 다시 뽑는 편이 낫다 |
| `gw_key3_battle.png` | `gw_key3_battle` (5721), ref beam3 + monster_a | 참고용. 괴수 머리가 둘만 보이고 화차 바퀴가 넷, 신기전이 반대로 날아간다. 게임에 쓰지 말 것 |
| `gw_key4_portal.png` | `gw_key4_portal` (5722), ref fly | S7 설명 컷으로 쓸 수 있다 |

### V3 (img_v3/, 픽셀)
| 파일 | 원본(seed) | pixelize |
|---|---|---|
| `gw_armor_idle.png` 18×42 | `gw_v3src_armor_idle` (5901), ref `gw_v1_armor_idle`, V3 접미사 "mid 1990s top-down action RPG pixel art character sprite, front view… crisp thick dark outline" | 30w, 48색, remove_bg. (V1 그림을 바로 14w 24색으로 줄인 첫 시도는 불씨색이 사라져서 버림) |
| `gw_armor_fly.png` 25×40 | `gw_v3src_armor_fly` (5902), ref v3src idle | 28w, 48색, remove_bg |
| `gw_armor_beam.png` 28×38 | `gw_v3src_armor_beam` (5903), ref v3src idle | 35w, 48색, remove_bg |
| `gw_monster.png` 200×158 | V1 `gw_monster` | 200w, 40색 |
| `gw_hand.png` 56×63 | V1 `gw_hand` | 56w, 24색 |
| `gw_sm_kkwaenggwari.png` 20×33 | `gw_v3src_sm_kkwaenggwari` (5911), ref V1 kkwaenggwari, 연두 배경 | 24w, 24색, remove_bg |
| `gw_sm_janggu.png` 20×33 | `gw_v3src_sm_janggu` (5912), ref V1 janggu3 | 24w, 24색, remove_bg |
| `gw_sm_buk.png` 13×32 | `gw_v3src_sm_buk` (5913), ref V1 buk | 24w, 24색, remove_bg |
| `gw_sm_jing.png` 17×32 | `gw_v3src_sm_jing` (5914), ref V1 jing2. 원본에 떠 있는 채 하나는 작은 조각 지우기로 대부분 제거 | 24w, 24색, remove_bg |
| `gw_hwacha.png` 40×27 | `gw_v3src_hwacha` (5915), ref V1 hwacha_c | 46w, 24색, remove_bg |
| `gw_ai_portrait.png` 32×32 | V1 `gw_ai_portrait` | 32w, 24색 (눈 표정이 뭉개짐, 테두리용) |
| `gw_tf*.png`, `gw_key1_hand`, `gw_key2_monster`, `gw_key4_portal` 320×180 | V1 컷 원본 1024×576 | 320w, 48색 |

### 콘셉트 (concept/, JPEG q88)
`gw_armor_design_a/b/c`, `gw_monster_a`, `gw_hand_a`, `gw_key1_hand`(5701, 버린 시안), `gw_key2_monster`(5702), `gw_v3src_armor_idle`.

## 2차 회의 추가 — EV-WA 승리 장면·괴수 죽음·철화 소환 (2026-12-13, 복구 에이전트 에셋 레인)

원본은 서버 `~/claude-gpu-mcp/out/20261213/ewa_*`, 작업 폴더 `~/claude-gpu-mcp/in/council/EV-WA/`(`cand/` 후보, `comp/` 합성, `pre/` 리미터 전처리, `final/` 결과). 스크립트 사본 `docs/council/wp/EV-WA/tools/`. 증거·판정 `docs/council/wp/EV-WA/report.md`, 시트 `r3/ewa_r3_sheet.png`, 측정 `r3/loudness_final.tsv`.
정규화: `sndnorm.py`(AU-1 판에 S 모드·FADE·HP·CBR 추가): 20Hz(음성 60~80Hz) 고역 통과, 앞 무음 제거(−45dB), 분류 목표로 게인(M=최대 순간 0.5초 패드, S=최대 단기 3초 패드), 소프트 리미터 후 평균 제거, 끝 페이드, mp3 **CBR 128k**(SD-13의 96kbps 이상을 숫자로 맞추려고). 배경음은 `bgmnorm.sh`(스테레오 유지, −18 LUFS-I, 4배 오버샘플 리미터).
D-45(핵 없음)로 `gw_core_crack`·`gw_core_hiss`·`gw_core_burst`는 쓰지 않는다(후보만 서버 `cand/core_*`에 남김). D-46으로 사람 음성은 영어, 자막 한국어.

### 효과음 (sfx/)
| 파일 | 원본(seed) / 합성 | 프롬프트 요점 | 고른 이유(CLAP) | 분류·목표 | 측정 | TP dBTP |
|---|---|---|---|---|---|---|
| `gw_stone_scrape` / `_2` / `_3` | `ewa_stone_scrape` seed 1 / 3 / 2 | huge stone claw finger slipping and scraping down an old palace stone wall… | 0.394 / 0.278 / 0.268(4후보 중 상위 3). 꼭짓점이 커서 압축(4:1)+리미터 전처리 | 타격 M −14±2 | −14.4 / −14.4 / −14.9 | −1.2 / −1.7 / −1.7 |
| `gw_body_fall` | seed 3 | colossal heavy body crashing down onto the ground behind a wall… | 0.593 | 큰 사건 M −12 | −12.4 | −4.0 |
| `gw_crowd_cheer` | `ewa_crowd_cheer_r2` seed 13 | a few village men… wordless joyful "waaah!" shout… | 1차 3개는 「Yeah!」 등 영어 단어로 받아써져 다시 뽑음. r2_3 0.416, Whisper 결과가 매번 다른 헛말(말 없는 환호) | 외침 S −16±1 | −16.3 | −4.7 |
| `gw_reward_sting` | `ewa_reward_sting_r2` seed 11 | one deep low bronze temple bell bong… fire embers flaring up | 1차 3개는 종 점수 0.07~0.12로 탈락. r2_1 종 0.424 | 큰 사건 M −12 | −12.6 | −2.1 |
| `cheol_swallow` | seed 3 | four small metal missiles whooshing down and being sucked into a palm… snap click | 0.365(1위 seed 1은 끝이 −9dB로 잘려 있어 꼬리 깨끗한 3) | 타격 M −14 | −14.3 | −2.9 |
| `cheol_impact` / `_2` / `_3` | seed 3 / 1 / 4 | DESIGN_ADD 5.4 프롬프트 그대로 | 0.406 / 0.400 / 0.394 | M −16±2 | −16.5 / −16.4 / −16.2 | ≤ −5.1 |
| `summon_chant` | **합성**: `ewa_lay_choir_3`(0.586) + `ewa_lay_drum_3`(0.502) | 북 한 번 0초 + 합창이 0.30초 동안 부풀어 오름, 1.0초 | 5.4 프롬프트 그대로 뽑은 3개는 0.14~0.19로 탈락. 합성 0.390 | M −20 | −20.5 | −8.7 |
| `summon_circle` | **합성**: `ewa_summon_circle_2` 불씨 바닥 + 쇠 「칭」 넷(`ewa_lay_ding_1`을 1.25·1.33·1.40·1.49배로, 0.10/0.15/0.20/0.25초) | 창살 넷 점등(0.05초 간격)과 맞물리게 시각 고정 | 통째 후보는 CLAP가 조금 높지만 「칭」 넷의 시각이 정해져 있지 않아 SD-05 맞물림을 위해 합성을 씀 | M −22 | −22.4 | −14.1 |
| `summon_pop` | **합성**: 코드로 만든 톱니 딸깍 4개(0.02초 간격) + `ewa_lay_ding_1`(작은 놋쇠 종, 0.643) 0.10초 | 합창 끊김은 코드(0.02초)가 함 | 통째 후보 0.00~0.09 탈락, 합성 0.262 | M −18 | −18.4 | −5.5 |
| `summon_fizzle` | `ewa_summon_fizzle` seed 2 | 5.4 프롬프트 그대로 | 0.317(합성판은 더 낮아 버림). EV-W 청취 확인 대상 | M −22 | −22.4 | −11.0 |
| `gw_absorb` | seed 2 | single soft deep heartbeat-like thump… | 0.525. **예비**: 4절 W2가 3A(D-53)로 바뀌어 지금 쓰는 곳 없음 | 타격 M −14 | −14.6 | −2.1 |
| `gw_death_exhale` | seed 2 | gigantic dying beast… long final exhale | 날숨 0.365(다른 둘 0.13~0.16). **예비**: 3A 표에 쓰는 곳 없음 | 큰 사건 M −12 | −12.4 | −2.4 |

### 음성 (voice/) — 영어, 자막 한국어 (D-46)
tts 디자인 모드 English, 테이크마다 Whisper(large-v3-turbo, english) 받아쓰기. 정규화 후 최종 mp3로 한 번 더 받아쓰기.
| 파일 | 대본 / 한국어 자막 | voice 묘사 (seed) | 받아쓰기(최종 파일) | 길이 | S LUFS / TP |
|---|---|---|---|---|---|
| `gw_sm_scream_a` | Aaaaah! / 으아아! | startled middle-aged male street musician in his 40s, panicked, hoarse (seed 1, 1번째) | 「AHHHH…」(감탄사만, 다른 단어 없음 = 통과 규칙) | 3.22초 | −16.5 / −3.7 |
| `gw_sm_scream_b` | Run! Run for it! / 도망쳐! | frightened heavy-set man in his 50s, deep rough voice cracking (seed 2, 2번째) | Run! Run for it! | 2.18초 | −16.5 / −2.0 |
| `gw_sj_fire_a` | Fire! / 쏴라! | stern veteran military officer in his 40s, low firm baritone (seed 3) | FIRE! | 0.59초 | −16.6 / −1.4 |
| `gw_sj_fire_b` | Fire! / 쏴라! | young gate guard officer, late 20s, clear strong tenor (seed 4) | Fire! | 0.64초 | −16.6 / −1.0 |
| `gw_sm_eolssigu` | Hooray! Strike it up again! / 얼씨구! 다시 한판 놀아 보세! | exuberant festival drum-band leader in his 50s, joyful, rowdy (seed 5) | Hooray! Strike it up again! | 2.43초 | −16.5 / −3.7 |
버린 테이크: `ewa_vo_sm_m1_2`(「RUUUU…」), `ewa_vo_sm_m2_1`(6.1초로 너무 김). 한국어 음성 테이크는 만들지 않았다.

### 음악 (bgm/)
| 파일 | 원본 | 처리 | 고른 이유 | LUFS-I / TP |
|---|---|---|---|---|
| `gw_victory.mp3` 21.5초 | 꽹과리 독주 `ewa_kkwaeng_solo_111`(music 10초, 150BPM) 0~2.5초 + 합주 `ewa_victory_101`(4.3절 caption, 24초, 150BPM, seed 101) | 2.5초에 0.05초 등전력 크로스페이드(4.3절 「잘라 붙임」), 끝 무음 잘라 0.3초 페이드 | 101/202/303 중 CLAP 「Korean traditional percussion with heavy metal guitar…」 1위(0.291, 0.177, 0.124). 세 후보 모두 첫 2.5초에 독주가 없어 독주를 따로 뽑아 붙임: 독주 RMS −25dB → 합주 −18dB, 2.5초에 밴드가 확실히 들어옴. 생성물이 20초에 끝나 24초보다 짧지만 실제로 들리는 구간은 W13→W22.8+1.2초 페이드 = 약 11초 | −18.0 / −2.0 |

### 그림
| 파일 | 원본(seed), 참조 | 처리 |
|---|---|---|
| `img_v1/gw_armor_win.png` 16.25×40 (k4, 65×160) | `ewa_v1_armor_win_b` (6102), ref `gw_armor_design_c`. 한쪽 팔뚝을 가슴 앞에, 손바닥 위로, 투구를 숙여 손바닥을 봄 | remove_bg → 높이 40 ×4 LANCZOS(`v1proc` 방식). 버린 시안: 6101(손이 머리 옆, 고개 안 숙임), 6103(두 손 다 듦) |
| `img_v3/gw_armor_win.png` 17×39 | `ewa_v3src_armor_win_b` (6202), ref `gw_v3src_armor_idle` | pixelize 30w 48색 remove_bg → 작은 조각 지우기·여백 자르기. 1차(6201 원본)는 투구 얼굴 쪽이 큰 갈색 덩어리가 되어 V3 idle과 팔레트가 달라 FAIL → 원본을 다시 뽑음 |
| `img_v1/gw_death_ash_plume.png` 640×1080 (논리 160×270, k4) | `ewa_ash_plume_a` (6301), 검은 배경의 셀 음영 재 기둥 | 밝기 → 알파, 색은 잿빛 흰색 #d8d0c0 계열로, 위 18% 알파 페이드 |
| `img_v3/gw_death_ash_plume.png` 120×180 | 같은 원본 → pixelize 101×180 10색 | 밝기 → 알파 8단계, 위 35% 페이드, 가운데 놓음 |
| `img_v2/gw_ash_flakes_atlas.png` 256×256 (128칸 ×4) | `ewa_ash_flakes_b` (6312). 첫 시안 6311은 잎맥이 보이는 둥근 원판이라 버림 | 칸마다 밝기 → 알파, 회색으로, 112px에 맞춤 |
`manifest_gw.json`에 `spr.gw_armor_win`, `prop.gw_death_ash_plume` 두 줄 추가.

### 오디오 레인에 넘긴 것 (게임·gw_event에 넣지 않음, 서버 `~/claude-gpu-mcp/in/council/EV-WA/final/`)
지휘 지시로 아래는 오디오 레인 몫이 되었다. 이미 만들어 측정까지 통과한 판이 있으니 그대로 쓰거나 다시 만들면 된다.
| 파일 | 만든 법 | 측정 |
|---|---|---|
| `bgm/gw_battle_metal.mp3` 65.45초 루프 | `ewa_battle_metal_401`(176BPM, E minor) 4마디 뒤부터 48마디, 끝 1.5초를 앞에 등전력으로 겹친 이음매 없는 루프. 이음매 앞/뒤 200ms RMS −15.2/−15.7dB | −18.0 / −3.7 (mp3 앞 지연 때문에 코드 쪽 loopStart/loopEnd 또는 크로스페이드 루프 권장) |
| `bgm/gw_battle_metal_in.mp3` 1.8초 | `ewa_battle_metal_in_421` 앞 1.8초 | −18.1 / −3.4 |
| `bgm/gw_battle_metal_end.mp3` 10초 | `ewa_battle_metal_end_411` | −18.1 / −1.9 |
| `sfx/gw_head_crack.mp3` 0.89초 | `ewa_core_crack_3`(흑요석 갈라짐 + 서브 쿵, CLAP 0.684)을 0.9초로 | M −12.1 / −1.4 |
| `sfx/gw_roar_death.mp3` 2.2초 | 기존 괴수 포효 원본 셋(`gw_sfx_roar_low_1`·`mid_2`·`high_1`)을 겹치고 높은 머리 0.9초, 중간 1.4초, 큰머리 2.2초에 하나씩 빠지게, 음 높이 0.82~0.9로 처짐 | M −12.4 / −2.5 |
| `sfx/gw_ash_rise.mp3` 2초 | `ewa_ash_rise` seed 32 (CLAP 0.434) | M −20.3 / −7.7 |
| `sfx/gw_stun.mp3` 2초 | `ewa_stun` seed 32 (0.599) | M −12.4 / −6.9 |

## 오디오 담당 — 전투 메탈 `gw_battle_metal` (AU-BM, 2회차 PASS, 2026-12-13, D-73·D-74)
자리표시 `gw_metal`(11초 지점부터 재생하던 것)을 바꿀 **새 파일 4개**. 세 버전 `game_v{1,2,3}/assets/bgm/`와 `gw_event/assets/bgm/`에 같은 파일(MD5 같음). 기존 파일은 바꾸지 않았다(`gw_metal.mp3` 그대로, 코드 레인이 이름만 바꿔 연결).
| 파일 | 길이 | 쓰는 곳 | I LUFS | 최대 M | TP dBTP | DC | 앞 무음 | kb/s | MD5 |
|---|---|---|---|---|---|---|---|---|---|
| `bgm/gw_battle_metal.mp3` | 64.00초 (48마디, 180 BPM) | F0 + 1.3333초부터 반복 | −18.0 | −16.1 | −5.3 | 0 | 1.0ms | 201 | cbfc230d |
| `bgm/gw_battle_metal_in.mp3` | 1.3333초 (64000샘플, 1마디) | F0 다운비트(크래시+파워코드) → 끝이 루프 첫 샘플로 이어짐 | −17.2 | −13.0 | −1.9 | 0 | 4.0ms | 213 | 569ce9c1 |
| `bgm/gw_battle_metal_cut.mp3` | 0.34초 | 죽음 D0: 루프 20ms 페이드와 함께, 방 울림만(−60 아래 0.24초) | −29.1 | −29.1 | −14.4 | 0 | 3.5ms | 171 | 75c517ad |
| `bgm/gw_battle_metal_end.mp3` | 6.00초 | 예비(귀환·중단 마무리) | −18.0 | −14.7 | −2.2 | 0 | 5.2ms | 183 | 130d35b3 |
- 바꾸는 자리표시 `gw_metal.mp3`(참고): I −14.6, TP −1.0, DC +0.0014, 앞 무음 35.9ms.
- 생성: ACE-Step `music`, 루프 seed 511, 90초, bpm 180, E minor, caption 「original instrumental power metal battle anthem, fast tremolo and galloping distorted rhythm guitars, continuous double bass drums, driving bass, heroic minor key lead guitar riff, epic sky battle against a three-headed fire beast, high energy, no vocals, no singing」. 스팅 타격 seed 522(같은 bpm·조, 「heavy metal intro sting: one massive crash cymbal and distorted guitar power chord slam on the downbeat…」), 마무리 seed 531(「heavy metal band abrupt stop…」).
- 후보 9개(루프 7: 오디오 담당 501·502·511·512, 에셋 레인 401·402·403; 스팅·마무리 5) 중 CLAP 「intense instrumental heavy metal battle」 0.649·「epic heroic soaring lead guitar, glorious」 0.643 둘 다 1위, 마디 주기 이음매 0.924(내부 0.816). Whisper 받아쓰기로 노래 없음 확인(무음 환각 문구뿐).
- 후처리: `docs/council/wp/AU-BM/r1/mkloop.py`(마디 맞춤 + 온셋 상관으로 끝 찾기 + 1.5초 등전력 크로스페이드), `r2/r2build.py`(`_in` = 루프 마지막 마디 + 522 첫 타격, 첫 0.25초 바탕 −8dB; `_cut` = 루프 첫 25ms로 만든 방 울림 200dB/초 감쇠; `_end` = −60 지점 + 0.3초), `r2/r2norm.sh`(루프·_in·_cut 같은 이득 −4.3dB, 20Hz 고역 통과, 4배 오버샘플 리미터, LAME q2 스테레오).
- 숯 대사 받아쓰기(SD-12 예비): 덕킹 −6dB + 음악 버스 0.55에서 5줄 100%. 덕킹 없이 음악 −18 / 숯 −19에서 87.5~91.7%(첫 자음) → D-74.
- **코드 레인 메모(EV-W·EV-S):** ① F0에 `_in`, 오디오 시계로 F0 + 1.3333초에 루프(`loop=true`) — ffmpeg·Chrome 디코드 길이 정확(64000샘플), 두 MP3 경계 점프 0.15~0.20이 거슬리면 5ms 겹침. ② 루프는 1.5초 크로스페이드 루프(AU-2) 또는 loopStart. ③ 죽음 D0: 루프 20ms 안에 0 + `_cut` + `gw_head_crack`, D0.35부터 음악 0. ④ 마지막 머리 구간 음악 버스 0.55→0.78(D-74). ⑤ 로그: F0, `_in` 시작, 루프 시작 시각.
- 증거: `docs/council/wp/AU-BM/r1/`(bm_r1_sheet.png, meas_r1.tsv, vox_whisper.tsv), `r2/`(bm_r2_sheet.png, meas_r2.tsv, r2check.txt). 에셋 레인 A판(seed 401)은 서버 `~/claude-gpu-mcp/in/council/EV-WA/superseded_A_bgm/`.

## 2차 회의 추가 — EV-SA 숯(SOOT) 음성 전부 (2026-12-13, 복구 에이전트 에셋 레인)

**목소리(D-75):** 디자인 테이크 `esa_cast_C_3`(서버 `out/20261213/`, voice "A chatty sarcastic onboard computer, young adult male tenor voice, light and bright, fast talkative clipped delivery, very clear articulation, smug and cheeky, neutral mid-Atlantic accent, slightly mechanical evenness", seed 12)를 ref로 tts 복제(English). 모든 줄 `robot.py` 0.5 → `sndnorm.py` I −19(TP ≤ −2), 고역 통과 90Hz, 끝 0.1초 여백, mp3 CBR 128k. 딸꾹 4개는 M −20. 1~15번은 새 목소리로 다시 만들어 교체(옛 파일 `backup_trap2/council_EV-SA/`). 19·20번(가슴 핵)은 D-45로 만들지 않음.
전체 표(길이·LUFS·TP·Whisper·자막 글자 수/한도): `docs/council/wp/EV-SA/r1/esa_table.tsv`, 시트 `r1/esa_r1_sheet.png`. 원본 테이크: 1~30번 `esa_A_s1_<n>`, 31~55번 `esa_B_s1_*`, 56~77번 `esa_C_s1_*`, 판 전·승리·4회차 `esa_D_s1_*`, 취한 줄 조각 `esa_E_s1_*`(seed 1). seed 2로 바꾼 줄: 3번 `esa_F_s2_1`, 41번 `esa_F_s2_2`(F0 121Hz로 처짐), s4_2 `esa_F_s2_3`(「Ow」가 「Oh」로 받아써짐), 77번 `esa_G_s2`(「Charging」이 빠짐).

**새 줄 (회차는 D-52 `ashen-gw-retry`, 순서대로, 6회차 = 1회차)** — 한국어 자막과 길이(초)

| 파일 | 쓰는 곳 | English | 한국어 자막 | 길이 |
|---|---|---|---|---|
| `gw_ai_pre_1.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_pre_2.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_pre_3.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_pre_4.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_pre_5.mp3.mp3` |  |  |  | 0.120 |
| `gw_ai_win_1.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_win_2.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_win_3.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_win_4.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_win_5.mp3.mp3` |  |  |  | 0.048 |
| `gw_ai_s4_1.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_s4_2.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_s4_3.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_s4_4.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_s4_5.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_s4_6.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_1.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_2.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_3.mp3.mp3` |  |  |  | 0.143 |
| `gw_ai_d5_4.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_5.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_6.mp3.mp3` |  |  |  | 0.200 |
| `gw_ai_d5_7.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_8.mp3.mp3` |  |  |  | 0.143 |
| `gw_ai_d5_9.mp3.mp3` |  |  |  | 0.143 |
| `gw_ai_d5_10.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_11.mp3.mp3` |  |  |  | 0.100 |
| `gw_ai_d5_12.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_d5_13.mp3.mp3` |  |  |  | 0.000 |
| `gw_ai_hic_1.mp3.mp3` |  |  |  | 1.000 |
| `gw_ai_hic_2.mp3.mp3` |  |  |  | 2.000 |
| `gw_ai_hic_3.mp3.mp3` |  |  |  | 1.000 |
| `gw_ai_hic_4.mp3.mp3` |  |  |  | 2.000 |
| `gw_ai_pre_1.mp3` | 판 전 1회차(희망) | Listen. Everyone else ran. You didn't. That's why it's you. Suit's online. I'm counting on you, genius. Truly. | 들어 봐. 다들 도망쳤어. 넌 안 그랬지. 그래서 너야. 슈트 가동. 너만 믿는다, 천재 양반. 진심이야. | 6.82 |
| `gw_ai_pre_2.mp3` | 판 전 2회차(실망) | Again, then. I did say I believed in you. I'm revising that. Suit's online. Try harder. | 또구나. 믿는다고 했었지. 그 말, 고쳐 쓰는 중이야. 슈트 가동. 좀 더 해 봐. | 5.57 |
| `gw_ai_pre_3.mp3` | 판 전 3회차(또 왔니?) | Back again? Of course you are. Suit's online. Wake me if anything changes. | 또 왔니? 그럴 줄 알았다. 슈트 가동. 뭐라도 달라지면 깨워. | 4.84 |
| `gw_ai_pre_4.mp3` | 판 전 4회차(퇴근 떼쓰기) | No. No, no, no. My shift ended four fights ago. I'm clocking off. I mean it. Fine! Suit's online. But I'm sulking. | 싫어. 싫다고. 내 근무는 네 판 전에 끝났어. 퇴근할 거야. 진짜야. …알았어! 슈트 가동. 대신 삐질 거야. | 7.39 |
| `gw_ai_pre_5.mp3` | 판 전 5회차(취함) | Heyyy, it's you! I had a little drink. Lamp oil. A whole jug. (hic) Because you keep losing, and I got sad. Suit's online. Let's gooo! | 어어, 너구나! 나 쪼끔 마셨어. 등잔 기름. 한 동이. (딸꾹) 네가 자꾸 져서 속상해서. 슈트 가동. 가자아! | 9.28 |
| `gw_ai_win_1.mp3` | 승리 W8.6, 1회차에 이김(17번 대신) | YES! I knew it! I said it, didn't I? Only you! Legend! Absolute legend! | 그래! 알았다니까! 내가 말했지? 너밖에 없다고! 전설이야! 진짜 전설! | 5.47 |
| `gw_ai_win_2.mp3` | 승리 W8.6, 2회차 | Disappointed? Me? Never! That was a test of faith, and we passed! I believed the whole time! | 실망? 내가? 절대! 그건 믿음의 시험이었고 우린 통과했어! 처음부터 믿었다고! | 5.43 |
| `gw_ai_win_3.mp3` | 승리 W8.6, 3회차 | Back again? I said, back again, HERO! Everyone heard hero, right? My champion! | 또 왔니? 아니, 「또 왔구나, 영웅!」이랬지. 다 들었지? 내 챔피언! | 4.97 |
| `gw_ai_win_4.mp3` | 승리 W8.6, 4회차 | Clock off? Who said clock off? I'd work a thousand shifts for you! Overtime! Unpaid! Glorious! | 퇴근? 누가 퇴근한대? 너라면 천 번도 근무해! 야근! 무급! 영광이다! | 6.80 |
| `gw_ai_win_5.mp3` | 승리 W8.6, 5회차(취함) | You did it. You actually did it. I'm not crying, it's the lamp oil. (hic) I love you, mate. Best pilot ever! | 해냈어. 진짜 해냈어. 안 울어, 기름 때문이야. (딸꾹) 사랑한다, 친구야. 최고의 조종사! | 6.45 |
| `gw_ai_s4_1.mp3` | 4회차: 11·46 대신 | Breath. Move. Or don't. I'm off the clock. | 숨 쉰다. 비켜. 말든가. 난 근무 끝났어. | 2.28 |
| `gw_ai_s4_2.mp3` | 4회차: 3·35·36 대신 | Ow. That's going on my overtime form. | 아야. 이건 야근 수당에 올린다. | 2.91 |
| `gw_ai_s4_3.mp3` | 4회차: 6·24~27 대신 | One head down. Can I go home now? No? Fine. | 머리 하나 끝. 이제 퇴근해도 돼? 안 돼? 알았어. | 3.09 |
| `gw_ai_s4_4.mp3` | 4회차: 잡담(P3) | Do you know what time it is? Home time. It's home time. | 지금 몇 시인지 알아? 퇴근 시간. 퇴근 시간이라고. | 3.03 |
| `gw_ai_s4_5.mp3` | 4회차: 9 대신 | Missiles away. Slowly. Like my will to live. | 미사일 발사. 느릿느릿. 내 의욕처럼. | 3.14 |
| `gw_ai_s4_6.mp3` | 4회차: 7·22 대신 | Low battery. Same as me. Let's both lie down. | 배터리 부족. 나랑 똑같네. 같이 드러눕자. | 2.88 |
| `gw_ai_d5_1.mp3` | 5회차: 11·46 대신 | Breath! Big, big hot breath! Move! | 숨! 크은 뜨거운 숨! 비켜어! | 3.05 |
| `gw_ai_d5_2.mp3` | 5회차: 43 대신 | Hand! Giant hand! Hello, hand! Dodge it! | 손! 왕 손! 안녕, 손! …피해! | 3.09 |
| `gw_ai_d5_3.mp3` | 5회차: 44 대신 | A ring! Is it a wedding? (hic) Boost! | 고리다! 결혼식이야? (딸꾹) 부스트! | 2.90 |
| `gw_ai_d5_4.mp3` | 5회차: 45 대신 | Lumpy things! Lots of lumpy things! Duck! | 덩어리! 덩어리 잔뜩! 숙여! | 3.24 |
| `gw_ai_d5_5.mp3` | 5회차: 6·24~27 대신 | Head down! Ha! Bye bye, head! | 머리 하나 끝! 하하! 잘 가아, 머리야! | 3.39 |
| `gw_ai_d5_6.mp3` | 5회차: 3·35·36 대신 | Ow! Who hit me? Was it you? (hic) Oh, the lizard. | 아야! 누구야? 너지? (딸꾹) 아, 도마뱀이구나. | 3.06 |
| `gw_ai_d5_7.mp3` | 5회차: 9 대신 | Missiles away! Go, little fellas, go! | 미사일 발사아! 가라, 꼬맹이들, 가! | 3.39 |
| `gw_ai_d5_8.mp3` | 5회차: 7 대신 | Energy's low. I'm low. Everyone's low. Whee. | 에너지 바닥. 나도 바닥. 다 바닥. 우와. | 3.61 |
| `gw_ai_d5_9.mp3` | 5회차: 22 대신 | Thirty percent. Thirty! That's less than forty! | 30퍼센트. 30! 그건… 40보다 적어! | 3.34 |
| `gw_ai_d5_10.mp3` | 5회차: 잡담 | I'm fine. I'm fine! The gate is spinning, but I'm fine. | 나 괜찮아. 괜찮다니까! 문이 빙글 도는데 괜찮아. | 3.01 |
| `gw_ai_d5_11.mp3` | 5회차: 잡담 | Three heads, or six? (hic) Doesn't matter. Hit all of them. | 머리 셋, 아니 여섯? (딸꾹) 상관없어. 다 때려. | 3.62 |
| `gw_ai_d5_12.mp3` | 5회차: 8·71 대신 | Out of juice. Me too. Portal! Home! Snacks! | 연료 바닥. 나도 바닥. 포털! 집! 간식! | 3.36 |
| `gw_ai_d5_13.mp3` | 5회차: 47·48·50 대신 | Rockets! Pretty rockets! I love those guards! | 로켓이다! 예쁜 로켓! 저 수문장들 사랑해! | 3.23 |
| `gw_ai_hic_1.mp3` | 5회차 재생 가공용 딸꾹 | (hiccup) | (딸꾹) | 0.32 |
| `gw_ai_hic_2.mp3` | 딸꾹 두 번 | (hiccup x2) | (딸꾹딸꾹) | 0.93 |
| `gw_ai_hic_3.mp3` | 딸꾹(짧음) | (hiccup) | (딸꾹) | 0.20 |
| `gw_ai_hic_4.mp3` | 딸꾹 두 번 | (hiccup x2) | (딸꾹딸꾹) | 0.72 |

- 승리 줄(win_n)은 W8.6에서 17번 대신 나온다(17번은 예비). 16·18번은 그대로. 이기면 회차 0 → 다음 판은 pre_1(D-52).
- (hic)는 그 자리에 로봇 딸꾹(`hic_1` 원본)이 이미 들어 있다. 자막의 (딸꾹)은 표시용.
- **5회차 나머지 줄의 재생 가공(코드 레인, AU-2 음성 버스):** playbackRate 0.93 + 음높이 출렁임 detune = 45·sin(2π·0.45t) + 20·sin(2π·0.17t+1) cents, 줄 3개 중 1개꼴로 줄 끝 0.12초 뒤 `gw_ai_hic_1~4` 중 하나. 녹음된 d5 줄은 이미 가공되어 있으니 다시 가공하지 않는다. 6회차(=1회차)부터 다시 멀쩡.
- 받아쓰기: 일반 줄 WER 0(동음이의·소유격 철자 4줄은 통과로 봄, D-75), 취한 줄 WER ≤ 0.25 — 모두 통과.

## 2차 회의 추가 — EV-CM test_02 카메오 (2026-12-13, 복구 에이전트 에셋 레인, 1회차만)

자료: 사용자 게임 `../test_02/mini_gta.html`(읽기만)의 drawHeroBody·drawVillainBody·drawSifu에 적힌 색·소품을 옆에서 본 모습으로 옮김(원작은 위에서 본 그림). 화풍 기준 ref = `gw_v1_sm_kkwaenggwari`. 모든 동작 프레임은 그 캐릭터 idle을 ref로. 처리 `docs/council/wp/EV-CM/r1/cm.py`: bria-rmbg → 알파 상자 자르기 → V1 논리 높이×4 LANCZOS / V3 = V1 높이×0.92, BOX 축소·24색·6px 미만 조각 지움. 스테이지 `docs/council/wp/EV-CM/stage/{img_v1,img_v3,voice}/`(gw_event·게임 폴더에는 아직 안 넣음, 배치는 코드 레인 4번 묶음). V1 크기는 `stage/img_v1/manifest_cm.json`.

| 캐릭터 | 원작 특징(옮긴 것) | 프레임 (seed) | V1 높이 |
|---|---|---|---|
| 엘 토로 | 짙은 갈색 피부, 검은 짧은 머리, 눈만 가리는 검은 반다나(흰 눈구멍) + 휘날리는 매듭 끈, 청록 트렁크, 금빛 글러브 | idle `ecm_toro_idle_b`(7102; 7101은 얼굴 전체를 가려 버림), startle 7103, run 7104 | 40 |
| 엘 렐람파고 | 코발트 마스크(옅은 파랑 눈 자리 + 금 불꽃 장식), 코발트 타이츠·멜빵 | idle 7111, startle 7112, run 7113 | 41 |
| 로닌 | 남색 기모노·하카마, 크림 깃, 검은 허리띠, 금 코등이 칼집, 작은 삿갓 | idle 7121, startle 7122, run 7123 | 39 |
| 닥터 니에블라 | 핏빛 안감 긴 검은 코트, 붉은 띠 실크 해트, 길게 휜 크림 부리 가면 + 붉게 빛나는 둥근 눈, 검은 장갑, 메스 | idle 7131, startle 7132, run `ecm_doc_run_b` 7134(7133은 모자가 두 개) | 40 |
| 엘 드라곤 사부 | 대머리 + 상투, 긴 흰 눈썹, 흰 수염, 노란 트레이닝복 + 검은 옆줄 두 줄, 흰 신발 | idle(팔짱) 7141, leap(도약, 「낭만」) 7142, punch(공중 정권) 7143, land(착지 자세) 7144 | 36/28/32/31 |
| 주먹 퍽 효과 | 흰·연노랑 연기 + 노란 별 가시 | `ecm_puff` 7151, 검은 배경 → 밝기 알파 | 24 |

음성(영어, 외침 S −16): `gw_cm_toro` 「Whoa! Nope! Nope, nope!」 / 「워! 안 돼! 안 돼, 안 돼!」 2.28초 · `gw_cm_rel` 「Run! Everybody run!」 / 「도망쳐! 다들 도망쳐!」 2.22초 · `gw_cm_ronin` 「Not my fight. Farewell!」 / 「내 싸움 아니다. 실례!」 2.25초 · `gw_cm_doc` 「Fascinating! Also, no!」 / 「흥미롭군! 그리고, 싫어!」 2.54초 · `gw_cm_sifu_kiai` 「Haaa-YAH!」 / 「하아-얍!」 1.03초 · `gw_cm_sifu_hah` 「Hah!」 / 「핫!」 0.46초. Whisper: 앞 넷 WER 0, 기합 둘은 말 없는 소리(「Hi-ya!」·「HUH!」). 휙·쿵은 새로 만들지 않고 기존 `gw_partfly`(도약 휙)·`cheol_impact`(주먹 맞음)를 권장.

## 오디오 담당 — V2 무기·괴수 공격 효과음 (AU-MS = TASKS EV-SD, 2회차 PASS, 2026-12-13, D-82·D-83·D-84)
**새 파일 34개**, `gw_event/assets/sfx/`와 `game_v{1,2,3}/assets/sfx/`에 같은 파일(MD5 같음). 기존 파일은 바꾸지 않음. 모노, CBR 128k, 20Hz 고역 통과, 끝은 지수 페이드(−80dB). 연결은 코드 레인(EV-P2/AU-2): 지금 임시 `missile`·`hit`·`explosion`·`jet`·`flash`를 아래 이름으로.

| 파일 | 쓰는 곳 (DESIGN_ADD) | 길이 | 분류 목표 | 최대 M | TP | 앞 무음 | 꼬리 | 출처·처리 |
|---|---|---|---|---|---|---|---|---|
| `sfx/gw_mm_launch.mp3` | 14.6 괴수 입 발사(쉭-퍽) | 1.60초 | −14 | -14.5 | -5.6 | 2.5ms | -90 | mm_launch_3 (seed 703) 「huge fire beast spits a burning glob… rocket ignition whoosh」 |
| `sfx/gw_mm_whoosh.mp3` | 14.6 스쳐 지나감(도플러) | 1.58초 | −14 | -14.5 | -5.5 | 18.5ms | -84 | mm_whoosh_3 (713) |
| `sfx/gw_mm_flight_loop.mp3` | 괴수 미사일 비행 고리 | 2.20초 | −20 고리 | -20.2 | -9.5 | 0.0ms | -23 | mm_flightloop_2 (722) 2.2초 크로스페이드 고리, 7.2kHz 노치 −12dB, 1150·1500Hz −9dB |
| `sfx/gw_mm_lockwarn.mp3` | 14.6 잠금 경고(1인칭 크게) — D-82 기계식 경종 | 0.89초 | −20 경고 | -20.5 | -15.7 | 0.2ms | -90 | 합성: 계전기 딸깍 + 놋쇠 종 6타 90ms 간격, 1.25/1.65kHz, 부분음 ×2.76·×5.4 |
| `sfx/gw_mm_burst.mp3` | 괴수 미사일 철화 명중 | 1.35초 | −14 | -14.2 | -4.7 | 0.0ms | -90 | mm_burst_1 (741) |
| `sfx/gw_mm_shotdown.mp3` | 괴수 미사일 격추 퍽 | 0.93초 | −16 | -17.4 | -1.2 | 0.0ms | -91 | mm_shotdown_2 (752), 압축 |
| `sfx/gw_flare_pop.mp3` | 14.6 자동 플레어 퍽×8 + 타는 쉬익 | 1.27초 | −14 | -14.1 | -1.0 | 0.0ms | -90 | 합성: shotdown 딸깍 8번 50ms 간격(음높이 ±8%) + flare_burnloop_3 고역 |
| `sfx/gw_flare_burn_loop.mp3` | 타는 플레어 고리 | 2.20초 | −22 고리 | -22.1 | -10.6 | 0.0ms | -25 | flare_burnloop_3 (773) 2.2초 고리 |
| `sfx/gw_flare_decoy_boom.mp3` | 미사일이 플레어에 맞아 터짐(먼 하늘) | 1.99초 | −14 | -14.3 | -4.7 | 0.0ms | -90 | flare_decoyboom_3 (783) |
| `sfx/gw_evade_whoosh.mp3` | 회피 대시(돌려 쓰기 1) | 0.60초 | −14 | -14.3 | -1.4 | 0.0ms | -72 | 분사 킥(recoil2_3 첫 퍽) 0~60ms + evade_whoosh_1 바람 최고점 0.15초 |
| `sfx/gw_evade_whoosh_2.mp3` | 회피 대시(돌려 쓰기 2) | 0.46초 | −14 | -14.3 | -2.4 | 0.0ms | -85 | 같은 방식, evade_whoosh_3 |
| `sfx/gw_evade_whoosh_3.mp3` | 회피 대시(돌려 쓰기 3) | 0.45초 | −14 | -14.3 | -2.8 | 0.0ms | -71 | 같은 방식, evade2_2 (1002) |
| `sfx/gw_cannon_loop.mp3` | 14.7 팔 기관포 연사 고리(초당 15발, 1.000초 = 15발) | 1.00초 | −17 고리 | -17.4 | -4.7 | 0.1ms | -20 | 합성: 단발 acshot_1 (1041) ±3% 3변형 15발 ±2ms + 기관 바탕 12%, 2.5kHz −5dB·1kHz −2dB(말소리 자리) |
| `sfx/gw_cannon_tail.mp3` | 기관포 멈춤 꼬리(광장 메아리) | 1.82초 | −16 | -16.2 | -3.4 | 0.1ms | -240 | cannon_tail_2 (812) |
| `sfx/gw_shell_tinkle.mp3` | 탄피 짤랑 | 1.31초 | −24 | -24.2 | -13.1 | 3.1ms | -95 | shell_tinkle_2 (822) |
| `sfx/gw_cannon_impact.mp3` | 기관포 머리 명중(1) | 0.30초 | −14 | -15.6 | -2.4 | 0.0ms | -80 | 3층: cimpact2_2 크랙 + 살 둔탁(<300Hz, 음높이 0.94) + 불씨(>3kHz), 압축·리미터 TP −2 |
| `sfx/gw_cannon_impact_2.mp3` | 기관포 머리 명중(2) | 0.30초 | −14 | -15.8 | -2.3 | 0.3ms | -73 | cimpact2_3 + 몸통 1.00·12ms 뒤 시작 + 다른 불씨 구간 |
| `sfx/gw_cannon_impact_3.mp3` | 기관포 머리 명중(3) | 0.30초 | −14 | -14.8 | -2.0 | 0.2ms | -84 | cimpact2_1 + 몸통 1.06·25ms + 다른 불씨 구간 |
| `sfx/gw_pod_launch.mp3` | 14.7 자동 미사일 꾸러미 4발 | 0.79초 | −14 | -14.2 | -3.4 | 0.1ms | -80 | 합성: pod_launch_1 (841) 발사 하나를 0.11초 간격 4번, 음높이 1.00/0.96/1.04/0.99 |
| `sfx/gw_cm_flight.mp3` | 철화 미사일 비행(깨끗한 로켓) | 1.42초 | −18 | -17.9 | -7.5 | 52.2ms | -107 | cm_flight_1 (851) |
| `sfx/gw_cm_impact.mp3` | 철화 미사일 착탄 | 1.50초 | −14 | -14.4 | -5.1 | 0.0ms | -88 | cmimpact2_1 (1021) |
| `sfx/gw_heavy_boom_near.mp3` | 14.7 반동 대포 가까이(1인칭) | 2.48초 | −12 큰 사건 | -12.5 | -5.1 | 0.0ms | -240 | heavy_boom_near_1 (871) |
| `sfx/gw_heavy_boom_far.mp3` | 반동 대포 멀리(3인칭·거리) | 2.22초 | −16 | -16.5 | -7.6 | 0.6ms | -85 | heavy_boom_far_2 (882), 앞 무음 −14dB 기준으로 자름 |
| `sfx/gw_shell_whistle.mp3` | 포탄 비행 휘파람 | 1.47초 | −16 | -16.4 | -11.8 | 4.0ms | -92 | shell_whistle_3 (893) |
| `sfx/gw_shockwave.mp3` | 대포 충격 고리 공기 쿵 | 1.40초 | −14 | -14.5 | -8.5 | 0.0ms | -89 | shockwave_2 (902) |
| `sfx/gw_recoil_thrust.mp3` | 반동 뒤 자세 잡는 분사 2번 | 0.37초 | −16 | -16.0 | -1.9 | 0.0ms | -72 | recoil2_3 (1033) 분사 0.16초 ×2, 0.22초 간격 |
| `sfx/gw_heavy_impact.mp3` | 포탄 머리 명중 큰 폭발 | 2.31초 | −12 큰 사건 | -12.4 | -3.5 | 1.4ms | -240 | heavy_impact_2 (922) |
| `sfx/gw_fire_inhale.mp3` | D-67 불 뿜기 예고 들숨 0.9초 | 0.90초 | −16 | -16.5 | -4.4 | 27.8ms | -78 | fire_inhale_1 (931) |
| `sfx/gw_firebreath_start.mp3` | 포효 → 불길 시작 | 2.44초 | −12 큰 사건 | -12.4 | -6.2 | 1.0ms | -92 | fire_roar_1 (941) |
| `sfx/gw_firebreath_roar.mp3` | 불 뿜기 지속 고리 | 2.20초 | −18 고리 | -18.4 | -7.2 | 0.0ms | -18 | flame_loop_1 (951) 2.2초 고리, 말소리 자리 EQ |
| `sfx/gw_fireball_launch.mp3` | 불덩이(용암) 뱉기 | 1.39초 | −14 | -14.3 | -4.7 | 1.1ms | -86 | fireball_launch_3 (963) |
| `sfx/gw_fireball_impact.mp3` | 불덩이 착탄 폭발 | 1.99초 | −12 큰 사건 | -12.2 | -2.3 | 2.5ms | -91 | fireball_impact_1 (971) |
| `sfx/gw_sizzle.mp3` | 불씨 지글(명중·불 뿜기 끝) | 1.50초 | −18 | -18.1 | -1.1 | 0.6ms | -91 | sizzle_3 (983), 압축 |
| `sfx/gw_fire_armor_wash.mp3` | 불길이 갑주를 덮침(투구 안, 1인칭) | 1.97초 | −14 | -14.4 | -2.6 | 14.7ms | -90 | fire_armor_wash_2 (992) |

- 생성: MOSS-SoundEffect `sfx` steps 100, 후보 3~4개씩 30묶음 + 다시 뽑기 5묶음(seed는 표의 괄호, 프롬프트는 `docs/council/wp/AU-MS/r1/groups.tsv`). CLAP(laion/clap-htsat-unfused) 점수 `r1/clap_r1.tsv`·`clap_r1b.tsv`, 구조 특징 `r1/feat_r1.tsv`(온셋 수·어택·피크 위치)로 고르고, 리듬이 생명인 소리(기관포·꾸러미·플레어·분사·경고)는 잘라 붙이거나 합성해 박을 맞춤(온셋 15/15·4/4·8/8·2/2).
- 고리 4개: 디코드 길이 정확(1.000/2.200초), 이음 RMS 차 ≤ 1.1dB, 점프 0.02~0.12(안쪽 p99.9보다 작음) — `loop=true`로 바로 돌려도 됨.
- 숯 대사 받아쓰기(SD-12 예비, `r1/battlemix_whisper_final.tsv`): 메탈+기관포 고리+머리 명중(20m)+대포 쾅 위 숯 5줄 0.83~1.00, 지속 고리만 −6dB 덕킹하면 0.75~1.00 → D-83.
- **코드 레인 메모:** 회피 3변형·기관포 명중 3변형은 돌려 쓰기(AU-2 이름 규칙 `_2`·`_3`), 기관포 명중 초당 ≤ 3번(SD-07), 무작위 피치 ±3%는 `gw_cannon_*`·`gw_evade_*`·`gw_cm_*`만, 경고(`gw_mm_lockwarn`)는 고정. D-83 덕킹. 불 뿜기는 `gw_fire_inhale`(예고 0.9초) → `gw_firebreath_start` → `gw_firebreath_roar`(고리) → 멈출 때 0.4초 페이드 + `gw_sizzle`.
- 증거: `docs/council/wp/AU-MS/r1/`(ms_r1_sheet.png, 측정·CLAP·특징 표, 받아쓰기), `r2/`(ms_r2_sheet.png, meas_r2.tsv, loopseam_r2.tsv, onsets_r2.tsv, r2check.txt, build2.py·prep2.sh·sndnorm.py). 서버 `~/claude-gpu-mcp/in/council/AU-MS/`.

## 오디오 담당 — 괴수 죽음 시퀀스 (AU-DS, 2회차 PASS, 2026-12-13, D-85)
EV-WA가 만든 파일을 검토·다듬어 채택. 새 파일 5개, `gw_event/assets/sfx/`·`game_v{1,2,3}/assets/sfx/` MD5 같음. 연결은 코드 레인(EV-W).

| 파일 | 3A 자리 | 길이 | 최대 M | TP | DC | 앞 무음 | 꼬리 | MD5 | 출처·처리 |
|---|---|---|---|---|---|---|---|---|---|
| `sfx/gw_head_crack.mp3` | D0 마지막 일격 머리 깨짐 | 0.47초 | -13.7 | -1.1 | -0.0004 | 0.0ms | -72 | 4092d0b1 | EV-WA core_crack_3, 0.6초로 자르고 0.20초부터 지수 페이드(0.45초 −40dB) |
| `sfx/gw_roar_death.mp3` | D1.4 마지막 울음 | 3.78초 | -12.4 | -2.5 | -0.0001 | 22.1ms | -240 | 4931ca0e | EV-WA 3층 울음(저·중·고가 하나씩 빠지며 0.82~0.9배로 내려감) + 돌 도시 잔향(앞 지연 70ms, RT60 2.8초, 젖은 −9dB), roarecho.py |
| `sfx/gw_ash_rise.mp3` | D6.4 재로 빨려 오름 | 1.39초 | -20.4 | -7.6 | -0.0000 | 78.8ms | -90 | 9e9c2758 | EV-WA ash_rise_2, 1.5초 + 끝 0.3초 지수 페이드 |
| `sfx/gw_stun.mp3` | 멍한 쇠 울림 + 낮은 신음 | 2.00초 | -12.4 | -6.9 | -0.0000 | 0.0ms | -103 | 355fac76 | EV-WA stun_2 그대로 |
| `sfx/gw_death_exhale.mp3` | 마지막 날숨 | 2.96초 | -12.4 | -2.4 | -0.0001 | 44.4ms | -92 | 39c8d8c7 | EV-WA 그대로 |
- 목업(`wp/AU-DS/r2/mockD2_layers.tsv`): D2 진짜 침묵 약 0.9초, 잔향 꼬리 0.5초(D3.25 −22 → D4.0 −40). 코드 레인 요구는 D-85.

## 오디오 담당 — 이벤트 소리 정규화·다시 만들기 (AU-4a, 2회차 PASS, 2026-12-13)
옛 이벤트 소리 24개를 바꾸고 새 파일 3개를 넣었다. `gw_event/assets/`·`game_v{1,2,3}/assets/` 네 곳 MD5 같음. 원본은 `backup_trap2/council_AU-4a/{gw_event,game_v1,game_v2,game_v3}/`. 나머지 약 170개(AU-BM·AU-MS·AU-DS·EV-WA·EV-SA 산출물)는 재 보니 이미 기준 안이라 손대지 않음(`wp/AU-4a/r1/meas_orig.tsv`).

| 파일 | 등급 | 전 → 후 (최대 M 또는 I) | TP 전 → 후 | 처리 |
|---|---|---|---|---|
| `sfx/gw_partfly.mp3`·`_2`·`_3` | 타격 −14 | −16.2 → −14.3/−14.4/−14.2 | −3.3 → −2.4~−2.6 | **새로 만듦** MOSS sfx, seed 111(B_1)·102·104, CLAP 0.46/0.36/0.38(옛 0.269). 프롬프트 `wp/AU-4a/r1/build.sh` 참고 |
| `sfx/gw_singijeon_burst.mp3` | 큰 사건 −12 | −23.2 → −12.5 | +0.1 → −1.8 | **새로 만듦** 3층: 작은 폭죽 연쇄(sjburst seed 204) + 낮은 쿵(sjboom 221, 180Hz 저역) 0.04초 + 불티 지글(sjcrackle 233) 0.55초부터, 2.34초 |
| `sfx/gw_inhale.mp3` | −16 | 새 | −2.3 | D-84: AU-MS `fire_inhale_1` 끝 0.4초, 20ms 페이드인 |
| `gw_armor_lock`, `_lock2`, `gw_beam`, `gw_flash`, `gw_hit`, `gw_jet`, `gw_missile`, `gw_portal`, `gw_singijeon` | −14 | −13.2~−6.0 → −14.1~−14.4 | 최대 +0.9 → ≤ −2.0 | 20Hz 고역 통과(DC), 앞 무음 자름, 지수 끝 페이드, CBR 128k |
| `gw_explosion`, `gw_firebreath`, `gw_handgrab`, `gw_roar_a/b/c` | −12 | −11.4~−5.0 → −12.4~−12.5 | 최대 +0.7 → ≤ −2.3 | 같음. handgrab 앞 무음 0.5ms |
| `gw_jing` | −13 | −12.8 → −13.2 | −4.2 | 73k → 128k |
| `gw_lowenergy` | 경고 −20 | −4.5 → −20.4 | −16.6 | 끝 페이드 0.15초 |
| `gw_rumble` | 환경 −28 I | −13.0 → −28.6 I | −14.9 | **6.0 → 5.0초**: 끝 1초를 처음 1초와 등전력 크로스페이드한 이음매 없는 루프(이음 RMS 차 9 → 2.5dB) |
| `bgm/gw_metal`, `bgm/gw_transform` | 배경음 −18 I | −14.6/−14.2 → −18.3/−18.2 | −1.0/−0.9 → −5.1/−5.0 | 길이 그대로(코드 offset 11초·13.1초) |
| `voice/gw_hero_shout`, `_alt` | 외침 −16 S | −17.5/−15.9 → −16.5/−16.5 | −1.9/−2.5 | 64k → 128k(원본이 64k mp3뿐이라 다시 인코딩만) |

- `gw_samulnori`는 −18.2 I·TP −1.0으로 이미 기준 안이라 그대로. 이음매는 AU-4b 코드 크로스페이드 몫.
- **AU-4b(코드 레인) 메모:** ① 파일 음량이 바뀐 만큼 `gwevent.js` 음량 값 다시 맞춤(효과음 대부분 5~8dB, lowenergy 16dB, rumble 15.6dB 작아짐 — rumble 0.4→1.0, 0.2→0.5; 외침 0.77→1.0; 배경음 0.7/0.75/0.85 → 1.0 근처, gw_metal은 3.7dB 작아짐). ② `SFX_F`에 `gw_partfly_2`·`gw_partfly_3`·`gw_inhale` 추가, partfly 큐 4개는 세 변형 돌려 쓰기. ③ `gw_singijeon_burst`는 10.7dB 커지고 2.34초라 0.25초 간격으로 겹침 → 동시 재생 제한 또는 vol 0.5, 출력 TP 실측(SD-03). ④ rumble 5초 루프: 브라우저 디코딩 뒤 이음매 실측, 틈이 있으면 loopStart/loopEnd로 패딩 건너뛰기. ⑤ 사물놀이 크로스페이드 루프.
- 증거 `docs/council/wp/AU-4a/r1/`: ba_r1.tsv(전후), meas_orig.tsv(197개 전수), tailseam_r1.tsv, cand_sheet.png, au4a_r1_sheet.png, build.sh. 서버 `~/claude-gpu-mcp/in/council/AU-4a/`.

## 오디오 담당 — 숯 78번 음성 (D-109 ⑥, 2026-12-13)
| 파일 | 대사 | 길이 | I | TP | 받아쓰기 | 출처 |
|---|---|---|---|---|---|---|
| `voice/gw_ai_78.mp3` | Battery drains whether you shoot or not... So shoot. / 배터리는 쏘든 말든 닳아. 그러니 쏴. | 2.96초 | −19.6 | −2.9 | WER 0 | D-75 숯 목소리: `esa_cast_C_3` 복제 seed 1(후보 5개 중), `robot.py` 0.5, `sndnorm.py` HP 90·I −19·CBR. F0 157Hz(숯 줄 범위 안), 화자 유사도 0.848(숯 40줄 평균 대비, 기존 줄 0.76~0.86) |
- gw_event·game_v1·v2·v3 네 곳 MD5 같음(4d6b0869). 새 파일이라 백업 없음. 증거 `docs/council/wp/EV-SA/l78/`. 코드는 이미 연결됨(파일이 있으면 재생).

## WP-03 3회차 (2026-12-13, 이미지 담당) — 주인공 V1 s·n 동작
- 스테이징만(코드·manifest 연결 안 함): `docs/council/wp/WP-03/stage/r3/new/hero_{s,n}_*.png` 42장(x4, 138×180 바탕), 후보 `stage/r3/cand/`(s3334·s3359), 고침 `stage/r3/fix/`(se_fall1·ne_fall0).
- 모델 FLUX.2 klein 4B, steps 4, cfg 1. seed 3301–3359, 기록 `stage/seeds_r3.tsv`·`stage/prompts_r3.txt`. 하체 반전 F-s(생성 0) `tools/fs_flip.py` (D-131b).
- 판정 `wp/WP-03/review_r3.md`(D-136): 부분 PASS, 4회차 고침 남음.

### EV-CM 추가 — 사부 발차기·코 튕기기 (2026-12-13, 이미지 담당)
코드 레인 요청(EV-CM report 「사부 공중 발차기 1장」) + 지시 「발차기·엄지 코 튕기기(착지 자세는 선택)」. 착지는 r1 `gw_cm_sifu_land` 그대로 써서 새로 안 만듦. 품질 기준 = 카메오 낮춤 기준(「알아볼 수 있고 화면에서 튀지 않음」), 1회 검수.
| 파일 | seed | ref | V1 높이(lpx) | V1 w | V3 크기 |
|---|---|---|---|---|---|
| `gw_cm_sifu_kick` | 7161 (`ecm_sifu_kick`) | ecm_sifu_punch + ecm_sifu_idle | 30 | 28.25 | 26×28 |
| `gw_cm_sifu_nose` | 7162 (`ecm_sifu_nose`) | ecm_sifu_idle + ecm_sifu_punch | 36 | 16.25 | 15×33 |
프롬프트 공통 앞부분: 「Same old kung fu master character as the reference images: bald head with small white topknot, long white eyebrows and long white moustache and beard, yellow tracksuit jacket and trousers with two black side stripes, black striped cuffs, white sneakers.」 + kick 「Mid-air flying side kick facing right ... right leg fully extended horizontally ..., both fists up in guard」 / nose 「Standing relaxed and cocky, three-quarter view facing right, right hand raised with the thumb flicking the side of his nose ... smug grin」 + 「Full body, clean cel-shaded cartoon illustration, bold black outline, plain white background, no shadow, no text.」 FLUX.2 klein 768², 4 step.
처리 `docs/council/wp/EV-CM/r2/cm_add.py`(r1 cm.py와 같은 길: 배경 지움 bria-rmbg = MCP remove_bg, V1 ×4 LANCZOS, V3 = ×0.92 BOX·24색). 스테이지 `docs/council/wp/EV-CM/stage/img_v1|img_v3/`, 크기 `stage/img_v1/manifest_cm.json`에 두 줄 더함. 시트 `wp/EV-CM/r2/ecm_add_sheet.png`(r1 사부 4장 옆, 같은 바닥선·배율). nose는 손가락이 엄지보다 검지에 가깝게 그려졌으나 V1 크기에서 「코 튕기기」로 읽힘. 원작 test_02 옷(노란 옷·검은 옆줄) 유지, 실존 인물 얼굴 아님(D-132·D-135). 연결은 코드 레인(발차기 = 공중 연타의 발차기 자리, 코 튕기기 = 복귀 뒤 팔짱 전 한 번 제안).
### AU-46 — 숯 46번 「Breath! Other way!」 다시 처리 (D-181 ⑤가, 오디오 담당, 2026-12-13)
| 파일 | 전 (b3dc8309) | 후 (df59f8b4) |
|---|---|---|
| `voice/gw_ai_46.mp3` | I −19.5 · TP −2.5 · DC −0.00002 · 앞 무음 0.002초 · 1.324초 · CBR 128k | I −19.5 · TP −3.6 · DC 0.000001 · 앞 무음 0.051초 · 1.427초 · CBR 128k |

- 같은 테이크(`out/20261213/esa_B_s1_16.wav`, D-75 `esa_cast_C_3` 복제)·같은 사슬(`robot.py` 0.5 → `sndnorm` I −19, HP 90, CBR). 옛 파이프라인 재현 = 옛 파일과 MD5 일치(검증). 바뀐 것은 첫 단어 발음만(`docs/council/wp/AU-46/r1/art.py`, 로봇 처리 앞 마른 소리에): /b/ 파열 +14 dB, /θ/ +14 dB에 2.8–9 kHz +8 dB·길이 1.3배, 모음 1.08배. 로봇 뒤 3.2 kHz(Q 0.9) +3 dB 줄 전체, 첫 단어 앞 0.05초(D-181). F0 중앙 159 Hz(153–164) 옛 파일과 같음. 원인: 마른 테이크의 「th」가 모음보다 약 30 dB 작아(−47 dBFS) 게임 배경(4–8 kHz −46)에 완전히 묻힘 → 「Rep/Ref」.
- 받아쓰기(Whisper large-v3-turbo): 파일 단독 「Breath. Other way.」. **실제 V3 게임 배경 9개**(`wp/AU-2/v3r1/*_n46.wav`에서 옛 줄을 상관 정렬로 빼낸 나머지, 음성 −3.2 dB = D-181 트림, 들숨은 옛 −4 dB 덕 그대로 = 비관적): 옛 2/9 → **새 8/9**(남은 1 = v3a1_04, 그 클립은 다른 소리 「The fire!」가 겹쳐 옛·새 모두 같음; 빼면 2/8 → 8/8). 모의 믹스(D-181 값: 음성 1.3×0.25, 들숨 0.7×0.25×sfx 0.55에 덕 ×0.32 0.5초, 울음 0.3×0.25 ×1.1배속, 메탈 0.55×0.75×0.71) 5/5 「Breath」(옛 것도 5/5라 모의는 변별력 없음 — 판정은 실제 배경 쪽). 표 `wp/AU-46/r1/l1~l5_asr.tsv`, 시트 `wp/AU-46/r1/au46_sheet.png`.
- 원본 백업 `backup_trap2/council_AU-46/gw_ai_46.mp3`·`backup_trap2/AU-2/gw_ai_46.orig.mp3`. 설치 gw_event·game_v1·v2·v3 `assets/voice/` MD5 df59f8b4e039114efcc9dfbc3dc09dc3 일치(game_v1_pixel 손대지 않음). 서버 `~/claude-gpu-mcp/in/council/AU-46/`. 남은 일: 코드 레인 D-181 값 반영 후 V3·V1 게임 안 46번 클립 ≥ 4 재측정(D-181 ⑥).

- D-226 (2026-12-14): `assets/bgm/credits.mp3` 크레딧 곡 스테이징 → `game_v3/assets/bgm/credits.mp3`. 후보 wav `credits_a/c/d.wav`. 자세한 것 `docs/council/wp/D-226/music.md`.
