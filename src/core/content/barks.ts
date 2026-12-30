/**
 * Complete EN / VI localization dictionary + 4 voice modes
 * (normal, caveman, ultracave, megacave) + deadpan Ponytail quips.
 * Exact numbers and negations preserved. Zero missing keys / undefined / [object.
 */

import type { BarkKey, HeroId, Lang, VoiceMode } from '../types';

type VoiceBundle = Record<VoiceMode, string>;
type LocalizedEntry = Record<Lang, VoiceBundle>;

function allVoices(en: string, vi: string): LocalizedEntry {
  return {
    en: { normal: en, caveman: en, ultracave: en, megacave: en },
    vi: { normal: vi, caveman: vi, ultracave: vi, megacave: vi },
  };
}

function voiced(
  enNormal: string,
  enCave: string,
  enUltra: string,
  enMega: string,
  viNormal: string,
  viCave: string,
  viUltra: string,
  viMega: string,
): LocalizedEntry {
  return {
    en: { normal: enNormal, caveman: enCave, ultracave: enUltra, megacave: enMega },
    vi: { normal: viNormal, caveman: viCave, ultracave: viUltra, megacave: viMega },
  };
}

const DICT: Record<string, LocalizedEntry> = {
  // Game Title / Subtitle
  'game.title': allVoices('SHIP OR ROT: Ponytail × Caveman', 'SHIP OR ROT: Ponytail × Caveman'),
  'game.subtitle': voiced(
    'Zero Bloat · 50-Minute Quota Bonfire Edition',
    'Zero Bloat. 50-Min Quota Fire.',
    'Zero Bloat. 50m Fire.',
    '零贅・五十焚燃。',
    'Không Phình · Phiên Bản Đốt Quota 50 Phút',
    'Đốt quota 50 phút — ít dòng, nhiều sát thương.',
    '50p. Đốt. Xong.',
    '五十焚燃，寡言重擊。',
  ),

  // Heroes
  'hero.ponytail.name': allVoices('Ponytail', 'Ponytail'),
  'hero.ponytail.title': voiced(
    'The Lazy Senior Dev',
    'Lazy Senior Dev',
    '1-Line Dev',
    '一線耆宿',
    'Dev Già Lười Viết',
    'Dev 1 dòng',
    '1 dòng',
    '一線耆宿',
  ),
  'hero.caveman.name': allVoices('Caveman', 'Caveman'),
  'hero.caveman.title': voiced(
    'The Rock Compressor',
    'Rock Compressor',
    'Rock Smash',
    '石壓巨匠',
    'Người Tiền Sử Nén Đá',
    'Người đá nén token',
    'Nén đá',
    '石壓巨匠',
  ),
  'hero.megacave.name': allVoices('Megacave', 'Megacave'),
  'hero.megacave.title': voiced(
    'Wenyan Rune Sage',
    'Rune Sage',
    'Ink Burst',
    '文言法師',
    'Hiền Nhân Văn Ngôn',
    'Pháp sư ấn cổ',
    'Ấn cổ',
    '文言法師',
  ),

  // Biomes
  'biome.legacy_monolith.name': allVoices('Legacy Monolith', 'Khối Di Sản Cũ'),
  'biome.node_modules_abyss.name': allVoices('node_modules Abyss', 'Vực node_modules'),
  'biome.ai_slop_singularity.name': allVoices('AI-Slop Singularity', 'Kỳ Dị Rác AI'),

  // Enemies
  'enemy.token_leech.name': allVoices('Token Leech', 'Đỉa Token'),
  'enemy.pleasantry_siren.name': allVoices('Pleasantry Siren', 'Tinh Linh Khách Sáo'),
  'enemy.dependency_slime.name': allVoices('Dependency Slime', 'Slime Thư Viện'),
  'enemy.boilerplate_golem.name': allVoices('Boilerplate Golem', 'Golem Khuôn Mẫu'),
  'enemy.dead_code_phantom.name': allVoices('Dead-Code Phantom', 'Bóng Ma Code Chết'),
  'enemy.race_condition_wraith.name': allVoices('Race-Condition Wraith', 'Oan Hồn Race Condition'),
  'enemy.hallucination_mimic.name': allVoices('Hallucination Mimic', 'Rương Ảo Giác'),
  'enemy.cache_bust_specter.name': allVoices('Cache-Bust Specter', 'Quỷ Phá Cache'),
  'enemy.benchmaxxer_turret.name': allVoices('Benchmaxxer Turret', 'Pháo Đài Đua Điểm'),

  // Bosses
  'boss.bloat_hydra.name': allVoices('Bloat Hydra', 'Mãng Xà Phình To'),
  'boss.calendar_335.name': allVoices('The 335-Line Calendar', 'Lịch 335 Dòng'),
  'boss.spaghetti_leviathan.name': allVoices('Spaghetti Leviathan', 'Thủy Quái Spaghetti'),
  'boss.infinite_loop_singularity.name': allVoices('Infinite-Loop Singularity', 'Kỳ Dị Vòng Lặp Vô Hạn'),

  // Modes
  'mode.standard.name': allVoices('Standard Run', 'Chế Độ Chuẩn'),
  'mode.standard.desc': voiced(
    'Clear 10 waves across 3 biomes and defeat 3 bosses.',
    '10 waves. 3 biomes. 3 bosses.',
    '10 waves. 3 boss.',
    '十波三域三王。',
    'Vượt 10 đợt qua 3 vùng và hạ 3 trùm.',
    '10 đợt. 3 vùng. 3 trùm.',
    '10 đợt. 3 trùm.',
    '十波三域三王。',
  ),
  'mode.quota_burn.name': allVoices('Quota Burn (50m Tribute)', 'Đốt Quota (Tribute 50p)'),
  'mode.quota_burn.desc': voiced(
    '5-minute bonfire tribute! Feed the Quota Furnace to 100%.',
    '5-min bonfire. Burn Quota 100%.',
    '5m. Burn 100%.',
    '五分焚燃百分。',
    'Đốt lửa 5 phút tưởng niệm kèo 50 phút! Nạp lò lên 100%.',
    'Đốt quota 50 phút — 5 phút lửa lớn.',
    '5p. Đốt 100%.',
    '五分焚燃百分。',
  ),
  'mode.ponytail_ultra.name': allVoices('/ponytail ultra', '/ponytail ultra'),
  'mode.ponytail_ultra.desc': voiced(
    'Codebase wronged you personally. One-hit hazards, no dep pickups.',
    'Hard mode. 1-hit hazard. No dep pickup.',
    '1-hit. No dep.',
    '一擊即亡，禁賴。',
    'Codebase làm bạn trả giá. Đòn nguy hiểm hạ gục ngay, cấm nhặt dep.',
    'Khó. 1 hit chết. Không dep.',
    '1 hit. Cấm dep.',
    '一擊即亡，禁賴。',
  ),
  'mode.ultracave_blitz.name': allVoices('/ultracave Blitz', '/ultracave Tốc Chiến'),
  'mode.ultracave_blitz.desc': voiced(
    '3-minute brutalist speedrun with minimal HUD.',
    '3-min blitz. Fast waves. Raw HUD.',
    '3m. Fast. Raw.',
    '三分疾戰。',
    'Tốc chiến 3 phút với HUD siêu gọn.',
    '3 phút. Đánh nhanh. HUD gọn.',
    '3p. Nhanh.',
    '三分疾戰。',
  ),
  'mode.boss_rush.name': allVoices('Boss Rush (The Audit)', 'Đại Chiến Trùm (Kiểm Toán)'),
  'mode.boss_rush.desc': voiced(
    'Fight all 4 bosses back-to-back, including 335-Line Calendar.',
    '4 bosses back-to-back. Secret Calendar included.',
    '4 boss. Audit.',
    '四王連戰。',
    'Đấu liền 4 trùm, có cả Lịch 335 Dòng bí mật.',
    '4 trùm liên tiếp. Có Lịch 335.',
    '4 trùm. Kiểm.',
    '四王連戰。',
  ),
  'mode.endless.name': allVoices('3 AM Pager Endless', 'Trực Đêm 3 Giờ Sáng'),
  'mode.endless.desc': voiced(
    'Infinite SPRINT 404+ waves with stacking mutators.',
    'Infinite waves. SPRINT 404+ mutators.',
    'Endless. 404+.',
    '無盡三更。',
    'Sóng vô tận SPRINT 404+ kèm đột biến chồng lớp.',
    'Vô tận. SPRINT 404+ đột biến.',
    'Vô tận. 404+.',
    '無盡三更。',
  ),
  'mode.daily.name': allVoices('Daily Seed (UTC)', 'Seed Hàng Ngày (UTC)'),
  'mode.daily.desc': voiced(
    'Same UTC-seeded run for everyone today.',
    'Same UTC seed today. Compare hashes.',
    'UTC seed. Daily.',
    '今日同源。',
    'Cùng một seed theo ngày UTC để so điểm và hash.',
    'Seed UTC hôm nay. So hash.',
    'UTC. Ngày.',
    '今日同源。',
  ),
  'mode.custom.name': allVoices('Custom Seed', 'Seed Tùy Chọn'),
  'mode.custom.desc': voiced(
    'Enter any seed string for deterministic replay.',
    'Custom seed string. Deterministic run.',
    'Custom seed.',
    '自定其源。',
    'Nhập seed bất kỳ để tái hiện y hệt.',
    'Nhập seed. Chạy chuẩn xác.',
    'Seed riêng.',
    '自定其源。',
  ),
  'mode.attract.name': allVoices('Attract Demo', 'Chạy Thử Tự Động'),
  'mode.attract.desc': allVoices('AI plays live behind the title screen.', 'AI tự chơi ở màn hình chính.'),

  // Mutators
  'mut.o_n2_surge.name': allVoices('O(n²) Surge', 'Bùng Nổ O(n²)'),
  'mut.o_n2_surge.desc': allVoices('+25% spawn count per Sprint.', '+25% quái mỗi Sprint.'),
  'mut.cache_bust.name': allVoices('Cache Bust', 'Phá Cache'),
  'mut.cache_bust.desc': allVoices('Combo decays 40% faster.', 'Combo tụt nhanh hơn 40%.'),
  'mut.no_deps_ironman.name': allVoices('No-Deps Ironman', 'Không Dep Tuyệt Đối'),
  'mut.no_deps_ironman.desc': allVoices('Dep relics disabled.', 'Tắt nhặt relic dep.'),
  'mut.fail_closed_review.name': allVoices('Fail-Closed Review', 'Review Đóng Chặt'),
  'mut.fail_closed_review.desc': allVoices('Enemy armor +25%.', 'Giáp quái +25%.'),
  'mut.cavecrew_swarm.name': allVoices('Cavecrew Swarm', 'Đàn Cavecrew'),
  'mut.cavecrew_swarm.desc': allVoices('Faster enemy wave tempo.', 'Nhịp quái dồn dập hơn.'),
  'mut.no_trigger_debt.name': allVoices('No-Trigger Debt', 'Nợ Không Chốt'),
  'mut.no_trigger_debt.desc': allVoices('Shortcut debt expires faster.', 'Nợ shortcut hết hạn nhanh hơn.'),

  // 6-Rung Ladder
  'rung.1.name': allVoices('1. Does It Need To Exist?', '1. Có Cần Tồn Tại Không?'),
  'rung.1.desc': allVoices('14% chance to erase enemy spawns outright.', '14% xóa sổ quái ngay khi sinh.'),
  'rung.2.name': allVoices('2. Already In Codebase', '2. Đã Có Trong Codebase'),
  'rung.2.desc': allVoices('Projectiles ricochet and reuse previous beams.', 'Đạn nảy và tái sử dụng tia cũ.'),
  'rung.3.name': allVoices('3. Stdlib / Native', '3. Thư Viện Chuẩn / Native'),
  'rung.3.desc': allVoices('Stops Dependency Slime splits; +18% fire rate.', 'Chặn Slime tách; +18% tốc bắn.'),
  'rung.4.name': allVoices('4. Installed Dependency', '4. Dep Đã Cài Sẵn'),
  'rung.4.desc': allVoices('Orbits pickups into Prod Core shield barrier.', 'Kéo vật phẩm thành khiên Core.'),
  'rung.5.name': allVoices('5. Readable One-Liner', '5. Một Dòng Dễ Đọc'),
  'rung.5.desc': allVoices('Gold widened One-Liner pierces heavy armor.', 'Tia Vàng rộng hơn và xuyên giáp.'),
  'rung.6.name': allVoices('6. Minimum That Works', '6. Tối Thiểu Mà Chạy'),
  'rung.6.desc': allVoices('Execute non-boss enemies below 20% HP instantly.', 'Kết liễu quái thường dưới 20% máu.'),

  // Core Modules
  'core_mod.test_summary.name': allVoices('test-summary Linter', 'Linter test-summary'),
  'core_mod.test_summary.desc': allVoices('Fires crisp emerald pass/fail beam from Core.', 'Bắn tia kiểm thử xanh từ Core.'),
  'core_mod.wait_for.name': allVoices('wait-for Bumper', 'Bumper wait-for'),
  'core_mod.wait_for.desc': allVoices('Pulls enemies together then bursts.', 'Hút cụm quái lại rồi nổ.'),
  'core_mod.json_peek.name': allVoices('json-peek Magnet', 'Nam Châm json-peek'),
  'core_mod.json_peek.desc': allVoices('Peels armor and pulls XP/HP orbs.', 'Bóc giáp và hút ngọc XP/HP.'),
  'core_mod.first_error.name': allVoices('first-error Tesla', 'Tesla first-error'),
  'core_mod.first_error.desc': allVoices('Snipes top threat and enemy projectiles.', 'Bắn tỉa mối nguy lớn nhất.'),

  // Drones
  'drone.investigator.name': allVoices('Investigator Drone', 'Drone Điều Tra'),
  'drone.investigator.desc': allVoices('Reveals Dead-Code Phantoms and pings weakpoints.', 'Soi bóng ma tàng hình và điểm yếu.'),
  'drone.builder.name': allVoices('Builder Drone', 'Drone Xây Dựng'),
  'drone.builder.desc': allVoices('Fires surgical bolts and heals Prod Core.', 'Bắn đạn chuẩn và sửa Core.'),
  'drone.reviewer.name': allVoices('Reviewer Drone', 'Drone Kiểm Duyệt'),
  'drone.reviewer.desc': allVoices('Stamps 🔴 bug, 🟡 risk, 🔵 nit, ❓ stun sigils.', 'Đóng dấu 🔴🟡🔵❓ lên quái.'),

  // Upgrades (matching upgrades.ts)
  'upg.rung_1_need.title': allVoices('Rung 1: Need To Exist?', 'Bậc 1: Có Cần Không?'),
  'upg.rung_1_need.desc': allVoices('14% chance to erase spawns before they appear.', '14% xóa sổ quái trước khi hiện hình.'),
  'upg.rung_2_reuse.title': allVoices('Rung 2: Reuse Codebase', 'Bậc 2: Tái Sử Dụng'),
  'upg.rung_2_reuse.desc': allVoices('Shots bounce to reuse energy (+2 pierce/bounce).', 'Đạn nảy tái dùng (+2 xuyên/nảy).'),
  'upg.rung_3_stdlib.title': allVoices('Rung 3: Stdlib / Native', 'Bậc 3: Thư Viện Chuẩn'),
  'upg.rung_3_stdlib.desc': allVoices('No dep split on Dependency Slime. +18% attack speed.', 'Chặn Slime tách. +18% tốc đánh.'),
  'upg.rung_4_dep.title': allVoices('Rung 4: Installed Dep', 'Bậc 4: Dep Có Sẵn'),
  'upg.rung_4_dep.desc': allVoices('Relics and pickups fortify Prod Core shields.', 'Vật phẩm nạp khiên bảo vệ Core.'),
  'upg.rung_5_gold.title': allVoices('Rung 5: Gold One-Liner', 'Bậc 5: Tia Vàng 1 Dòng'),
  'upg.rung_5_gold.desc': allVoices('Wider gold beam ignores armor.', 'Tia vàng rộng xuyên thẳng giáp.'),
  'upg.rung_6_min.title': allVoices('Rung 6: Minimum Works', 'Bậc 6: Tối Thiểu Chạy'),
  'upg.rung_6_min.desc': allVoices('Instantly execute enemies below 20% HP.', 'Kết liễu ngay quái dưới 20% HP.'),
  'upg.ponytail_sharp_liner.title': allVoices('Shorter Line, Bigger Hit', 'Dòng Ngắn, Đau Hơn'),
  'upg.ponytail_sharp_liner.desc': allVoices('+22% One-Liner damage and +1 pierce.', '+22% sát thương One-Liner, +1 xuyên.'),
  'upg.ponytail_glasses_glint.title': allVoices('Oval Glasses Glint', 'Ánh Kính Bầu Dục'),
  'upg.ponytail_glasses_glint.desc': allVoices('+8% crit chance, +0.25× crit multiplier.', '+8% chí mạng, +0.25× sát thương.'),
  'upg.ponytail_tree_shake.title': allVoices('Tree-Shake Snip', 'Kéo Tỉa Cây Code'),
  'upg.ponytail_tree_shake.desc': allVoices('Faster alt-skill cutting more enemy bullets.', 'Hồi chiêu nhanh hơn, cắt thêm đạn.'),
  'upg.ponytail_yagni_decoy.title': allVoices('YAGNI TODO Decoy', 'Mồi Nhử TODO YAGNI'),
  'upg.ponytail_yagni_decoy.desc': allVoices('Dash leaves an exploding TODO decoy.', 'Lướt để lại mồi TODO nổ.'),
  'upg.caveman_dense_rock.title': allVoices('High-Signal Boulder', 'Tảng Đá Mật Độ Cao'),
  'upg.caveman_dense_rock.desc': allVoices('+24% Club damage and wider shatter radius.', '+24% sát thương chùy và nổ lan.'),
  'upg.caveman_trim2_lens.title': allVoices('trim-2 Amber Lens', 'Thấu Kính trim-2'),
  'upg.caveman_trim2_lens.desc': allVoices('Wider cone deletes fluff bullets, spares orbs.', 'Quạt rộng xóa đạn rác, giữ ngọc.'),
  'upg.caveman_force_push.title': allVoices('git push --force', 'git push --force'),
  'upg.caveman_force_push.desc': allVoices('Stronger armor break and dash slam knockback.', 'Phá giáp mạnh và hất văng xa.'),
  'upg.caveman_warm_cache.title': allVoices('Warm Cache Aura', 'Hào Quang Cache Ấm'),
  'upg.caveman_warm_cache.desc': allVoices('+2.5s combo grace between enemy kills.', 'Thêm 2.5 giây giữ chuỗi combo.'),
  'upg.mod_test_summary.title': allVoices('Socket: test-summary', 'Ổ Core: test-summary'),
  'upg.mod_test_summary.desc': allVoices('Install/upgrade emerald linter laser.', 'Lắp/nâng laser kiểm thử xanh.'),
  'upg.mod_wait_for.title': allVoices('Socket: wait-for', 'Ổ Core: wait-for'),
  'upg.mod_wait_for.desc': allVoices('Install/upgrade gravity well bumper.', 'Lắp/nâng giếng hút chờ nổ.'),
  'upg.mod_json_peek.title': allVoices('Socket: json-peek', 'Ổ Core: json-peek'),
  'upg.mod_json_peek.desc': allVoices('Install/upgrade armor-peel magnet.', 'Lắp/nâng nam châm bóc giáp.'),
  'upg.mod_first_error.title': allVoices('Socket: first-error', 'Ổ Core: first-error'),
  'upg.mod_first_error.desc': allVoices('Install/upgrade Tesla threat sniper.', 'Lắp/nâng Tesla tỉa lỗi đầu.'),
  'upg.drone_investigator.title': allVoices('Cavecrew: Investigator', 'Cavecrew: Điều Tra'),
  'upg.drone_investigator.desc': allVoices('Deploy/upgrade phantom-revealing scout.', 'Gọi/nâng drone soi tàng hình.'),
  'upg.drone_builder.title': allVoices('Cavecrew: Builder', 'Cavecrew: Xây Dựng'),
  'upg.drone_builder.desc': allVoices('Deploy/upgrade turret & Core repair drone.', 'Gọi/nâng drone bắn & sửa Core.'),
  'upg.drone_reviewer.title': allVoices('Cavecrew: Reviewer', 'Cavecrew: Kiểm Duyệt'),
  'upg.drone_reviewer.desc': allVoices('Deploy/upgrade severity-stamp drone.', 'Gọi/nâng drone đóng dấu 🔴🟡🔵❓.'),
  'upg.relic_native_date.title': allVoices('<input type="date">', '<input type="date">'),
  'upg.relic_native_date.desc': allVoices('Spawns native date pickup that wrecks Calendar.', 'Sinh vật phẩm gốc diệt Lịch 335.'),
  'upg.stat_coffee_iv.title': allVoices('Black Coffee IV', 'Cà Phê Đen Truyền Tĩnh Mạch'),
  'upg.stat_coffee_iv.desc': allVoices('+25 max HP and heals 35% now.', '+25 máu tối đa và hồi 35%.'),
  'upg.stat_shortcut_ledger.title': allVoices('Shortcut Ledger+', 'Sổ Nợ Shortcut+'),
  'upg.stat_shortcut_ledger.desc': allVoices('+2 debt slots and +1.5s fuse before rot.', '+2 ô nợ và thêm 1.5s trước khi thối.'),
  'upg.stat_ultracave_pulse.title': allVoices('Quota Bonfire Overclock', 'Ép Xung Lò Quota'),
  'upg.stat_ultracave_pulse.desc': allVoices('+25% Duo Ult charge gain.', '+25% tốc nạp Chiêu Cuối Đôi.'),

  // Duo Evolutions
  'evo.evo_zero_bloat_rail.title': allVoices('EVO: Zero-Bloat Railgun', 'TIẾN HÓA: Pháo Không Phình'),
  'evo.evo_zero_bloat_rail.desc': allVoices('LINTED shatters expand 55% wider and deal +40% dmg.', 'Vụ nổ LINTED rộng hơn 55%, +40% sát thương.'),
  'evo.evo_lint_shatter_nova.title': allVoices('EVO: Trim & Lint Nova', 'TIẾN HÓA: Nổ Lọc & Lint'),
  'evo.evo_lint_shatter_nova.desc': allVoices('Caveman trim-2 stamps every enemy LINTED.', 'Quạt trim-2 gắn dấu LINTED toàn bộ.'),
  'evo.evo_ci_bonfire.title': allVoices('EVO: Green CI Bonfire', 'TIẾN HÓA: Lò Lửa CI Xanh'),
  'evo.evo_ci_bonfire.desc': allVoices('Core modules recharge 40% faster.', 'Ổ phòng thủ Core nạp nhanh hơn 40%.'),
  'evo.evo_review_swarm.title': allVoices('EVO: Read Every Caller', 'TIẾN HÓA: Đọc Hết Caller'),
  'evo.evo_review_swarm.desc': allVoices('Bug sigil triggers caller chain reactions.', 'Dấu 🔴 kích hoạt chuỗi diệt liên đới.'),
  'evo.evo_native_purge.title': allVoices('EVO: Native Platform Purge', 'TIẾN HÓA: Quét Sạch Native'),
  'evo.evo_native_purge.desc': allVoices('Tree-Shake Snip fires counter-beams at enemies.', 'Cắt đạn xong bắn tia phản công.'),
  'evo.evo_force_push_ledger.title': allVoices('EVO: Force-Push Clean Ledger', 'TIẾN HÓA: Ép Sạch Sổ Nợ'),
  'evo.evo_force_push_ledger.desc': allVoices('Dashing resolves 1 pending shortcut: debt safely.', 'Lướt sẽ giải quyết 1 nợ shortcut:.'),

  // Refactor Lab (10 nodes)
  'lab.sharp_eyes.name': allVoices('Sharp Eyes', 'Mắt Sắc'),
  'lab.sharp_eyes.desc': allVoices('+4% crit chance per rank.', '+4% chí mạng mỗi bậc.'),
  'lab.iron_hoodie.name': allVoices('Iron Hoodie', 'Áo Hoodie Thép'),
  'lab.iron_hoodie.desc': allVoices('+10% hero max HP per rank.', '+10% máu tướng mỗi bậc.'),
  'lab.terse_strike.name': allVoices('Terse Strike', 'Đòn Cô Đọng'),
  'lab.terse_strike.desc': allVoices('+8% all weapon damage per rank.', '+8% sát thương mỗi bậc.'),
  'lab.core_redundancy.name': allVoices('Core Redundancy', 'Dự Phòng Core'),
  'lab.core_redundancy.desc': allVoices('+12% Prod Core max HP per rank.', '+12% máu Prod Core mỗi bậc.'),
  'lab.fast_git.name': allVoices('Fast git status', 'git status Nhanh'),
  'lab.fast_git.desc': allVoices('+6% move speed per rank.', '+6% tốc chạy mỗi bậc.'),
  'lab.warm_cache_meta.name': allVoices('Persistent Cache', 'Cache Bền Vững'),
  'lab.warm_cache_meta.desc': allVoices('+10% XP gain per rank.', '+10% XP mỗi bậc.'),
  'lab.debt_budget.name': allVoices('Debt Budget', 'Hạn Mức Nợ'),
  'lab.debt_budget.desc': allVoices('+1 shortcut: ledger slot per rank.', '+1 ô nợ shortcut: mỗi bậc.'),
  'lab.start_linter.name': allVoices('Pre-Wired Linter', 'Linter Cắm Sẵn'),
  'lab.start_linter.desc': allVoices('Start runs with test-summary Core socket.', 'Vào trận có sẵn ổ test-summary.'),
  'lab.start_scout.name': allVoices('Scout Crew', 'Trinh Sát Sẵn'),
  'lab.start_scout.desc': allVoices('Start runs with Investigator drone.', 'Vào trận có sẵn drone Điều Tra.'),
  'lab.commit_interest.name': allVoices('Compound Commits', 'Lãi Kép Commit'),
  'lab.commit_interest.desc': allVoices('+12% Commits earned & Rung 1 unlocked at max.', '+12% Commit & mở Bậc 1 ở cấp tối đa.'),

  // 15 Achievements
  'ach.code_never_wrote.name': allVoices('The Code You Never Wrote', 'Code Bạn Chưa Từng Viết'),
  'ach.code_never_wrote.desc': allVoices('Clear a wave without firing a projectile.', 'Dọn 1 đợt không bắn phát đạn nào.'),
  'ach.63_to_20.name': allVoices('63 → 20', '63 → 20'),
  'ach.63_to_20.desc': allVoices('Compress a wave’s enemy HP by ≥65% with Caveman.', 'Nén ≥65% tổng HP quái trong 1 đợt.'),
  'ach.one_line_works.name': allVoices('One Line. Works.', 'Một Dòng. Chạy Luôn.'),
  'ach.one_line_works.desc': allVoices('Kill a boss with a Ponytail charged deletion strike.', 'Hạ trùm bằng đòn gồng 1 dòng Ponytail.'),
  'ach.zero_dependencies.name': allVoices('Zero Dependencies', 'Không Phụ Thuộc'),
  'ach.zero_dependencies.desc': allVoices('Win a run without picking up a Dep relic.', 'Thắng mà không nhặt bất kỳ Dep relic nào.'),
  'ach.3am_survivor.name': allVoices('3 AM Survivor', 'Sống Sót 3 Giờ Sáng'),
  'ach.3am_survivor.desc': allVoices('Survive 60s after the 3 AM Pager Alarm starts.', 'Sống sót 60 giây khi chuông báo 3 giờ kêu.'),
  'ach.not_negligent.name': allVoices('Not Negligent', 'Không Cẩu Thả'),
  'ach.not_negligent.desc': allVoices('Block/validate 10 boundary attacks.', 'Chặn/xác thực 10 đòn sát biên.'),
  'ach.clean_ledger.name': allVoices('Clean Ledger', 'Sổ Sạch'),
  'ach.clean_ledger.desc': allVoices('Resolve 5 shortcut: debts with 0 no-trigger rot.', 'Giải quyết 5 nợ shortcut: không bị thối.'),
  'ach.no_me_think.name': allVoices('No me think', 'Không "me think"'),
  'ach.no_me_think.desc': allVoices('Finish using caveman/ultracave voice with no combo drop.', 'Hoàn thành với giọng caveman/ultracave không rớt combo.'),
  'ach.fail_closed_control.name': allVoices('Fail-Closed Control', 'Kiểm Soát Đóng Chặt'),
  'ach.fail_closed_control.desc': allVoices('Defeat a Hallucination Mimic without touching a fake pickup.', 'Diệt Mimic mà không chạm đồ giả.'),
  'ach.read_every_caller.name': allVoices('Read Every Caller', 'Đọc Mọi Caller'),
  'ach.read_every_caller.desc': allVoices('Trigger a 5+ enemy chain kill.', 'Kích hoạt chuỗi diệt ≥5 quái một lúc.'),
  'ach.351k_stars.name': allVoices('351K Stars', '351K Sao GitHub'),
  'ach.351k_stars.desc': allVoices('Reach 351,000 score (222k + 129k nod).', 'Đạt 351,000 điểm (tri ân 222k + 129k sao).'),
  'ach.no_way_works.name': allVoices('No Way This Actually Works', 'Không Thể Tin Nổi Nó Chạy'),
  'ach.no_way_works.desc': allVoices('Kill 15+ enemies with one Duo Ultimate.', 'Diệt ≥15 quái trong 1 Chiêu Cuối Đôi.'),
  'ach.scott_logic_right.name': allVoices('Scott Logic Was Right', 'Scott Logic Đã Đúng'),
  'ach.scott_logic_right.desc': allVoices('Clear wave 1+ using only primary attacks.', 'Dọn đợt không dùng alt-skill/turret.'),
  'ach.html5_input_date.name': allVoices('HTML5 <input type="date">', 'HTML5 <input type="date">'),
  'ach.html5_input_date.desc': allVoices('Wreck The 335-Line Calendar with <input type="date">.', 'Hạ Lịch 335 Dòng bằng <input type="date">.'),
  'ach.quota_incinerated.name': allVoices('Quota Fully Incinerated', 'Đốt Sạch 100% Quota'),
  'ach.quota_incinerated.desc': allVoices('Push Quota Furnace to 100% overload and survive.', 'Đẩy Lò Quota quá tải 100% và sống sót.'),

  // Common UI Keys
  'ui.play': allVoices('PLAY', 'CHƠI'),
  'ui.modes': allVoices('MODES', 'CHẾ ĐỘ'),
  'ui.lab': allVoices('LAB', 'PHÒNG LAB'),
  'ui.achievements': allVoices('ACHIEVEMENTS', 'THÀNH TỰU'),
  'ui.leaderboard': allVoices('TOP 10', 'TOP 10'),
  'ui.replay': allVoices('REPLAY', 'REPLAY'),
  'ui.settings': allVoices('SETTINGS', 'CÀI ĐẶT'),
  'ui.back': allVoices('BACK', 'QUAY LẠI'),
  'ui.resume': allVoices('RESUME', 'TIẾP TỤC'),
  'ui.restart': allVoices('RESTART', 'CHƠI LẠI'),
  'ui.quit_title': allVoices('TITLE', 'MÀN HÌNH CHÍNH'),
  'ui.pause': allVoices('PAUSE', 'TẠM DỪNG'),
  'ui.mute': allVoices('MUTE', 'TẮT TIẾNG'),
  'ui.unmute': allVoices('AUDIO ON', 'BẬT TIẾNG'),
  'ui.draft_title': voiced(
    'Choose 1 Upgrade',
    'Pick 1 Upgrade.',
    'Pick 1.',
    '擇其一。',
    'Chọn 1 nâng cấp',
    'Chọn 1 nâng cấp.',
    'Chọn 1.',
    '擇其一。',
  ),
  'ui.victory': allVoices('VICTORY', 'CHIẾN THẮNG'),
  'ui.game_over': allVoices('3 AM PAGE — GAME OVER', 'BÁO ĐỘNG 3 GIỜ — THUA'),
  'ui.fake_victory': allVoices('VICTORY! (WAIT... while(true))', 'CHIẾN THẮNG! (KHOAN... while(true))'),
  'ui.commits': allVoices('Commits', 'Commits'),
  'ui.wave': allVoices('WAVE', 'ĐỢT'),
  'ui.score': allVoices('SCORE', 'ĐIỂM'),
  'ui.combo': allVoices('COMBO', 'COMBO'),
  'ui.core': allVoices('CORE', 'CORE'),
  'ui.ult_ready': allVoices('ULT READY', 'CHIÊU CUỐI SẴN'),
  'ui.seed_invalid': allVoices('Enter a valid seed (1-64 chars).', 'Nhập seed hợp lệ (1-64 ký tự).'),
  'ui.replay_valid': allVoices('VALID — Bit-exact hash matched.', 'HỢP LỆ — Hash khớp từng bit.'),
  'ui.replay_invalid': allVoices('INVALID — Replay tampered or malformed.', 'KHÔNG HỢP LỆ — Replay sai hoặc bị sửa.'),
};

const BARKS: Record<BarkKey, Record<HeroId, LocalizedEntry[]>> = {
  start: {
    ponytail: [
      voiced(
        'Show me what broke. Let us burn the 50-minute quota.',
        'Show what broke. Burn quota.',
        'Bloat. Go.',
        '示我所壞。伐之。',
        'Đưa đây xem hỏng gì. Đốt quota 50 phút nào.',
        'Đốt quota 50 phút — ít dòng, nhiều sát thương.',
        'Ít dòng. Đánh.',
        '示我所壞，寡言伐之。',
      ),
      allVoices("Didn't write it. Can't break.", 'Chưa viết = không bug.'),
    ],
    caveman: [
      voiced(
        'Ready to eliminate bloat and burn the 50-minute quota!',
        'Bloat ahead. Club ready. Burn quota.',
        'Bloat. Smash. Go.',
        '贅敵當前，伐之。',
        'Sẵn sàng quét sạch code phình và đốt quota 50 phút!',
        'Quái phình trước mặt. Chùy sẵn. Đốt quota.',
        'Phình. Đập. Đi.',
        '贅敵當前，伐之。',
      ),
      allVoices('Many token? Few rock. Done.', 'Ít từ thôi, đánh mạnh vào.'),
    ],
    megacave: [
      voiced(
        'Wenyan seal awakened. Verbosity ends now.',
        'Seal hot. Cut fluff.',
        'Seal. Burn.',
        '冗言去，萬敵滅。',
        'Ấn văn ngôn thức tỉnh. Chấm dứt dài dòng.',
        'Ấn nóng. Cắt rác.',
        'Ấn. Đốt.',
        '冗言去，萬敵滅。',
      ),
    ],
  },
  level_up: {
    ponytail: [
      voiced(
        'You climbed the ladder! Use the standard library instead.',
        'Ladder up. Use stdlib. Skip dep.',
        'Rung up. Stdlib.',
        '升階。用標準庫。',
        'Lên bậc rồi! Dùng thư viện chuẩn thay vì cài thêm.',
        'Lên bậc. Dùng stdlib. Bỏ dep.',
        'Lên bậc. Stdlib.',
        '升階。用標準庫。',
      ),
    ],
    caveman: [
      voiced(
        'You leveled up and gained power!',
        'Level up. Brain big. Club bigger.',
        'Up. Bonk+.',
        '力增。',
        'Lên cấp rồi, mạnh hơn hẳn!',
        'Lên cấp. Não to. Chùy to hơn.',
        'Lên. Đập+.',
        '力增。',
      ),
    ],
    megacave: [
      voiced('New rune mastery unlocked.', 'Rune sharp. Go.', 'Rune+.', '篆法益精。', 'Mở ấn văn mới.', 'Ấn sắc. Tiến.', 'Ấn+.', '篆法益精。'),
    ],
  },
  kill_hydra: {
    ponytail: [
      voiced(
        'You deleted the unnecessary abstraction and saved maintenance.',
        'Hydra dead. Never needed it.',
        'Hydra gone.',
        '蛇亡。本無須也。',
        'Đã xóa lớp trừu tượng thừa thãi.',
        'Hydra chết. Vốn không cần nó.',
        'Hydra đi.',
        '蛇亡。本無須也。',
      ),
    ],
    caveman: [allVoices('Many head. One cut. Gone.', 'Nhiều đầu. Một nhát. Xong.')],
    megacave: [allVoices('蛇亡。本無須也。', '蛇亡。本無須也。')],
  },
  kill_calendar: {
    ponytail: [allVoices('HTML5 <input type="date"> sends regards.', 'HTML5 <input type="date"> gửi lời hỏi thăm.')],
    caveman: [allVoices('335 lines dead. 1 tag won.', '335 dòng chết. 1 thẻ thắng.')],
    megacave: [allVoices('三百三十五行皆廢。', '三百三十五行皆廢。')],
  },
  kill_leviathan: {
    ponytail: [allVoices('Cut the root caller. Spaghetti unraveled.', 'Cắt đúng gốc. Mì rối bung hết.')],
    caveman: [allVoices('Tangled worm broken. Clean.', 'Sâu rối đứt. Sạch.')],
    megacave: [allVoices('亂絲既斷。', '亂絲既斷。')],
  },
  kill_singularity: {
    ponytail: [allVoices('Added break;. That was one line.', 'Thêm break;. Có đúng 1 dòng.')],
    caveman: [allVoices('Loop broke. 3 AM stopped.', 'Vòng lặp vỡ. Hết báo 3 giờ.')],
    megacave: [allVoices('環破。靜。', '環破。靜。')],
  },
  low_hp: {
    ponytail: [
      voiced(
        'Warning: your health is critically low. Dodge the next hit!',
        'HP low. Dodge now. Do not tank.',
        'Low HP. Dodge.',
        '血危，速避！',
        'Cảnh báo: máu rất thấp. Né đòn kế tiếp!',
        'Máu thấp. Né ngay. Đừng ôm đòn.',
        'Máu thấp. Né.',
        '血危，速避！',
      ),
    ],
    caveman: [
      voiced(
        'Warning: your health is critically low. Dodge the next hit!',
        'HP low. Swap or dodge. Do not die.',
        'Low HP. Swap.',
        '血危，速避！',
        'Cảnh báo: máu thấp lắm rồi! Né hoặc đổi tướng!',
        'Máu thấp. Đổi hoặc né. Đừng chết.',
        'Thấp. Đổi.',
        '血危，速避！',
      ),
    ],
    megacave: [allVoices('血危，速避！', '血危，速避！')],
  },
  core_low: {
    ponytail: [allVoices('Prod Core <30%. Keep uptime green.', 'Prod Core <30%. Giữ uptime xanh.')],
    caveman: [allVoices('Core hurt. Protect furnace.', 'Core đau. Giữ lò lửa.')],
    megacave: [allVoices('核心將毀，護之。', '核心將毀，護之。')],
  },
  combo_drop: {
    ponytail: [
      voiced(
        'Your prompt cache went cold! Combo reset to zero.',
        'Cache cold. Combo 0. Hit fast.',
        'Cold. 0.',
        '快取已冷，連擊歸零。',
        'Cache nguội rồi! Combo về 0.',
        'Cache nguội. Combo 0. Đánh nhanh.',
        'Nguội. 0.',
        '快取已冷，連擊歸零。',
      ),
    ],
    caveman: [allVoices('Cache cold. Combo 0. Hit fast.', 'Cache nguội. Combo 0. Đập nhanh.')],
    megacave: [allVoices('快取已冷，連擊歸零。', '快取已冷，連擊歸零。')],
  },
  victory: {
    ponytail: [
      voiced(
        'All bloat purged! Skipped: victory speech. Risk: rewrite request.',
        'All bloat dead. Tests pass. Ship.',
        'Clean. Ship.',
        '盡除。驗畢。可發。',
        'Dọn sạch bloat! Bỏ qua: diễn văn thắng. Rủi ro: bị đòi viết lại.',
        'Chết sạch bloat. Test pass. Ship.',
        'Sạch. Ship.',
        '盡除。驗畢。可發。',
      ),
    ],
    caveman: [allVoices('All bloat dead. Tests pass. Ship.', 'Bloat chết hết. Test xanh. Ship.')],
    megacave: [allVoices('盡除。驗畢。可發。', '盡除。驗畢。可發。')],
  },
  game_over: {
    ponytail: [
      voiced(
        'You got paged at 3:00 AM by a clever piece of code nobody needed.',
        '3 AM page. Clever code broke. Retry.',
        '3 AM. Broke.',
        '三更警鳴。敗。',
        'Bị réo lúc 3:00 sáng vì đoạn code thừa.',
        'Báo động 3 AM. Code thừa vỡ. Thử lại.',
        '3 AM. Vỡ.',
        '三更警鳴。敗。',
      ),
    ],
    caveman: [allVoices('3 AM page. Clever code broke. Retry.', '3 giờ sáng. Code vỡ. Đánh lại.')],
    megacave: [allVoices('三更警鳴。敗。', '三更警鳴。敗。')],
  },
  swap_in: {
    ponytail: [allVoices('Fine. My turn.', 'Rồi. Đến lượt tôi.')],
    caveman: [allVoices('Rock ready. Move aside.', 'Đá sẵn rồi. Tránh ra.')],
    megacave: [allVoices('吾至矣。', '吾至矣。')],
  },
  ult: {
    ponytail: [allVoices('SHIP IT! 397 → 1.', 'SHIP IT! 397 → 1.')],
    caveman: [allVoices('ZERO BLOAT! LGTM! BONK!', 'KHÔNG PHÌNH! LGTM! ĐẬP!')],
    megacave: [allVoices('三百九十七，化為一。', '三百九十七，化為一。')],
  },
  refuse_bloat: {
    ponytail: [allVoices('No. We have that at home.', 'Không. Ở nhà có rồi.')],
    caveman: [allVoices('Heavy dep. Skip.', 'Dep nặng. Bỏ.')],
    megacave: [allVoices('不用外物。', '不用外物。')],
  },
  take_damage: {
    ponytail: [allVoices('Hmm. No test for that.', 'Ừm. Chưa có test cho ca này.')],
    caveman: [allVoices('Ouch. Armor crack.', 'Đau. Nứt giáp.')],
    megacave: [allVoices('失防。', '失防。')],
  },
  ultra_toggle: {
    ponytail: [allVoices('Did you actually need this mode?', 'Có thật sự cần chế độ này không?')],
    caveman: [allVoices('ULTRACAVE. HIT. BONK. NEXT.', 'ULTRACAVE. ĐẬP. XONG. TIẾP.')],
    megacave: [allVoices('極簡啟。', '極簡啟。')],
  },
  debt_added: {
    ponytail: [allVoices('shortcut: deferred. Add trigger.', 'shortcut: hoãn lại. Nhớ chốt trigger.')],
    caveman: [allVoices('Debt saved. Pay soon.', 'Ghi nợ. Trả sớm.')],
    megacave: [allVoices('暫欠。', '暫欠。')],
  },
  debt_resolved: {
    ponytail: [allVoices('Debt paid. Ledger clean.', 'Trả nợ xong. Sổ sạch.')],
    caveman: [allVoices('Debt smashed. Good.', 'Nợ vỡ rồi. Tốt.')],
    megacave: [allVoices('債清。', '債清。')],
  },
  debt_rot: {
    ponytail: [allVoices('no-trigger rot hit. Read debt ledger.', 'Nợ không trigger bị thối. Xem sổ đi.')],
    caveman: [allVoices('Old debt bite back.', 'Nợ cũ cắn lại.')],
    megacave: [allVoices('宿債反噬。', '宿債反噬。')],
  },
  mimic_bite: {
    ponytail: [allVoices('Fake benchmark. Should have checked source.', 'Benchmark ảo. Chưa kiểm nguồn.')],
    caveman: [allVoices('Fake rock! Bite hand!', 'Đá giả! Cắn tay!')],
    megacave: [allVoices('偽寶噬人。', '偽寶噬人。')],
  },
  pager_alarm: {
    ponytail: [allVoices('3:00 AM pager. Fix root cause now.', 'Chuông 3 AM kêu. Sửa gốc ngay.')],
    caveman: [allVoices('3 AM alarm! Big fight!', 'Báo động 3 AM! Đánh lớn!')],
    megacave: [allVoices('三更急報！', '三更急報！')],
  },
  shatter: {
    ponytail: [allVoices('LINTED → SHATTER. Clean chain.', 'LINTED → SHATTER. Chuỗi gọn.')],
    caveman: [allVoices('MARK BOOM! MANY ROCK!', 'ĐÁNH DẤU NỔ! NHIỀU ĐÁ!')],
    megacave: [allVoices('破。', '破。')],
  },
  compress: {
    ponytail: [allVoices('63 → 20. Signal intact.', '63 → 20. Đủ nghĩa.')],
    caveman: [allVoices('SQUISH! Few rock, big hit.', 'ÉP! Ít đá, đau lớn.')],
    megacave: [allVoices('縮。', '縮。')],
  },
  fake_victory: {
    ponytail: [allVoices('Not so fast. Check the while(true).', 'Khoan đã. Còn while(true).')],
    caveman: [allVoices('Fake win! Loop still spin!', 'Thắng giả! Vòng vẫn quay!')],
    megacave: [allVoices('偽捷！環猶未絕！', '偽捷！環猶未絕！')],
  },
  review_chain: {
    ponytail: [allVoices('Root caller cut. Linked bugs gone.', 'Cắt đúng gốc. Bug liên đới biến.')],
    caveman: [allVoices('One root dead. Swarm fall.', 'Gốc chết. Cả đàn ngã.')],
    megacave: [allVoices('拔本塞源。', '拔本塞源。')],
  },
  rung_up: {
    ponytail: [allVoices('Next rung on the Ladder. Simpler.', 'Lên bậc thang mới. Gọn hơn.')],
    caveman: [allVoices('Rung up. Stronger rock.', 'Lên bậc. Đá cứng hơn.')],
    megacave: [allVoices('進一階。', '進一階。')],
  },
  erase_spawn: {
    ponytail: [allVoices('Did not need to exist. Deleted.', 'Không cần tồn tại. Đã xóa.')],
    caveman: [allVoices('Spawn erased. Free win.', 'Quái bị xóa luôn. Lời.')],
    megacave: [allVoices('未生而滅。', '未生而滅。')],
  },
  native_date_kill: {
    ponytail: [allVoices('Native <input type="date">. Zero deps.', '<input type="date"> gốc. Không dep.')],
    caveman: [allVoices('Native tag crush 335-line beast.', 'Thẻ native đập nát Lịch 335.')],
    megacave: [allVoices('原生一擊破曆。', '原生一擊破曆。')],
  },
};

export const UI_KEYS: readonly string[] = Object.keys(DICT);
export const BARK_KEYS: readonly BarkKey[] = Object.keys(BARKS) as BarkKey[];

function humanizeFallback(key: string): string {
  const leaf = key.split('.').pop() ?? key;
  return leaf.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function t(key: string, lang: Lang, voice: VoiceMode): string {
  if (typeof key !== 'string' || !Object.hasOwn(DICT, key)) {
    return humanizeFallback(String(key ?? ''));
  }
  const entry = DICT[key];
  const byLang = Object.hasOwn(entry, lang) ? entry[lang] : entry.en;
  return (Object.hasOwn(byLang, voice) ? byLang[voice] : byLang.normal) ?? humanizeFallback(key);
}

export function getBark(
  event: BarkKey,
  hero: HeroId,
  lang: Lang,
  voice: VoiceMode,
  idx = 0,
): string {
  if (typeof event !== 'string' || !Object.hasOwn(BARKS, event)) {
    return humanizeFallback(String(event ?? ''));
  }
  const byHero = BARKS[event];
  const pool = (Object.hasOwn(byHero, hero) ? byHero[hero] : undefined) ?? byHero.ponytail;
  if (!pool || pool.length === 0) return humanizeFallback(event);
  const safeIdx = Number.isFinite(idx) ? Math.floor(Math.abs(idx)) : 0;
  const entry = pool[safeIdx % pool.length];
  const byLang = Object.hasOwn(entry, lang) ? entry[lang] : entry.en;
  return (Object.hasOwn(byLang, voice) ? byLang[voice] : byLang.normal) ?? humanizeFallback(event);
}
