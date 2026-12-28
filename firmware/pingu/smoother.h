// Wygładzanie Celów z LD2450, osobno dla każdego slotu:
//  - potwierdzenie: Cel musi być widoczny kConfirmFrames ramek z rzędu (odcina krótkie Duchy),
//  - średnia wykładnicza pozycji + martwa strefa (stojąca osoba nie „pływa”),
//  - podtrzymanie: krótka utrata Celu (nieruchoma osoba) nie gasi go od razu,
//  - skok > kMaxJumpMm na ramkę = zamiana slotów, pozycja startuje od nowa,
//  - Duch nieruchomy (firanka, fotel): Cel pokazujemy dopiero, gdy odejdzie od miejsca,
//    w którym się pojawił, o kMoveMm. Człowiek zawsze w końcu się rusza, mebel nie.
#pragma once
#include "ld2450.h"

class TargetSmoother {
 public:
  static const uint8_t kConfirmFrames = 3;   // 0,3 s przy 10 ramkach/s
  static const uint8_t kHoldFrames = 5;      // 0,5 s
  static const int32_t kMaxJumpMm = 500;
  static const int32_t kDeadbandMm = 80;
  static const int32_t kAlphaPct = 40;       // waga nowej ramki w średniej
  static const int32_t kMoveMm = 250;        // tyle musi przejść Cel, żeby uznać go za człowieka

  // Zwraca wygładzoną ramkę (referencja ważna do następnego wywołania).
  const Ld2450Frame& update(const Ld2450Frame& in);

 private:
  struct Slot {
    uint8_t seen = 0;        // ramki z rzędu z Celem (do kConfirmFrames)
    uint8_t missed = 0;      // ramki z rzędu bez Celu po potwierdzeniu
    bool confirmed = false;  // widoczny (potwierdzony i już się ruszył)
    bool moved = false;
    int16_t spawnX = 0, spawnY = 0;  // gdzie Cel się pojawił
    int32_t emaX = 0, emaY = 0;    // w mm * 16
    int16_t lastX = 0, lastY = 0;  // ostatni surowy odczyt
    Ld2450Target shown;            // to, co oddajemy
  };
  Slot slots_[3];
  Ld2450Frame out_;
};
