#include "check.h"
#include "smoother.h"

namespace {

Ld2450Frame frameWith(int16_t x, int16_t y) {
  Ld2450Frame f;
  f.targets[0].x_mm = x;
  f.targets[0].y_mm = y;
  f.targets[0].valid = true;
  f.count = 1;
  return f;
}

Ld2450Frame emptyFrame() { return Ld2450Frame(); }

Ld2450Frame frameWith2(int16_t x1, int16_t y1, int16_t x2, int16_t y2) {
  Ld2450Frame f;
  f.targets[0].x_mm = x1; f.targets[0].y_mm = y1; f.targets[0].valid = true;
  f.targets[1].x_mm = x2; f.targets[1].y_mm = y2; f.targets[1].valid = true;
  f.count = 2;
  return f;
}

// Osoba wchodzi: pojawia się 80 cm obok i dochodzi do (x, y) krokami po 20 cm, potem chwilę stoi.
const Ld2450Frame& confirmed(TargetSmoother& s, int16_t x, int16_t y) {
  for (int d = 800; d > 0; d -= 200) s.update(frameWith(x + d, y));
  s.update(frameWith(x, y));
  return s.update(frameWith(x, y));
}

}  // namespace

TEST(static_ghost_is_never_reported) {
  // Firanka albo fotel przed radarem: stoi w miejscu od początku, więc to nie człowiek.
  TargetSmoother s;
  for (int i = 0; i < 100; i++) {
    const int16_t sway = (i % 2) ? 40 : -40;  // lekko faluje
    CHECK_EQ(s.update(frameWith(300 + sway, 800)).count, 0);
  }
}

TEST(static_ghost_becomes_target_once_it_walks_away) {
  // Gdy w miejscu Ducha stanie człowiek i odejdzie, slot zaczyna go śledzić.
  TargetSmoother s;
  for (int i = 0; i < 20; i++) s.update(frameWith(300, 800));
  CHECK_EQ(s.update(frameWith(300, 800)).count, 0);
  int shown = 0;
  for (int i = 1; i <= 10; i++) shown = s.update(frameWith(300 + i * 60, 800)).count;
  CHECK_EQ(shown, 1);
}

TEST(short_ghost_is_not_reported) {
  // Duch: Cel, który mignie na 1-2 ramki (100-200 ms), nie pojawia się w wyniku.
  TargetSmoother s;
  for (uint8_t i = 1; i < TargetSmoother::kConfirmFrames; i++) {
    const Ld2450Frame& out = s.update(frameWith(100, 1000));
    CHECK(!out.targets[0].valid);
    CHECK_EQ(out.count, 0);
  }
  s.update(emptyFrame());
  CHECK_EQ(s.update(frameWith(100, 1000)).count, 0);  // licznik od zera po przerwie
}

TEST(target_seen_long_enough_is_reported) {
  TargetSmoother s;
  const Ld2450Frame& out = confirmed(s, 100, 1000);
  CHECK(out.targets[0].valid);
  CHECK_EQ(out.count, 1);
  CHECK_EQ(out.targets[0].x_mm, 100);
  CHECK_EQ(out.targets[0].y_mm, 1000);
}

TEST(standing_still_jitter_is_ignored) {
  // Radar podaje pozycję stojącej osoby z rozrzutem kilku cm: wynik ma stać w miejscu.
  TargetSmoother s;
  confirmed(s, 0, 2000);
  const int16_t jitter[][2] = {{40, 2030}, {-30, 1970}, {20, 2040}, {-40, 1990}, {30, 2010}};
  for (auto& j : jitter) {
    const Ld2450Frame& out = s.update(frameWith(j[0], j[1]));
    CHECK_EQ(out.targets[0].x_mm, 0);
    CHECK_EQ(out.targets[0].y_mm, 2000);
  }
}

TEST(walking_moves_smoothly_towards_new_position) {
  TargetSmoother s;
  confirmed(s, 0, 1000);
  int16_t last = 0;
  for (int i = 1; i <= 15; i++) {
    const Ld2450Frame& out = s.update(frameWith(1000 > i * 100 ? i * 100 : 1000, 1000));
    CHECK(out.targets[0].x_mm >= last);  // nie cofa się
    last = out.targets[0].x_mm;
  }
  CHECK(last > 850);  // dogania osobę
}

TEST(short_dropout_holds_last_position) {
  // LD2450 gubi nieruchomą osobę na pojedyncze ramki: kropka nie powinna znikać.
  TargetSmoother s;
  confirmed(s, 300, 1500);
  for (uint8_t i = 0; i < TargetSmoother::kHoldFrames; i++) {
    const Ld2450Frame& out = s.update(emptyFrame());
    CHECK(out.targets[0].valid);
    CHECK_EQ(out.targets[0].x_mm, 300);
  }
  const Ld2450Frame& gone = s.update(emptyFrame());
  CHECK(!gone.targets[0].valid);
  CHECK_EQ(gone.count, 0);
}

TEST(far_jump_is_another_target_not_a_teleport) {
  // Skok o 2,5 m w jednej ramce to inny Cel: stary jest chwilę podtrzymany, nowy musi pokazać, że się rusza.
  TargetSmoother s;
  confirmed(s, 0, 1000);
  const Ld2450Frame& a = s.update(frameWith(1500, 3000));
  CHECK_EQ(a.count, 1);
  CHECK_EQ(a.targets[0].x_mm, 0);  // stary Cel w miejscu, bez teleportu
  int shown = 0;
  for (int i = 1; i <= 12; i++) shown = s.update(frameWith(1500 + i * 80, 3000)).count;
  CHECK_EQ(shown, 1);
}

TEST(two_people_swapping_slots_both_stay_visible) {
  // LD2450 przy dwóch osobach potrafi zamieniać je slotami co ramkę. Obie mają być widoczne cały czas.
  TargetSmoother s;
  for (int i = 0; i < 6; i++) s.update(frameWith2(-1000 + i * 150, 2000, 1000 - i * 150, 3000));
  for (int i = 0; i < 30; i++) {
    int16_t ax = -100 + (i % 3) * 30, bx = 100 - (i % 3) * 30;
    const Ld2450Frame& out = (i % 2) ? s.update(frameWith2(bx, 3000, ax, 2000)) : s.update(frameWith2(ax, 2000, bx, 3000));
    CHECK_EQ(out.count, 2);
  }
}

TEST(wiggling_ghost_is_never_reported) {
  // Duch z odbić faluje o ±20 cm wokół jednego miejsca. To wciąż nie człowiek.
  TargetSmoother s;
  const int16_t dx[] = {200, -180, 150, -200, 190, -120, 210, -160};
  for (int i = 0; i < 400; i++) CHECK_EQ(s.update(frameWith(300 + dx[i % 8], 800 - dx[(i + 3) % 8])).count, 0);
}

TEST(keeps_speed_from_latest_frame) {
  TargetSmoother s;
  confirmed(s, 0, 1000);
  Ld2450Frame b = frameWith(0, 1010);
  b.targets[0].speed_cm_s = -20;
  CHECK_EQ(s.update(b).targets[0].speed_cm_s, -20);
}
