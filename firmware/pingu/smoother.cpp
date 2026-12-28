#include "smoother.h"

namespace {
int32_t sq(int32_t v) { return v * v; }
int32_t dist2(int32_t ax, int32_t ay, int32_t bx, int32_t by) { return sq(ax - bx) + sq(ay - by); }
}

void TargetSmoother::start(Track& tr, const Ld2450Target& t) {
  tr = Track();
  tr.active = true;
  tr.seen = 1;
  tr.spawnX = tr.lastX = t.x_mm;
  tr.spawnY = tr.lastY = t.y_mm;
  tr.emaX = (int32_t)t.x_mm * 16;
  tr.emaY = (int32_t)t.y_mm * 16;
  tr.shown = t;
}

void TargetSmoother::step(Track& tr, const Ld2450Target& t) {
  tr.missed = 0;
  tr.lastX = t.x_mm;
  tr.lastY = t.y_mm;
  if (tr.seen < kConfirmFrames) tr.seen++;
  tr.emaX += ((int32_t)t.x_mm * 16 - tr.emaX) * kAlphaPct / 100;
  tr.emaY += ((int32_t)t.y_mm * 16 - tr.emaY) * kAlphaPct / 100;
  int32_t ex = tr.emaX / 16, ey = tr.emaY / 16;
  if (dist2(ex, ey, tr.shown.x_mm, tr.shown.y_mm) > sq(kDeadbandMm)) {
    tr.shown.x_mm = (int16_t)ex;
    tr.shown.y_mm = (int16_t)ey;
  }
  tr.shown.speed_cm_s = t.speed_cm_s;
  tr.shown.resolution_mm = t.resolution_mm;
  if (!tr.moved && dist2(ex, ey, tr.spawnX, tr.spawnY) > sq(kMoveMm)) tr.moved = true;
  if (!tr.confirmed && tr.seen >= kConfirmFrames && tr.moved) {
    // pierwszy raz widoczny: zaczynamy od bieżącej pozycji, bez doganiania średniej
    tr.confirmed = true;
    tr.emaX = (int32_t)t.x_mm * 16;
    tr.emaY = (int32_t)t.y_mm * 16;
    tr.shown.x_mm = t.x_mm;
    tr.shown.y_mm = t.y_mm;
  }
}

const Ld2450Frame& TargetSmoother::update(const Ld2450Frame& in) {
  bool usedIn[3] = {false, false, false};
  bool usedTr[3] = {false, false, false};

  // zachłanne dopasowanie: najpierw najbliższe pary odczyt-Ślad
  for (;;) {
    int bi = -1, bj = -1;
    int32_t best = sq(kMaxJumpMm) + 1;
    for (int i = 0; i < 3; i++) {
      if (usedIn[i] || !in.targets[i].valid) continue;
      for (int j = 0; j < 3; j++) {
        if (usedTr[j] || !tracks_[j].active) continue;
        int32_t d = dist2(in.targets[i].x_mm, in.targets[i].y_mm, tracks_[j].lastX, tracks_[j].lastY);
        if (d < best) { best = d; bi = i; bj = j; }
      }
    }
    if (bi < 0) break;
    usedIn[bi] = usedTr[bj] = true;
    step(tracks_[bj], in.targets[bi]);
  }

  // Ślady bez odczytu: podtrzymanie albo koniec
  for (int j = 0; j < 3; j++) {
    Track& tr = tracks_[j];
    if (!tr.active || usedTr[j]) continue;
    tr.missed++;
    if (!tr.confirmed || tr.missed > kHoldFrames) tr = Track();
    usedTr[j] = tr.active;  // podtrzymany Ślad zajmuje miejsce
  }

  // odczyty bez Śladu: nowy Ślad w wolnym miejscu
  for (int i = 0; i < 3; i++) {
    if (usedIn[i] || !in.targets[i].valid) continue;
    for (int j = 0; j < 3; j++) {
      if (tracks_[j].active) continue;
      start(tracks_[j], in.targets[i]);
      break;
    }
  }

  out_ = Ld2450Frame();
  for (int j = 0; j < 3; j++) {
    if (!tracks_[j].active || !tracks_[j].confirmed) continue;
    out_.targets[out_.count] = tracks_[j].shown;
    out_.targets[out_.count].valid = true;
    out_.count++;
  }
  return out_;
}
